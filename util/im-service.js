// 网易云小程序 IM 服务接口（/api/im/service/*）的公共请求配置。
//
// 这批接口和仓库里其它接口不一样：
//   - 走 music.163.com 的明文 HTTP（不是 interface.music.163.com 的加密接口）
//   - 请求体是 application/json（不是表单编码）
//   - 靠 Cookie 里的 MUSIC_U + deviceId + os 鉴权
//   - 不在易盾反作弊清单里，不要加 checkToken
const createOption = require('./option.js')
const { cookieToJson, generateDeviceId } = require('./index')
const { APP_CONF } = require('./config.json')

// 上游会拿 UA 与设备 cookie 做指纹比对：web UA 配 App 设备 cookie 会返回 301。
// 这里按 cookie 里的 os 选一套一致的 UA，避免指纹打架。
const WEB_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
const ANDROID_UA =
  'NeteaseMusic/9.5.61.260802021928(9005061);Dalvik/2.1.0 (Linux; U; Android 12; HBN-AL00 Build/cd737a2.0)'

const toCookie = (raw) => {
  if (!raw) return {}
  if (typeof raw === 'string') return cookieToJson(raw)
  return raw
}

const serviceOption = (query = {}) => {
  const option = createOption(query, 'api')
  const crypto = option.crypto || 'api'
  // 只有明文通道才用 JSON 请求体；调用方显式指定其它加密方式时保持原样。
  option.json = crypto === 'api'
  option.domain = option.domain || APP_CONF.domain

  // IM 通道要求 cookie 里同时有 MUSIC_U + deviceId + os，缺一个会被 WAF 静默断开。
  const cookie = { ...toCookie(option.cookie) }
  if (!cookie.deviceId) cookie.deviceId = generateDeviceId()
  if (!cookie.os) cookie.os = 'pc'
  option.cookie = cookie

  const isApp = String(cookie.os || '').toLowerCase() === 'android'
  option.ua = query.ua || (isApp ? ANDROID_UA : WEB_UA)

  option.headers = {
    Referer: `${APP_CONF.domain}/`,
    Origin: APP_CONF.domain,
    ...(query.headers || {}),
  }
  return option
}

// imScene 传的是 JSON 数组字符串，例如 '["listen_together"]'
const scene = (value, fallback) => {
  const raw =
    value === undefined || value === null || value === '' ? fallback : value
  if (typeof raw === 'string') return raw
  return JSON.stringify(raw)
}

module.exports = { serviceOption, scene, toCookie }
