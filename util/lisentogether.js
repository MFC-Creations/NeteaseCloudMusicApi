// 一起听相关接口共用的入参处理。
//
// 这批接口的参数结构随版本变化较大，很多字段直接由上游透传，因此这里把
// 「传输层参数」从 query 里剔除，剩下的原样当作请求体发给网易云。
const createOption = require('./option.js')

const TRANSPORT_KEYS = new Set([
  'cookie',
  'mergeCookie',
  'realIP',
  'ip',
  'randomCNIP',
  'proxy',
  'ua',
  'crypto',
  'timestamp',
  'anticheat',
  'checkToken',
  'preserveBigInt',
  'noCookie',
  'timeout',
  'domain',
  'e_r',
  'headers',
])

function body(query, extra = {}) {
  const data = { ...query, ...extra }
  for (const key of TRANSPORT_KEYS) delete data[key]
  return data
}

function json(value, fallback = '[]') {
  if (typeof value === 'string') return value
  if (value === undefined || value === null) return fallback
  return JSON.stringify(value)
}

module.exports = { body, json, createOption }
