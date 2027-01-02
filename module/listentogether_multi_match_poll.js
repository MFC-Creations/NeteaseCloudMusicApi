// 一起听 多人-匹配事件（HTTP 轮询 + musicLink WebSocket 桥接）
//
// 2027-01 上游变更：`/api/im/service/link/info` 下发 `openPolling: false`，
// HTTP 轮询 `/api/im/service/polling/msg` 返回 `closePolling: true`、0 条消息；
// 匹配通知改走 `linkAddress` 里的 `wss://msg.music.163.com/notify?token=...`
// WebSocket（URL 自带 token，连接时不需要 Cookie 头）。
//
// 为保持现有调用方契约不变，本接口自动适配两条通道：
//   1. HTTP `polling/msg` 优先（上游若仍开启轮询则照常返回）；
//   2. 一旦上游返回 `closePolling: true`（或显式 `channel=musiclink`），自动改连
//      musicLink WebSocket 监听剩余 `wait` 秒（`wait=0` 时默认监听 8s；传
//      `musicLink=false` 可关闭该桥接，退回立即返回空列表）。
//
// 返回的 `data.events[]` 两种通道形状完全一致（`{type:'ready'|'failed', roomId, ...}`），
// 并新增 `data.channel`（`'polling' | 'musicLink'`）标明本次实际使用的通道。
// 拿到 roomId 后调 `/listentogether/multi/match/ack` 确认加入即可（inviterUid 顺序见 home.md）。
const { serviceOption, scene } = require('../util/im-service.js')
const {
  LISTEN_SCENE,
  msgList,
  matchEvent,
  needsAck,
  ackIds,
} = require('../util/im-polling.js')
const { linkAddresses, matchEventFromFrame } = require('../util/musiclink.js')
const { toBoolean } = require('../util')

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const pollInterval = (polling) => {
  const info = (polling && (polling.body || {}).data) || {}
  const seconds = Number(info.pollingIntervalSeconds) || 10
  return Math.min(Math.max(seconds, 3), 30) * 1000
}

/**
 * 在 musicLink WebSocket 上监听一段时间并收集匹配事件（随时保证关闭连接，不泄漏句柄）。
 *
 * @param {object} deps
 * @param {string} deps.url
 * @param {Function} deps.WebSocketImpl
 * @param {number} deps.budgetMs 最长监听毫秒数
 * @param {number} deps.limit 收到多少个事件即可提前返回
 */
function collectMusicLinkEvents({
  url,
  WebSocketImpl,
  budgetMs,
  batchMs = 800,
  limit = 10,
}) {
  return new Promise((resolve, reject) => {
    let settled = false
    let ws = null
    const events = []
    const ids = new Set()
    let firstEventAt = 0
    let finishTimer = null
    let deadlineTimer = null

    const finish = (error) => {
      if (settled) return
      settled = true
      clearTimeout(finishTimer)
      clearTimeout(deadlineTimer)
      try {
        if (ws) ws.close()
      } catch {
        // ignore
      }
      if (error) reject(error)
      else resolve(events)
    }

    deadlineTimer = setTimeout(() => finish(), Math.max(500, budgetMs))
    try {
      ws = new WebSocketImpl(url)
    } catch (error) {
      finish(error)
      return
    }

    ws.addEventListener('open', () => {})
    ws.addEventListener('message', (ev) => {
      const parsed = matchEventFromFrame(ev.data)
      if (!parsed) return
      const key = String(parsed.id || parsed.roomId || parsed.failedType || '')
      if (key && ids.has(key)) return
      if (key) ids.add(key)
      events.push(parsed)
      if (!firstEventAt) {
        firstEventAt = Date.now()
        // 首批事件到后再给 800ms 收齐同批候选，然后提前返回（不必等满 wait）
        finishTimer = setTimeout(() => finish(), batchMs)
      }
      if (events.length >= limit) finish()
    })
    ws.addEventListener('error', (e) => {
      // 已收到过事件则返回已有结果；还没收到且立即失败则提前结束（由调用方决定 fallback）
      finish(
        events.length
          ? null
          : e?.message
            ? e
            : new Error('musicLink WebSocket error'),
      )
    })
    ws.addEventListener('close', () => {
      // 连接在预算内被服务端关闭：返回已收集事件（若为空则由调用方感知空结果）
      finish()
    })
  })
}

module.exports = async (query, request, dependencies = {}) => {
  const imScene = scene(query.imScene, LISTEN_SCENE)
  const limit = Math.min(Math.max(Number(query.limit) || 100, 1), 100)
  const wait = Math.min(Math.max(Number(query.wait) || 0, 0), 60)
  const shouldAck = query.ack === undefined ? true : toBoolean(query.ack)
  const withRaw = query.raw !== undefined ? toBoolean(query.raw) : false
  const useMusicLink =
    query.musicLink === undefined ? true : toBoolean(query.musicLink)
  const forceChannel = String(query.channel || '')

  const deadline = Date.now() + wait * 1000
  const seen = new Set()
  let messages = []
  let events = []
  let rounds = 0
  let interval = 10000
  let closePolling = false
  let channel = 'polling'
  let musicLinkError = ''

  if (forceChannel !== 'musiclink') {
    for (;;) {
      const polling = await request(
        '/api/im/service/polling/msg',
        { imScene, limit },
        serviceOption(query),
      )
      const info = (polling.body && polling.body.data) || {}
      messages = msgList(polling.body)
      interval = pollInterval(polling)
      closePolling = Boolean(info.closePolling)

      // 上游没有游标，未 ack 的消息会重复投递，这里按 id 去重。
      for (const message of messages) {
        const id = message && message.id !== undefined ? String(message.id) : ''
        if (id && seen.has(id)) continue
        if (id) seen.add(id)
        const event = matchEvent(message)
        if (event) events.push(event)
      }

      rounds++
      if (events.length || !wait || closePolling) break
      const remain = deadline - Date.now()
      if (remain <= 0) break
      await sleep(Math.min(interval, remain))
      if (Date.now() >= deadline) break
    }
  } else {
    closePolling = true
  }

  // HTTP 轮询已关闭（或显式指定 musiclink）→ 用 musicLink WebSocket 监听
  if (
    !events.length &&
    useMusicLink &&
    (closePolling || forceChannel === 'musiclink')
  ) {
    const WebSocketImpl = dependencies.WebSocket || globalThis.WebSocket
    if (typeof WebSocketImpl === 'function') {
      try {
        const linkRes = await request(
          '/api/im/service/link/info',
          { imScene },
          serviceOption(query),
        )
        const info = (linkRes.body && linkRes.body.data) || {}
        const urls = linkAddresses(info)
        if (urls.length) {
          const remainMs = wait > 0 ? deadline - Date.now() : 8000
          const budgetMs = Math.min(Math.max(remainMs, 1000), 60000)
          const wsEvents = await collectMusicLinkEvents({
            url: urls[0],
            WebSocketImpl,
            budgetMs,
            batchMs: dependencies.batchMs,
          })
          for (const ev of wsEvents) {
            const key = String(ev.id || ev.roomId || '')
            if (key && seen.has(key)) continue
            if (key) seen.add(key)
            events.push(ev)
          }
          channel = 'musicLink'
        } else {
          musicLinkError = 'link/info 未返回 linkAddress'
        }
      } catch (error) {
        musicLinkError =
          (error && (error.message || error.msg)) ||
          (error.body && (error.body.msg || error.body.message)) ||
          String(error)
      }
    } else {
      musicLinkError = '当前 Node 环境没有全局 WebSocket（需要 Node 22+）'
    }
  }

  let acked = []
  // HTTP 消息才走 HTTP ack（musicLink 帧不在 HTTP 轮询 ack 队列里）
  if (shouldAck && channel === 'polling') {
    const ids = ackIds(messages.filter((message) => needsAck(message)))
    if (ids.length) {
      await request(
        '/api/im/service/ack/msg',
        { msgIds: JSON.stringify(ids) },
        serviceOption(query),
      )
      acked = ids
    }
  }

  const data = {
    events,
    channel,
    messages: messages.length,
    acked,
    rounds,
    closePolling,
    pollingIntervalSeconds: Math.round(interval / 1000),
  }
  if (musicLinkError) data.musicLinkError = musicLinkError
  if (withRaw) data.list = messages

  return {
    status: 200,
    body: { code: 200, data },
  }
}
