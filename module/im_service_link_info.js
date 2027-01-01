// 一起听 IM - 获取长连接地址与轮询参数
//
// 官方客户端用它拿 WebSocket 地址；服务端形态用不到长连接，但响应里的
// pollingIntervalSeconds / openPolling 是轮询间隔的依据，值得单独暴露。
const { serviceOption, scene } = require('../util/im-service.js')
const { LISTEN_SCENE } = require('../util/im-polling.js')

module.exports = (query, request) => {
  const data = {
    imScene: scene(query.imScene, LISTEN_SCENE),
  }
  return request('/api/im/service/link/info', data, serviceOption(query))
}
