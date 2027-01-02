// 一起听 IM（JSK）消息解析。
//
// 官方客户端通过 mini NIM 长连接收一起听事件，但那条链路需要裸 TCP + 加密握手，
// 服务端形态（NeteaseCloudMusicApi，cookie 在服务端）很难复现。
// 同一套消息也可以走 HTTP 轮询接口拿到：
//   POST /api/im/service/polling/msg  { imScene, limit }
//   POST /api/im/service/ack/msg      { msgIds: "<JSON 数组字符串>" }
// 这里只做消息解析，业务由调用方决定。
//
// 消息形态（轮询与长连接一致）：
//   { id, topic, ts, m, data }
//   topic = bizType，例如 music_listenTogether_multi_match_song
//   data  = serverExt，可能是对象，也可能是 JSON 字符串
const crypto = require('crypto')

// 一起听相关场景；多人匹配通知就落在这个场景里。
const LISTEN_SCENE = '["listen_together"]'

// 多人匹配的 bizType。
const MATCH_TOPIC = 'music_listenTogether_multi_match_song'

// 匹配成功（等待确认）与匹配失败两种子类型。
const MATCH_READY = 'STRANGER_MULTI_MATCH_WAIT_ACK'
const MATCH_FAILED = 'STRANGER_MULTI_MATCH_FAILED'

function parse(value) {
  if (value === undefined || value === null) return null
  if (typeof value === 'object') return value
  if (typeof value !== 'string') return null
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

// 轮询响应可能是 { data: { msgList } }、{ msgList } 或 { msgs }。
function msgList(body) {
  const info = (body && (body.data || body)) || {}
  const list = info.msgList || info.msgs || []
  return Array.isArray(list) ? list : []
}

// m 是消息位掩码：m & 1 === 0 需要确认，m 缺省视为需要确认。
function needsAck(message) {
  if (!message) return false
  if (message.m === undefined || message.m === null) return true
  return (Number(message.m) & 1) === 0
}

// 从一条消息里取出 bizType：轮询形态是 topic，原始 NIM 信封是 bizType。
function topicOf(message) {
  if (!message) return ''
  return String(message.topic || message.bizType || '')
}

// 解出业务载荷：轮询形态是 data，原始 NIM 信封是 serverExt。
function payloadOf(message) {
  if (!message) return null
  const raw = message.data !== undefined ? message.data : message.serverExt
  const payload = parse(raw)
  if (!payload || typeof payload !== 'object') return null
  // 信封形态：{ bizType, serverExt: '{"subType":..,"data":{..}}' }
  const inner = parse(payload.serverExt)
  if (inner && typeof inner === 'object') return inner
  return payload
}

// 多人匹配事件：{ type: 'ready' | 'failed', roomId, ... }
function matchEvent(message) {
  if (topicOf(message) !== MATCH_TOPIC) return null
  const payload = payloadOf(message)
  if (!payload) return null

  const detail =
    payload.data && typeof payload.data === 'object' ? payload.data : {}
  const base = {
    id: message.id === undefined ? '' : String(message.id),
    ts: message.ts,
    subType: payload.subType,
  }

  if (payload.subType === MATCH_READY && detail.roomId) {
    return {
      ...base,
      type: 'ready',
      roomId: String(detail.roomId),
      chatRoomId: detail.chatRoomId ? String(detail.chatRoomId) : '',
      creatorId: detail.creatorId,
      firstUserId: detail.firstUserId,
      roomType: detail.roomType,
      matchedReason: detail.matchedReason,
    }
  }

  if (payload.subType === MATCH_FAILED) {
    return {
      ...base,
      type: 'failed',
      failedType:
        typeof detail.failedType === 'string'
          ? detail.failedType.slice(0, 100)
          : 'MATCH_FAILED',
    }
  }

  return null
}

// 需要 ack 的消息 id 列表（去重、保持顺序）。
function ackIds(messages) {
  const seen = new Set()
  const ids = []
  for (const message of messages) {
    if (!message || message.id === undefined || message.id === null) continue
    const id = String(message.id)
    if (!id || seen.has(id)) continue
    seen.add(id)
    ids.push(id)
  }
  return ids
}

// 用账号 cookie 派生一个稳定的会话标识，只在进程内用于去重。
function sessionKey(cookie) {
  const musicU = (cookie && (cookie.MUSIC_U || cookie.music_u)) || ''
  return crypto
    .createHash('sha256')
    .update(musicU || JSON.stringify(cookie || {}))
    .digest('hex')
    .slice(0, 32)
}

module.exports = {
  LISTEN_SCENE,
  MATCH_TOPIC,
  MATCH_READY,
  MATCH_FAILED,
  msgList,
  needsAck,
  topicOf,
  payloadOf,
  matchEvent,
  ackIds,
  sessionKey,
}
