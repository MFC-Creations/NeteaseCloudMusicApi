// 一起听 多人-发送消息
const createOption = require('../util/option.js')

/**
 * 解析 JSON 对象参数（表情消息的 emoji）。
 *
 * 浏览器 demo 用 GET 传参，只能把对象 `JSON.stringify` 成字符串；而库调用
 * 可以直接传对象。两种都收：
 * - `undefined` / 空串 → `null`（不是表情消息）
 * - 非法 JSON / 数组 / 标量 → `undefined`（调用方返回 400）
 */
const parseJsonObject = (value) => {
  if (value === undefined || value === null || value === '') return null
  if (typeof value === 'object') {
    return Array.isArray(value) ? undefined : value
  }
  if (typeof value !== 'string') return undefined
  const text = value.trim()
  if (!text) return null
  try {
    const parsed = JSON.parse(text)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed
      : undefined
  } catch {
    return undefined
  }
}

/** `ignoreUserIds` 接受数组 / JSON 数组字符串 / 逗号分隔字符串。 */
const parseIdList = (value) => {
  if (value === undefined || value === null || value === '') return []
  if (Array.isArray(value)) return value.map((item) => String(item))
  const text = String(value).trim()
  if (!text) return []
  if (text.startsWith('[')) {
    try {
      const parsed = JSON.parse(text)
      if (Array.isArray(parsed)) return parsed.map((item) => String(item))
    } catch {
      // 落回逗号分隔解析
    }
  }
  return text
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
}

module.exports = (query, request) => {
  const emoji = parseJsonObject(query.emoji)
  if (emoji === undefined) {
    return {
      status: 400,
      body: {
        code: 400,
        msg: 'emoji 需要是 JSON 对象字符串（浏览器 GET 请传 JSON.stringify 后的值）',
      },
    }
  }

  const ignoreUserIds = parseIdList(query.ignoreUserIds)
  const clientExt = {
    bizType: 'listenTogether',
    ltType: query.ltType || query.roomType || 'MULTI_MATCH_SONG',
    roomId: query.roomId,
    ...(emoji ? { emoji } : {}),
    ...(ignoreUserIds.length ? { ignoreUserIds } : {}),
  }
  const rawMsgType =
    query.msgType === undefined || query.msgType === ''
      ? 0
      : Number(query.msgType)
  const msgType = Number.isFinite(rawMsgType) ? rawMsgType : 0

  const data = {
    chatroomId: query.chatRoomId || query.chatroomId,
    msgType,
    clientExt: JSON.stringify(clientExt),
    msgBody: JSON.stringify({
      msg: query.text !== undefined ? query.text : query.msg,
      msgType,
    }),
  }

  return request(
    `/api/middle/im/chatroom/send`,
    data,
    createOption(query, 'eapi', 'android'),
  )
}
