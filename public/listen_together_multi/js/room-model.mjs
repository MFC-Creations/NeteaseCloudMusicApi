/**
 * 多人一起听房间对象模型（非 FLT）。
 *
 * 这份模型是 demo 与后续客户端的中间层：上游接口返回的快照、队列、成员、
 * 聊天、NIM 实时消息，全部 apply 进同一个房间对象，UI 只读这个对象。
 *
 * 设计原则：
 *
 * 1. 单一真相源——每个字段只有一个权威接口，模型用 `meta.sources` 记录
 *    「这个值来自哪个接口、什么时候采的」，避免多处覆盖后不知道该信谁。
 * 2. 不完整信息显式化——上游的返回并不总是全量（例如 `status/get` 里的
 *    `onlineUserInfos` 只是部分成员、`nextSongs` 只有前 4 首预览），
 *    因此每个集合都带 `complete` 标记，UI 不允许把 partial 当全量渲染。
 * 3. 乱序容忍——轮询、心跳、IM 消息可能乱序到达，播放状态用 `version`
 *    单调仲裁，成员/队列用合并策略。
 * 4. 可回放——apply 全是纯函数，录下来的响应可以按序重放进模型，
 *    用来验证「接口来了能不能 apply 进去」。
 *
 * 这里只做数据，不碰 DOM，也不发请求。
 */

/** 聊天消息里的推荐/互动歌曲卡片（历史与 IM 的 `resourceInfo` 形状一致）。 */
const normalizeChatSong = (resource) => {
  if (!resource || typeof resource !== 'object') return null
  const songId = idStr(resource.resourceId || resource.songId)
  if (!songId && !resource.title) return null
  return {
    songId,
    songBizId: idStr(resource.bizId || resource.songBizId),
    title: str(resource.title || resource.name),
    artists: arr(resource.artistName || resource.artists).map((a) =>
      typeof a === 'string' ? a : str(a && a.name),
    ),
    coverUrl: str(resource.coverUrl || resource.picUrl),
    zanCnt: num(resource.zanCnt),
    upCnt: num(resource.upCnt),
  }
}

/** 从富文本高亮段的 orpheus 链接里提取「加歌」候选 songId（`addSong?songId=`）。 */
const suggestSongIdFrom = (richText) => {
  const parsed = parseJson(richText)
  const list = arr(parsed && parsed.contentTextList)
  for (const part of list) {
    if (!part || !(part.highlighted || part.highLighted) || !part.orpheus) continue
    const match = String(part.orpheus).match(/addSong\?songId=(\d+)/)
    if (match) return match[1]
  }
  return ''
}

/** 云信 IM 房间消息类型（来自 `public/docs/im-protocol.md`）。 */
export const IM_TYPE = {
  CHAT: 0,
  PLAYBACK: 30000,
  NOTICE: 30004,
  MEMBERS: 30005,
  TAGS: 30006,
  SONG_OP: 30008,
  SUSPEND: 30009,
}

/** `roomBizType` 的实测含义（见 home.md「房间类型字段」）。 */
export const ROOM_BIZ = {
  PRIVATE: 1, // 私密好友房
  PUBLIC: 2, // 公开好友房 / 匹配房（两者同值）
  MATCHED: 3, // 实测出现在匹配房
}

const num = (value, fallback = 0) => {
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

const str = (value, fallback = '') => {
  if (value === undefined || value === null) return fallback
  return String(value)
}

const arr = (value) => (Array.isArray(value) ? value : [])

/**
 * 保守修复偶发的 latin1/UTF-8 乱码。
 *
 * 只在字符串**不含中文**、且含连续 latin1 扩展字符（`\u00a0-\u00ff`）时，
 * 按字节用 `TextDecoder('utf-8', { fatal: true })` 严格解码；只有解码结果含中文才替换，
 * 避免误伤正常英文或拉丁文本。
 */
export function fixMojibake(value) {
  if (typeof value !== 'string' || !value) return value
  if (/[\u4e00-\u9fff]/.test(value)) return value
  if (!/[\u00a0-\u00ff]{2,}/.test(value)) return value
  if (typeof TextDecoder !== 'function') return value
  try {
    const bytes = Uint8Array.from(value, (ch) => ch.charCodeAt(0) & 0xff)
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    return /[\u4e00-\u9fff]/.test(decoded) ? decoded : value
  } catch {
    return value
  }
}

const parseJson = (value) => {
  if (typeof value !== 'string') return value
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

/** emoji 字段兼容对象 / JSON 字符串，统一返回对象或 null。 */
const parseEmojiObject = (value) => {
  const parsed = parseJson(value)
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
    ? parsed
    : null
}

/** 15 位以上的 ID 会被 JSON.parse 舍入，统一按字符串存。 */
const idStr = (value) => {
  if (value === undefined || value === null || value === '') return ''
  return String(value)
}

/**
 * 记录一次进度采样。
 *
 * 服务端的 playedTime 是在请求往返途中采到的，采样时刻估计取**往返中点**：
 *   采样时刻 ≈ t_send + RTT/2
 * 所以「服务端此刻播到」= playedTime + (now - t_send) - RTT/2。
 * IM 推送帧没有往返，用到达时刻当采样时刻（RTT = 0）。
 */
const markSample = (room, ctx = {}) => {
  const tSend = ctx.tSend || ctx.now || 0
  const tRecv = ctx.tRecv || ctx.now || tSend
  room.playback.sampledAt = tSend
  room.playback.sampledRtt = Math.max(0, tRecv - tSend)
}

/** 两段播放是不是同一首歌：两侧都有 songBizId 才比 bizId，否则退回 songId。 */
const sameSong = (a, b) => {
  if (!a || !b) return false
  const aBiz = String(a.songBizId || '')
  const bBiz = String(b.songBizId || '')
  if (aBiz && bBiz) return aBiz === bBiz
  const aId = String(a.songId || '')
  const bId = String(b.songId || '')
  return aId !== '' && aId === bId
}

/** 本次采样的往返中点（没给 tSend 时返回 0，表示不做采样时刻比较）。 */
const sampleMidpoint = (ctx = {}) => {
  if (!ctx.tSend) return 0
  const tSend = num(ctx.tSend)
  const tRecv = num(ctx.tRecv || tSend)
  return tSend + Math.max(0, tRecv - tSend) / 2
}

/**
 * 播放采样准入判定（纯函数）：
 * - `whole=false`：整块忽略（版本更旧，或同版本但采样时刻更旧——例如乱序到达的 status/heartbeat）；
 * - `progress=false`：只忽略 playedTime 回退，版本/赞数等非进度字段仍可更新；
 * - 同一 bizId（缺 bizId 时同 songId）默认只前进不后退（`policy.noRewind` 可关）。
 */
const playbackAcceptance = (room, incoming, ctx = {}) => {
  const cur = room.playback
  const versionHigher =
    incoming.version !== undefined && incoming.version > cur.version
  if (
    incoming.version !== undefined &&
    cur.version &&
    incoming.version < cur.version
  ) {
    return { whole: false, progress: false }
  }
  if (cur.policy.orderBySample !== false) {
    const mid = sampleMidpoint(ctx)
    const curMid = cur.sampledAt
      ? cur.sampledAt + (cur.sampledRtt || 0) / 2
      : 0
    if (mid && curMid && !versionHigher && mid < curMid) {
      return { whole: false, progress: false }
    }
  }
  const progressBackward =
    cur.policy.noRewind !== false &&
    sameSong(cur.song, incoming.song) &&
    incoming.playedTime !== undefined &&
    incoming.playedTime < cur.playedTime
  return { whole: true, progress: !progressBackward }
}

/** 换歌时同时清掉上一首的 songMeta（防止旧封面/歌名挂在新歌上）。 */
const setPlaybackSong = (room, song) => {
  if (!song) return false
  if (sameSong(room.playback.song, song) &&
      String(room.playback.song?.songId || '') === String(song.songId || '')) {
    room.playback.song = { ...room.playback.song, ...song }
    return false
  }
  room.playback.song = song
  room.playback.songMeta = null
  room.meta.flags.songMetaMissing = true
  return true
}

/** 按当前曲的 songRcmdUid 重算「正在一起听 XX 推荐的歌」（换歌后不等下一次 status）。 */
const recomputeCurrentText = (room) => {
  if (!room.texts.currentTemplate || !room.texts.currentTemplate.includes('%s')) return
  const song = room.playback.song
  if (!song) return
  const rcmdUid = idStr(song.rcmdUid || song.songRcmdUid)
  const member = rcmdUid
    ? room.members.list.find((m) => m.uid === rcmdUid)
    : null
  const queueItem = rcmdUid
    ? room.queue.items.find((q) => q.rcmdUid === rcmdUid)
    : null
  const name = member?.nickname || queueItem?.nickname || ''
  if (name) room.texts.current = str(room.texts.currentTemplate).replace('%s', name)
}

const setIf = (target, key, value) => {
  if (value === undefined || value === null) return false
  if (target[key] === value) return false
  target[key] = value
  return true
}

/**
 * 创建一个空房间对象。
 *
 * @param {object} [init] 初始值（会与默认结构浅合并）
 */
export function createRoom(init = {}) {
  const room = {
    // ── 身份 ────────────────────────────────────────────────
    mode: 'none',          // none / member（自己在房里）/ observer（只旁观）/ sample
    roomStatus: '',        // landing/info 的 roomStatus（AVAILABLE / …）
    roomId: '',
    chatRoomId: '',
    inviterUid: '',
    inviterNickname: '',
    roomType: '', // MULTI_MATCH_SONG / FOLLOW_LISTEN
    roomBizType: 0, // 1 私密 / 2 公开 / 3 匹配房
    specialOperate: false, // 特殊房：走 /multi/special/*
    closed: false,
    creatorId: '',
    firstUserId: '',
    alg: '', // 匹配房是匹配算法 JSON，好友房是空串
    tags: [],

    // ── 播放 ────────────────────────────────────────────────
    playback: {
      song: null, // { songId, songBizId, rcmdUid, rcmdType, songRelationId }
      songMeta: null, // { title, artists, coverUrl, duration }：需要 /song/detail 补
      playedTime: 0,
      songDuration: 0,
      startedAt: 0,
      sampledAt: 0,         // 上次拿到 playedTime 的本地时间（用于推算进度）
      zanCnt: 0,
      waitSongCount: 0,
      version: 0, // roomPlaySongInfo.version，单调递增
      nextSongs: [], // 快照里的前 4 首预览，不是全量队列
      policy: { noRewind: true, orderBySample: true }, // 同曲防倒退 + 采样时刻排序
    },

    // ── 集合 ────────────────────────────────────────────────
    queue: { items: [], cursor: '', more: false, complete: false },
    played: { items: [], cursor: '', more: false, complete: false },
    members: { onlineCount: 0, total: 0, list: [], complete: false },
    chat: { messages: [], cursor: '', more: false, complete: false },
    pinnedMessage: null,

    // ── 权限与冷却 ──────────────────────────────────────────
    permissions: {
      addSong: false,
      switchSong: false,
      topSong: false,
      specialOperate: false,
    },
    cooldown: { remaining: 0, sampledAt: 0 },

    // ── 房间文案（上游给的是带 %s 的模板） ───────────────────
    texts: { current: '', next: '', currentTemplate: '', nextTemplate: '' },

    // ── 匹配事件 ────────────────────────────────────────────
    match: null,
    lastNotice: null,
    lastSongOp: null,

    // ── 元信息 ──────────────────────────────────────────────
    meta: {
      updatedAt: 0,
      mode: 'member',
      sources: {}, // { 字段组: { source, at } }
      flags: {
        membersPartial: false,
        queuePartial: false,
        songMetaMissing: true,
      },
      conflicts: [], // 采集中发现的字段冲突
    },
  }
  if (init && init.playbackPolicy) {
    room.playback.policy = { ...room.playback.policy, ...init.playbackPolicy }
  }
  return Object.assign(room, init)
}

const markSource = (room, group, source, ctx) => {
  room.meta.sources[group] = { source, at: (ctx && ctx.now) || 0 }
  room.meta.updatedAt = (ctx && ctx.now) || room.meta.updatedAt
}

const noteConflict = (room, field, detail) => {
  const item = { field, detail }
  const key = `${field}:${detail}`
  const exists = room.meta.conflicts.some(
    (c) => `${c.field}:${c.detail}` === key,
  )
  if (!exists) room.meta.conflicts.push(item)
}

const normalizeSong = (song) => {
  if (!song || typeof song !== 'object') return null
  return {
    songId: idStr(song.songId),
    songBizId: idStr(song.songBizId),
    // 播放快照里是 `songRcmdUid`，队列条目里是 `rcmdUid`，两个都要认
    rcmdUid: idStr(song.songRcmdUid !== undefined ? song.songRcmdUid : song.rcmdUid),
    rcmdType: num(song.rcmdType),
    songRelationId: idStr(song.songRelationId),
    alg: str(song.alg),
  }
}

const normalizeUser = (user) => {
  if (!user || typeof user !== 'object') return null
  const uid = idStr(user.uid !== undefined ? user.uid : user.userId)
  if (!uid) return null
  const member = {
    uid,
    nickname: str(user.nickname || user.name),
    avatar: str(user.avatar || user.avatarUrl),
  }
  if (user.leave !== undefined) member.leave = Boolean(user.leave)
  if (user.follow !== undefined) member.follow = Boolean(user.follow)
  if (user.rcmdSongCount !== undefined) {
    member.rcmdSongCount = num(user.rcmdSongCount)
  }
  if (user.likeCount !== undefined) member.likeCount = num(user.likeCount)
  return member
}

const mergeMembers = (current, incoming) => {
  const map = new Map()
  for (const member of current) map.set(member.uid, member)
  for (const user of incoming) {
    const normalized = normalizeUser(user)
    if (!normalized) continue
    const prev = map.get(normalized.uid) || {}
    map.set(normalized.uid, { ...prev, ...normalized })
  }
  return [...map.values()]
}

/** 上游文案里 `%s` 是被提及用户的昵称占位。 */
const resolveText = (template, ref) => {
  const raw = str(template)
  if (!raw) return ''
  const name = ref ? str(ref.nickname || ref.uid) : ''
  return raw.includes('%s') ? raw.replace('%s', name) : raw
}

/**
 * 应用 `status/get` 的房间快照。
 *
 * 这是信息量最大的一个接口，但它返回的仍然是**切片**：
 * 成员只有部分、队列只有前 4 首预览、歌名封面要另外补。
 *
 * @param {object} room 房间对象（原地修改）
 * @param {object} body 上游响应体 `{ code, data }`
 * @param {{ now?: number, source?: string }} [ctx]
 */
export function applyStatusSnapshot(room, body, ctx = {}) {
  const changed = []
  const skipped = []
  const data = (body && body.data) || {}
  const snapshot = data.multiLtRoomSnapshot || {}
  const info = snapshot.multiRoomInfoDTO || {}
  const play = snapshot.roomPlaySongInfo || {}
  const agg = snapshot.multiLtRoomUserAgg || {}
  const now = ctx.now || 0

  // 身份
  if (setIf(room, 'roomId', idStr(info.roomId || snapshot.roomId))) {
    changed.push('roomId')
  }
  if (setIf(room, 'chatRoomId', idStr(info.chatRoomId))) {
    changed.push('chatRoomId')
  }
  if (setIf(room, 'roomType', str(info.roomType))) changed.push('roomType')
  if (setIf(room, 'roomBizType', num(info.roomBizType))) {
    changed.push('roomBizType')
  }
  if (setIf(room, 'creatorId', idStr(info.creatorId))) changed.push('creatorId')
  if (setIf(room, 'firstUserId', idStr(info.firstUserId))) {
    changed.push('firstUserId')
  }
  if (setIf(room, 'closed', Boolean(info.roomClosed))) changed.push('closed')

  // 播放
  const incomingVersion = num(play.version)
  const incomingSong = normalizeSong(play.playSong)
  const decision = playbackAcceptance(
    room,
    {
      version: play.version !== undefined ? incomingVersion : undefined,
      playedTime: play.playedTime !== undefined ? num(play.playedTime) : undefined,
      song: incomingSong,
    },
    ctx,
  )
  if (!decision.whole) {
    skipped.push('playback(样本过期或版本落后)')
  } else {
    if (setPlaybackSong(room, incomingSong)) {
      changed.push('playback.song')
      recomputeCurrentText(room)
    }
    if (
      decision.progress &&
      play.playedTime !== undefined &&
      setIf(room.playback, 'playedTime', num(play.playedTime))
    ) {
      changed.push('playback.playedTime')
    }
    if (decision.progress && play.playedTime !== undefined) {
      markSample(room, ctx)
    }
    if (setIf(room.playback, 'songDuration', num(play.songDuration))) {
      changed.push('playback.songDuration')
    }
    if (setIf(room.playback, 'startedAt', num(play.startTime))) {
      changed.push('playback.startedAt')
    }
    if (setIf(room.playback, 'zanCnt', num(play.playingSongZanCnt))) {
      changed.push('playback.zanCnt')
    }
    if (setIf(room.playback, 'waitSongCount', num(play.waitSongCount))) {
      changed.push('playback.waitSongCount')
    }
    if (setIf(room.playback, 'version', incomingVersion)) {
      changed.push('playback.version')
    }
    const preview = arr(play.nextSongs)
      .map(normalizeSong)
      .filter(Boolean)
    if (preview.length) {
      room.playback.nextSongs = preview
      changed.push('playback.nextSongs')
      // 快照只给前 4 首预览，不算全量队列
      if (!room.queue.items.length) room.meta.flags.queuePartial = true
    }
  }

  // 成员：快照里只有部分名单，标记为不完整
  const onlineUsers = arr(agg.onlineUserInfos).map(normalizeUser).filter(Boolean)
  if (onlineUsers.length) {
    room.members.list = mergeMembers(room.members.list, onlineUsers)
    room.meta.flags.membersPartial = true
    changed.push('members.list(partial)')
  }
  if (setIf(room.members, 'onlineCount', num(agg.onlineNums))) {
    changed.push('members.onlineCount')
  }
  // `multiLtRoomUserAgg.version` 与 `roomPlaySongInfo.version` 是两个计数器，
  // 关系还没验证，先分开记着，别混用。
  if (setIf(room.playback, 'aggVersion', num(agg.version))) {
    changed.push('playback.aggVersion')
  }

  // 房间文案（保留模板；当前曲换歌时按当前曲推荐人重算，避免旧 status 把推荐人写回上一首）
  if (agg.text !== undefined) {
    setIf(room.texts, 'currentTemplate', str(agg.text))
    const bizMatches =
      !agg.currentSongBizId ||
      !room.playback.song?.songBizId ||
      String(agg.currentSongBizId) === String(room.playback.song.songBizId)
    if (decision.whole && bizMatches) {
      const currentText = resolveText(agg.text, agg.playingSongRcmd)
      if (setIf(room.texts, 'current', currentText)) changed.push('texts.current')
    }
  }
  if (agg.nextText !== undefined) {
    setIf(room.texts, 'nextTemplate', str(agg.nextText))
    const nextText = resolveText(agg.nextText, agg.nextSongRcmd)
    if (setIf(room.texts, 'next', nextText)) changed.push('texts.next')
  }

  // 标签
  const tags = arr(snapshot.roomTagList).map((tag) => str(tag)).filter(Boolean)
  if (tags.length || room.tags.length) {
    if (room.tags.join('|') !== tags.join('|')) {
      room.tags = tags
      changed.push('tags')
    }
  }

  // 权限与冷却
  const permission = data.multiRoomPermission || {}
  for (const key of ['addSong', 'switchSong', 'topSong', 'specialOperate']) {
    if (setIf(room.permissions, key, Boolean(permission[key]))) {
      changed.push(`permissions.${key}`)
    }
  }
  if (setIf(room, 'specialOperate', Boolean(permission.specialOperate))) {
    changed.push('specialOperate')
  }
  if (data.nextAddSongDuration !== undefined) {
    if (setIf(room.cooldown, 'remaining', num(data.nextAddSongDuration))) {
      changed.push('cooldown.remaining')
    }
    room.cooldown.sampledAt = now
  }

  // 匹配房的 multiRoomInfoDTO.alg 是一大坨匹配算法 JSON，好友房里是空串
  if (info.alg !== undefined) {
    if (setIf(room, 'alg', str(info.alg))) changed.push('alg')
  }

  // 拿到 status/get 快照 = 自己在这个房间里（离线样例可以显式指定其它 mode）。
  // 没有快照（不在房）时不要把模式改成 member。
  const mode = ctx.mode || (info.roomId ? 'member' : room.mode)
  if (setIf(room, 'mode', mode)) changed.push('mode')
  room.meta.mode = mode
  markSource(room, 'identity', ctx.source || 'status/get', ctx)
  markSource(room, 'cooldown', ctx.source || 'status/get', ctx)
  markSource(room, 'playback', ctx.source || 'status/get', ctx)
  markSource(room, 'members', ctx.source || 'status/get', ctx)
  markSource(room, 'tags', ctx.source || 'status/get', ctx)
  markSource(room, 'permissions', ctx.source || 'status/get', ctx)

  return { changed, skipped }
}

/**
 * 应用分享落地页预览（`landing/info`）——**旁观模式的入口**。
 *
 * 这是唯一「不用加入房间」就能拿到的房况信息：房主、在场的人、在播的歌。
 * 注意它**不含 chatRoomId**：冷启动旁观只有 roomId 时拿不到聊天室号，
 * 也就连不上 IM（要么手动填，要么先匹配一次拿到 ready 事件里的 chatRoomId）。
 *
 * @param {object} room
 * @param {object} body `{ code, data: { roomStatus, inviter, others[], songData } }`
 * @param {{ now?: number, source?: string, roomId?: string }} [ctx]
 */
export function applyLandingInfo(room, body, ctx = {}) {
  const changed = []
  const data = (body && body.data) || {}

  if (ctx.roomId) {
    if (setIf(room, 'roomId', str(ctx.roomId))) changed.push('roomId')
  }
  if (setIf(room, 'roomStatus', str(data.roomStatus))) changed.push('roomStatus')
  // 房主 uid：加入房间时当 inviterUid 用（服务端不校验，但填对更保险）
  if (data.inviter) {
    if (setIf(room, 'inviterUid', idStr(data.inviter.uid))) changed.push('inviterUid')
    if (setIf(room, 'inviterNickname', str(data.inviter.nickname))) {
      changed.push('inviterNickname')
    }
  }

  // 房主 + 在场的人：这是旁观时唯一能拿到的成员信息（快照给的是子集）
  const people = []
  const inviter = normalizeUser(data.inviter)
  if (inviter) people.push(inviter)
  for (const other of arr(data.others)) {
    const user = normalizeUser(other)
    if (user) people.push(user)
  }
  if (people.length) {
    room.members.list = mergeMembers(room.members.list, people)
    changed.push('members.list(landing)')
    // 落地页的 others 就是此刻在场的人，旁观时没有 onlineNums，用它兜底
    if (!room.members.onlineCount) {
      room.members.onlineCount = people.length
      changed.push('members.onlineCount(landing)')
    }
  }

  // 在播的歌：落地页只给歌名与时长，没有 songBizId
  const song = data.songData || {}
  if (song.id) {
    const current = room.playback.song || {}
    if (setIf(room.playback, 'song', { ...current, songId: idStr(song.id) })) {
      changed.push('playback.song')
    }
    if (!room.playback.songMeta && song.name) {
      room.playback.songMeta = {
        title: str(song.name),
        artists: [],
        album: '',
        coverUrl: '',
        duration: num(song.duration),
      }
      room.meta.flags.songMetaMissing = false
      changed.push('playback.songMeta')
    }
  }

  // 旁观模式：只有落地页信息，没有 status/get 快照
  const mode = ctx.mode || 'observer'
  if (setIf(room, 'mode', mode)) changed.push('mode')
  room.meta.mode = mode

  markSource(room, 'identity', ctx.source || 'landing/info', ctx)
  markSource(room, 'members', ctx.source || 'landing/info', ctx)
  return { changed, skipped: [] }
}

/**
 * 应用心跳。结构与快照的播放部分一致，但更轻（只带播放信息 + 冷却）。
 *
 * @param {object} room
 * @param {object} body `{ code, data }`
 * @param {{ now?: number, source?: string }} [ctx]
 */
export function applyHeartbeat(room, body, ctx = {}) {
  const changed = []
  const skipped = []
  const data = (body && body.data) || {}
  const play = data.roomPlaySongInfo || {}
  const info = data.roomInfoDTO || {}
  const incomingVersion = num(play.version)
  const incomingSong = normalizeSong(play.playSong)
  const decision = playbackAcceptance(
    room,
    {
      version: play.version !== undefined ? incomingVersion : undefined,
      playedTime: play.playedTime !== undefined ? num(play.playedTime) : undefined,
      song: incomingSong,
    },
    ctx,
  )

  if (!decision.whole) {
    skipped.push('playback(样本过期或版本落后)')
  } else {
    if (setPlaybackSong(room, incomingSong)) {
      changed.push('playback.song')
      recomputeCurrentText(room)
    }
    // playedTime 更新（含数值没变的新鲜心跳）都要刷新采样时刻，
    // 否则 align 会拿旧 sampledAt 把 playedTime 重复外推。
    if (decision.progress && play.playedTime !== undefined) {
      if (setIf(room.playback, 'playedTime', num(play.playedTime))) {
        changed.push('playback.playedTime')
      }
      markSample(room, ctx)
    }
    if (setIf(room.playback, 'songDuration', num(play.songDuration))) {
      changed.push('playback.songDuration')
    }
    if (setIf(room.playback, 'startedAt', num(play.startTime))) {
      changed.push('playback.startedAt')
    }
    if (setIf(room.playback, 'zanCnt', num(play.playingSongZanCnt))) {
      changed.push('playback.zanCnt')
    }
    if (setIf(room.playback, 'waitSongCount', num(play.waitSongCount))) {
      changed.push('playback.waitSongCount')
    }
    if (setIf(room.playback, 'version', incomingVersion)) {
      changed.push('playback.version')
    }
  }

  if (info.roomClosed !== undefined && setIf(room, 'closed', Boolean(info.roomClosed))) {
    changed.push('closed')
  }
  if (data.nextAddSongDuration !== undefined) {
    if (setIf(room.cooldown, 'remaining', num(data.nextAddSongDuration))) {
      changed.push('cooldown.remaining')
    }
    room.cooldown.sampledAt = ctx.now || 0
  }
  if (data.roomBizType !== undefined) {
    const biz = num(data.roomBizType)
    if (biz && biz !== room.roomBizType) {
      noteConflict(room, 'roomBizType', `heartbeat=${biz} snapshot=${room.roomBizType}`)
    }
  }

  markSource(room, 'playback', ctx.source || 'heartbeat', ctx)
  markSource(room, 'cooldown', ctx.source || 'heartbeat', ctx)
  return { changed, skipped }
}

/**
 * 应用全量待播队列。
 *
 * `status/get` 里的 `nextSongs` 只是前 4 首预览，这个接口才是全量，
 * 所以这里直接整份替换，并把 `queue.complete` 置为 true。
 *
 * @param {object} room
 * @param {object} body `{ code, data: { songLists, page } }`
 * @param {{ now?: number, source?: string }} [ctx]
 */
export function applyQueue(room, body, ctx = {}) {
  const changed = []
  const data = (body && body.data) || {}
  const lists = arr(data.songLists)

  const items = lists
    .map((entry) => {
      const song = entry.songInfo || entry.song || {}
      return {
        bizId: idStr(song.bizId !== undefined ? song.bizId : entry.bizId),
        songId: idStr(song.resourceId !== undefined ? song.resourceId : song.songId),
        title: str(song.title),
        artists: arr(song.artistName || song.artists).map((a) =>
          typeof a === 'string' ? a : str(a && a.name),
        ),
        coverUrl: str(song.coverUrl),
        upCnt: num(song.upCnt),
        zanCnt: num(song.zanCnt),
        rcmdUid: idStr(entry.rcmdUid),
        nickname: str(entry.nickname),
        liked: Boolean(entry.liked),
        uped: Boolean(entry.uped),
        selfRcmd: Boolean(entry.selfRcmd),
        rcmdType: entry.rcmdType === undefined ? null : num(entry.rcmdType),
        playing: entry.playing === null || entry.playing === undefined ? null : entry.playing,
      }
    })
    .filter((item) => item.songId || item.bizId)

  const page = data.page || {}
  if (ctx.append && room.queue.items.length) {
    const seen = new Set(room.queue.items.map((item) => item.bizId || `id:${item.songId}`))
    for (const item of items) {
      const key = item.bizId || `id:${item.songId}`
      if (!seen.has(key)) {
        seen.add(key)
        room.queue.items.push(item)
      }
    }
    room.queue.complete = page.more === undefined ? false : !page.more
  } else {
    room.queue.items = items
    room.queue.complete = page.more === undefined ? true : !page.more
  }
  room.meta.flags.queuePartial = !room.queue.complete
  changed.push('queue.items')

  if (setIf(room.queue, 'cursor', str(page.cursor || ''))) changed.push('queue.cursor')
  if (setIf(room.queue, 'more', Boolean(page.more))) changed.push('queue.more')

  // 队列响应里也带 roomTagList，比快照里的全
  const tags = arr(data.roomTagList).map((tag) => str(tag)).filter(Boolean)
  if (tags.length && room.tags.join('|') !== tags.join('|')) {
    room.tags = tags
    changed.push('tags')
  }

  markSource(room, 'queue', ctx.source || 'wait/song/list', ctx)
  return { changed, skipped: [] }
}

/**
 * 应用房间成员列表（`/room/user/list`）。
 *
 * 实测返回形状是 `data.multiLtRoomUserDTOList[]` + `data.totalUserNum`，
 * 下面几个键是兼容写法（形状还没完全确认）。
 *
 * @param {object} room
 * @param {object} body
 * @param {{ now?: number, source?: string }} [ctx]
 */
export function applyMembers(room, body, ctx = {}) {
  const changed = []
  const data = (body && body.data) || body || {}
  const raw =
    data.multiLtRoomUserDTOList ||
    data.userList ||
    data.users ||
    data.list ||
    data.memberList ||
    data.members
  const users = arr(raw).map(normalizeUser).filter(Boolean)

  if (users.length) {
    // `leave: true` 表示已经离开房间，不该继续算在线成员
    const online = users.filter((member) => member.leave !== true)
    room.members.list = mergeMembers(room.members.list, online)
    room.members.complete = true
    room.meta.flags.membersPartial = false
    changed.push('members.list')
  }
  if (data.onlineNums !== undefined) {
    if (setIf(room.members, 'onlineCount', num(data.onlineNums))) {
      changed.push('members.onlineCount')
    }
  }
  if (data.totalUserNum !== undefined) {
    if (setIf(room.members, 'total', num(data.totalUserNum))) {
      changed.push('members.total')
    }
  }
  markSource(room, 'members', ctx.source || 'room/user/list', ctx)
  return { changed, skipped: [] }
}

/**
 * 应用已播放歌曲列表（`/match/played/song/list`）。
 *
 * 与待播队列同构，但多了 `playEnd` / `addTime` / `status` 这些播放痕迹，
 * 是「这房唱过什么」的唯一来源。
 *
 * @param {object} room
 * @param {object} body `{ code, data: { songLists, page, version } }`
 * @param {{ now?: number, source?: string }} [ctx]
 */
export function applyPlayedSongs(room, body, ctx = {}) {
  const changed = []
  const data = (body && body.data) || {}
  const lists = arr(data.songLists)

  room.played.items = lists
    .map((entry) => {
      const song = entry.songInfo || entry.song || {}
      return {
        bizId: idStr(song.bizId !== undefined ? song.bizId : entry.bizId),
        songId: idStr(song.resourceId !== undefined ? song.resourceId : song.songId),
        title: str(song.title),
        artists: arr(song.artistName).map((a) =>
          typeof a === 'string' ? a : str(a && a.name),
        ),
        coverUrl: str(song.coverUrl),
        upCnt: num(song.upCnt),
        zanCnt: num(song.zanCnt),
        rcmdUid: idStr(entry.rcmdUid),
        nickname: str(entry.nickname),
        liked: Boolean(entry.liked),
        status: num(entry.status),
        playEnd: num(entry.playEnd),
        addTime: num(entry.addTime),
      }
    })
    .filter((item) => item.songId || item.bizId)

  room.played.complete = true
  changed.push('played.items')

  const page = data.page || {}
  if (setIf(room.played, 'cursor', str(page.cursor))) changed.push('played.cursor')
  if (setIf(room.played, 'more', Boolean(page.more))) changed.push('played.more')

  markSource(room, 'played', ctx.source || 'played/song/list', ctx)
  return { changed, skipped: [] }
}

/**
 * 应用聊天历史（`/match/msg/history`）。
 *
 * @param {object} room
 * @param {object} body `{ code, data: { records } }`
 * @param {{ now?: number, source?: string }} [ctx]
 */
export function applyChatHistory(room, body, ctx = {}) {
  const changed = []
  const data = (body && body.data) || {}
  const page = data.page || {}
  const records = arr(data.records || data.messages || data.list)

  const messages = records
    .map((record) => {
      const ext = parseJson(record.serverExt || record.ext) || {}
      const clientExt = parseJson(record.clientExt) || {}
      // 正文优先用 `imChatRoomMsgBody.text`（公共客态文案）；
      // `mainStateText` 是发送人主态文案，按 `mainStateUids` 命中选择（见
      // resolveChatText），不是占位符替换。
      const chatBody =
        parseJson(record.imChatRoomMsgBody) ||
        parseJson(record.content) ||
        parseJson(record.msgBody) ||
        record
      const uid = idStr(record.sendUid || record.uid || record.userId)
      const msgType = num(
        record.msgType !== undefined ? record.msgType : ext.msgType,
      )
      const emoji =
        parseEmojiObject(record.emoji) ||
        parseEmojiObject(clientExt.emoji) ||
        parseEmojiObject(ext.emoji)
      const text = fixMojibake(
        str(
          chatBody.text ||
            record.text ||
            ext.text ||
            record.mainStateText ||
            chatBody.mainStateText,
        ),
      )
      return {
        // 顶层 msgId/messageId 实测恒为 null；普通聊天的消息号在 serverExt.msgId（与 IM 同源）
        id: idStr(
          record.msgId ||
            record.messageId ||
            ext.msgId ||
            clientExt.msgId ||
            record.id ||
            '',
        ),
        seq: num(record.serverSeq),
        uid,
        nickname: fixMojibake(str(record.nickname)),
        avatarUrl: str(record.avatarUrl),
        // `type` 是 IM 帧类型（聊天帧恒为 0），`msgType` 才是官方消息类型
        // （0=NORMAL / 1=INTERACT / 2=RCMDSONG / 3=GENERAL）
        type: IM_TYPE.CHAT,
        msgType,
        interactType: num(record.interactType),
        text,
        mainStateText: str(record.mainStateText || chatBody.mainStateText),
        mainStateUids: arr(record.mainStateUids || chatBody.mainStateUids).map(
          idStr,
        ),
        msgRichText: chatBody.msgRichText || record.msgRichText || null,
        emoji,
        song: normalizeChatSong(record.resourceInfo),
        suggestSongId: suggestSongIdFrom(chatBody.msgRichText || record.msgRichText),
        // 对齐官方展示边界：只有无发送者的提示或 msgType=1 互动才居中当系统提示
        system: !uid || msgType === 1,
        onlyCanSeeUserIds: arr(record.onlyCanSeeUserIds).map(idStr),
        ts: num(record.sendTime || record.createTime || record.ts),
      }
    })
    .filter((message) => message.id || message.text || message.emoji)

  room.chat.messages = mergeChat(room.chat.messages, messages)
  room.chat.complete = true
  if (data.pinnedMessage !== undefined) {
    const pin = parseJson(data.pinnedMessage)
    room.pinnedMessage = pin
      ? {
          text: fixMojibake(str(pin.imChatRoomMsgBody?.text || pin.text)),
          nickname: fixMojibake(str(pin.nickname)),
          uid: idStr(pin.sendUid || pin.uid),
          emoji: pin.emoji || null,
          song: normalizeChatSong(pin.resourceInfo),
          ts: num(pin.sendTime),
        }
      : null
    changed.push('pinnedMessage')
  }
  if (setIf(room.chat, 'cursor', str(page.cursor || ''))) changed.push('chat.cursor')
  if (setIf(room.chat, 'more', Boolean(page.more))) changed.push('chat.more')
  changed.push('chat.messages')

  markSource(room, 'chat', ctx.source || 'match/msg/history', ctx)
  return { changed, skipped: [] }
}

/**
 * 同一条消息可能从两条路来：IM 推送（带 idClient）和历史（msgId 常为 null）。
 * 它们的 id 对不上，时间戳也会差几毫秒（服务端落库 vs 推送），所以去重要
 * 同时看「id 相等」和「发送人 + 正文 + 表情 相同且时间相近」。
 */
const chatSignature = (message) => {
  const emoji = message.emoji || {}
  // 优先用 emojiId（数值稳定）；picId 可能一条是字符串、一条已被 JSON 舍入
  const emojiKey =
    emoji.emojiId || emoji.emojiName || emoji.emojiImgUrl || emoji.picId || ''
  return `${message.uid || ''}|${message.text || ''}|${emojiKey}`
}

const sameChatMessage = (a, b) => {
  // 双方都有主键时只按主键相等判定（防止同一人短时间内发两条相同文本被误合并）
  if (a.id && b.id) return a.id === b.id
  if (chatSignature(a) !== chatSignature(b)) return false
  return Math.abs((a.ts || 0) - (b.ts || 0)) <= 3000
}

/** 本地乐观消息与真实回声匹配（同发送人 + 同正文/贴纸 + 30s 内）。 */
const sameLocalEcho = (local, real) => {
  if (!local.pending) return false
  if (real.pending) return false
  if (local.uid && real.uid && local.uid !== real.uid) return false
  if (chatSignature(local) !== chatSignature(real)) return false
  return Math.abs((local.ts || 0) - (real.ts || 0)) <= 30000
}

/**
 * 选一条聊天消息的展示文案。
 *
 * 官方（原生 `zb0.n.j`）只看 `mainStateUids[0]`：等于当前 uid 就展示发送人主态
 * `mainStateText`，否则展示公共客态 `text`。两条文案都是中文叙述句，不是占位符。
 * 带 `%s` 占位符的是 `multiLtRoomUserAgg.text/nextText`（房间文案），与此无关。
 *
 * @param {object} message 模型里的聊天消息
 * @param {string|number} [selfUid] 当前登录用户 uid
 */
export function resolveChatText(message, selfUid) {
  if (!message) return ''
  const first = arr(message.mainStateUids)[0]
  if (
    message.mainStateText &&
    first !== undefined &&
    String(first) === String(selfUid)
  ) {
    return message.mainStateText
  }
  return message.text || message.mainStateText || ''
}

const mergeChat = (current, incoming) => {
  const merged = [...current]
  for (const message of incoming) {
    // 本地乐观消息收到真实回声 → 用真实消息替换（去掉 pending）
    const localIndex = merged.findIndex((item) =>
      sameLocalEcho(item, message),
    )
    if (localIndex >= 0) {
      merged[localIndex] = { ...message, pending: false }
      continue
    }
    const index = merged.findIndex((item) => sameChatMessage(item, message))
    if (index >= 0) {
      const previous = merged[index]
      // 保留已有的字段补充（例如 IM 没有、历史才有的 song 卡片）
      merged[index] = {
        ...previous,
        ...Object.fromEntries(
          Object.entries(message).filter(
            ([, value]) => value !== undefined && value !== null && value !== '',
          ),
        ),
        id: previous.id || message.id || '',
        emoji: message.emoji || previous.emoji || null,
        song: message.song || previous.song || null,
      }
    } else {
      merged.push(message)
    }
  }
  return merged.sort((a, b) => (a.ts || 0) - (b.ts || 0))
}

/** 本地乐观消息先上屏（`store.apply('localChat', { message })`）。 */
export function applyLocalChat(room, message, ctx = {}) {
  if (!message) return { changed: [], skipped: ['localChat(空)'] }
  const item = {
    id: idStr(message.id || `local_${ctx.now || Date.now()}`),
    seq: 0,
    uid: idStr(message.uid),
    nickname: str(message.nickname),
    avatarUrl: str(message.avatarUrl),
    type: IM_TYPE.CHAT,
    msgType: num(message.msgType),
    interactType: num(message.interactType),
    text: str(message.text),
    mainStateText: '',
    mainStateUids: [],
    emoji: message.emoji || null,
    song: message.song || null,
    system: false,
    onlyCanSeeUserIds: [],
    ts: num(message.ts || ctx.now || Date.now()),
    pending: true,
  }
  room.chat.messages = mergeChat(room.chat.messages, [item])
  return { changed: ['chat.messages'], skipped: [] }
}

/** 发送失败撤回本地乐观消息。 */
export function removeLocalChat(room, id, ctx = {}) {
  const target = idStr(id)
  const before = room.chat.messages.length
  room.chat.messages = room.chat.messages.filter((m) => m.id !== target)
  return {
    changed:
      room.chat.messages.length !== before ? ['chat.messages'] : [],
    skipped: room.chat.messages.length === before ? ['localChatRemove(未找到)'] : [],
    ctx,
  }
}

/**
 * 应用一条云信 IM 房间消息。
 *
 * IM 的 30000/30005/30006/30008 等类型是房间内的实时增量，
 * 和 HTTP 快照互补：快照给全量状态，IM 给变化。
 *
 * @param {object} room
 * @param {object} message NIM 消息对象（`{ custom, from, ... }`）
 * @param {{ now?: number }} [ctx]
 */
export function applyImMessage(room, message, ctx = {}) {
  const changed = []
  const skipped = []
  if (!message) return { changed, skipped }

  const custom = parseJson(fixMojibake(message.custom)) || {}
  const clientExt = parseJson(fixMojibake(custom.clientExt)) || {}
  const outer =
    parseJson(fixMojibake(custom.serverExt || custom.server || '')) || custom
  // 业务载荷在 `serverExt.content` 里（实测是对象，协议文档说是 JSON 字符串，
  // 两种都认）；没有 content 时就是平铺在 serverExt 上。
  const payload = parseJson(fixMojibake(outer.content)) || outer
  const type = num(outer.type !== undefined ? outer.type : payload.type)

  // 房间校验：别的房间的消息直接丢弃
  const roomId = idStr(
    clientExt.roomId || payload.roomId || outer.roomId || '',
  )
  if (roomId && room.roomId && roomId !== room.roomId) {
    skipped.push(`roomId 不匹配(${roomId})`)
    return { changed, skipped }
  }

  switch (type) {
    case IM_TYPE.CHAT: {
      // 实测有三种：
      // - 普通聊天：正文在帧顶层 `text`，serverExt 带 userId/nickname/msgId
      // - 互动消息（点赞/加歌）：正文在 serverExt.imChatRoomMsgBody.text，
      //   serverExt.msgType=1|2、interactType 说明是哪种互动
      // - 表情消息：serverExt.emoji 有值
      const rawChatBody =
        outer.imChatRoomMsgBody || payload.imChatRoomMsgBody
      const chatBody = parseJson(fixMojibake(rawChatBody)) || {}
      const msgType = num(outer.msgType !== undefined ? outer.msgType : payload.msgType)
      const emoji =
        parseEmojiObject(payload.emoji) ||
        parseEmojiObject(clientExt.emoji) ||
        parseEmojiObject(outer.emoji) ||
        parseEmojiObject(chatBody.emoji)
      // serverExt.msgId 与历史里的 serverExt.msgId 同源（优先于随机 idClient）
      const serverMsgId =
        outer.msgId || payload.msgId || chatBody.msgId || ''
      const uid = idStr(
        message.from || outer.userId || payload.operateSendUid || custom.from,
      )
      const chat = {
        id: idStr(serverMsgId || message.msgId || message.id || message.idClient),
        seq: num(payload.serverSeq || outer.serverSeq),
        uid,
        nickname: fixMojibake(str(outer.nickname || payload.nickname)),
        avatarUrl: str(outer.avatarUrl || payload.avatarUrl),
        type: IM_TYPE.CHAT,
        msgType,
        interactType: num(outer.interactType !== undefined ? outer.interactType : payload.interactType),
        // 顶层 text 为空格时不能覆盖 chatBody.text；贴纸占位文案在 UI 层处理
        text:
          fixMojibake(str(message.text).trim()) ||
          fixMojibake(str(chatBody.text)) ||
          fixMojibake(str(payload.text)),
        mainStateText: str(chatBody.mainStateText),
        mainStateUids: arr(chatBody.mainStateUids).map(idStr),
        msgRichText: chatBody.msgRichText || null,
        emoji,
        song: normalizeChatSong(payload.resourceInfo || outer.resourceInfo),
        suggestSongId: suggestSongIdFrom(chatBody.msgRichText),
        system: !uid || msgType === 1,
        onlyCanSeeUserIds: arr(payload.onlyCanSeeUserIds).map(idStr),
        ts: num(message.time || ctx.now),
      }
      room.chat.messages = mergeChat(room.chat.messages, [chat])
      changed.push('chat.messages')
      break
    }
    case IM_TYPE.PLAYBACK: {
      const song = normalizeSong(payload.playSong)
      const decision = playbackAcceptance(
        room,
        {
          version: payload.version === undefined ? undefined : num(payload.version),
          playedTime:
            payload.playedTime === undefined ? undefined : num(payload.playedTime),
          song,
        },
        ctx,
      )
      if (!decision.whole) {
        skipped.push('playback(样本过期或版本落后)')
        break
      }
      if (setPlaybackSong(room, song)) {
        changed.push('playback.song')
        recomputeCurrentText(room)
      }
      if (payload.version !== undefined) {
        room.playback.version = num(payload.version)
        changed.push('playback.version')
      }
      if (decision.progress && payload.playedTime !== undefined) {
        room.playback.playedTime = num(payload.playedTime)
        markSample(room, ctx)
        changed.push('playback.playedTime')
      }
      if (payload.startTime !== undefined) {
        room.playback.startedAt = num(payload.startTime)
        changed.push('playback.startedAt')
      }
      if (payload.songDuration !== undefined) {
        room.playback.songDuration = num(payload.songDuration)
        changed.push('playback.songDuration')
      }
      if (payload.waitSongCount !== undefined) {
        room.playback.waitSongCount = num(payload.waitSongCount)
        changed.push('playback.waitSongCount')
      }
      if (payload.playingSongZanCnt !== undefined) {
        room.playback.zanCnt = num(payload.playingSongZanCnt)
        changed.push('playback.zanCnt')
      }
      const preview = arr(payload.nextSongs).map(normalizeSong).filter(Boolean)
      if (preview.length) {
        room.playback.nextSongs = preview
        changed.push('playback.nextSongs')
      }
      break
    }
    case IM_TYPE.MEMBERS: {
      const users = arr(payload.onlineUserInfos)
        .map(normalizeUser)
        .filter(Boolean)
      if (users.length) {
        room.members.list = mergeMembers(room.members.list, users)
        changed.push('members.list')
      }
      // 离开房间的成员要从名单里去掉
      const left = arr(payload.leaveUserIds || payload.leftUserIds).map(idStr)
      if (left.length) {
        room.members.list = room.members.list.filter(
          (member) => !left.includes(member.uid),
        )
        changed.push('members.list(leave)')
      }
      if (payload.onlineNums !== undefined) {
        room.members.onlineCount = num(payload.onlineNums)
        changed.push('members.onlineCount')
      }
      if (payload.text !== undefined) {
        const bizMatches =
          !payload.currentSongBizId ||
          !room.playback.song?.songBizId ||
          String(payload.currentSongBizId) === String(room.playback.song.songBizId)
        if (bizMatches) {
          const text = resolveText(
            str(payload.text),
            payload.playingSongRcmd,
          )
          if (setIf(room.texts, 'current', text)) changed.push('texts.current')
        }
        recomputeCurrentText(room)
      }
      if (payload.nextText !== undefined) {
        const text = resolveText(str(payload.nextText), payload.nextSongRcmd)
        if (setIf(room.texts, 'next', text)) changed.push('texts.next')
      }
      if (payload.version !== undefined) {
        if (setIf(room.playback, 'aggVersion', num(payload.version))) {
          changed.push('playback.aggVersion')
        }
      }
      break
    }
    case IM_TYPE.TAGS: {
      const tags = arr(payload.tagList).map((tag) => str(tag)).filter(Boolean)
      if (tags.length) {
        room.tags = tags
        changed.push('tags')
      }
      break
    }
    case IM_TYPE.SONG_OP: {
      // 实测 payload：{songId, songBizId, zanCnt, upCnt, redHeart, collect,
      //                 playedTime, version, opUid, operateType}
      const bizId = idStr(payload.songBizId || payload.bizId)
      const current = room.playback.song
      if (
        current &&
        (current.songBizId === bizId ||
          (!bizId && String(current.songId || '') === String(payload.songId || '')))
      ) {
        if (payload.zanCnt !== undefined) {
          room.playback.zanCnt = num(payload.zanCnt)
          changed.push('playback.zanCnt')
        }
        // 30008 也可能乱序：version 更旧的不能覆盖，playedTime 不能倒退
        if (
          payload.version !== undefined &&
          num(payload.version) >= room.playback.version
        ) {
          room.playback.version = num(payload.version)
          changed.push('playback.version')
        }
        if (
          payload.playedTime !== undefined &&
          (room.playback.policy.noRewind === false ||
            num(payload.playedTime) >= room.playback.playedTime)
        ) {
          room.playback.playedTime = num(payload.playedTime)
          markSample(room, ctx)
          changed.push('playback.playedTime')
        }
      }
      const item = room.queue.items.find((entry) => entry.bizId === bizId)
      if (item) {
        if (payload.zanCnt !== undefined) {
          item.zanCnt = num(payload.zanCnt)
          changed.push('queue.item.zanCnt')
        }
        if (payload.upCnt !== undefined) {
          item.upCnt = num(payload.upCnt)
          changed.push('queue.item.upCnt')
        }
      }
      room.lastSongOp = {
        songId: idStr(payload.songId),
        songBizId: bizId,
        zanCnt: num(payload.zanCnt),
        upCnt: num(payload.upCnt),
        redHeart: num(payload.redHeart),
        collect: num(payload.collect),
        opUid: idStr(payload.opUid),
        operateType: num(payload.operateType),
        at: num(ctx.now),
      }
      changed.push('lastSongOp')
      break
    }
    case IM_TYPE.NOTICE:
    case IM_TYPE.SUSPEND: {
      room.lastNotice = {
        type,
        text: str(payload.text || payload.content),
        ts: num(ctx.now),
      }
      changed.push('lastNotice')
      break
    }
    default:
      skipped.push(`未知 type=${type}`)
  }

  markSource(room, 'im', 'nim', ctx)
  return { changed, skipped }
}

/**
 * 应用匹配事件（来自 `/listentogether/multi/match/poll`）。
 *
 * @param {object} room
 * @param {object} event `{ type: 'ready' | 'failed', roomId, chatRoomId, creatorId, ... }`
 * @param {{ now?: number }} [ctx]
 */
export function applyMatchEvent(room, event, ctx = {}) {
  const changed = []
  if (!event) return { changed, skipped: [] }
  room.match = {
    type: str(event.type),
    roomId: idStr(event.roomId),
    chatRoomId: idStr(event.chatRoomId),
    creatorId: idStr(event.creatorId),
    roomType: str(event.roomType),
    failedType: str(event.failedType),
    at: ctx.now || 0,
  }
  changed.push('match')
  if (event.type === 'ready' && event.roomId) {
    setIf(room, 'roomId', idStr(event.roomId))
    setIf(room, 'chatRoomId', idStr(event.chatRoomId))
  }
  return { changed, skipped: [] }
}

/**
 * 补歌曲元信息（`/song/detail`）。快照里只有 id，歌名/封面/时长要另外取。
 *
 * 同时接受两种形态：归一化后的 `{ title, artists, album, coverUrl, duration }`，
 * 以及 `/song/detail` 的原始歌曲对象 `{ name, artists: [{name}], album: {picUrl} }`。
 *
 * @param {object} room
 * @param {object} meta
 */
export function applySongMeta(room, meta, ctx = {}) {
  const changed = []
  if (!meta) return { changed, skipped: [] }
  // 迟到的上一首 /song/detail 响应直接丢弃（ctx.songId 由调用方传入）
  if (
    ctx.songId &&
    room.playback.song &&
    String(room.playback.song.songId || '') !== String(ctx.songId)
  ) {
    return { changed, skipped: ['songMeta(响应属于旧歌，已忽略)'] }
  }
  // 兼容两种形状：归一化的 {title, artists, album, coverUrl, duration}
  // 与 /song/detail(v3) 的 {name, ar[], al{}, dt}
  const artists = arr(meta.artists || meta.ar || meta.artist).map((artist) =>
    typeof artist === 'string' ? artist : str(artist && artist.name),
  )
  const album = meta.album && typeof meta.album === 'object' ? meta.album : meta.al
  room.playback.songMeta = {
    title: str(meta.title || meta.name),
    artists,
    album: str(album && album.name ? album.name : album),
    coverUrl: str(
      meta.coverUrl || (album && typeof album === 'object' ? album.picUrl : ''),
    ),
    duration: num(meta.duration || meta.dt),
  }
  room.meta.flags.songMetaMissing = false
  changed.push('playback.songMeta')
  markSource(room, 'songMeta', ctx.source || 'song/detail', ctx)
  return { changed, skipped: [] }
}

/**
 * 房间完整性报告：哪些字段还是空的、哪些集合不完整。
 * UI 用来决定「显示占位」还是「显示真实数据」。
 *
 * @param {object} room
 */
export function describe(room) {
  const missing = []
  if (!room.roomId) missing.push('roomId')
  if (!room.chatRoomId) missing.push('chatRoomId')
  if (!room.playback.song) missing.push('playback.song')
  if (!room.playback.songMeta) missing.push('playback.songMeta')
  if (!room.members.list.length) missing.push('members.list')
  if (!room.queue.items.length) missing.push('queue.items')
  if (!room.chat.messages.length) missing.push('chat.messages')
  if (!room.tags.length) missing.push('tags')

  return {
    missing,
    partial: {
      members: room.meta.flags.membersPartial,
      queue: room.meta.flags.queuePartial,
    },
    conflicts: room.meta.conflicts,
    sources: room.meta.sources,
  }
}

/**
 * 选出一个「可以渲染」的视图对象：UI 直接消费它，不碰内部结构。
 *
 * @param {object} room
 */
export function selectView(room, now = Date.now()) {
  const play = room.playback
  // playedTime / songDuration 都是**毫秒**。
  // 服务端进度是在请求往返途中采到的，用**往返中点**当采样时刻来外推：
  //   目标 = playedTime + (now - t_send) - RTT/2
  const sampledAt = play.sampledAt || 0
  const rawElapsed = sampledAt ? Math.max(0, now - sampledAt) : 0
  // 采样超过 15s 不再线性外推（房间可能已停推或页面进过后台）
  const elapsedMs = rawElapsed <= 15000 ? rawElapsed : 0
  const rttHalf = rawElapsed <= 15000 ? (play.sampledRtt || 0) / 2 : 0
  const estimated = play.playedTime + elapsedMs - rttHalf
  const playedTime = Math.min(
    estimated,
    play.songDuration ? play.songDuration : estimated,
  )
  const current = play.song
  // 在还没拿到 /song/detail 之前，先用全量队列里同曲的标题/封面兜底
  const queueMatch = current
    ? room.queue.items.find((item) => {
        if (current.songBizId && item.bizId) return item.bizId === current.songBizId
        return current.songId && item.songId === current.songId
      })
    : null
  const queue = room.queue.items.filter((item) => {
    if (!current) return true
    // 旁观模式只有 songId（没有 songBizId），两个都比一下
    if (current.songBizId && item.bizId === current.songBizId) return false
    if (!current.songBizId && current.songId && item.songId === current.songId) return false
    return true
  })
  return {
    identity: {
      mode: room.mode,
      roomStatus: room.roomStatus,
      roomId: room.roomId,
      chatRoomId: room.chatRoomId,
      roomType: room.roomType,
      roomBizType: room.roomBizType,
      specialOperate: room.specialOperate,
      closed: room.closed,
      creatorId: room.creatorId,
      firstUserId: room.firstUserId,
    },
    nowPlaying: {
      songId: current ? current.songId : '',
      songBizId: current ? current.songBizId : '',
      title: play.songMeta?.title || queueMatch?.title || '',
      artists: play.songMeta?.artists?.length
        ? play.songMeta.artists
        : queueMatch?.artists || [],
      coverUrl: play.songMeta?.coverUrl || queueMatch?.coverUrl || '',
      playedTime,
      playedTimeSampled: play.playedTime,
      songDuration: play.songDuration,
      ratio:
        play.songDuration > 0
          ? Math.min(1, Math.max(0, playedTime / play.songDuration))
          : 0,
      zanCnt: play.zanCnt,
      waitSongCount: play.waitSongCount,
      version: play.version,
    },
    queue,
    queueComplete: room.queue.complete,
    queueCursor: room.queue.cursor,
    queueMore: room.queue.more,
    queuePreview: play.nextSongs,
    played: room.played.items,
    playedComplete: room.played.complete,
    members: room.members.list,
    membersComplete: room.members.complete,
    onlineCount: room.members.onlineCount,
    totalCount: room.members.total,
    chat: room.chat.messages,
    chatComplete: room.chat.complete,
    chatCursor: room.chat.cursor,
    chatMore: room.chat.more,
    pinnedMessage: room.pinnedMessage,
    tags: room.tags,
    permissions: room.permissions,
    cooldown: room.cooldown,
    texts: room.texts,
    match: room.match,
    lastNotice: room.lastNotice,
    lastSongOp: room.lastSongOp,
  }
}
