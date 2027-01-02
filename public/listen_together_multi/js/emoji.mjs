/**
 * 表情相关的纯函数（无 DOM、无请求，Node 里也能跑）。
 *
 * 三个职责：
 * 1. `picId → 图片 URL`：官方客户端是原生桥 `getImageUrlByDocId`，算法等价于
 *    magic XOR → MD5 → base64（`/`→`_`、`+`→`-`）→ `<hash>/<id>.<ext>`。
 * 2. 归一化：把接口里的表情项统一成 `{ emojiId, emojiGroupId, emojiName, picId,
 *    emojiImgUrl, format, width, height }`。**大整数必须是字符串**：`picId` 有
 *    18 位，一旦被 `JSON.parse` 成 number 就已经舍入了（相邻 id 是另一张图）。
 * 3. 渲染/发送：`[表情名]` 行内替换成 `<img>`；贴纸消息组装成官方
 *    `clientExt.emoji` 的 8 字段 + 兜底正文。
 */
import { md5, picIdToUrl } from './pic-id.mjs'

export { md5, picIdToUrl }

/** 自定义表情（emojiGroupId === '1'）或没有名字时，官方用的降级正文。 */
export const EMOJI_FALLBACK_TEXT = '（升级App到最新版本即可查看该消息）'

const IMAGE_FORMATS = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp'])

const normalizeFormat = (format) => {
  const value = String(format || '').toLowerCase()
  return IMAGE_FORMATS.has(value) ? value : 'jpg'
}

const isHttpUrl = (value) => /^https?:\/\//i.test(String(value || ''))

/** 宽松解析：接受对象或 JSON 字符串。 */
export const parseEmoji = (value) => {
  let raw = value
  if (typeof raw === 'string') {
    const text = raw.trim()
    if (!text) return null
    try {
      raw = JSON.parse(text)
    } catch {
      return null
    }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  return raw
}

/**
 * 取一个表情对象可展示的图片地址。
 *
 * 优先接口直接给的 `emojiImgUrl`；没有时只接受**字符串** `picIdStr` / `picId`
 * 去换算——数字 `picId` 可能已经被 JSON 舍入，拿去拼 URL 会拿到另一张图。
 */
export function emojiImageUrl(value) {
  const raw = parseEmoji(value)
  if (!raw) return ''
  for (const key of ['emojiImgUrl', 'emojiAnimUrl', 'icon', 'url']) {
    const url = String(raw[key] || '').trim()
    if (isHttpUrl(url)) return url
  }
  const picId = raw.picIdStr || (typeof raw.picId === 'string' ? raw.picId : '')
  if (picId) return picIdToUrl(picId, normalizeFormat(raw.format))
  return ''
}

/**
 * 归一化一个表情项。无效 / 没有任何图片地址时返回 `null`。
 *
 * 字段保留原始字符串形态（`emojiId` 可能是小数字也可能是 18 位串）。
 */
export function normalizeEmoji(value) {
  const raw = parseEmoji(value)
  if (!raw) return null
  const emojiName = String(raw.emojiName || raw.name || raw.type || '').trim()
  const format = normalizeFormat(raw.format)
  const picIdStr = raw.picIdStr ? String(raw.picIdStr) : ''
  const picId =
    picIdStr ||
    (raw.picId !== undefined && raw.picId !== null && raw.picId !== ''
      ? String(raw.picId)
      : '')
  const url = emojiImageUrl(raw)
  if (!url) return null
  const emojiId =
    raw.emojiId !== undefined && raw.emojiId !== null
      ? raw.emojiId
      : raw.id !== undefined && raw.id !== null
        ? raw.id
        : ''
  const group =
    raw.emojiGroupId !== undefined && raw.emojiGroupId !== null
      ? raw.emojiGroupId
      : raw.groupId !== undefined && raw.groupId !== null
        ? raw.groupId
        : ''
  return {
    emojiId: typeof emojiId === 'string' ? emojiId : String(emojiId),
    emojiGroupId: String(group),
    emojiName,
    name: String(raw.name || emojiName),
    picId,
    picIdStr,
    emojiImgUrl: url,
    format,
    width: Number(raw.width) || 0,
    height: Number(raw.height) || 0,
    vip: raw.vip,
    vipMessage: String(raw.vipMessage || ''),
  }
}

/** 名称 → 表情对象；同名时后者覆盖前者。 */
export function buildEmojiMap(list) {
  const map = new Map()
  for (const item of Array.isArray(list) ? list : []) {
    const emoji = normalizeEmoji(item)
    if (!emoji || !emoji.emojiName) continue
    map.set(emoji.emojiName, emoji)
  }
  return map
}

const escapeRegExp = (value) =>
  String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * 把正文里的 `[表情名]` 替换成行内 `<img>`（返回已转义的 HTML）。
 *
 * @param {string} text 原始正文
 * @param {Map<string, object>|object} emojiMap 名称 → 表情对象
 * @param {(value: string) => string} escapeHtml 调用方提供的 HTML 转义
 */
export function formatEmojiText(text, emojiMap, escapeHtml = (value) => String(value)) {
  const value = String(text === undefined || text === null ? '' : text)
  const map = emojiMap instanceof Map ? emojiMap : new Map(Object.entries(emojiMap || {}))
  const names = [...map.keys()].filter(Boolean).sort((a, b) => b.length - a.length)
  if (!names.length) return escapeHtml(value)

  const pattern = new RegExp(`\\[(${names.map(escapeRegExp).join('|')})\\]`, 'g')
  let out = ''
  let last = 0
  let match
  while ((match = pattern.exec(value))) {
    out += escapeHtml(value.slice(last, match.index))
    const emoji = map.get(match[1])
    const url = emoji ? emojiImageUrl(emoji) : ''
    if (url) {
      out += `<img class="emoji-inline" src="${escapeHtml(url)}" alt="${escapeHtml(match[0])}" title="${escapeHtml(match[1])}" loading="lazy" />`
    } else {
      out += escapeHtml(match[0])
    }
    last = match.index + match[0].length
  }
  out += escapeHtml(value.slice(last))
  return out
}

/** 安全整数转 number，否则保持字符串（避免 18 位 emojiId 丢精度）。 */
const idForWire = (value) => {
  if (typeof value === 'number') return value
  const text = String(value === undefined || value === null ? '' : value)
  if (!/^-?\d+$/.test(text)) return text
  const number = Number(text)
  return Number.isSafeInteger(number) ? number : text
}

/**
 * 组装一条贴纸消息：`msgBody.msg` + `clientExt.emoji`。
 *
 * 字段形态来自 RN 的 `MessageSendServiceImpl.sendEmoji`（9 字段里 `name` 与
 * `emojiName` 同值）；`picId` 必须是字符串，否则 18 位 ID 会丢精度。正文规则：
 * - 自定义表情（`emojiGroupId === '1'`）或 `emojiName` 为空 → 降级文案；
 * - 其它 → `[emojiName]`（取 `emojiName`，不是接口的 `name`）。
 *
 * @returns {{ text: string, emoji: object } | null}
 */
export function toSendEmoji(item) {
  const emoji = normalizeEmoji(item)
  if (!emoji) return null
  const emojiName = emoji.emojiName
  const isCustom = emoji.emojiGroupId === '1'
  const text = isCustom || !emojiName ? EMOJI_FALLBACK_TEXT : `[${emojiName}]`
  return {
    text,
    emoji: {
      name: emojiName,
      emojiId: idForWire(emoji.emojiId),
      picId: emoji.picId || '',
      width: emoji.width,
      height: emoji.height,
      emojiGroupId: emoji.emojiGroupId,
      format: emoji.format,
      emojiImgUrl: emoji.emojiImgUrl,
      emojiName,
    },
  }
}

/** 直接用 picId 计算 CDN URL（保留导出，语义与官方 `g8.b` 一致）。 */
export function urlFromPicId(picId, format = 'jpg', size = 0) {
  return picIdToUrl(picId, format, size)
}
