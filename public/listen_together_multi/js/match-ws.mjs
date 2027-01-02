/**
 * 匹配通知 musicLink 长连接（浏览器直推，无需 Cookie 头）。
 *
 * 背景（2027-01-03 实测）：
 * `/im/service/link/info` 返回 `openPolling: false`、`openMusicLink: true`，
 * HTTP 轮询 `/im/service/polling/msg` 返回 `closePolling: true`、0 条消息。
 * 匹配事件改由 `data.linkAddress[0]`（`wss://msg.music.163.com/notify?token=...`）下发。
 *
 * 帧外层 JSON 与旧 HTTP `msgList` 元素一致：
 *   `{ id, topic: "music_listenTogether_multi_match_song", type: "NOTIFY", ts, data: "<内层JSON>" }`
 * 内层 JSON：
 *   `{ subType: "STRANGER_MULTI_MATCH_WAIT_ACK" | "STRANGER_MULTI_MATCH_FAILED",
 *      data: { roomId, chatRoomId, creatorId, firstUserId, roomType, matchedReason, failedType },
 *      notifyMsgUniqueKey }`
 *
 * 纯前端 ESM，无外部依赖；`createMatchSocket` 支持注入 `getUrl`（重连时拿新 token）
 * 和 `WebSocketImpl`（便于单测）。
 */

export const MATCH_TOPIC = 'music_listenTogether_multi_match_song'
export const SUB_READY = 'STRANGER_MULTI_MATCH_WAIT_ACK'
export const SUB_FAILED = 'STRANGER_MULTI_MATCH_FAILED'

/**
 * 解析一条 musicLink 文本帧为匹配事件（形状与 `/match/poll` 的 `events[]` 对齐）。
 * 非匹配 topic 或非 ready/failed 帧返回 `null`。
 */
export function parseMatchWsFrame(raw) {
  const text =
    typeof raw === 'string'
      ? raw
      : raw && typeof raw === 'object' && raw.data === undefined
        ? JSON.stringify(raw)
        : String(raw || '')
  let outer
  try {
    outer = JSON.parse(text)
  } catch {
    return null
  }
  if (!outer || typeof outer !== 'object') return null
  if (outer.topic && String(outer.topic) !== MATCH_TOPIC) return null

  let payload = outer.data
  if (typeof payload === 'string') {
    try {
      payload = JSON.parse(payload)
    } catch {
      return null
    }
  }
  if (!payload || typeof payload !== 'object') return null
  const detail =
    payload.data && typeof payload.data === 'object' ? payload.data : {}
  const id = String(
    outer.id || payload.notifyMsgUniqueKey || outer.notifyMsgUniqueKey || '',
  )
  const ts = Number(outer.ts || payload.ts || 0) || 0

  if (payload.subType === SUB_READY && detail.roomId) {
    return {
      type: 'ready',
      roomId: String(detail.roomId),
      chatRoomId: detail.chatRoomId ? String(detail.chatRoomId) : '',
      creatorId: detail.creatorId !== undefined ? detail.creatorId : '',
      firstUserId: detail.firstUserId !== undefined ? detail.firstUserId : '',
      roomType: String(detail.roomType || ''),
      matchedReason: detail.matchedReason || '',
      subType: payload.subType,
      id,
      ts,
    }
  }
  if (payload.subType === SUB_FAILED) {
    return {
      type: 'failed',
      failedType: String(detail.failedType || 'MATCH_FAILED'),
      subType: payload.subType,
      id,
      ts,
    }
  }
  return null
}

/**
 * 管理一条 musicLink WebSocket 连接（自动重连时通过 `getUrl()` 拿新 token，按 id 去重）。
 *
 * @param {object} opts
 * @param {string} [opts.url] 初始完整 wss 地址
 * @param {() => Promise<string>} [opts.getUrl] 重连/连接时获取最新地址（优先于 url）
 * @param {(ev: object) => void} [opts.onEvent]
 * @param {(status: string, detail?: string) => void} [opts.onStatus]
 * @param {number} [opts.maxRetry] 未建连成功前的最大重试次数（默认 2）
 * @param {Function} [opts.WebSocketImpl]
 */
export function createMatchSocket({
  url = '',
  getUrl = null,
  onEvent = () => {},
  onStatus = () => {},
  maxRetry = 2,
  WebSocketImpl = globalThis.WebSocket,
} = {}) {
  let ws = null
  let closedByUser = false
  let attempts = 0
  let everOpened = false
  let retryTimer = null
  const seen = new Set()

  const clearRetry = () => {
    if (retryTimer) {
      clearTimeout(retryTimer)
      retryTimer = null
    }
  }

  const open = async () => {
    if (closedByUser || typeof WebSocketImpl !== 'function') return
    onStatus(attempts > 0 ? 'reconnecting' : 'connecting', url)
    let targetUrl = url
    try {
      if (typeof getUrl === 'function') {
        const fresh = await getUrl()
        if (closedByUser) return
        if (fresh) targetUrl = fresh
      }
      ws = new WebSocketImpl(targetUrl)
    } catch (error) {
      onStatus('error', (error && error.message) || 'WebSocket 创建失败')
      return
    }
    const socket = ws
    socket.addEventListener('open', () => {
      if (closedByUser || socket !== ws) return
      attempts = 0
      everOpened = true
      onStatus('open')
    })
    socket.addEventListener('message', (event) => {
      if (closedByUser || socket !== ws) return
      const parsed = parseMatchWsFrame(event.data)
      if (!parsed) return
      const key =
        parsed.id || `${parsed.type}:${parsed.roomId || parsed.failedType}`
      if (seen.has(key)) return
      seen.add(key)
      onEvent(parsed)
    })
    socket.addEventListener('close', () => {
      if (closedByUser || socket !== ws) return
      if (attempts < maxRetry) {
        attempts += 1
        const delay = 1000 * attempts
        onStatus(
          'reconnecting',
          `第 ${attempts} 次重连（${delay}ms 后）`,
        )
        retryTimer = setTimeout(open, delay)
      } else {
        onStatus('closed', everOpened ? '连接已断开' : '连接失败（已回退）')
      }
    })
    socket.addEventListener('error', () => {
      if (closedByUser || socket !== ws) return
      onStatus('error')
    })
  }

  open()

  return {
    get isOpen() {
      return Boolean(ws && ws.readyState === 1)
    },
    get everOpened() {
      return everOpened
    },
    close() {
      closedByUser = true
      clearRetry()
      try {
        if (ws) ws.close()
      } catch {
        // ignore
      }
      ws = null
      onStatus('closed')
    },
  }
}
