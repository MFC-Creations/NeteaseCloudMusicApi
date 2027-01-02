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
const player = createPlayer({
  api,
  onLog: (message, kind) => log(message, kind),
  onState: () => renderPlayer(),
})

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

async function syncQueue() {
  const roomId = store.room.roomId
  if (!roomId) return
  const body = await withEpoch(() => api.waitSongList(roomId, { size: 50 }))
  if (!body) return
  capture('queue', { roomId }, body)
  store.apply('queue', body, { now: Date.now(), source: 'wait/song/list' })
  state.lastSync.queue = Date.now()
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

async function syncChat() {
  const roomId = store.room.roomId
  if (!roomId) return
  const options = { direction: 0, size: 50 }
  // 特殊房走 /multi/special/msg/history
  if (store.room.specialOperate) options.specialOperate = true
  const body = await withEpoch(() => api.msgHistory(roomId, options))
  if (!body) return
  capture('chat', { roomId }, body)
  store.apply('chat', body, { now: Date.now(), source: 'match/msg/history' })
  state.lastSync.chat = Date.now()
}

/**
 * 旁观一个房间：四个接口都不需要加入房间，但**都需要登录态**。
 *
 * 未登录时只有 `landing/info` 能拿到（房主 + 在场的人 + 在播的歌），其余返回 301。
 * 所以这里按「能拿多少拿多少」处理：成功项 apply 进模型，失败项记下来显示。
 */
async function observe(roomId, chatRoomId) {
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
async function loadSample() {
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
async function runMatch(seconds = 60) {
  const songId = $('song-id').value.trim()
  if (!songId) {
    log('需要歌曲 id', 'err')
    return
  }
  await api.matchEnter(songId)
  log('已进匹配池，等待候选…')
  const deadline = Date.now() + seconds * 1000
  const seen = new Set(state.candidates.map((c) => c.roomId))
  while (Date.now() < deadline) {
    const body = await withEpoch(() => api.matchPoll({ wait: 15, ack: false }))
    if (!body) return
    capture('matchPoll', { songId }, body)
    store.apply('match', body, { now: Date.now(), source: 'match/poll' })
    for (const event of body?.data?.events || []) {
      if (!event.roomId || seen.has(event.roomId)) continue
      seen.add(event.roomId)
      state.candidates.push(event)
      log(`候选房 ${event.roomId}（chatRoomId ${event.chatRoomId || '-'}）`)
    }
    render()
    await new Promise((resolve) => setTimeout(resolve, 2000))
  }
  await api.matchCancel().catch(() => {})
  log('已取消匹配')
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
      await syncChat()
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
    await syncChat()
    // 消息异步落库：稍后再拉一次（IM 也会推）
    setTimeout(() => syncChat().catch(() => {}), 900)
  } catch (error) {
    log('贴纸发送失败：' + error.message, 'err')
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
    const url = np.coverUrl || ''
    cover.src = url
    cover.style.display = url ? '' : 'none'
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

  // 队列
  const queueRows = view.queue.length
    ? view.queue
        .map(
          (item) => `<li>
        ${item.coverUrl ? `<img class="cover" src="${escapeHtml(item.coverUrl)}" alt="" />` : ''}
        <span class="qt">${escapeHtml(item.title || item.songId)}</span>
        <span class="qa">${escapeHtml((item.artists || []).join(' / '))}</span>
        <span class="qm">${escapeHtml(item.nickname || '')} 顶${item.upCnt || 0} 赞${item.zanCnt || 0}</span>
        <span class="ops">
          <button data-op="top" data-song="${escapeHtml(item.songId)}" data-biz="${escapeHtml(item.bizId)}" data-write="1">顶歌</button>
          <button data-op="delete" data-song="${escapeHtml(item.songId)}" data-biz="${escapeHtml(item.bizId)}" data-write="1">删除</button>
          <button data-op="cut" data-song="${escapeHtml(item.songId)}" data-biz="${escapeHtml(item.bizId)}" data-write="1">切歌</button>
        </span>
      </li>`,
        )
        .join('')
    : // 队列没拉全时，快照里的 nextSongs 只是 4 首预览，单独标出来
      (view.queuePreview || [])
        .map(
          (item) => `<li class="preview">
        <span class="qt">${escapeHtml(item.songId)}</span>
        <span class="qa">（快照预览，未知歌名）</span>
      </li>`,
        )
        .join('')
  $('queue-list').innerHTML = queueRows || '<li class="empty">（空）</li>'
  $('queue-meta').textContent = view.queue.length
    ? `${view.queue.length} 首 · 完整=${view.queueComplete ? '是' : '否'}`
    : `只有快照里的 ${(view.queuePreview || []).length} 首预览（拉 /wait/song/list 才是全量）`

  // 已播列表（模型里有数据，这里补上渲染与刷新入口）
  $('played-list').innerHTML = view.played.length
    ? view.played
        .map(
          (item) => `<li>
        ${item.coverUrl ? `<img class="cover" src="${escapeHtml(item.coverUrl)}" alt="" />` : ''}
        <span class="qt">${escapeHtml(item.title || item.songId)}</span>
        <span class="qa">${escapeHtml((item.artists || []).join(' / '))}</span>
        <span class="qm">${escapeHtml(item.nickname || '')} 赞${item.zanCnt || 0}</span>
      </li>`,
        )
        .join('')
    : '<li class="empty">（还没有已播记录）</li>'
  $('played-meta').textContent = `${view.played.length} 首 · 完整=${
    view.playedComplete ? '是' : '否'
  }`

  // 成员
  $('member-list').innerHTML = view.members.length
    ? view.members
        .map(
          (member) => `<li>
        <img class="avatar" src="${escapeHtml(member.avatar || '')}" alt="" />
        <span class="mn">${escapeHtml(member.nickname || member.uid)}</span>
        <span class="mm">点歌 ${member.rcmdSongCount ?? '-'} · 赞 ${member.likeCount ?? '-'}</span>
      </li>`,
        )
        .join('')
    : '<li class="empty">（空）</li>'
  $('member-meta').textContent = `在线 ${view.onlineCount}${
    view.totalCount ? ' / 总 ' + view.totalCount : ''
  } · 名单完整=${view.membersComplete ? '是' : '否（只是部分成员）'}`

  // 聊天
  $('chat-list').innerHTML = view.chat.length
    ? view.chat
        .map((message) => {
          const isInteraction = Boolean(message.interactType)
          const text = resolveChatText(message, state.auth.uid)
          const stickerUrl = message.emoji ? emojiImageUrl(message.emoji) : ''
          const kind = isInteraction
            ? 'interaction'
            : message.emoji
              ? 'emoji'
              : 'text'
          const extra = message.song
            ? `《${escapeHtml(message.song.title || message.song.songId)}》`
            : ''
          // 贴纸消息：有图片地址就渲染大图（降级文案不重复显示）；
          // 否则按普通文本处理（含 `[表情名]` 行内替换）。
          const body = stickerUrl
            ? `<span class="ct"><img class="chat-sticker" src="${escapeHtml(
                stickerUrl,
              )}" alt="${escapeHtml(
                message.emoji?.emojiName || text || '表情',
              )}" title="${escapeHtml(text || '表情')}" loading="lazy" /></span>`
            : `<span class="ct">${formatEmojiText(
                text,
                state.emoji.map,
                escapeHtml,
              )}</span>`
          return `<li class="${kind}">
        <span class="cu">${escapeHtml(message.nickname || message.uid)}</span>
        ${body}
        ${extra ? `<span class="cs">${extra}</span>` : ''}
        <span class="cTime">${message.ts ? new Date(message.ts).toLocaleTimeString() : ''}</span>
      </li>`
        })
        .join('')
    : '<li class="empty">（还没有消息）</li>'
  $('chat-meta').textContent = `${view.chat.length} 条 · 历史完整=${
    view.chatComplete ? '是' : '否'
  }`
  // 新消息在底部，渲染后自动滚过去
  const chatList = $('chat-list')
  if (chatList) chatList.scrollTop = chatList.scrollHeight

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

  // 候选房号
  $('candidate-list').innerHTML = state.candidates.length
    ? state.candidates
        .map(
          (c) => `<li class="candidate">
        <code class="croom">${escapeHtml(c.roomId)}</code>
        <span class="qm">chatRoomId ${escapeHtml(c.chatRoomId || '-')} · 房主 ${escapeHtml(c.creatorId || '-')}</span>
        <button data-observe="${escapeHtml(c.roomId)}" data-chat="${escapeHtml(c.chatRoomId || '')}">旁观</button>
        <button data-join="${escapeHtml(c.roomId)}" data-write="1" data-observer-ok="1">加入</button>
      </li>`,
        )
        .join('')
    : '<li class="empty">（还没有候选）</li>'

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

function renderDebug() {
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

/** 当前播的歌变了就补一次歌名/封面（快照只给 id）。 */
async function syncSongMeta(songId) {
  if (!songId || state.metaSongId === songId) return
  state.metaSongId = songId
  try {
    const body = await api.songDetail(songId)
    // /song/detail(v3) 的 songs 在**顶层**
    const song = (body?.songs || body?.data?.songs || [])[0]
    if (song) {
      store.apply('songMeta', song, { now: Date.now(), source: 'song/detail' })
    }
  } catch (error) {
    log('取歌名失败：' + error.message, 'err')
  }
}

// ── 动作绑定 ────────────────────────────────────────────────

const actions = {
  sample: () => loadSample(),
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
    if (!canWrite()) return
    return runMatch(Number($('match-seconds').value) || 60)
  },
  createRoom: async () => {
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
    if (!canWrite()) return
    const roomId = store.room.roomId
    if (!roomId) {
      log('当前不在房间里', 'err')
      return
    }
    im.dispose('退出房间') // 聊天室随退房被服务端关掉，先断本地连接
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
    const songId = op.songId
    const bizId = op.bizId || 0
    if (!roomId || !songId) {
      log('操作需要房间和歌曲', 'err')
      return
    }
    const code = { top: 2, delete: 7, cut: 4, like: 3 }[op.op]
    if (!code) return
    const body = await api.songOperate(roomId, code, { songId, bizId })
    capture('songOperate', { roomId, operate: code, songId }, body)
    const result = body?.data?.result
    if (result === false) {
      log('操作失败：' + (body?.data?.failedMsg || body?.msg || '未知'), 'err')
      return
    }
    const label = { top: '顶歌', delete: '删除', cut: '切歌', like: '点赞' }[op.op]
    log(`${label}成功：${songId}`)
    await syncQueue().catch(() => {})
    await syncPlayed().catch(() => {})
  },
  addSong: async () => {
    if (!canWrite()) return
    const roomId = store.room.roomId
    const songId = $('add-song-id').value.trim()
    if (!roomId || !songId) {
      log('加歌需要房间和歌曲 id', 'err')
      return
    }
    // 先查能不能被推荐（多人一起听的歌有版权限制）
    const check = await api.songPrivilegeCheck(JSON.stringify([songId]))
    const priv = check?.data?.songPirviledgeMap?.[songId] || {}
    if (priv.canRcmd === false) {
      log('这首歌不能多人一起听（canRcmd=false）', 'err')
      return
    }
    const body = await api.songOperate(roomId, 1, { songId, bizId: 0 })
    capture('songOperate', { roomId, operate: 1, songId }, body)
    if (body?.data?.result === false) {
      log('加歌失败：' + (body?.data?.failedMsg || body?.msg || '未知'), 'err')
      return
    }
    log('已加歌：' + songId)
    $('add-song-id').value = ''
    await syncQueue().catch(() => {})
  },
  played: async () => {
    const roomId = store.room.roomId
    if (!roomId) return
    const body = await withEpoch(() => api.playedSongList(roomId, { sort: 2, size: 50 }))
    if (!body) return
    capture('played', { roomId }, body)
    store.apply('played', body, { now: Date.now(), source: 'played/song/list' })
    state.lastSync.played = Date.now()
  },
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
    const body = await api.chatSend({ roomId, chatRoomId, text })
    capture('chatSend', { roomId }, body)
    $('chat-text').value = ''
    log('已发送：' + text)
    await syncChat()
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
    record.length = 0
    store.reset()
    state.candidates = []
    log('已清空录制与模型')
  })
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
})
bind()
render()
initEmoji()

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
