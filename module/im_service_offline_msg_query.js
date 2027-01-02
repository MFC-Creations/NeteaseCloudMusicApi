// 一起听 IM - 离线消息
//
// 账号不在线时攒下的消息。上游按 bizType + 时间窗查询（不是 imScene），
// 默认查私信实时通知与 VIP 变更；一起听的匹配通知走 polling/msg。
const { serviceOption } = require('../util/im-service.js')

const DEFAULT_BIZ_TYPES = [
  'music_communication_realtime_msg_notice',
  'vip-vipChange',
]

const bizTypes = (raw) => {
  if (Array.isArray(raw)) return raw
  if (typeof raw === 'string' && raw.trim()) {
    const list = raw
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
    if (list.length) return list
  }
  return DEFAULT_BIZ_TYPES
}

module.exports = (query, request) => {
  const data = {
    bizType: bizTypes(query.bizType),
    distanceSeconds: Number(query.distanceSeconds) || 3600,
    limit: Math.min(Math.max(Number(query.limit) || 100, 1), 100),
  }
  return request(
    '/api/im/service/offline/msg/query',
    data,
    serviceOption(query),
  )
}
