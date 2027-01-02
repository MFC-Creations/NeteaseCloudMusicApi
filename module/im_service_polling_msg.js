// 一起听 IM - 拉取消息（HTTP 轮询）
//
// 响应里 data.msgList 是消息数组；每条消息的 id 需要用 ack/msg 确认，
// 确认后上游才会把这条消息移出队列。
const { serviceOption, scene } = require('../util/im-service.js')
const { LISTEN_SCENE } = require('../util/im-polling.js')

module.exports = (query, request) => {
  const data = {
    imScene: scene(query.imScene, LISTEN_SCENE),
    limit: Math.min(Math.max(Number(query.limit) || 100, 1), 100),
  }
  return request('/api/im/service/polling/msg', data, serviceOption(query))
}
