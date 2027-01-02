/**
 * 接口封装：只认本仓库的路由，不自己拼上游 path。
 *
 * 约定：
 * - 全部 GET + query，和仓库其它 demo 一致；
 * - 每个请求都带 `timestamp`，绕开 server.js 里 2 分钟的响应缓存；
 * - cookie 可以不传——服务端会用 NETEASE_COOKIE 兜底；页面上也可以手填。
 */

export const state = {
  cookie: '',
  /**
   * 可选的自定义 transport（离线活房间模拟器用）：
   * `async (routeWithoutSlash, params, timing) => responseBody`。
   * 设置后 `get()` 直接走它，页面其余 `api.*` 调用与模型层完全不用改。
   */
  transport: null,
}

/**
 * 大整数安全的 JSON 解析。
 *
 * 网易云有些 ID（emojiId / picId / 各类 bizId）超过 Number.MAX_SAFE_INTEGER，
 * 原生 JSON.parse 会把它们舍入成另一个值。这里只把 15 位以上的整数改写成
 * 字符串，其余结构保持原样（与服务端 util/parseBigIntJson.js 同一思路）。
 */
const BIG_INT_RE = /([:\[,]\s*)(-?\d{15,})(?=\s*[,\]}])/g

const parseJsonSafe = (text) =>
  JSON.parse(text.replace(BIG_INT_RE, '$1"$2"'))

/**
 * 上游的业务错误码要当成失败处理。
 *
 * 注意：浏览器的 `fetch` 在 HTTP 301/400 这类状态码上**不会抛异常**，
 * 只是把响应体交回来（我们的服务端会把上游的 code 原样透出），
 * 所以不显式判断的话，「需要登录」会被误当成「数据为空」。
 */
const ensureOk = (body) => {
  if (body && typeof body.code === 'number' && body.code !== 200) {
    const error = new Error(body.msg || body.message || `code=${body.code}`)
    error.body = body
    throw error
  }
  return body
}

/** 需要登录的接口统一带上 cookie。 */
function auth(params) {
  if (!state.cookie) return params
  return { ...params, cookie: state.cookie }
}

/**
 * @param {string} path
 * @param {object} params
 * @param {{sentAt?: number, recvAt?: number}} [timing] 传入后会被填上服务端往返时刻
 */
export async function get(path, params = {}, timing) {
  if (typeof state.transport === 'function') {
    const body = await state.transport(
      String(path).replace(/^\/+/, ''),
      params,
      timing,
    )
    return ensureOk(body)
  }
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(auth(params))) {
    if (value === undefined || value === null || value === '') continue
    query.set(key, String(value))
  }
  query.set('timestamp', String(Date.now()))
  const url = `${path}?${query.toString()}`
  const response = await fetch(url, { credentials: 'include' })
  const text = await response.text()
  if (timing) {
    // 服务端把上游往返时刻放在响应头里，比浏览器自己量 fetch 更准
    const sent = Number(response.headers.get('x-lt-sent-at'))
    const recv = Number(response.headers.get('x-lt-recv-at'))
    if (sent && recv) {
      timing.sentAt = sent
      timing.recvAt = recv
    }
  }
  let body
  try {
    body = parseJsonSafe(text)
  } catch {
    body = { code: response.status, msg: text.slice(0, 200) }
  }
  // 业务错误码当成失败抛出去（否则「需要登录」会被误当成空数据）
  return ensureOk(body)
}

/** 特殊房（specialOperate=true）要走 /multi/special/*，其余走 /multi/match/*。 */
const roomPath = (specialOperate) =>
  specialOperate ? '/listentogether/multi/special' : '/listentogether/multi/match'

// ── 房间状态 ────────────────────────────────────────────────
export const statusGet = (timing) =>
  get('/listentogether/multi/match/status/get', {}, timing)

/**
 * 查账号信息——用来判断登录态。
 *
 * 注意：**未登录时这个接口也返回 code=200**，只是 `account.id` /
 * `profile.userId` 为空；游客（有 MUSIC_A、无 MUSIC_U）会带
 * `account.anonymousUser = true`。实测本仓库 `/user/account` 的 `account` /
 * `profile` 在**顶层**（没有 `data` 包裹），这里两种形状都兼容。
 * 判据是「有没有 id」，不是 code。
 */
export const userAccount = () => get('/user/account')

/** 严格模式：业务 code 非 200 一律当失败（浏览器 fetch 不会因 4xx 抛异常）。 */
export const getStrict = (path, params) => get(path, params).then(ensureOk)

/**
 * IM 服务长连接/轮询配置（`/im/service/link/info`）：
 * 2027-01 起返回 `openPolling:false` + `linkAddress: ['wss://msg.music.163.com/notify?token=…']`。
 */
export const linkInfo = () =>
  get('/im/service/link/info', {
    imScene: JSON.stringify(['listen_together']),
  })

export const heartbeat = (roomId, timing) =>
  get('/listentogether/multi/match/heartbeat', { roomId }, timing)

export const waitSongList = (roomId, page, timing) =>
  get('/listentogether/multi/match/wait/song/list', {
    roomId,
    // 上游的 page 是 JSON 字符串，传对象要自己序列化
    page: typeof page === 'object' && page ? JSON.stringify(page) : page,
  }, timing)

export const roomUserList = (roomId, timing) =>
  get('/listentogether/multi/match/room/user/list', { roomId }, timing)

export const landingInfo = (roomId, inviterUid = '0') =>
  get('/listentogether/multi/landing/info', { roomId, inviterUid })

export const roomUserInfo = (roomId, userId) =>
  get('/listentogether/multi/match/room/user/info', { roomId, userId })

export const msgHistory = (roomId, options = {}, timing) =>
  get(
    `${roomPath(options.specialOperate)}/msg/history`,
    { roomId, ...options },
    timing,
  )

// 已播列表只有 match 路由（fork 没有 special/played/song/list 模块）
export const playedSongList = (roomId, options = {}) =>
  get('/listentogether/multi/match/played/song/list', {
    roomId,
    ...options,
  })

export const songDetail = (ids) => get('/song/detail', { ids })

/** 歌词（LRC）：返回顶层 `lrc.lyric` / `tlyric.lyric`（部分老歌曲走 `/lyric`）。 */
export const lyricNew = (id) => get('/lyric/new', { id })

// ── 选歌面板配套（全在 fork 根路径路由下）────────────────────
/** 搜索歌曲：用 `/cloudsearch`（旧 `/search` 的 album 只有 picId 没有 picUrl）。 */
export const cloudSearch = (keywords, offset = 0, limit = 20) =>
  get('/cloudsearch', { keywords, type: 1, limit, offset })

/** 用户歌单：返回顶层 `playlist` 数组 + `more`。 */
export const userPlaylist = (uid, limit = 30, offset = 0) =>
  get('/user/playlist', { uid, limit, offset })

/** 歌单曲目分页：参数名是 `id`，返回顶层 `songs`（v3 `ar/al` 形状）。 */
export const playlistTracks = (id, limit = 30, offset = 0) =>
  get('/playlist/track/all', { id, limit, offset })

/** 一起听选歌推荐：`data` 是裸数组 `{ songData, rcmdTag, alg, score }`。 */
export const playlistSongRcmd = (playlistId, roomId) =>
  get('/listentogether/multi/playlist/song/rcmd', { playlistId, roomId })

// ── 红心喜欢（账号级 `/song/like`，注意 `/like` 是电台喜欢！）──
export const songLike = (id, like = true) => get('/song/like', { id, like })
export const likedList = (uid) => get('/likelist', { uid })

/**
 * 取音频直链。
 *
 * @param {string|number} id 歌曲 id
 * @param {string} [level] 音质：standard / exhigh / lossless / hires / vivid / jymaster
 */
export const songUrl = (id, level = 'standard') =>
  get('/song/url/v1', { id, level })

export const chatroomToken = (roomId) =>
  get('/listentogether/multi/chatroom/token', { roomId })

export const songPrivilegeCheck = (ids) =>
  get('/listentogether/multi/song/privilege/check', { ids })

// ── 匹配 ────────────────────────────────────────────────────
export const matchPoll = (options = {}) =>
  get('/listentogether/multi/match/poll', options)

export const matchEnter = (songId) =>
  get('/listentogether/multi/match', { songId })

export const matchAck = (roomId, inviterUid, agree = true) =>
  get('/listentogether/multi/match/ack', { roomId, inviterUid, agree })

export const matchCancel = () => get('/listentogether/multi/match/cancel')

export const matchExit = (roomId, exitType) =>
  get('/listentogether/multi/match/exit', { roomId, exitType })

// ── 房间操作 ────────────────────────────────────────────────
export const songOperate = (roomId, operate, song) =>
  get(`${roomPath(song && song.specialOperate)}/song/operate`, {
    roomId,
    operate,
    ...song,
  })

export const chatSend = (payload) =>
  get('/listentogether/multi/chat/send', payload)

// ── 表情（社交表情 / 评论表情）──────────────────────────────
// 多人房（MULTI_MATCH_SONG）聊天面板的贴纸来自 social/emoji/*，不是
// /listentogether/emoticon/get（那是双人房 FRIEND / MATCH_SONG 的场景表情）。

/** 表情分组：resourceType 3=一起听房间，2=私信。 */
export const socialEmojiGroups = (resourceType = 3) =>
  get('/social/emoji/groups', { resourceType })

/** 分组内表情（游标分页）：`cursor` 取上一页 `page.cursor`，`size` 上限 50。 */
export const socialEmojiGroupPage = (emojiGroupId, cursor = '', size = 50) =>
  get('/social/emoji/groups/detail/page', { emojiGroupId, cursor, size })

/** 全部评论大表情（`data.emojis`）：接口只给 picId，行内 `[名]` 映射用。 */
export const socialEmojiHomeAll = () => get('/social/emoji/bff/home/all')

/** 评论表情分组（`data.expressions[]`，每组带 picIds）。 */
export const commentExpressionList = (updateTime = 0) =>
  get('/comment/expression/list', { updateTime })

export const roomCreate = (payload) =>
  get('/listentogether/multi/room/create', payload)

/**
 * 旁观一个房间：房况 / 成员 / 队列 / 聊天历史，**全部不需要加入房间**。
 * （唯一成员限定的是 status/get，它只认自己的房。）
 *
 * @param {string} roomId
 */
export async function observeRoom(roomId) {
  const jobs = {
    landing: () => landingInfo(roomId),
    members: () => roomUserList(roomId),
    queue: () => waitSongList(roomId, { size: 50 }),
    chat: () => msgHistory(roomId, { direction: 0, size: 50 }),
  }
  const entries = await Promise.all(
    Object.entries(jobs).map(async ([name, run]) => {
      try {
        return [name, { ok: true, body: await run() }]
      } catch (error) {
        const body = (error && error.body) || {}
        return [
          name,
          {
            ok: false,
            code: body.code,
            msg: body.msg || body.message || (error && error.message) || '失败',
          },
        ]
      }
    }),
  )
  return Object.fromEntries(entries)
}
