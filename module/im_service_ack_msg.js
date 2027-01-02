// 一起听 IM - 确认消息
//
// msgIds 是 JSON 数组字符串，例如 '["1234567890"]'。
// 不确认的消息会被上游一直重投。
const { serviceOption } = require('../util/im-service.js')

module.exports = (query, request) => {
  const raw = query.msgIds !== undefined ? query.msgIds : query.ids
  const ids = Array.isArray(raw)
    ? raw
    : raw === undefined || raw === null || raw === ''
      ? []
      : [raw]
  const data = {
    msgIds: typeof ids === 'string' ? ids : JSON.stringify(ids),
  }
  return request('/api/im/service/ack/msg', data, serviceOption(query))
}
