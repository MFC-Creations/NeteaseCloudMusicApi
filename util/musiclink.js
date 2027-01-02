// 多人匹配通知的 musicLink WebSocket 解析工具（Node ≥22 与浏览器通用思路，CJS 供 module 使用）。
//
// 2027-01 实测变化：`/api/im/service/link/info` 返回 `openPolling: false`、
// `openMusicLink: true`，HTTP 轮询 `/api/im/service/polling/msg` 返回
// `closePolling: true` 且 `msgList` 恒为空——匹配事件改由 `linkAddress` 指向的
// `wss://msg.music.163.com/notify?token=...` WebSocket 下发。
//
// 帧的外层 JSON 信封与旧 HTTP `msgList` 元素一致（`{ id, topic, data, ts, ... }`），
// 所以 `matchEvent(outer)`（来自 `util/im-polling.js`）可以直接复用。
const { matchEvent } = require('./im-polling.js')

/** 把 `link/info` 的 `linkAddress`（数组或单个字符串）归一成 `ws(s)://` 地址数组。 */
function linkAddresses(info) {
  if (!info || typeof info !== 'object') return []
  const raw = info.linkAddress
  const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : []
  return list
    .map((item) => String(item || '').trim())
    .filter((url) => /^wss?:\/\//i.test(url))
}

/** 解析一条 WS 文本帧为 JSK 信封对象；非 JSON 或结构不符返回 null。 */
function parseLinkFrame(raw) {
  if (raw && typeof raw === 'object' && !Buffer.isBuffer(raw)) return raw
  const text = typeof raw === 'string' ? raw : String(raw || '')
  try {
    const parsed = JSON.parse(text)
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

/**
 * 从 musicLink 帧里解析出匹配事件（形状与 `/match/poll` 的 `events[]` 完全一致）：
 * `{ type: 'ready' | 'failed', roomId, chatRoomId, creatorId, id, ts, subType }`。
 */
function matchEventFromFrame(raw) {
  const outer = parseLinkFrame(raw)
  if (!outer) return null
  return matchEvent(outer)
}

module.exports = { linkAddresses, parseLinkFrame, matchEventFromFrame }
