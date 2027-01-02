/**
 * demo 入口。
 *
 * 三种用法：
 *   1. 离线样例（默认）：加载归档里的脱敏样例，不需要账号就能看完整界面；
 *   2. 我的房间：登录后进房 / 匹配，正常客户端流程；
 *   3. 旁观：只填一个 roomId 就能实时看别人的房间，**全程不加入房间**。
 *
 * 数据都进同一个房间对象模型（room-model.mjs），界面只读模型。
 */
import { createStore } from './room-store.mjs'
import * as api from './api.mjs'
import { createImConnection } from './im.mjs'
import { createPlayer } from './player.mjs'
import { resolveChatText } from './room-model.mjs'
import {
  buildEmojiMap,
  emojiImageUrl,
  formatEmojiText,
  normalizeEmoji,
  toSendEmoji,
} from './emoji.mjs'
import { DOUDUO_EMOJI_IDS, EMOJI_EMOJI_IDS } from './emoji-text.mjs'
import { createDemoRoom, LISTEN_STICKERS } from './offline-sim.mjs'
import { morph } from './morph.mjs'
import { parseLrc, activeLine } from './lyrics.mjs'
import { resolveSongOpTarget, SONG_OPERATE } from './song-op.mjs'
import {
  normalizeAddSong,
  normalizeRcmdList,
  mergeRcmdWithTracks,
} from './picker-songs.mjs'
import { normalizeMemberInfo } from './member-card.mjs'
import { imgUrl } from './media.mjs'
import { createMatchSocket } from './match-ws.mjs'

const store = createStore()

const state = {
  mode: 'sample', // sample | member | observer
  roomId: '',
  chatRoomId: '',
  intervalMs: 15000,
  timer: null,
  lastSync: {},
  candidates: [],
  observerErrors: [],
  loginRequired: false,
  auth: { loggedIn: false, anonymous: false, uid: '' },
  metaSongId: '', // 已经补过歌名的 songId
  offlineSim: false, // 离线活房间模拟器模式（免登录、不碰真实账号）
  matchActive: false,
  matchChannel: '', // musicLink-ws | poll
  matchWsStatus: '',
  matchError: '',
  matchDeadline: 0,
  playedSort: 1, // 已播排序：1=热度 2=时间
  lyrics: { songId: '', lines: [], index: -1, renderedSongId: '', status: '' },
  memberCard: { open: false, loading: false, error: '', info: null },
  picker: {
    open: false,
    tab: 'search', // search | rcmd | playlists
    keyword: '',
    songs: [],
    playlists: [],
    playlistsLoaded: false,
    rcmdPlaylistId: '',
    rcmdPlaylistName: '',
    tracks: [],
    rcmdSongs: [],
    offset: 0,
    hasMore: false,
    loading: false,
    error: '',
    status: '',
    privileges: null,
    token: 0,
  },
  // 邀请链接：?invite=<roomId>&inviterUid=<uid>
  invite: { roomId: '', inviterUid: '' },
  // 写操作分层：默认只读。开启后才对「自己的房间」做写操作；
  // 旁观模式一律禁止写（不该改动别人的房间）。
  writeEnabled: localStorage.getItem('lt_write') === '1',
  // 表情：文字表情（APK 静态表）+ 贴纸分组（social/emoji/groups?resourceType=3）
  emoji: {
    open: false,
    map: new Map(), // 名称 → 表情对象（`[名]` 行内渲染用）
    texts: [], // 文字表情（小黄脸 + 多多西西）
    groups: [],
    groupsLoaded: false,
    groupsRequest: false,
    groupsError: '',
    activeTab: 'text', // 'text' | 'group:<emojiGroupId>'
    items: [],
    cursor: '',
    more: false,
    loading: false,
    error: '',
    count: null,
    token: 0,
    dictionaryLoaded: false,
    dictionaryError: '',
  },
}

const ADDRESS_SOURCE_LABELS = {
  explicit: '上游返回的 chatwl*',
  cache: 'LBS 缓存',
  lbs: 'LBS 动态解析',
  backoff: '兜底（60s 内不重试）',
  fallback: '兜底地址',
}
const describeAddressSource = (source) =>
  ADDRESS_SOURCE_LABELS[source] || source || ''

const im = createImConnection({
  onMessage: (message) => {
    store.apply('im', message, { now: Date.now(), source: 'nim' })
  },
  onStatus: (status, detail) => {
    const el = document.getElementById('im-status')
    if (!el) return
    // detail 可能是对象（错误码/原因），别直接拼成 [object Object]
    let extra = ''
    if (status === 'connected' && detail && detail.addressSource) {
      extra = describeAddressSource(detail.addressSource)
    } else if (detail && typeof detail === 'object') {
      extra = detail.code || detail.reason || detail.message || ''
    } else if (detail) {
      extra = String(detail)
    }
    el.textContent = `IM ${status}${extra ? ' · ' + extra : ''}`
  },
})

const $ = (id) => document.getElementById(id)
const record = []

// 本地播放器：本地列表播放 + 服务端进度硬 seek 对齐（算法见 sync.mjs）
// virtual=true 给离线活房间模拟器用（虚拟时钟，不依赖音频解码/出声）。
function makePlayer(virtual = false) {
  return createPlayer({
    api,
    onLog: (message, kind) => log(message, kind),
    onState: () => {
      renderPlayer()
      renderLocalProgress()
    },
    virtual,
  })
}
let player = makePlayer(false)
let offlineSim = null
let seekDragging = false

const STICKER_PLACEHOLDER_RE =
  /[（(]?(?:请)?升级\s*App\s*到最新版本即可查看该消息[）)]?|[（(]?(?:请)?升级\s*APP\s*到最新版本即可查看该消息[）)]?/gi

const stripStickerPlaceholder = (text) =>
  String(text || '').replace(STICKER_PLACEHOLDER_RE, '').trim()

function log(line, kind = 'info') {
  const box = $('log')
  if (!box) return
  const item = document.createElement('div')
  item.className = `log-line ${kind}`
  item.textContent = `${new Date().toLocaleTimeString()} ${line}`
  box.prepend(item)
  while (box.children.length > 200) box.lastChild.remove()
}

function capture(kind, req, resp) {
  record.push({ ts: Date.now(), kind, req: { ...req, cookie: undefined }, resp })
}

// ── 代际令牌（epoch）─────────────────────────────────────────
// 换房 / 进房 / 退房时自增；在途请求回来后发现代际变了就丢弃结果，
// 否则「上一个房间的队列/成员/聊天」会被写进新房间（串房）。
let epoch = 0

const bumpEpoch = () => {
  epoch += 1
  return epoch
}

/** 在途请求守卫：房间换了就丢弃结果。 */
async function withEpoch(fn) {
  const current = epoch
  const result = await fn()
  return current === epoch ? result : null
}

// ── 登录态 ──────────────────────────────────────────────────

/**
 * 检测登录态。
 *
 * 判据：`/user/account` 的 `data.account.id`（或 `data.profile.userId`）是否为空。
 * - 有 id          → 登录用户
 * - `anonymousUser` → 游客（只有 MUSIC_A，没有 MUSIC_U）
 * - 都没有 / 301   → 未登录：只有 `landing/info` 能用，其余接口会 301
 */
async function detectAuth() {
  try {
    const body = await api.userAccount()
    // `/user/account` 实测 `account` / `profile` 在顶层，也兼容 data 包裹
    const account = body?.account || body?.data?.account || {}
    const profile = body?.profile || body?.data?.profile || {}
    const uid = account.id || profile.userId || ''
    state.auth = {
      loggedIn: Boolean(uid),
      anonymous: Boolean(account.anonymousUser),
      uid: uid ? String(uid) : '',
    }
  } catch (error) {
    state.auth = { loggedIn: false, anonymous: false, uid: '' }
  }
  render()
}

/**
 * 恢复会话：如果账号**已经在某个房间里**（上次没退干净、或从 App 进来的），
 * 直接把那个房间显示出来，并按成员模式启动心跳。
 */
async function restoreSession() {
  leaveSimMode()
  if (!state.auth.loggedIn) return false
  try {
    const body = await api.statusGet()
    const info = body?.data?.multiLtRoomSnapshot?.multiRoomInfoDTO
    if (!info?.roomId) {
      log('你当前不在任何房间里')
      return false
    }
    bumpEpoch()
    state.mode = 'member'
    state.roomId = info.roomId
    state.chatRoomId = info.chatRoomId || ''
    store.apply('status', body, { now: Date.now(), source: 'status/get' })
    log(`你已在房间 ${info.roomId}（房主 ${info.creatorId || '-'}）`)
    startTimer()
    render()
    // 房间里有聊天室号 → 直接连上 IM（不用等用户点按钮）
    if (state.chatRoomId) connectIm().catch(() => {})
    // 成员全量来自 room/user/list、聊天历史来自 msg/history：进房各拉一次
    await Promise.all([
      syncMembers().catch(() => {}),
      syncChat().catch(() => {}),
    ])
    return true
  } catch (error) {
    log('恢复会话失败：' + error.message, 'err')
    return false
  }
}

// ── 数据同步 ────────────────────────────────────────────────

async function syncStatus() {
  const timing = {}
  const localSend = Date.now()
  const body = await withEpoch(() => api.statusGet(timing))
  if (!body) return
  // 服务端给了上游往返时刻就用它（更准），否则退回浏览器自己量的
  const tSend = timing.sentAt || localSend
  const tRecv = timing.recvAt || Date.now()
  capture('status', {}, body)
  const info = body?.data?.multiLtRoomSnapshot?.multiRoomInfoDTO || {}
  if (info.chatRoomId) state.chatRoomId = String(info.chatRoomId)
  // 没有快照说明现在不在房间里，别把模式改成「我的房间」
  if (info.roomId) state.mode = 'member'
  store.apply('status', body, {
    now: tRecv,
    tSend,
    tRecv,
    source: 'status/get',
  })
  state.lastSync.status = Date.now()
}

async function syncHeartbeat() {
  // 只有真的在这个房间里才发心跳；旁观别人的房间时绝不能发
  if (state.mode !== 'member') return
  const roomId = store.room.roomId
  if (!roomId) return
  const timing = {}
  const localSend = Date.now()
  const body = await withEpoch(() => api.heartbeat(roomId, timing))
  if (!body) return
  const tSend = timing.sentAt || localSend
  const tRecv = timing.recvAt || Date.now()
  capture('heartbeat', { roomId }, body)
  store.apply('heartbeat', body, {
    now: tRecv,
    tSend,
    tRecv,
    source: 'heartbeat',
  })
  state.lastSync.heartbeat = Date.now()
}

async function syncQueue(opts = {}) {
  const roomId = store.room.roomId
  if (!roomId) return
  const append = Boolean(opts.append)
  const pageParams = { size: 50 }
  if (append && store.room.queue.cursor) pageParams.cursor = store.room.queue.cursor
  const body = await withEpoch(() => api.waitSongList(roomId, pageParams))
  if (!body) return
  capture('queue', { roomId, append }, body)
  store.apply('queue', body, {
    now: Date.now(),
    source: 'wait/song/list',
    append,
  })
  state.lastSync.queue = Date.now()
}

async function syncPlayed() {
  const roomId = store.room.roomId
  if (!roomId) return
  const body = await withEpoch(() =>
    api.playedSongList(roomId, { sort: state.playedSort || 1, size: 50 }),
  )
  if (!body) return
  capture('played', { roomId, sort: state.playedSort }, body)
  store.apply('played', body, { now: Date.now(), source: 'played/song/list' })
  state.lastSync.played = Date.now()
}

async function syncMembers() {
  const roomId = store.room.roomId
  if (!roomId) return
  const body = await withEpoch(() => api.roomUserList(roomId))
  if (!body) return
  capture('members', { roomId }, body)
  store.apply('members', body, { now: Date.now(), source: 'room/user/list' })
  state.lastSync.members = Date.now()
}

async function syncChat(opts = {}) {
  const roomId = store.room.roomId
  if (!roomId) return
  const older = Boolean(opts.older)
  const options = { direction: 0, size: 50 }
  // 特殊房走 /multi/special/msg/history
  if (store.room.specialOperate) options.specialOperate = true
  if (older && store.room.chat.cursor) options.cursor = store.room.chat.cursor
  const chatListEl = $('chat-list')
  const prevHeight = older && chatListEl ? chatListEl.scrollHeight : 0
  const prevTop = older && chatListEl ? chatListEl.scrollTop : 0
  const body = await withEpoch(() => api.msgHistory(roomId, options))
  if (!body) return
  capture('chat', { roomId, older }, body)
  store.apply('chat', body, {
    now: Date.now(),
    source: 'match/msg/history',
    prepend: older,
  })
  state.lastSync.chat = Date.now()
  if (older && chatListEl) {
    // 「更早」 prepend 后保持阅读位置不跳动
    renderRoom()
    chatListEl.scrollTop = prevTop + (chatListEl.scrollHeight - prevHeight)
  }
}

/**
 * 旁观一个房间：四个接口都不需要加入房间，但**都需要登录态**。
 *
 * 未登录时只有 `landing/info` 能拿到（房主 + 在场的人 + 在播的歌），其余返回 301。
 * 所以这里按「能拿多少拿多少」处理：成功项 apply 进模型，失败项记下来显示。
 */
async function observe(roomId, chatRoomId) {
  leaveSimMode()
  const data = await api.observeRoom(roomId)
  state.observerErrors = []

  bumpEpoch()
  store.reset()
  state.mode = 'observer'
  state.roomId = roomId
  state.chatRoomId = chatRoomId || ''

  const applyIfOk = (name, kind, ctx) => {
    const item = data[name]
    if (!item) return
    if (!item.ok) {
      state.observerErrors.push(`${name}: code=${item.code} ${item.msg}`)
      return
    }
    capture(name, { roomId }, item.body)
    store.apply(kind, item.body, { now: Date.now(), ...ctx })
  }

  state.loginRequired = false
  applyIfOk('landing', 'landing', { source: 'landing/info', roomId })
  applyIfOk('members', 'members', { source: 'room/user/list' })
  applyIfOk('queue', 'queue', { source: 'wait/song/list' })
  applyIfOk('chat', 'chat', { source: 'match/msg/history' })

  state.lastSync = {
    queue: state.observerErrors.some((e) => e.startsWith('queue')) ? 0 : Date.now(),
    members: state.observerErrors.some((e) => e.startsWith('members'))
      ? 0
      : Date.now(),
    chat: state.observerErrors.some((e) => e.startsWith('chat')) ? 0 : Date.now(),
  }
  if (state.observerErrors.length) {
    log('部分接口取不到：' + state.observerErrors.join('；'), 'err')
  }
  const landing = data.landing && data.landing.ok ? data.landing.body : null
  if (landing) {
    const others = landing.data?.others || []
    log(
      `落地页：status=${landing.data?.roomStatus || '-'} · 在场 ${others.length} 人 · ` +
        `在播 ${landing.data?.songData?.name || '(未知)'}`,
    )
  }
}

/** 离线样例：归档里的脱敏响应 + IM 帧。 */
// ── 离线活房间模拟器 ────────────────────────────────────────
// 把模拟器的 `request(route, params)` 挂到 `api.state.transport` 上，
// 页面其余 api.* 调用、room-model、store、player、同步算法全部走真实代码路径。

function resetPlayer(virtual = false) {
  player.destroy()
  player = makePlayer(virtual)
  const volume = $('volume')
  if (volume) player.setVolume(Number(volume.value) / 100)
}

function leaveSimMode() {
  stopMatchListeners()
  state.matchActive = false
  if (!state.offlineSim && !api.state.transport && !offlineSim) return
  if (offlineSim) {
    offlineSim.stop()
    offlineSim = null
  }
  api.state.transport = null
  state.offlineSim = false
  stopTimer()
  resetPlayer(false)
}

/** 进入离线活房间：不需要账号、不需要联网（贴纸静态图除外）。 */
async function enterSimRoom() {
  leaveSimMode()
  stopTimer()
  im.dispose('offline-sim')
  bumpEpoch()
  store.reset()
  resetPlayer(true)

  offlineSim = createDemoRoom({
    onFrame: (frame) => {
      store.apply('im', frame, { now: Date.now(), source: 'sim-im' })
    },
  })
  api.state.transport = async (route, params, timing) => {
    const r = await offlineSim.request(route, params)
    if (timing) {
      timing.sentAt = r.tSend
      timing.recvAt = r.tRecv
    }
    return r.body
  }
  state.offlineSim = true
  state.mode = 'member'
  state.roomId = String(offlineSim.state.roomId || '')
  state.chatRoomId = String(offlineSim.state.chatRoomId || '')
  state.metaSongId = ''
  state.lyrics = { songId: '', lines: [], index: -1, renderedSongId: '', status: '' }
  offlineSim.start()

  // 初始化表情面板缓存（离线模式下会从模拟器拿到模拟贴纸组）
  state.emoji.groupsLoaded = false
  state.emoji.groups = []
  initEmoji()
  ensureStickerGroups()
  loadEmojiDictionary().catch(() => {})

  const badge = $('im-status')
  if (badge) badge.textContent = 'IM 模拟帧'
  log('已进入离线活房间（模拟进度/自动切歌/IM 帧；不碰真实账号，可直接操作）')
  await syncStatus()
  state.roomId = store.room.roomId
  state.chatRoomId = store.room.chatRoomId || state.chatRoomId
  await Promise.all([
    syncQueue().catch(() => {}),
    syncMembers().catch(() => {}),
    syncChat().catch(() => {}),
  ])
  startTimer()
  refreshWriteButtons()
  render()
}

async function loadSample() {
  leaveSimMode()
  stopTimer()
  const [snapshot, frames, chat] = await Promise.all([
    fetch('./samples/listen-together-status-snapshot.json').then((r) => r.json()),
    fetch('./samples/listen-together-im-frames.json').then((r) => r.json()),
    fetch('./samples/listen-together-chat-sample.json')
      .then((r) => r.json())
      .catch(() => null),
  ])
  store.reset()
  state.mode = 'sample'
  state.roomId = ''
  state.chatRoomId = ''
  store.apply('status', snapshot, {
    now: Date.now(),
    source: 'sample',
    mode: 'sample',
  })
  for (const frame of frames.frames || []) {
    store.apply('im', frame.msg || frame, { now: Date.now(), source: 'sample' })
  }
  if (chat) {
    store.apply('chat', chat, { now: Date.now(), source: 'sample' })
  }
  log('已加载离线样例（脱敏，无需登录）')
}

async function connectIm() {
  if (state.offlineSim) {
    log('离线活房间使用模拟 IM 帧，无需连接云信')
    return
  }
  const chatRoomId = state.chatRoomId || store.room.chatRoomId
  if (!chatRoomId) {
    log('没有 chatRoomId：旁观时需要手动填，或先进一次房间', 'err')
    return
  }
  const body = await api.chatroomToken(chatRoomId)
  capture('chatroomToken', { roomId: chatRoomId }, body)
  const data = body?.data || {}
  if (!data.accId || !data.token) {
    log('拿不到 IM 凭据：' + JSON.stringify(body).slice(0, 160), 'err')
    return
  }
  await im.connect({
    accId: data.accId,
    token: data.token,
    chatRoomId,
    nickname: 'demo',
    avatar: '',
    // token 返回的 addr 实测是 NIM link 服务器（link*.yunxinfw.com），不是聊天室入口；
    // 交给 im.mjs 统一过滤：只有 chatwl* 会被直接用，否则从 NIM LBS 动态解析。
    addresses: data.addr || [],
  })
  const source = describeAddressSource(im.addressSource)
  log(
    `IM 已连接：${chatRoomId}（${im.addresses[0] || '-'}${
      source ? '，来源：' + source : ''
    }）`,
  )
  if (im.addressSource === 'fallback' || im.addressSource === 'backoff') {
    log('LBS 未解析到 chatwl* 聊天室地址，已使用兜底 chatwl01/02', 'err')
  }
}

/** 进匹配池并收候选房号（不 ack 就是旁观）。 */
// ── 匹配监听（优先浏览器直连 musicLink WS，回退服务端桥接的 /match/poll） ──
let matchSocket = null
let matchStopTimer = null
let matchPollTimer = null

function stopMatchListeners() {
  if (matchSocket) {
    matchSocket.close()
    matchSocket = null
  }
  if (matchStopTimer) {
    clearTimeout(matchStopTimer)
    matchStopTimer = null
  }
  if (matchPollTimer) {
    clearTimeout(matchPollTimer)
    matchPollTimer = null
  }
}

async function finishMatchListen(reason) {
  if (!state.matchActive) return
  state.matchActive = false
  stopMatchListeners()
  await api.matchCancel().catch(() => {})
  log(`匹配监听结束（${reason}）：共收到 ${state.candidates.length} 个候选房，已退出匹配池（候选仍可点「旁观 / 加入」）`)
  render()
}

/** 处理一个匹配事件（来自 musicLink WS 或服务端 /match/poll）。 */
function handleMatchEvent(event, seen) {
  if (!state.matchActive || !event) return
  if (event.type === 'failed') {
    state.matchError = '匹配未成功（' + (event.failedType || 'MATCH_FAILED') + '），可换歌重试'
    log(state.matchError, 'err')
    render()
    return
  }
  if (!event.roomId || seen.has(event.roomId)) return
  seen.add(event.roomId)
  // 只放进候选列表，不 apply('match') 覆盖当前模型 roomId（还没 ack 进这个房！）
  state.candidates.push(event)
  log(`候选房 ${event.roomId}（chatRoomId ${event.chatRoomId || '-'}）`)
  render()
}

function startMatchPollLoop(songId, deadline, seen, epochAtStart) {
  state.matchChannel = 'poll'
  render()
  const tick = async () => {
    if (!state.matchActive || epochAtStart !== epoch || Date.now() >= deadline) {
      finishMatchListen('到达监听时长')
      return
    }
    try {
      const body = await api.matchPoll({
        wait: Math.min(15, Math.max(1, Math.ceil((deadline - Date.now()) / 1000))),
        ack: false,
      })
      if (!state.matchActive || epochAtStart !== epoch) return
      capture('matchPoll', { songId }, body)
      for (const event of body?.data?.events || []) {
        handleMatchEvent(event, seen)
      }
      if (!body?.data?.events?.length && body?.data?.closePolling && body?.data?.channel !== 'musicLink') {
        state.matchError =
          'HTTP 轮询已被上游关闭（closePolling=true），musicLink 桥接也暂未取得事件（可用浏览器长连接重试）'
      }
    } catch (error) {
      log('匹配轮询异常：' + error.message, 'err')
    }
    if (!state.matchActive) return
    matchPollTimer = setTimeout(tick, 1500)
  }
  tick()
}

async function runMatch(seconds = 60) {
  if (state.offlineSim) {
    log('离线模拟房间不进真实匹配池（点「离线样例（静态）」退出模拟）', 'err')
    return
  }
  const songId = $('song-id').value.trim()
  if (!songId) {
    log('需要匹配用歌曲 id（注意：部分歌虽能加歌但不能进匹配池，会返回 493）', 'err')
    return
  }
  stopMatchListeners()
  bumpEpoch()
  const epochAtStart = epoch
  state.candidates = []
  state.matchError = ''
  state.matchActive = false
  state.matchWsStatus = ''
  render()

  // 1. 进匹配池：区分 493 / ALREADY_IN_MATCH / ALREADY_IN_ROOM / 普通 success=false
  let enterData = {}
  try {
    const res = await api.matchEnter(songId)
    enterData = res?.data || {}
  } catch (error) {
    const body = error?.body || {}
    const msg = body.message || body.msg || error.message || '未知错误'
    state.matchError =
      body.code === 493 || String(msg).includes('无法多人一起听')
        ? `该歌曲无法进入匹配池（code=493：${msg}）。这是歌曲级限制，与「加歌 canRcmd 权限」不同。`
        : `进匹配池失败（code=${body.code || '-'}）：${msg}`
    log(state.matchError, 'err')
    render()
    return
  }
  if (epochAtStart !== epoch) return

  if (enterData.success === false) {
    const failedType = String(enterData.failedType || '')
    if (failedType === 'MULTI_MATCH_ALREADY_IN_MATCH') {
      log('账号已在匹配池中（MULTI_MATCH_ALREADY_IN_MATCH），继续监听候选事件')
    } else if (failedType === 'MULTI_MATCH_ALREADY_IN_ROOM') {
      state.matchError = `账号当前已在房间 ${enterData.existedRoomId || ''} 中，先退出当前房间再进匹配池`
      log(state.matchError, 'err')
      await api.matchCancel().catch(() => {})
      render()
      return
    } else {
      state.matchError = `进匹配池返回 success=false：${enterData.failedMsg || enterData.failedType || '未知原因'}`
      log(state.matchError, 'err')
      await api.matchCancel().catch(() => {})
      render()
      return
    }
  }

  const maxWaitMs = Number(enterData.maxWaitTimeMills) || 30000
  log(
    `已进匹配池（歌曲 ${songId}，官方匹配窗口 ${Math.round(maxWaitMs / 1000)}s）：开始监听候选事件`,
  )
  state.matchActive = true
  const deadline = Date.now() + Math.max(seconds, 5) * 1000
  const seen = new Set()

  matchStopTimer = setTimeout(() => {
    finishMatchListen('到达设定时长').catch(() => {})
  }, Math.max(seconds, 5) * 1000)

  // 2. 查 link/info 决定用浏览器直连 WS 还是服务端轮询（服务端内部也会桥接 WS）
  let linkInfoData = {}
  try {
    const li = await api.linkInfo()
    linkInfoData = li?.data || {}
  } catch {
    linkInfoData = {}
  }
  if (!state.matchActive || epochAtStart !== epoch) return

  const urls = Array.isArray(linkInfoData.linkAddress)
    ? linkInfoData.linkAddress
    : linkInfoData.linkAddress
      ? [linkInfoData.linkAddress]
      : []

  if (
    linkInfoData.openPolling === false &&
    urls.length &&
    typeof WebSocket === 'function'
  ) {
    state.matchChannel = 'musicLink-ws'
    let opened = false
    // 8s 内 WS 没建连成功就回退轮询兜底
    const fallbackTimer = setTimeout(() => {
      if (!state.matchActive || opened) return
      log('musicLink WS 8s 未建连成功，回退服务端 /match/poll（内部也会桥接 WS）')
      if (matchSocket) {
        matchSocket.close()
        matchSocket = null
      }
      startMatchPollLoop(songId, deadline, seen, epochAtStart)
    }, 8000)
    matchSocket = createMatchSocket({
      getUrl: async () => {
        try {
          const b = await api.linkInfo()
          return b?.data?.linkAddress?.[0] || urls[0]
        } catch {
          return urls[0]
        }
      },
      onStatus: (status, detail) => {
        if (!state.matchActive) return
        state.matchWsStatus = status
        if (status === 'open') {
          opened = true
          clearTimeout(fallbackTimer)
          log('musicLink 长连接已建立（浏览器直连 wss://msg.music.163.com）')
        } else if (status === 'closed' && opened) {
          clearTimeout(fallbackTimer)
          log('musicLink 连接已关闭：' + (detail || ''), 'err')
          finishMatchListen('长连接断开').catch(() => {})
          return
        }
        render()
      },
      onEvent: (ev) => {
        if (!state.matchActive || epochAtStart !== epoch) return
        handleMatchEvent(ev, seen)
      },
    })
    render()
    return
  }

  startMatchPollLoop(songId, deadline, seen, epochAtStart)
}

// ── 调度 ────────────────────────────────────────────────────

function stopTimer() {
  if (state.timer) {
    clearInterval(state.timer)
    state.timer = null
  }
}

function startTimer() {
  stopTimer()
  state.timer = setInterval(() => {
    runScheduled().catch(() => {})
  }, state.intervalMs)
}

/** 定时同步：自己人多的房间用心跳，旁观用列表类接口。 */
async function runScheduled() {
  try {
    if (state.mode === 'member') {
      // 自己的房间：心跳保活 + 队列 + 聊天兜底（IM 不通时也能看到新消息）
      await syncHeartbeat()
      await syncQueue()
      if (!state.offlineSim) await syncChat()
    } else if (state.mode === 'observer') {
      // 旁观：只读刷新，不发心跳（心跳是给「我在房里」用的）
      await syncQueue()
      await syncMembers()
      await syncChat()
    }
    render()
  } catch (error) {
    const code = error?.body?.code
    if (code === 301 || code === 403) {
      // 未登录：只有 landing/info 能用，定时同步没有意义，停掉并提示
      stopTimer()
      state.loginRequired = true
      log('需要登录：已停止定时同步（落地页预览仍可用）', 'err')
      render()
      return
    }
    log(`定时同步失败：${error.message}`, 'err')
  }
}

/** 手动动作的统一入口。 */
async function runAction(name, handler) {
  try {
    await handler()
    render()
  } catch (error) {
    log(`${name} 失败：${error.message}`, 'err')
  }
}

// ── 表情（文字表情 + 贴纸）──────────────────────────────────
//
// 多人房（MULTI_MATCH_SONG）聊天面板的贴纸来自 `social/emoji/groups?resourceType=3`
// + `social/emoji/groups/detail/page`，发送走 `chat/send` + `clientExt.emoji`；
// 文字表情是本地静态表，点选只把 `[名称]` 插进输入框，发普通文本。
// 收消息时：`record.emoji` / `clientExt.emoji` 直接渲染大图；正文里的
// `[表情名]` 用字典（静态表 + bff/home/all）替换成行内小图。

/** 小黄脸 + 多多西西：APK sourcemap 的静态文字表情表，转成 CDN 图片。 */
function buildTextEmojis() {
  const list = []
  const seen = new Set()
  for (const entry of [...EMOJI_EMOJI_IDS, ...DOUDUO_EMOJI_IDS]) {
    if (!entry || !entry.name || !entry.id) continue
    const emoji = normalizeEmoji({
      emojiName: entry.name,
      picIdStr: entry.id,
      format: 'jpg',
    })
    if (!emoji || seen.has(emoji.emojiName)) continue
    seen.add(emoji.emojiName)
    list.push(emoji)
  }
  return list
}

/** 当前选中的贴纸分组 id（文字表情 tab 返回空串）。 */
const activeEmojiGroupId = () => {
  const tab = state.emoji.activeTab || ''
  return tab.startsWith('group:') ? tab.slice('group:'.length) : ''
}

/** 把「未登录」这类业务码翻译成人话（离线样例/未登录时接口返回 301）。 */
const describeError = (error) => {
  const code = error && error.body && error.body.code
  if (code === 301 || code === 403) return '需要登录'
  return (error && error.message) || '未知错误'
}

/** 初始化表情：静态文字表情立即可用，字典与贴纸分组异步补。 */
function initEmoji() {
  const emoji = state.emoji
  emoji.texts = buildTextEmojis()
  emoji.map = buildEmojiMap(emoji.texts)
  // 一起听内置贴纸（组 3001）的 [名称] 也允许在普通文本里行内渲染（如 [棒]、[击掌]）
  for (const raw of LISTEN_STICKERS) {
    const item = normalizeEmoji(raw)
    if (item && item.emojiName && !emoji.map.has(item.emojiName)) {
      emoji.map.set(item.emojiName, item)
    }
  }
  emoji.items = emoji.texts
  emoji.activeTab = 'text'
  renderEmojiPanel()
  loadEmojiDictionary()
  ensureStickerGroups()
}

/** 拉 `bff/home/all`：只给 picId（服务端已按字符串透传），用来补全 `[名]` 行内映射。 */
async function loadEmojiDictionary() {
  const emoji = state.emoji
  try {
    const body = await api.socialEmojiHomeAll()
    const list =
      body?.data?.emojis || (Array.isArray(body?.data) ? body.data : [])
    for (const item of list) {
      const normalized = normalizeEmoji(item)
      if (!normalized || !normalized.emojiName) continue
      // 同名时保留静态文字表情（点选插入的就是这些名字）
      if (!emoji.map.has(normalized.emojiName)) {
        emoji.map.set(normalized.emojiName, normalized)
      }
    }
    emoji.dictionaryLoaded = true
    render()
  } catch (error) {
    emoji.dictionaryError = describeError(error)
    log(
      '表情字典（bff/home/all）加载失败：' +
        emoji.dictionaryError +
        '；行内表情先只用本地静态表',
    )
    renderEmojiPanel()
  }
}

/** 拉贴纸分组（resourceType=3，一起听房间）。 */
async function ensureStickerGroups() {
  const emoji = state.emoji
  if (emoji.groupsLoaded || emoji.groupsRequest) return
  emoji.groupsRequest = true
  emoji.groupsError = ''
  renderEmojiPanel()
  try {
    const body = await api.socialEmojiGroups(3)
    const list =
      body?.data?.emojiGroups || (Array.isArray(body?.data) ? body.data : [])
    emoji.groups = list.map((group) => ({
      ...group,
      id: String(group.id),
      name: String(group.name || `分组 ${group.id}`),
    }))
    emoji.groupsLoaded = true
  } catch (error) {
    emoji.groupsError = describeError(error)
  }
  emoji.groupsRequest = false
  renderEmojiPanel()
}

/** 切换表情 tab：文字表情走静态表，贴纸分组按页拉。 */
function selectEmojiTab(tab) {
  const emoji = state.emoji
  emoji.token += 1
  emoji.error = ''
  emoji.loading = false
  emoji.cursor = ''
  emoji.more = false
  emoji.count = null
  if (!tab || tab === 'text') {
    emoji.activeTab = 'text'
    emoji.items = emoji.texts
    renderEmojiPanel()
    return
  }
  const groupId = String(tab).replace(/^group:/, '')
  emoji.activeTab = `group:${groupId}`
  emoji.items = []
  loadStickerGroupPage(groupId, false)
}

/** 拉某个贴纸分组的一页（size 上限 50；cursor 来自上一页 `page.cursor`）。 */
async function loadStickerGroupPage(groupId, append) {
  const emoji = state.emoji
  if (append && emoji.loading) return
  emoji.loading = true
  emoji.error = ''
  emoji.token += 1
  const token = emoji.token
  renderEmojiPanel()
  try {
    const body = await api.socialEmojiGroupPage(
      groupId,
      append ? emoji.cursor : '',
      50,
    )
    if (token !== emoji.token) return
    const data = body?.data || {}
    const page = data.page || {}
    const items = (data.emojis || []).map(normalizeEmoji).filter(Boolean)
    if (append) {
      const seen = new Set(
        emoji.items.map((item) => `${item.emojiId}:${item.picId}`),
      )
      emoji.items = [
        ...emoji.items,
        ...items.filter((item) => !seen.has(`${item.emojiId}:${item.picId}`)),
      ]
    } else {
      emoji.items = items
    }
    emoji.cursor = String(page.cursor || '')
    emoji.more = Boolean(page.more)
    emoji.count = data.emojiCount || null
  } catch (error) {
    if (token === emoji.token) emoji.error = error.message
  }
  if (token === emoji.token) {
    emoji.loading = false
    renderEmojiPanel()
  }
}

/** 点文字表情：只把 `[名称]` 插入输入框（发送走普通文本）。 */
function appendTextEmoji(name) {
  const input = $('chat-text')
  if (!input || !name) return
  input.value = `${input.value || ''}[${name}]`
  input.focus()
  log(`插入文字表情 [${name}]：发送走普通文本（正文含 [名称]）`)
}

/** 点贴纸：直接发送（chat/send + clientExt.emoji）。 */
async function sendSticker(item) {
  if (!canWrite()) return
  const roomId = store.room.roomId
  const chatRoomId = store.room.chatRoomId
  if (!roomId || !chatRoomId) {
    log('发贴纸需要：房间、聊天室号', 'err')
    return
  }
  const payload = toSendEmoji(item)
  if (!payload) {
    log('这个表情没有可用的图片地址，发不出去', 'err')
    return
  }
  const params = {
    roomId,
    chatRoomId,
    text: payload.text,
    // 浏览器 GET 只能传字符串；服务端会 JSON.parse 回对象再写进 clientExt.emoji
    emoji: JSON.stringify(payload.emoji),
  }
  if (state.auth.loggedIn && state.auth.uid) {
    // 官方多人房 clientExt 带 ignoreUserIds:[当前用户]
    params.ignoreUserIds = JSON.stringify([state.auth.uid])
  }
  const localId = `local_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
  const author = localAuthor()
  store.apply('localChat', {
    message: {
      id: localId,
      ...author,
      text: payload.text,
      emoji: payload.emoji,
      ts: Date.now(),
    },
  })
  try {
    const body = await api.chatSend(params)
    capture(
      'chatSend',
      { roomId, emoji: payload.emoji.emojiName || '自定义表情' },
      body,
    )
    log(
      `已发送贴纸：${payload.emoji.emojiName || '自定义表情'}（正文 ${payload.text}）`,
    )
    scheduleChatReconcile()
  } catch (error) {
    store.apply('localChatRemove', { id: localId })
    log('贴纸发送失败（已撤回本地预览）：' + error.message, 'err')
  }
}

/** 渲染表情面板（tab + 网格 + 加载更多）。 */
function renderEmojiPanel() {
  const emoji = state.emoji
  const panel = $('emoji-panel')
  const toggle = $('emoji-toggle')
  if (toggle) {
    toggle.textContent = emoji.open ? '收起表情 ▴' : '表情 ▾'
    toggle.setAttribute('aria-expanded', emoji.open ? 'true' : 'false')
  }
  if (!panel) return
  panel.hidden = !emoji.open
  if (!emoji.open) return

  const tabs = $('emoji-tabs')
  if (tabs) {
    const buttons = [
      `<button type="button" class="emoji-tab${
        emoji.activeTab === 'text' ? ' active' : ''
      }" data-emoji-tab="text">文字表情</button>`,
      ...emoji.groups.map(
        (group) =>
          `<button type="button" class="emoji-tab${
            emoji.activeTab === `group:${group.id}` ? ' active' : ''
          }" data-emoji-tab="group:${escapeHtml(group.id)}">${escapeHtml(
            group.name,
          )}</button>`,
      ),
    ]
    tabs.innerHTML = buttons.join('')
  }

  const groupId = activeEmojiGroupId()
  const hint = $('emoji-hint')
  if (hint) {
    if (groupId) {
      const quota =
        emoji.count && Number(emoji.count.totalLimitNum) > 0
          ? ` · 可用 ${emoji.count.availableNum ?? 0}/${emoji.count.totalLimitNum}`
          : ''
      hint.textContent = `点贴纸直接发送（chat/send + clientExt.emoji）${
        quota
      }`
    } else if (emoji.groupsError) {
      // 离线样例/未登录时贴纸分组拿不到，说清楚原因而不是只显示文字表情
      hint.textContent = `贴纸分组加载失败（${emoji.groupsError}）`
    } else {
      hint.textContent =
        '点文字表情插入输入框：发普通文本（正文含 [名称]，不带 clientExt.emoji）'
    }
  }

  const grid = $('emoji-grid')
  if (grid) {
    if (emoji.loading && !emoji.items.length) {
      grid.innerHTML = '<p class="emoji-empty">正在加载…</p>'
    } else if (emoji.error) {
      grid.innerHTML = `<p class="emoji-empty err">加载失败：${escapeHtml(emoji.error)}</p>`
    } else if (emoji.groupsError && groupId) {
      grid.innerHTML = `<p class="emoji-empty err">分组加载失败：${escapeHtml(emoji.groupsError)}</p>`
    } else if (!emoji.items.length) {
      grid.innerHTML = `<p class="emoji-empty">${
        groupId ? '这个分组还没有表情' : '没有文字表情'
      }</p>`
    } else if (groupId) {
      grid.innerHTML = emoji.items
        .map(
          (item, index) =>
            `<button type="button" class="emoji-cell" data-emoji-sticker="${index}" title="${escapeHtml(
              item.emojiName || '自定义表情',
            )}"><img src="${escapeHtml(item.emojiImgUrl)}" alt="${escapeHtml(
              item.emojiName || '表情',
            )}" loading="lazy" /></button>`,
        )
        .join('')
    } else {
      grid.innerHTML = emoji.items
        .map(
          (item) =>
            `<button type="button" class="emoji-cell is-text" data-emoji-text="${escapeHtml(
              item.emojiName,
            )}" title="[${escapeHtml(item.emojiName)}]"><img src="${escapeHtml(
              item.emojiImgUrl,
            )}" alt="${escapeHtml(item.emojiName)}" loading="lazy" /></button>`,
        )
        .join('')
    }
  }

  const more = $('emoji-more')
  if (more) {
    more.hidden = !(groupId && emoji.more)
    more.disabled = emoji.loading
    more.textContent = emoji.loading ? '加载中…' : '加载更多'
  }
}

// ── 渲染 ────────────────────────────────────────────────────

/** 上游的时间字段都是毫秒。 */
const fmtTime = (ms) => {
  const s = Math.max(0, Math.floor((ms || 0) / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

function renderRoom() {
  const view = store.view()
  const report = store.describe()

  const auth = state.auth || {}
  const authBadge = $('auth-badge')
  if (authBadge) {
    authBadge.textContent = auth.loggedIn
      ? auth.anonymous
        ? '游客登录'
        : `已登录 ${auth.uid}`
      : '未登录'
    authBadge.className = auth.loggedIn ? 'badge ok' : 'badge warn'
  }

  $('mode-badge').textContent =
    view.identity.mode === 'observer'
      ? '旁观'
      : view.identity.mode === 'sample'
        ? '离线样例'
        : view.identity.mode === 'none'
          ? '未入房'
          : '我的房间'
  $('room-id').textContent = view.identity.roomId || '（未选房间）'
  $('room-meta').textContent = [
    view.identity.roomStatus ? `status=${view.identity.roomStatus}` : '',
    view.identity.chatRoomId ? `chatRoomId=${view.identity.chatRoomId}` : '',
    view.identity.roomType ? `roomType=${view.identity.roomType}` : '',
    view.identity.roomBizType ? `roomBizType=${view.identity.roomBizType}` : '',
    `specialOperate=${view.identity.specialOperate}`,
    store.room.inviterNickname ? `房主=${store.room.inviterNickname}` : '',
  ]
    .filter(Boolean)
    .join('  ')

  // 正在播放
  const np = view.nowPlaying
  $('song-title').textContent = np.title || '（只有 id，歌名要 /song/detail）'
  const cover = $('song-cover')
  if (cover) {
    const localCurrent = player.current
    const url = (localCurrent && localCurrent.coverUrl) || np.coverUrl || ''
    const sized = url ? imgUrl(url, 320) : ''
    if (cover.getAttribute('src') !== sized) cover.src = sized
    cover.style.display = sized ? '' : 'none'
  }
  $('song-artists').textContent = (np.artists || []).join(' / ')
  $('song-progress').style.width = `${Math.round(np.ratio * 100)}%`
  $('song-progress-text').textContent =
    `${fmtTime(np.playedTime)} / ${fmtTime(np.songDuration)}`
  $('song-meta').textContent = [
    `songId=${np.songId || '-'}`,
    `songBizId=${np.songBizId || '-'}`,
    `zan=${np.zanCnt}`,
    `待播=${np.waitSongCount}`,
    `version=${np.version}`,
  ].join('  ')

  // 队列（morph 增量渲染：节点按 data-key 复用，图片不闪）
  const queueRows = view.queue.length
    ? view.queue
        .map(
          (item, index) => `<li data-key="${escapeHtml(item.bizId || item.songId)}">
        ${item.coverUrl ? `<img class="cover" src="${escapeHtml(imgUrl(item.coverUrl, 80))}" alt="" />` : ''}
        <span class="qt">${index === 0 ? '▶ ' : ''}${escapeHtml(item.title || item.songId)}</span>
        <span class="qa">${escapeHtml((item.artists || []).join(' / '))}</span>
        <span class="qm">${escapeHtml(item.nickname || '')}${item.nickname && !String(item.nickname).includes('系统') ? ' 推荐' : ''} · 顶${item.upCnt || 0} · 赞${item.zanCnt || 0}</span>
        <span class="ops">
          <button data-op="top" data-song="${escapeHtml(item.songId)}" data-biz="${escapeHtml(item.bizId)}" data-write="1"${item.uped ? ' disabled title="已 UP 过"' : ''}>${item.uped ? '已UP' : '顶'}</button>
          <button data-op="delete" data-song="${escapeHtml(item.songId)}" data-biz="${escapeHtml(item.bizId)}" data-write="1">删</button>
        </span>
      </li>`,
        )
        .join('')
    : // 队列没拉全时，快照里的 nextSongs 只是 4 首预览，单独标出来
      (view.queuePreview || [])
        .map(
          (item) => `<li class="preview" data-key="preview_${escapeHtml(item.songBizId || item.songId)}">
        <span class="qt">${escapeHtml(item.songId)}</span>
        <span class="qa">（快照预览，未知歌名）</span>
      </li>`,
        )
        .join('')
  morph($('queue-list'), queueRows || '<li class="empty" data-key="empty">（空）</li>')
  $('queue-meta').textContent = view.queue.length
    ? `显示 ${view.queue.length} 首（队列里另有当前曲时总数见 status） · 完整=${view.queueComplete ? '是' : '否'}`
    : `只有快照里的 ${(view.queuePreview || []).length} 首预览（拉 /wait/song/list 才是全量）`
  const queueMoreBtn = $('queue-more')
  if (queueMoreBtn) queueMoreBtn.hidden = !view.queueMore

  // 已播列表（模型里有数据，这里补上渲染与刷新入口）
  morph(
    $('played-list'),
    view.played.length
      ? view.played
          .map(
            (item) => `<li data-key="played_${escapeHtml(item.bizId || item.songId)}_${item.playEnd || item.addTime || ''}">
          ${item.coverUrl ? `<img class="cover" src="${escapeHtml(imgUrl(item.coverUrl, 80))}" alt="" />` : ''}
          <span class="qt">${escapeHtml(item.title || item.songId)}</span>
          <span class="qa">${escapeHtml((item.artists || []).join(' / '))}</span>
          <span class="qm">👍${item.zanCnt || 0}${item.upCnt ? ` · ▲${item.upCnt}` : ''}</span>
        </li>`,
          )
          .join('')
      : '<li class="empty" data-key="empty">（还没有已播记录）</li>',
  )
  $('played-meta').textContent = `${view.played.length} 首 · 完整=${
    view.playedComplete ? '是' : '否'
  }`

  // 成员（点击看 TA 的推荐详情 room/user/info）
  morph(
    $('member-list'),
    view.members.length
      ? view.members
          .map(
            (member, idx) => `<li class="clickable" data-member-uid="${escapeHtml(member.uid)}" data-key="${escapeHtml(member.uid)}">
          <img class="avatar" src="${escapeHtml(imgUrl(member.avatar || '', 64))}" alt="" />
          <span class="mn">${idx < 3 ? ['🥇', '🥈', '🥉'][idx] : ''} ${escapeHtml(member.nickname || member.uid)}${state.auth.uid && member.uid === String(state.auth.uid) ? '（我）' : ''}</span>
          <span class="mm">推荐 ${member.rcmdSongCount ?? '-'} 首 · 获赞 ${member.likeCount ?? '-'}</span>
        </li>`,
          )
          .join('')
      : '<li class="empty" data-key="empty">（空）</li>',
  )
  $('member-meta').textContent = `在线 ${view.onlineCount}${
    view.totalCount ? ' / 总 ' + view.totalCount : ''
  } · 名单完整=${view.membersComplete ? '是' : '否（只是部分成员）'}`

  // 置顶消息 PIN 条
  const pinBar = $('pinned-bar')
  if (pinBar) {
    const pin = view.pinnedMessage
    pinBar.hidden = !pin
    if (pin) {
      pinBar.textContent = `📌 置顶${pin.nickname ? ' · ' + pin.nickname : ''}：${pin.text || '[消息]'}`
    }
  }
  const chatOlderBtn = $('chat-older')
  if (chatOlderBtn) chatOlderBtn.hidden = !view.chatMore

  // 聊天（morph 复用 DOM；IM 与历史合并后的模型消息直接渲染）
  const visibleChat = view.chat.filter((message) => {
    const only = message.onlyCanSeeUserIds || []
    if (!only.length) return true
    if (state.offlineSim) return true
    return state.auth.uid ? only.includes(String(state.auth.uid)) : true
  })
  const chatRows = visibleChat.length
    ? visibleChat
        .map((message) => {
          const isSystem =
            message.system !== undefined
              ? message.system
              : !message.uid || message.msgType === 1
          const text = stripStickerPlaceholder(
            resolveChatText(message, state.auth.uid),
          )
          const stickerUrl = message.emoji ? emojiImageUrl(message.emoji) : ''
          const kind = isSystem
            ? 'system'
            : message.emoji
              ? 'emoji'
              : 'text'
          const key = message.id || `${message.uid}_${message.ts}_${text.slice(0, 8)}`
          const cls = `class="${kind}${message.pending ? ' pending' : ''}"`
          const songHtml = message.song
            ? `<span class="song-card">${
                message.song.coverUrl
                  ? `<img src="${escapeHtml(imgUrl(message.song.coverUrl, 80))}" alt="" />`
                  : ''
              }<span>🎵 ${escapeHtml(message.song.title || message.song.songId)}${
                message.song.artists?.length
                  ? ' · ' + escapeHtml(message.song.artists.join('/'))
                  : ''
              }</span><button type="button" data-card-add="${escapeHtml(
                message.song.songId,
              )}" title="把这首歌推荐到房间">加歌</button></span>`
            : ''
          const suggestHtml =
            message.suggestSongId && !message.song
              ? `<span class="cs"><button type="button" data-card-add="${escapeHtml(
                  message.suggestSongId,
                )}">加歌</button></span>`
              : ''
          if (isSystem) {
            return `<li ${cls} data-key="${escapeHtml(key)}">
          <span class="ct">${escapeHtml(text || '（互动消息）')}</span>
          <span class="cTime">${message.ts ? new Date(message.ts).toLocaleTimeString() : ''}</span>
        </li>`
          }
          const body = stickerUrl
            ? `<span class="ct"><img class="chat-sticker" src="${escapeHtml(
                stickerUrl,
              )}" alt="${escapeHtml(
                message.emoji?.emojiName || '表情',
              )}" title="${escapeHtml(message.emoji?.emojiName || '表情')}" loading="lazy" /></span>`
            : `<span class="ct">${formatEmojiText(
                text,
                state.emoji.map,
                escapeHtml,
              )}${message.pending ? ' <span class="meta">发送中…</span>' : ''}</span>`
          return `<li ${cls} data-key="${escapeHtml(key)}">
        <span class="cu">${escapeHtml(message.nickname || message.uid || '系统')}</span>
        ${body}
        ${songHtml}
        ${suggestHtml}
        <span class="cTime">${message.ts ? new Date(message.ts).toLocaleTimeString() : ''}</span>
      </li>`
        })
        .join('')
    : '<li class="empty" data-key="empty">（还没有消息）</li>'
  const chatList = $('chat-list')
  const prevLastKey = chatList.dataset.lastKey || ''
  morph(chatList, chatRows)
  const lastMsg = visibleChat[visibleChat.length - 1]
  const lastKey = lastMsg
    ? String(lastMsg.id || `${lastMsg.uid}_${lastMsg.ts}`)
    : ''
  // 只有新消息到达（或首次渲染）才滚到底；加载「更早」时不打扰当前位置
  if (chatList && (!prevLastKey || (lastKey && lastKey !== prevLastKey))) {
    chatList.scrollTop = chatList.scrollHeight
  }
  if (chatList) chatList.dataset.lastKey = lastKey
  $('chat-meta').textContent = `${visibleChat.length} 条 · 历史完整=${
    view.chatComplete ? '是' : '否'
  }${state.offlineSim ? ' · 离线模拟' : ''}`

  // 标签 / 冷却 / 完整度
  $('tag-list').innerHTML = view.tags.length
    ? view.tags.map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join('')
    : '<span class="empty">（无）</span>'
  $('cooldown').textContent = store.room.cooldown.sampledAt
    ? `加歌冷却剩余 ${view.cooldown.remaining} 秒`
    : '加歌冷却：未知（旁观拿不到）'
  $('missing').textContent = report.missing.length
    ? report.missing.join('、')
    : '（无缺失）'
  $('conflicts').textContent = report.conflicts.length
    ? report.conflicts.map((c) => `${c.field}: ${c.detail}`).join('\n')
    : '（无冲突）'
  $('sources').textContent =
    Object.entries(report.sources)
      .map(([group, info]) => `${group} ← ${info.source}`)
      .join('\n') +
    (state.observerErrors.length
      ? '\n取不到：' + state.observerErrors.join('\n')
      : '')

  // 匹配状态 / 常驻错误横幅（不再一闪而过）
  const matchBanner = $('match-banner')
  if (matchBanner) {
    matchBanner.hidden = !(state.matchActive || state.matchError)
    if (state.matchError) {
      matchBanner.textContent = '⚠️ ' + state.matchError
      matchBanner.className = 'match-banner err'
    } else if (state.matchActive) {
      matchBanner.textContent =
        state.matchChannel === 'musicLink-ws'
          ? `正在通过 musicLink 长连接找候选房${state.matchWsStatus === 'open' ? '（已连接）' : '（连接中…）'}；点击候选可先旁观再决定加入`
          : '正在通过服务端 /match/poll 监听候选房…'
      matchBanner.className = 'match-banner active'
    }
  }

  // 候选房号
  morph($('candidate-list'), state.candidates.length
    ? state.candidates
        .map(
          (c) => `<li class="candidate" data-key="${escapeHtml(c.roomId)}">
        <code class="croom">${escapeHtml(c.roomId)}</code>
        <span class="qm">chatRoomId ${escapeHtml(c.chatRoomId || '-')} · 房主 ${escapeHtml(c.creatorId || '-')}</span>
        <button data-observe="${escapeHtml(c.roomId)}" data-chat="${escapeHtml(c.chatRoomId || '')}">旁观</button>
        <button data-join="${escapeHtml(c.roomId)}" data-write="1" data-observer-ok="1">加入</button>
      </li>`,
        )
        .join('')
    : '<li class="empty" data-key="empty">（还没有候选）</li>',
  )

  // 同步状态
  const now = Date.now()
  const ago = (key) =>
    state.lastSync[key]
      ? `${Math.round((now - state.lastSync[key]) / 1000)}s 前`
      : '—'
  const timerBtn = $('toggle-timer')
  if (timerBtn) {
    timerBtn.textContent = state.timer ? '暂停定时同步' : '恢复定时同步'
  }
  $('sync-status').textContent = `快照 ${ago('status')} · 心跳 ${ago(
    'heartbeat',
  )} · 队列 ${ago('queue')} · 成员 ${ago('members')} · 聊天 ${ago('chat')}`
}

function renderInvite() {
  const panel = $('invite-panel')
  if (!panel) return
  const invite = state.invite || {}
  if (!invite.roomId) {
    panel.hidden = true
    return
  }
  panel.hidden = false
  const view = store.view()
  const title = view.nowPlaying.title || '（在播的歌未知）'
  $('invite-title').textContent = title
  $('invite-meta').textContent = [
    `房主 ${store.room.inviterNickname || invite.inviterUid || '-'}`,
    `在场 ${view.members.length} 人`,
    `房间 ${invite.roomId}`,
  ].join('  ')
  $('invite-hint').textContent = state.writeEnabled
    ? '勾上「允许写操作」才能加入'
    : ''
}

function renderPlayer() {
  const panel = $('player-panel')
  if (!panel) return
  const current = player.current
  $('player-song').textContent = current
    ? current.title || current.songId
    : '（没有正在放的歌）'
  $('player-meta').textContent = current
    ? `songId=${current.songId} · 本地列表第 ${player.state.index + 1}/${player.state.playlist.length} 首${
        player.state.playing ? ' · 播放中' : ' · 暂停'
      }${player.state.error ? ' · ' + player.state.error : ''}`
    : ''
  const btn = $('play-toggle')
  if (btn) btn.textContent = player.state.playing ? '暂停' : '播放'
  const syncBtn = $('force-sync')
  if (syncBtn) {
    syncBtn.textContent = `强制同步${
      player.state.lastSyncTarget ? '（上次对齐 ' + player.state.lastSyncTarget.toFixed(1) + 's）' : ''
    }`
  }
}

function renderLocalProgress() {
  const text = $('local-progress-text')
  const bar = $('seek-bar')
  if (!text || !bar) return
  const curSec = player.currentTime ? player.currentTime() : 0
  const durMs = player.durationMs ? player.durationMs() : 0
  const durSec = durMs / 1000
  text.textContent = `${durSec ? fmtTime(curSec * 1000) : '--:--'} / ${
    durSec ? fmtTime(durSec * 1000) : '--:--'
  }`
  if (!seekDragging) {
    bar.value = durSec ? String(Math.round(Math.min(1, curSec / durSec) * 1000)) : '0'
  }
}

function renderLyrics() {
  const nowEl = $('lyric-current')
  const listEl = $('lyric-list')
  if (!nowEl || !listEl) return
  const ly = state.lyrics
  if (!ly.songId || (!ly.lines.length && ly.status)) {
    nowEl.textContent = ly.status || '（等待当前歌曲信息）'
    if (listEl.dataset.songId !== '') {
      listEl.innerHTML = ''
      listEl.dataset.songId = ''
    }
    return
  }
  // 歌词跟随服务端外推进度（暂停时也跟房间走，点播放即从房间进度出声）
  const view = store.view()
  const nowMs = view.nowPlaying.playedTime || 0
  const idx = activeLine(ly.lines, nowMs)
  nowEl.textContent = idx >= 0 ? ly.lines[idx].content || '♪' : '♪ …'
  if (listEl.dataset.songId !== ly.songId) {
    listEl.dataset.songId = ly.songId
    listEl.innerHTML = ly.lines
      .map(
        (line, i) =>
          `<li data-lyric-i="${i}">${escapeHtml(line.content || '♪')}${
            line.translation
              ? `<span class="lt-trans">${escapeHtml(line.translation)}</span>`
              : ''
          }</li>`,
      )
      .join('')
  }
  if (ly.index !== idx) {
    ly.index = idx
    for (const el of listEl.querySelectorAll('li[data-lyric-i]')) {
      const i = Number(el.dataset.lyricI)
      const active = i === idx
      el.classList.toggle('active', active)
      if (active) el.scrollIntoView({ block: 'nearest' })
    }
  }
}

function renderDebug() {
  const details = $('model') && $('model').closest('details')
  if (details && !details.open) return
  $('model').textContent = JSON.stringify(store.room, null, 2)
  $('journal').textContent = store.journal
    .slice(-30)
    .reverse()
    .map(
      (event) =>
        `${new Date(event.at).toLocaleTimeString()} ${event.context.kind}: ${
          event.changed.join(', ') || '-'
        }${event.skipped.length ? ' | ' + event.skipped.join('; ') : ''}`,
    )
    .join('\n')
}

function escapeHtml(value) {
  return String(value === undefined || value === null ? '' : value).replace(
    /[&<>"']/g,
    (char) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[char],
  )
}

// ── 写操作分层 ──────────────────────────────────────────────

/**
 * 写操作是否放行。
 *
 * @param {{ allowObserver?: boolean }} [opts] allowObserver=true 用于
 *        「加入这个房间」——那本来就是从旁观切到成员的动作。
 */
function canWrite(opts = {}) {
  if (state.offlineSim) return true // 模拟器不碰真实账号，直接可交互
  if (!state.writeEnabled) {
    log('写操作未开启：勾上「允许写操作」再试', 'err')
    return false
  }
  if (state.mode === 'observer' && !opts.allowObserver) {
    log('旁观模式不写：旁观别人的房间不该改动它', 'err')
    return false
  }
  return true
}

/**
 * 把写操作按钮按当前模式/开关置灰。
 *
 * 「加入这个房间」带 `data-observer-ok`：它是**从旁观切到成员**的动作，
 * 所以旁观态下不该被禁掉（禁掉就变成「旁观完了却加不进去」的死结）。
 */
function refreshWriteButtons() {
  if (state.offlineSim) {
    document
      .querySelectorAll('[data-write="1"]')
      .forEach((button) => {
        button.disabled = false
      })
    const badge = $('write-lock')
    if (badge) badge.textContent = '离线模拟 · 可直接操作'
    return
  }
  document.querySelectorAll('[data-write="1"]').forEach((button) => {
    const observerOk = button.hasAttribute('data-observer-ok')
    const blockedByMode = state.mode === 'observer' && !observerOk
    button.disabled = !state.writeEnabled || blockedByMode
  })
  const badge = $('write-lock')
  if (badge) {
    badge.textContent = state.writeEnabled
      ? state.mode === 'observer'
        ? '写操作已开启（旁观时只允许「加入」）'
        : '写操作已开启'
      : '只读模式'
  }
}

/** 当前播的歌变了就补一次歌名/封面（快照只给 id）；ctx.songId 让模型丢弃迟到的旧歌响应。 */
async function syncSongMeta(songId) {
  if (!songId || state.metaSongId === songId) return
  state.metaSongId = songId
  try {
    const body = await api.songDetail(songId)
    // /song/detail(v3) 的 songs 在**顶层**
    const song = (body?.songs || body?.data?.songs || [])[0]
    if (song) {
      store.apply('songMeta', song, {
        now: Date.now(),
        source: 'song/detail',
        songId: String(songId),
      })
    }
  } catch (error) {
    if (state.metaSongId === String(songId)) state.metaSongId = ''
    log('取歌名失败：' + error.message, 'err')
  }
}

const lyricCache = new Map()

/** 拉歌词（/lyric/new → 顶层 lrc/tlyric）；失败清缓存标记允许重试。 */
async function syncLyrics(songId) {
  const id = String(songId || '')
  if (!id) return
  if (state.lyrics.songId === id) return
  state.lyrics = {
    songId: id,
    lines: lyricCache.get(id) || [],
    index: -1,
    renderedSongId: '',
    status: lyricCache.has(id) ? '' : '加载歌词中…',
  }
  renderLyrics()
  try {
    const body = lyricCache.has(id)
      ? null
      : await api.lyricNew(id)
    if (body) {
      if (state.lyrics.songId !== id) return // 期间又换歌了，丢弃
      const lines = parseLrc(body?.lrc?.lyric || '', body?.tlyric?.lyric || '')
      lyricCache.set(id, lines)
      state.lyrics = {
        songId: id,
        lines,
        index: -1,
        renderedSongId: '',
        status: lines.length ? '' : '这首歌暂时没有歌词',
      }
      renderLyrics()
    }
  } catch (error) {
    if (state.lyrics.songId !== id) return
    state.lyrics.status = '歌词获取失败：' + error.message
    renderLyrics()
  }
}

// ── 歌曲操作 / 乐观聊天 / 成员卡 / 选歌面板 辅助 ──────────────

/** 执行一次 song/operate：统一用 song-op.mjs 解析目标，特殊房切 special 路由。 */
async function runSongOperate(operate, opts = {}) {
  if (!canWrite()) return null
  const roomId = store.room.roomId
  const view = store.view()
  const target = resolveSongOpTarget({
    operate,
    view,
    displayed: player.current || view.nowPlaying,
    requested: opts.requested || {},
  })
  if (!roomId || !target.songId) {
    log('操作失败：缺少房间或服务端当前歌曲', 'err')
    return null
  }
  const params = {
    songId: target.songId,
    bizId: target.bizId || 0,
    specialOperate: store.room.specialOperate,
  }
  const body = await api.songOperate(roomId, operate, params)
  capture('songOperate', { roomId, operate, songId: target.songId }, body)
  if (body?.data?.result === false) {
    log(`操作失败（operate=${operate}）：${body?.data?.failedMsg || body?.data?.failedMessage || body?.msg || '未知'}`, 'err')
    return body
  }
  return body
}

/** 快捷推荐/加歌（带 canRcmd 预检）。 */
async function quickAddSong(songId) {
  if (!canWrite()) return
  const id = String(songId || '').trim()
  if (!id) return
  try {
    const check = await api.songPrivilegeCheck(JSON.stringify([id]))
    const map = check?.data?.songPirviledgeMap || {}
    const priv = map[id]
    if (priv && priv.canRcmd !== true) {
      log(`这首歌不支持多人一起听推荐（canRcmd=${priv.canRcmd}）：${id}`, 'err')
      return false
    }
  } catch (error) {
    log('权限预检未通过/不可用，仍尝试提交加歌：' + error.message)
  }
  const body = await runSongOperate(SONG_OPERATE.ADD, { requested: { songId: id } })
  if (!body) return false
  log(`已提交加歌：${id}`)
  await syncQueue().catch(() => {})
  return true
}

/** 发送后异步落库对账（0.4s / 1.4s / 3.2s 拉历史，与本地乐观消息合并去重）。 */
function scheduleChatReconcile() {
  for (const delay of [400, 1400, 3200]) {
    setTimeout(() => {
      syncChat().catch(() => {})
    }, delay)
  }
}

function localAuthor() {
  const me = store.room.members.list.find((m) => m.uid === String(state.auth.uid))
  return {
    uid: state.auth.uid || (state.offlineSim ? '10000001' : 'local'),
    nickname: state.auth.uid
      ? me?.nickname || '我'
      : state.offlineSim
        ? '星轨电台'
        : '本地预览',
    avatarUrl: me?.avatar || '',
  }
}

/** 成员推荐详情弹层（room/user/info + member-card.mjs）。 */
async function openMemberCard(uid, fallback = {}) {
  const roomId = store.room.roomId
  if (!uid || !roomId) return
  state.memberCard = { open: true, loading: true, error: '', info: null }
  renderMemberCard()
  try {
    const body = await api.roomUserInfo(roomId, uid)
    state.memberCard = {
      open: true,
      loading: false,
      error: '',
      info: normalizeMemberInfo(body, fallback),
    }
  } catch (error) {
    state.memberCard = {
      open: true,
      loading: false,
      error: error.message,
      info: null,
    }
  }
  renderMemberCard()
}

function renderMemberCard() {
  const modal = $('member-modal')
  if (!modal) return
  modal.hidden = !state.memberCard.open
  if (!state.memberCard.open) return
  const bodyEl = $('member-modal-body')
  const title = $('member-modal-title')
  const mc = state.memberCard
  if (mc.loading) {
    if (bodyEl) bodyEl.innerHTML = '<p class="meta">正在拉取成员推荐详情（room/user/info）…</p>'
    return
  }
  if (mc.error) {
    if (bodyEl) bodyEl.innerHTML = `<p class="meta" style="color:var(--accent)">加载失败：${escapeHtml(mc.error)}</p>`
    return
  }
  const info = mc.info
  if (!info) return
  if (title) title.textContent = `${info.user.nickname} 的推荐`
  const renderSongs = (list, labelKey) =>
    list.length
      ? list
          .slice(0, 60)
          .map(
            (s) =>
              `<li>${escapeHtml(s.title || s.songId)} <span class="meta">${escapeHtml(
                (s.artists || []).join('/'),
              )}</span> · ${
                labelKey === 'zan' ? `👍${s.zanCnt}` : `▲${s.upCnt}`
              }</li>`,
          )
          .join('')
      : '<li class="meta">（空）</li>'
  bodyEl.innerHTML = `
    <div class="row" style="gap:12px;margin-bottom:10px">
      <img src="${escapeHtml(imgUrl(info.user.avatar || '', 80))}" alt="" style="width:48px;height:48px;border-radius:50%;background:var(--code-bg)" />
      <div>
        <strong>${escapeHtml(info.user.nickname)}</strong>
        <span class="meta">UID ${escapeHtml(info.user.uid)} ${info.user.leave ? ' · 已离开' : ''} ${info.user.follow ? ' · 已关注' : ''}</span>
        <p class="meta" style="margin:2px 0 0">共推荐了 ${info.user.rcmdSongCount} 首歌 · 累计获得 ${info.user.likeCount} 个赞</p>
      </div>
    </div>
    <div class="mc-stats">
      <div class="mc-col">
        <h4>已播歌曲（${info.played.length}）</h4>
        <ul>${renderSongs(info.played, 'zan')}</ul>
      </div>
      <div class="mc-col">
        <h4>待播歌曲（${info.waiting.length}）</h4>
        <ul>${renderSongs(info.waiting, 'up')}</ul>
      </div>
    </div>`
}

// ── 选歌 / 推荐置顶面板 ──
// 路由（本仓库全都有）：
//   /cloudsearch、/user/playlist、/playlist/track/all、
//   /listentogether/multi/playlist/song/rcmd、/listentogether/multi/song/privilege/check

function openPickerModal(tab) {
  state.picker.open = true
  state.picker.error = ''
  $('picker-modal').hidden = false
  selectPickerTab(tab || state.picker.tab || 'search')
}

function closePickerModal() {
  state.picker.open = false
  state.picker.token += 1
  state.picker.loading = false
  const modal = $('picker-modal')
  if (modal) modal.hidden = true
}

function selectPickerTab(tab) {
  const p = state.picker
  p.token += 1
  p.tab = tab
  p.loading = false
  p.error = ''
  p.status = ''
  p.hasMore = false
  for (const btn of document.querySelectorAll('[data-picker-tab]')) {
    btn.classList.toggle('active', btn.getAttribute('data-picker-tab') === tab)
  }
  const searchRow = $('picker-search-row')
  if (searchRow) searchRow.hidden = tab !== 'search'
  if (tab === 'search') {
    if (p.keyword && p.songs.length) {
      p.hasMore = p.songs.length % 20 === 0 && p.songs.length >= (p.offset || p.songs.length)
      renderPickerBody()
    } else {
      renderPickerBody()
      const first = p.songs[0] || ''
      log('提示：输入关键词后点搜索（或回车），例如「周杰伦」「日语」')
    }
    const kw = $('picker-keyword')
    if (kw && !kw.value) kw.value = p.keyword || ''
  } else if (tab === 'playlists') {
    loadPickerPlaylists()
  } else if (tab === 'rcmd') {
    ensureRcmdPlaylistThenLoad()
  }
}

async function loadPickerPlaylists() {
  const p = state.picker
  const token = ++p.token
  p.loading = true
  p.error = ''
  renderPickerBody()
  try {
    const uid = state.auth.uid || '12625392267'
    const body = await api.userPlaylist(uid, 50, 0)
    if (token !== p.token) return
    p.playlists = Array.isArray(body?.playlist) ? body.playlist : []
    p.playlistsLoaded = true
    p.status = `共加载 ${p.playlists.length} 个歌单（点击歌单看曲目并推荐）`
  } catch (error) {
    if (token === p.token) p.error = error.message
  }
  if (token === p.token) p.loading = false
  renderPickerBody()
}

/** 找到用于推荐面板默认歌单：优先「我喜欢的音乐」（specialType===5，自动翻页找）。 */
async function findLikedPlaylist(uid) {
  let offset = 0
  for (let i = 0; i < 6; i++) {
    const body = await api.userPlaylist(uid, 50, offset)
    const list = Array.isArray(body?.playlist) ? body.playlist : []
    const liked = list.find((item) => Number(item.specialType) === 5)
    if (liked) return liked
    if (!body?.more || !list.length) break
    offset += list.length
  }
  return null
}

async function ensureRcmdPlaylistThenLoad(forcePlaylist) {
  const p = state.picker
  if (forcePlaylist) {
    p.rcmdPlaylistId = String(forcePlaylist.id)
    p.rcmdPlaylistName = forcePlaylist.name || ''
  }
  if (!p.rcmdPlaylistId) {
    p.loading = true
    p.error = ''
    renderPickerBody()
    try {
      const uid = state.auth.uid || '12625392267'
      const first = await api.userPlaylist(uid, 50, 0)
      const playlists = Array.isArray(first?.playlist) ? first.playlist : []
      p.playlists = playlists
      p.playlistsLoaded = true
      let target =
        playlists.find((item) => Number(item.specialType) === 5) ||
        playlists[0] ||
        null
      if (!target) {
        const liked = await findLikedPlaylist(uid)
        if (liked) target = liked
      }
      if (!target) throw new Error('没有可用歌单（需要登录态）')
      p.rcmdPlaylistId = String(target.id)
      p.rcmdPlaylistName = target.name || ''
      // 释放外层 loading，loadRcmdPlaylistPage 内部会自行加锁（否则首行 if (p.loading) return 直接跳过）
      p.loading = false
    } catch (error) {
      p.error = error.message
      p.loading = false
      renderPickerBody()
      return
    }
  }
  await loadRcmdPlaylistPage(false)
}

async function loadRcmdPlaylistPage(append) {
  const p = state.picker
  if (p.loading) return
  p.loading = true
  p.error = ''
  const token = ++p.token
  renderPickerBody()
  try {
    if (!append) {
      p.tracks = []
      p.rcmdSongs = []
      p.offset = 0
      // 首次：拉推荐（裸数组 data）+ 第一页歌单曲目合并
      const [rcmdBody, tracksBody] = await Promise.all([
        api.playlistSongRcmd(p.rcmdPlaylistId, store.room.roomId).catch(() => null),
        api.playlistTracks(p.rcmdPlaylistId, 30, 0),
      ])
      if (token !== p.token) return
      p.rcmdSongs = normalizeRcmdList(rcmdBody)
      const rawSongs = Array.isArray(tracksBody?.songs) ? tracksBody.songs : []
      const tracks = rawSongs.map(normalizeAddSong).filter((s) => s.id)
      p.tracks = mergeRcmdWithTracks(p.rcmdSongs, tracks)
      p.offset = rawSongs.length
      p.hasMore = rawSongs.length === 30
    } else {
      // 后续页：只拉歌单曲目，过滤已置顶推荐与已加载 id
      const tracksBody = await api.playlistTracks(p.rcmdPlaylistId, 30, p.offset)
      if (token !== p.token) return
      const rawSongs = Array.isArray(tracksBody?.songs) ? tracksBody.songs : []
      const seen = new Set(p.tracks.map((s) => String(s.id)))
      for (const item of rawSongs) {
        const s = normalizeAddSong(item)
        if (s.id && !seen.has(String(s.id))) {
          seen.add(String(s.id))
          p.tracks.push(s)
        }
      }
      p.offset += rawSongs.length
      p.hasMore = rawSongs.length === 30
    }
    await enrichPickerPrivileges(p.tracks.map((s) => s.id))
    p.status = `推荐置顶 ${p.rcmdSongs.length} 首（来自「${p.rcmdPlaylistName}」） · 已加载 ${p.tracks.length} 首`
  } catch (error) {
    if (token === p.token) p.error = error.message
  }
  if (token === p.token) p.loading = false
  renderPickerBody()
}

async function loadPlaylistTracksPage(playlistId, playlistName, append) {
  const p = state.picker
  if (p.loading) return
  p.loading = true
  p.error = ''
  p.tab = 'playlistTracks'
  p.selectedPlaylistId = String(playlistId)
  p.selectedPlaylistName = playlistName || ''
  const token = ++p.token
  for (const btn of document.querySelectorAll('[data-picker-tab]')) btn.classList.remove('active')
  const searchRow = $('picker-search-row')
  if (searchRow) searchRow.hidden = true
  renderPickerBody()
  try {
    const offset = append ? p.offset : 0
    const tracksBody = await api.playlistTracks(playlistId, 30, offset)
    if (token !== p.token) return
    const rawSongs = Array.isArray(tracksBody?.songs) ? tracksBody.songs : []
    const fresh = rawSongs.map(normalizeAddSong).filter((s) => s.id)
    if (append) {
      const seen = new Set(p.tracks.map((s) => String(s.id)))
      for (const s of fresh) {
        if (!seen.has(String(s.id))) {
          seen.add(String(s.id))
          p.tracks.push(s)
        }
      }
    } else {
      p.tracks = fresh
      p.rcmdSongs = []
    }
    p.offset = offset + rawSongs.length
    p.hasMore = rawSongs.length === 30
    await enrichPickerPrivileges(p.tracks.map((s) => s.id))
    p.status = `歌单「${p.selectedPlaylistName}」 · 已加载 ${p.tracks.length} 首`
  } catch (error) {
    if (token === p.token) p.error = error.message
  }
  if (token === p.token) p.loading = false
  renderPickerBody()
}

/** 批量查歌曲能否推荐：songPirviledgeMap[id].canRcmd !== true 标为受限（整行置灰、禁用按钮）。 */
async function enrichPickerPrivileges(ids) {
  const p = state.picker
  const unique = [...new Set(ids.map(String).filter(Boolean))]
  if (!unique.length) return
  try {
    const body = await api.songPrivilegeCheck(JSON.stringify(unique))
    const map = body?.data?.songPirviledgeMap || {}
    p.privileges = { ...(p.privileges || {}), ...map }
  } catch (error) {
    // 权限接口不可用时不过度拦截（保留 null 表示未知）
  }
}

async function runPickerSearch() {
  const kwInput = $('picker-keyword')
  const keyword = String(kwInput ? kwInput.value : state.picker.keyword || '').trim()
  if (!keyword) {
    log('请输入搜索关键词', 'err')
    return
  }
  const p = state.picker
  p.keyword = keyword
  p.tab = 'search'
  p.loading = true
  p.error = ''
  const token = ++p.token
  renderPickerBody()
  try {
    const body = await api.cloudSearch(keyword, 0, 20)
    if (token !== p.token) return
    const songs = Array.isArray(body?.result?.songs) ? body.result.songs : []
    p.songs = songs.map((s) => normalizeAddSong(s)).filter((s) => s.id)
    p.offset = songs.length
    p.hasMore = songs.length === 20
    await enrichPickerPrivileges(p.songs.map((s) => s.id))
    p.status = `关键词「${keyword}」：已加载 ${p.songs.length} 首`
  } catch (error) {
    if (token === p.token) p.error = error.message
  }
  if (token === p.token) p.loading = false
  renderPickerBody()
}

async function loadPickerSearchMore() {
  const p = state.picker
  if (p.loading || !p.hasMore) return
  p.loading = true
  const token = ++p.token
  try {
    const body = await api.cloudSearch(p.keyword, p.offset, 20)
    if (token !== p.token) return
    const songs = Array.isArray(body?.result?.songs) ? body.result.songs : []
    const seen = new Set(p.songs.map((s) => String(s.id)))
    for (const item of songs) {
      const s = normalizeAddSong(item)
      if (s.id && !seen.has(String(s.id))) {
        seen.add(String(s.id))
        p.songs.push(s)
      }
    }
    p.offset += songs.length
    p.hasMore = songs.length === 20
    await enrichPickerPrivileges(p.songs.map((s) => s.id))
    p.status = `关键词「${p.keyword}」：已加载 ${p.songs.length} 首`
  } catch (error) {
    if (token === p.token) p.error = error.message
  }
  if (token === p.token) p.loading = false
  renderPickerBody()
}

function renderPickerBody() {
  const bodyEl = $('picker-body')
  const moreBtn = $('picker-more')
  const statusEl = $('picker-status')
  const hint = $('picker-api-hint')
  if (!bodyEl) return
  const p = state.picker
  if (hint) {
    const hints = {
      search: 'GET /cloudsearch + GET /listentogether/multi/song/privilege/check',
      rcmd: 'GET /listentogether/multi/playlist/song/rcmd（裸数组推荐）+ GET /playlist/track/all（分页曲目，推荐置顶去重）',
      playlists: 'GET /user/playlist（歌单列表；specialType=5 是我喜欢的音乐）',
      playlistTracks: `GET /playlist/track/all?id=${p.selectedPlaylistId || ''}`,
    }
    hint.textContent = hints[p.tab] || ''
  }
  if (p.loading && !(p.tab === 'search' && p.songs.length) && !(p.tab === 'rcmd' && p.tracks.length)) {
    bodyEl.innerHTML = '<p class="meta">加载中…</p>'
    if (moreBtn) moreBtn.hidden = true
    if (statusEl) statusEl.textContent = '加载中…'
    return
  }
  if (p.error && !p.tracks.length && !p.songs.length) {
    bodyEl.innerHTML = `<p class="meta" style="color:var(--accent)">加载失败：${escapeHtml(p.error)}（可能需要登录态）</p>`
    if (moreBtn) moreBtn.hidden = true
    if (statusEl) statusEl.textContent = '加载失败'
    return
  }

  if (p.tab === 'playlists') {
    bodyEl.innerHTML = p.playlists.length
      ? p.playlists
          .map(
            (pl) => `<div class="picker-row" data-picker-playlist="${escapeHtml(String(pl.id))}" data-pl-name="${escapeHtml(pl.name)}" style="cursor:pointer">
          ${pl.coverImgUrl || pl.picUrl ? `<img src="${escapeHtml(imgUrl(pl.coverImgUrl || pl.picUrl, 80))}" alt="" />` : '<span></span>'}
          <div><div class="picker-title">${escapeHtml(pl.name)}${Number(pl.specialType) === 5 ? ' <span class="badge-rcmd">喜欢</span>' : ''}</div>
          <div class="picker-sub">${pl.trackCount ?? '-'} 首 · id=${escapeHtml(String(pl.id))}</div></div>
          <button type="button" data-picker-open-pl="${escapeHtml(String(pl.id))}" data-pl-name="${escapeHtml(pl.name)}">看曲目</button>
        </div>`,
          )
          .join('')
      : '<p class="meta">（暂无歌单）</p>'
    if (moreBtn) moreBtn.hidden = true
    if (statusEl) statusEl.textContent = p.status
    return
  }

  const list = p.tab === 'search' ? p.songs : p.tracks
  const rcmdIds = new Set((p.rcmdSongs || []).map((s) => String(s.id)))
  bodyEl.innerHTML = list.length
    ? list
        .map((s, index) => {
          const canRcmd = p.privileges ? p.privileges[s.id]?.canRcmd : undefined
          const restricted = canRcmd !== undefined && canRcmd !== true
          const isRcmd = rcmdIds.has(String(s.id))
          return `<div class="picker-row${restricted ? ' restricted' : ''}" data-key="${escapeHtml(s.id)}">
          ${s.coverUrl ? `<img src="${escapeHtml(imgUrl(s.coverUrl, 80))}" alt="" loading="lazy" />` : '<span></span>'}
          <div>
            <div class="picker-title">${isRcmd ? '<span class="badge-rcmd">荐</span>' : ''}${escapeHtml(s.name)}</div>
            <div class="picker-sub">${escapeHtml(s.artists.map((a) => a.name || a).filter(Boolean).join(' / '))}${
              isRcmd && s.rcmdTag ? ' · ' + escapeHtml(s.rcmdTag) : ''
            }</div>
          </div>
          <button type="button" data-picker-add="${escapeHtml(s.id)}" ${restricted ? 'disabled title="版权/权限受限（canRcmd!=true）"' : 'data-write="1"'}>${
            restricted ? '受限' : '推荐'
          }</button>
        </div>`
        })
        .join('')
    : `<p class="meta">${p.tab === 'search' ? '输入关键词点搜索（或回车）' : '（暂无歌曲）'}</p>`
  if (moreBtn) moreBtn.hidden = !p.hasMore || p.loading
  if (statusEl) statusEl.textContent = p.status || ''
}

// ── 动作绑定 ────────────────────────────────────────────────

const actions = {
  sample: () => loadSample(),
  simRoom: () => enterSimRoom(),
  simDrift: () => {
    if (!offlineSim || !state.offlineSim) {
      log('「注入进度偏差」只在离线活房间模式下有效（先点「离线活房间（免登录）」）')
      return
    }
    offlineSim.injectDrift(8)
    log('已向模拟服务端注入 +8s 进度偏差：观察本地播放器在下一秒硬 seek 对齐')
  },
  openPicker: () => openPickerModal('search'),
  closePicker: () => closePickerModal(),
  closeMemberCard: () => {
    state.memberCard.open = false
    renderMemberCard()
  },
  queueMore: async () => {
    await syncQueue({ append: true })
  },
  chatOlder: async () => {
    await syncChat({ older: true })
  },
  status: () => syncStatus(),
  heartbeat: () => syncHeartbeat(),
  queue: () => syncQueue(),
  members: () => syncMembers(),
  chat: () => syncChat(),
  songMeta: async () => {
    const songId = store.room.playback.song?.songId
    if (!songId) {
      log('没有歌曲 id', 'err')
      return
    }
    const body = await api.songDetail(songId)
    capture('songMeta', { songId }, body)
    // /song/detail(v3) 的 songs 在**顶层**（不是 data.songs）
    const song = (body?.songs || body?.data?.songs || [])[0]
    store.apply('songMeta', song || {}, {
      now: Date.now(),
      source: 'song/detail',
      songId: String(songId),
    })
  },
  im: () => connectIm(),
  inviteJoin: async () => {
    if (!canWrite({ allowObserver: true })) return
    const roomId = state.invite.roomId
    if (!roomId) {
      log('没有邀请链接里的 roomId', 'err')
      return
    }
    // 邀请链接给的 inviterUid 优先；没有就用落地页房主 / 房间成员兜底
    // 邀请链接明确带了邀请人 → 优先用它；否则先 0（官方客户端行为）
    const candidates = [
      state.invite.inviterUid,
      '0',
      store.room.inviterUid,
      store.room.members.list[0]?.uid,
    ].filter(Boolean)
    let lastError = ''
    for (const inviterUid of [...new Set(candidates)]) {
      const body = await api.matchAck(roomId, inviterUid, true)
      capture('matchAck', { roomId, inviterUid }, body)
      const data = body?.data || {}
      if (data.success !== false) {
        bumpEpoch()
        state.mode = 'member'
        state.roomId = roomId
        state.chatRoomId = data.multiLtRoomSnapshot?.multiRoomInfoDTO?.chatRoomId || ''
        store.apply('status', body, {
          now: Date.now(),
          source: 'match/ack',
        })
        log(`已通过邀请加入房间 ${roomId}`)
        await syncStatus().catch(() => {})
        startTimer()
        render()
        return
      }
      lastError = data.failedMsg || data.failedType || body?.msg || '未知'
    }
    log(`加入失败：${lastError}`, 'err')
  },
  observe: () => {
    const roomId = $('observe-room').value.trim()
    if (!roomId) {
      log('需要 roomId', 'err')
      return
    }
    return observe(roomId, $('observe-chat').value.trim())
  },
  match: () => {
    if (state.offlineSim) {
      log('离线模拟房间不进真实匹配池（点「离线样例（静态）」退出模拟）')
      return
    }
    if (!canWrite()) return
    return runMatch(Number($('match-seconds').value) || 60)
  },
  matchCancel: async () => {
    stopMatchListeners()
    state.matchActive = false
    await api.matchCancel().catch(() => {})
    log('已手动取消匹配并关闭事件监听')
    render()
  },
  createRoom: async () => {
    if (state.offlineSim) {
      log('当前在离线模拟房间：点「离线样例（静态）」或重新加载页面即可退出模拟，再对真实账号建房')
      return
    }
    if (!canWrite()) return
    const songId = $('create-song-id').value.trim()
    const type = $('create-type').value || '1'
    if (!songId) {
      log('建房需要初始歌曲 id', 'err')
      return
    }
    const body = await api.roomCreate({ type, songId })
    capture('roomCreate', { type, songId }, body)
    const info = body?.data?.multiLtRoomSnapshot?.multiRoomInfoDTO || {}
    if (!info.roomId) {
      log(
        '建房失败：' +
          (body?.data?.failedMsg || body?.msg || body?.message || '未知'),
        'err',
      )
      return
    }
    bumpEpoch()
    state.mode = 'member'
    state.roomId = info.roomId
    state.chatRoomId = info.chatRoomId || ''
    store.apply('status', body, { now: Date.now(), source: 'room/create' })
    log(`已创建房间 ${info.roomId}（${type === '2' ? '公房' : '私房'}）`)
    await syncStatus().catch(() => {})
    await Promise.all([
      syncMembers().catch(() => {}),
      syncChat().catch(() => {}),
    ])
    startTimer()
    render()
  },
  join: async () => {
    if (state.offlineSim) {
      log('当前在离线模拟房间，「加入」只针对真实房间（先点「离线样例（静态）」退出模拟）')
      return
    }
    // 加入房间是写操作，但它是「旁观 → 成员」的转换，所以允许在旁观态触发
    if (!canWrite({ allowObserver: true })) return
    const roomId = store.room.roomId
    if (!roomId) {
      log('没有房间：先旁观或匹配一个', 'err')
      return
    }
    // inviterUid 不是随便填的：填无效 uid 会返回 MULTI_ACK_MATCH_INVALID。
    // 依次尝试：落地页房主 → 房间成员里的任意一人 → 0（最后兜底）。
    // 顺序有讲究：**先试 0**——官方客户端匹配 ack 固定传 0（不 @ 任何人）；
    // 传真实 uid 服务端会生成「来啦！ @ 邀请人」入场消息，而匹配房的 creator
    // 可能是「一起听官方号」，传它就会 @ 到官方号。分享/历史房间才需要有效 uid。
    const candidates = [
      '0',
      store.room.inviterUid,
      store.room.members.list[0]?.uid,
    ].filter(Boolean)
    const tried = []
    let lastError = ''
    for (const inviterUid of [...new Set(candidates)]) {
      const body = await api.matchAck(roomId, inviterUid, true)
      capture('matchAck', { roomId, inviterUid }, body)
      const data = body?.data || {}
      if (data.success !== false) {
        bumpEpoch()
        state.mode = 'member'
        log(
          `已加入房间 ${roomId}（inviterUid=${inviterUid}）：心跳与队列同步已启动`,
        )
        await syncStatus().catch(() => {})
        await Promise.all([
          syncMembers().catch(() => {}),
          syncChat().catch(() => {}),
        ])
        startTimer()
        render()
        if (state.chatRoomId) connectIm().catch(() => {})
        return
      }
      tried.push(inviterUid)
      lastError = data.failedMsg || data.failedType || body?.msg || '未知'
    }
    log(
      `加入失败（试过 inviterUid: ${tried.join(', ')}）：${lastError}`,
      'err',
    )
  },
  exit: async () => {
    if (state.offlineSim) {
      leaveSimMode()
      store.reset()
      state.mode = 'none'
      state.roomId = ''
      state.chatRoomId = ''
      await loadSample()
      log('已退出离线模拟房间')
      return
    }
    if (!canWrite()) return
    const roomId = store.room.roomId
    if (!roomId) {
      log('当前不在房间里', 'err')
      return
    }
    im.dispose('退出房间') // 聊天室随退房被服务端关掉，先断本地连接
    stopMatchListeners()
    state.matchActive = false
    const body = await api.matchExit(roomId)
    capture('matchExit', { roomId }, body)
    if (body?.code !== 200) {
      log('退出失败：' + (body?.msg || body?.message || '未知'), 'err')
      return
    }
    stopTimer()
    bumpEpoch()
    store.reset()
    state.mode = 'none'
    state.roomId = ''
    state.chatRoomId = ''
    log('已退出房间 ' + roomId)
    render()
  },
  songOp: async (op) => {
    if (!canWrite()) return
    const roomId = store.room.roomId
    const code = { top: SONG_OPERATE.TOP, delete: SONG_OPERATE.DELETE }[op.op]
    if (!code || !roomId) return
    const body = await runSongOperate(code, {
      requested: { songId: op.songId, bizId: op.bizId || '' },
    })
    if (!body || body?.data?.result === false) return
    log(`${op.op === 'top' ? '顶歌' : '删除'}成功：${op.songId}`)
    await syncQueue().catch(() => {})
    await syncPlayed().catch(() => {})
  },
  addSong: async () => {
    const ok = await quickAddSong($('add-song-id').value)
    if (ok) $('add-song-id').value = ''
  },
  cutSong: async () => {
    if (!canWrite()) return
    // operate=4 切掉**服务端当前曲**：song-op.mjs 用 view.nowPlaying，不受本地 ahead 影响
    const body = await runSongOperate(SONG_OPERATE.CUT)
    if (!body || body?.data?.result === false) return
    log('切歌请求已受理：' + (body?.data?.toast || '等服务端切换并推 30000 帧'))
    setTimeout(() => {
      syncStatus().catch(() => {})
      syncQueue().catch(() => {})
    }, 800)
  },
  topCurrentSong: async () => {
    if (!canWrite()) return
    const body = await runSongOperate(SONG_OPERATE.TOP)
    if (!body || body?.data?.result === false) return
    log('已 UP 服务端当前曲')
    await syncQueue().catch(() => {})
  },
  heartSong: async () => {
    if (!canWrite()) return
    const view = store.view()
    const songId = view.nowPlaying.songId
    if (!songId || !store.room.roomId) {
      log('红心需要：房间 + 服务端当前歌曲', 'err')
      return
    }
    // 官方红心链路：先 /song/like 写账号喜欢列表，成功后再发 operate=5 房间广播
    const likeBody = await api.songLike(songId, true)
    capture('songLike', { songId }, likeBody)
    if (likeBody?.code !== 200) {
      log('红心喜欢失败：' + (likeBody?.msg || likeBody?.message || '未知'), 'err')
      return
    }
    const body = await runSongOperate(SONG_OPERATE.RED_HEART)
    log(`已红心「${view.nowPlaying.title || songId}」：账号喜欢已写入` + (body ? '，房间红心广播已发送' : ''))
  },
  played: async () => syncPlayed(),
  playToggle: () => player.toggle(),
  forceSync: () => {
    const result = player.align(store.room.playback, { force: true })
    if (result.action === 'skip') {
      log('没有可用的服务端进度（样本太旧或还没进房）', 'err')
    }
  },
  volume: (value) => player.setVolume(Number(value)),
  imDisconnect: () => {
    im.dispose('手动断开')
    log('已断开 IM')
  },
  toggleEmoji: () => {
    state.emoji.open = !state.emoji.open
    if (state.emoji.open) ensureStickerGroups()
    renderEmojiPanel()
  },
  emojiMore: () => {
    const groupId = activeEmojiGroupId()
    if (groupId) loadStickerGroupPage(groupId, true)
  },
  chatSend: async () => {
    if (!canWrite()) return
    const text = $('chat-text').value.trim()
    const roomId = store.room.roomId
    const chatRoomId = store.room.chatRoomId
    if (!text || !roomId || !chatRoomId) {
      log('发言需要：房间、聊天室号、文本', 'err')
      return
    }
    // 乐观上屏：先插入本地消息，失败撤回并还原输入框
    const localId = `local_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    const author = localAuthor()
    store.apply('localChat', {
      message: { id: localId, ...author, text, ts: Date.now() },
    })
    $('chat-text').value = ''
    try {
      const body = await api.chatSend({ roomId, chatRoomId, text })
      capture('chatSend', { roomId }, body)
      log('已发送：' + text)
      scheduleChatReconcile()
      if (state.offlineSim) await syncChat()
    } catch (error) {
      store.apply('localChatRemove', { id: localId })
      if (!$('chat-text').value) $('chat-text').value = text
      log('发送失败（已撤回本地消息）：' + error.message, 'err')
    }
  },
  likeSong: async () => {
    if (!canWrite()) return
    const roomId = store.room.roomId
    const song = store.room.playback.song
    if (!roomId || !song || !song.songId) {
      log('点赞需要：房间 + 当前歌曲（先拉快照）', 'err')
      return
    }
    const body = await api.songOperate(roomId, 3, {
      songId: song.songId,
      bizId: song.songBizId || 0,
    })
    capture('songOperate', { roomId, operate: 3 }, body)
    log('已点赞：' + (store.room.playback.songMeta?.title || song.songId))
  },
  toggleTimer: () => {
    if (state.timer) {
      stopTimer()
      log('已暂停定时同步')
    } else {
      startTimer()
      log('已恢复定时同步')
    }
    render()
  },
}

function bind() {
  for (const [name, handler] of Object.entries(actions)) {
    const button = document.querySelector(`[data-action="${name}"]`)
    if (button) {
      button.addEventListener('click', () => runAction(name, handler))
    }
  }

  // 候选房号里的「旁观」按钮
  // 队列里的顶歌 / 删除 / 切歌
  $('queue-list').addEventListener('click', (event) => {
    const button = event.target.closest('[data-op]')
    if (!button) return
    actions.songOp({
      op: button.getAttribute('data-op'),
      songId: button.getAttribute('data-song'),
      bizId: button.getAttribute('data-biz'),
    })
  })

  // 表情面板：tab 切换 + 点文字表情插入 / 点贴纸直接发
  const emojiTabs = $('emoji-tabs')
  if (emojiTabs) {
    emojiTabs.addEventListener('click', (event) => {
      const button = event.target.closest('[data-emoji-tab]')
      if (!button) return
      selectEmojiTab(button.getAttribute('data-emoji-tab'))
    })
  }
  const emojiGrid = $('emoji-grid')
  if (emojiGrid) {
    emojiGrid.addEventListener('click', (event) => {
      const textButton = event.target.closest('[data-emoji-text]')
      if (textButton) {
        appendTextEmoji(textButton.getAttribute('data-emoji-text'))
        return
      }
      const stickerButton = event.target.closest('[data-emoji-sticker]')
      if (!stickerButton) return
      const index = Number(stickerButton.getAttribute('data-emoji-sticker'))
      const item = state.emoji.items[index]
      if (item) sendSticker(item)
    })
  }

  $('candidate-list').addEventListener('click', (event) => {
    const joinButton = event.target.closest('[data-join]')
    if (joinButton) {
      const roomId = joinButton.getAttribute('data-join')
      // 先旁观这个房间（拿到 inviterUid），再加入
      observe(roomId, '')
        .then(() => actions.join())
        .catch((error) => log('加入失败：' + error.message, 'err'))
      return
    }
    const button = event.target.closest('[data-observe]')
    if (!button) return
    const roomId = button.getAttribute('data-observe')
    const chatRoomId = button.getAttribute('data-chat')
    $('observe-room').value = roomId
    $('observe-chat').value = chatRoomId || ''
    observe(roomId, chatRoomId)
      .then(() => {
        log(`开始旁观 ${roomId}`)
        if (!state.writeEnabled) {
          log('想加入这个房间？先勾上「允许写操作」', 'err')
        }
        startTimer()
      })
      .catch((error) => log('旁观失败：' + error.message, 'err'))
  })

  const writeToggle = $('write-toggle')
  if (writeToggle) {
    writeToggle.checked = state.writeEnabled
    writeToggle.addEventListener('change', () => {
      state.writeEnabled = writeToggle.checked
      localStorage.setItem('lt_write', state.writeEnabled ? '1' : '0')
      log(state.writeEnabled ? '已开启写操作' : '已切回只读模式')
      refreshWriteButtons()
    })
  }

  const volume = $('volume')
  if (volume) {
    volume.addEventListener('input', () =>
      player.setVolume(Number(volume.value) / 100),
    )
    player.setVolume(Number(volume.value) / 100)
  }

  $('cookie').value = localStorage.getItem('lt_cookie') || ''
  $('save-cookie').addEventListener('click', () => {
    const value = $('cookie').value.trim()
    localStorage.setItem('lt_cookie', value)
    api.state.cookie = value
    log(value ? 'cookie 已保存到 localStorage' : 'cookie 已清空')
    detectAuth().then(() => {
      if (!state.auth.loggedIn) return
      if (state.mode === 'member' || state.mode === 'observer') return
      restoreSession()
    })
  })
  api.state.cookie = $('cookie').value.trim()

  $('export').addEventListener('click', () => {
    const blob = new Blob(
      [record.map((item) => JSON.stringify(item)).join('\n')],
      { type: 'application/x-ndjson' },
    )
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = `listen-together-${Date.now()}.jsonl`
    link.click()
    URL.revokeObjectURL(link.href)
    log(`已导出 ${record.length} 条录制记录`)
  })

  $('clear').addEventListener('click', () => {
    leaveSimMode()
    record.length = 0
    store.reset()
    state.candidates = []
    log('已清空录制与模型')
  })

  // 点成员看推荐详情卡片（room/user/info）
  const memberList = $('member-list')
  if (memberList) {
    memberList.addEventListener('click', (event) => {
      const row = event.target.closest('[data-member-uid]')
      if (!row) return
      const uid = row.getAttribute('data-member-uid')
      const member = store.room.members.list.find((m) => m.uid === uid) || {}
      openMemberCard(uid, member)
    })
  }

  // 聊天里的「加歌」按钮（推荐/互动卡片或富文本深链 songId）
  const chatListEl = $('chat-list')
  if (chatListEl) {
    chatListEl.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-card-add]')
      if (!btn) return
      event.stopPropagation()
      quickAddSong(btn.getAttribute('data-card-add'))
    })
  }

  // 弹层背景点击关闭 / Esc 关闭
  for (const id of ['member-modal', 'picker-modal']) {
    const modal = $(id)
    if (modal) {
      modal.addEventListener('click', (event) => {
        if (event.target !== modal) return
        if (id === 'member-modal') actions.closeMemberCard()
        else closePickerModal()
      })
    }
  }
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (state.picker.open) closePickerModal()
      if (state.memberCard.open) actions.closeMemberCard()
    }
  })

  // 选歌面板交互（tab / 搜索 / 加载更多 / 点歌行推荐 / 选歌单）
  for (const btn of document.querySelectorAll('[data-picker-tab]')) {
    btn.addEventListener('click', () =>
      selectPickerTab(btn.getAttribute('data-picker-tab')),
    )
  }
  const pickerSearchBtn = $('picker-search-btn')
  if (pickerSearchBtn) pickerSearchBtn.addEventListener('click', runPickerSearch)
  const pickerKeyword = $('picker-keyword')
  if (pickerKeyword) {
    pickerKeyword.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') runPickerSearch()
    })
  }
  const pickerMoreBtn = $('picker-more')
  if (pickerMoreBtn) {
    pickerMoreBtn.addEventListener('click', () => {
      const p = state.picker
      if (p.tab === 'search') loadPickerSearchMore()
      else if (p.tab === 'rcmd') loadRcmdPlaylistPage(true)
      else if (p.tab === 'playlistTracks' || p.tab === 'playlists') {
        if (p.selectedPlaylistId) {
          loadPlaylistTracksPage(
            p.selectedPlaylistId,
            p.selectedPlaylistName,
            true,
          )
        }
      }
    })
  }
  const pickerBody = $('picker-body')
  if (pickerBody) {
    pickerBody.addEventListener('click', (event) => {
      const addBtn = event.target.closest('[data-picker-add]')
      if (addBtn) {
        event.stopPropagation()
        if (!canWrite()) return
        addBtn.disabled = true
        quickAddSong(addBtn.getAttribute('data-picker-add')).finally(() => {
          addBtn.disabled = false
        })
        return
      }
      const openPl = event.target.closest('[data-picker-open-pl]')
      const rowPl = event.target.closest('[data-picker-playlist]')
      const target = openPl || rowPl
      if (target) {
        const id =
          target.getAttribute('data-picker-open-pl') ||
          target.getAttribute('data-picker-playlist')
        const name =
          target.getAttribute('data-pl-name') ||
          target.textContent.trim().slice(0, 20)
        loadPlaylistTracksPage(id, name, false)
      }
    })
  }

  // 本地进度条拖动跳转
  const seekBar = $('seek-bar')
  if (seekBar) {
    seekBar.addEventListener('input', () => {
      seekDragging = true
      const durMs = player.durationMs ? player.durationMs() : 0
      const text = $('local-progress-text')
      if (text && durMs) {
        const targetSec = (Number(seekBar.value) / 1000) * (durMs / 1000)
        text.textContent = `${fmtTime(targetSec * 1000)} / ${fmtTime(durMs)}`
      }
    })
    const commitSeek = () => {
      if (!seekDragging) return
      seekDragging = false
      const durMs = player.durationMs ? player.durationMs() : 0
      if (durMs) {
        const targetSec = (Number(seekBar.value) / 1000) * (durMs / 1000)
        if (player.seekTo(targetSec)) {
          log(`本地手动跳转到 ${targetSec.toFixed(1)}s`)
        }
      }
    }
    seekBar.addEventListener('change', commitSeek)
    seekBar.addEventListener('pointerup', commitSeek)
  }

  // 已播排序切换
  const playedSort = $('played-sort')
  if (playedSort) {
    playedSort.addEventListener('change', () => {
      state.playedSort = Number(playedSort.value) || 1
      syncPlayed().catch((error) => log('已播刷新失败：' + error.message, 'err'))
    })
  }

  // 聊天输入框回车直接发送
  const chatInput = $('chat-text')
  if (chatInput) {
    chatInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault()
        actions.chatSend().catch(() => {})
      }
    })
  }

  // 调试面板展开时刷新一次大 JSON
  const debugDetails = $('model') && $('model').closest('details')
  if (debugDetails) {
    debugDetails.addEventListener('toggle', () => renderDebug())
  }
}

function render() {
  renderRoom()
  renderInvite()
  renderDebug()
  renderEmojiPanel()
  refreshWriteButtons()
}

store.subscribe(() => {
  render()
  // 模型变了 → 更新本地播放列表，并按服务端进度做一次对齐判断
  player.applyModel(store.view())
  player.align(store.room.playback)
  const songId = store.room.playback.song?.songId
  if (songId && !store.room.playback.songMeta) syncSongMeta(songId)
  if (songId && state.lyrics.songId !== String(songId)) syncLyrics(songId)
})
bind()
render()
initEmoji()

// 本地轻量 tick（250ms）：推进离线虚拟时钟 + 本地进度显示 + 歌词当前行高亮
setInterval(() => {
  player.tick()
  renderLocalProgress()
  renderLyrics()
}, 250)

// URL 参数：?observe=<roomId>&chat=<chatRoomId> 直接进入旁观模式
//（可分享的链接；不带参数时默认加载离线样例）
const params = new URLSearchParams(location.search)
// 自建/离线时可用 ?sdk=<url> 覆盖云信 SDK 地址
if (params.get('sdk')) window.LT_SDK_URL = params.get('sdk')
const observeRoomId = params.get('observe')
if (observeRoomId) {
  $('observe-room').value = observeRoomId
  $('observe-chat').value = params.get('chat') || ''
  observe(observeRoomId, params.get('chat') || '')
    .then(() => {
      log(`已在旁观 ${observeRoomId}`)
      startTimer()
      if (params.get('chat')) connectIm().catch(() => {})
      // ?join=1：旁观后直接加入（写操作，仍需先开写开关）
      if (params.get('join')) actions.join()
    })
    .catch((error) => log('旁观失败：' + error.message, 'err'))
} else {
  log('就绪：默认是离线样例，可切「我的房间」或「旁观」')
}

// 邀请链接：?invite=<roomId>&inviterUid=<uid>
// 走落地页预览（房主 / 在场的人 / 在播的歌）+ 一个显眼的「加入」按钮
const inviteRoomId = params.get('invite') || params.get('roomId') || ''
state.invite = {
  roomId: inviteRoomId,
  inviterUid: params.get('inviterUid') || '',
}

// 启动顺序很重要：**先**判登录态并尝试恢复「已在房间里」的房间，
// 确实没有房间时才加载离线样例——否则样例会把刚恢复的真实房间覆盖掉。
if (params.get('sim') === '1') {
  enterSimRoom().catch((error) => log('进入离线活房间失败：' + error.message, 'err'))
} else {
detectAuth().then(async () => {
  if (inviteRoomId) {
    await observe(inviteRoomId, '')
    log('这是邀请链接：确认后点「加入这个房间」')
    return
  }
  if (params.get('observe')) return
  if (state.auth.loggedIn) {
    const restored = await restoreSession()
    if (restored) return
  }
  await loadSample().catch((error) => log('样例加载失败：' + error.message, 'err'))
})
}
