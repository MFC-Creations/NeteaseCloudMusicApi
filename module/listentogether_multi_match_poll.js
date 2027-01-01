// 多人一起听 - 匹配事件（HTTP 轮询）
//
// 官方客户端进入匹配池后，靠 mini NIM 长连接等 STRANGER_MULTI_MATCH_WAIT_ACK
// 通知才知道匹配到了谁。这条长连接需要裸 TCP + 加密握手，服务端形态很难复现；
// 同一套消息也能走 HTTP 轮询通道拿到，本接口就是这条通道的封装：
//
//   1. POST /api/im/service/polling/msg  取消息
//   2. 解析出多人匹配事件（roomId / chatRoomId / creatorId ...）
//   3. POST /api/im/service/ack/msg      确认消息（默认开启，?ack=false 关闭）
//
// 拿到 roomId 后调用 /listentogether/multi/match/ack 确认加入即可。
// ?wait=<秒>（最大 60）会在服务端继续轮询直到出现匹配事件，客户端少几次往返。
const { serviceOption, scene } = require('../util/im-service.js')
const {
  LISTEN_SCENE,
  msgList,
  matchEvent,
  needsAck,
  ackIds,
} = require('../util/im-polling.js')
const { toBoolean } = require('../util')

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// 上游下发的轮询间隔，实测 10s；本地兜底 10s，下限 3s。
const pollInterval = (polling) => {
  const info = (polling && (polling.body || {}).data) || {}
  const seconds = Number(info.pollingIntervalSeconds) || 10
  return Math.min(Math.max(seconds, 3), 30) * 1000
}

module.exports = async (query, request) => {
  const imScene = scene(query.imScene, LISTEN_SCENE)
  const limit = Math.min(Math.max(Number(query.limit) || 100, 1), 100)
  const wait = Math.min(Math.max(Number(query.wait) || 0, 0), 60)
  const shouldAck = query.ack === undefined ? true : toBoolean(query.ack)
  const withRaw = query.raw !== undefined ? toBoolean(query.raw) : false

  const deadline = Date.now() + wait * 1000
  const seen = new Set()
  let messages = []
  let events = []
  let rounds = 0
  let interval = 10000
  let closePolling = false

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

  let acked = []
  if (shouldAck) {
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
    messages: messages.length,
    acked,
    rounds,
    closePolling,
    pollingIntervalSeconds: Math.round(interval / 1000),
  }
  if (withRaw) data.list = messages

  return {
    status: 200,
    body: { code: 200, data },
  }
}
