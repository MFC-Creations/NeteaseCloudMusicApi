/**
 * picId → 图片 URL（纯 JS，零依赖；浏览器 / Node 22+ 均可直接 import）。
 *
 * 网易云图片 CDN 的地址不是直接用 picId 拼的，而是：
 *   1. 用固定 magic 串对 picId 字符串逐字节 XOR；
 *   2. 对 XOR 结果做 MD5，得到 16 字节；
 *   3. base64 编码，把 `/` 换成 `_`、`+` 换成 `-`（`=` 保留）；
 *   4. 拼成 https://p1.music.126.net/<hash>/<picIdStr>.<format>
 *
 * 为什么自己写 MD5：浏览器 Web Crypto（crypto.subtle）不提供 MD5，
 * `crypto.subtle.digest('MD5', ...)` 会直接抛错，所以这里带了一份纯 JS 实现。
 *
 * 为什么不用数字 picId：picId 是 18 位左右的大整数，超过 Number.MAX_SAFE_INTEGER
 * （9007199254740991）。一旦被 JSON.parse 成 number 就已经被舍入，拼出来的 URL 404。
 * 本文件只用字符串 picIdStr / 字符串 picId，数字形式一律跳过（除非调用方显式传入字符串）。
 *
 * 实测（本仓库 feat/multi-listen-together 分支）：
 * - p1 / p2 / p3.music.126.net 三个域名都能取到同一张图；
 * - 扩展名不影响内容（jpg/png/gif 都能取到），但按上游 format 拼更规范；
 * - 官方表情图片链路**不拼** `?param=`；需要缩略图时才加 `?param=100y100`
 *   （`100y-1` 表示不缩放），本页直接用原图。
 */

/** 固定 magic 串（来自官方 App 的图片 URL 换算逻辑）。 */
export const PIC_ID_MAGIC = '3go8&$8*3*3h0k(2)2'

/** 默认图片域名；p1 / p2 / p3 实测等价。 */
export const PIC_ID_HOST = 'https://p1.music.126.net'

/** 默认扩展名。 */
export const DEFAULT_FORMAT = 'jpg'

// ── MD5（RFC 1321）───────────────────────────────────────────
// 常量来自 RFC 1321：K[i] = floor(abs(sin(i + 1)) * 2^32)，这里直接写死表，
// 避免不同 JS 引擎在 Math.sin 末位上的任何差异。

// prettier-ignore
const MD5_K = new Uint32Array([
  0xd76aa478, 0xe8c7b756, 0x242070db, 0xc1bdceee,
  0xf57c0faf, 0x4787c62a, 0xa8304613, 0xfd469501,
  0x698098d8, 0x8b44f7af, 0xffff5bb1, 0x895cd7be,
  0x6b901122, 0xfd987193, 0xa679438e, 0x49b40821,
  0xf61e2562, 0xc040b340, 0x265e5a51, 0xe9b6c7aa,
  0xd62f105d, 0x02441453, 0xd8a1e681, 0xe7d3fbc8,
  0x21e1cde6, 0xc33707d6, 0xf4d50d87, 0x455a14ed,
  0xa9e3e905, 0xfcefa3f8, 0x676f02d9, 0x8d2a4c8a,
  0xfffa3942, 0x8771f681, 0x6d9d6122, 0xfde5380c,
  0xa4beea44, 0x4bdecfa9, 0xf6bb4b60, 0xbebfbc70,
  0x289b7ec6, 0xeaa127fa, 0xd4ef3085, 0x04881d05,
  0xd9d4d039, 0xe6db99e5, 0x1fa27cf8, 0xc4ac5665,
  0xf4292244, 0x432aff97, 0xab9423a7, 0xfc93a039,
  0x655b59c3, 0x8f0ccc92, 0xffeff47d, 0x85845dd1,
  0x6fa87e4f, 0xfe2ce6e0, 0xa3014314, 0x4e0811a1,
  0xf7537e82, 0xbd3af235, 0x2ad7d2bb, 0xeb86d391,
])

// prettier-ignore
const MD5_S = new Uint8Array([
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
])

/** 32 位循环左移。 */
const rotl = (x, count) => (x << count) | (x >>> (32 - count))

/**
 * 对一段**字节**做 MD5，返回 16 字节 Uint8Array。
 * @param {Uint8Array | number[]} input
 * @returns {Uint8Array}
 */
export function md5Bytes(input) {
  const bytes = input instanceof Uint8Array ? input : Uint8Array.from(input, (b) => b & 0xff)
  const len = bytes.length
  // 填充：先补 0x80，再补 0 到 56 mod 64，最后 8 字节小端 bit 长度。
  const paddedLen = (((len + 8) >>> 6) + 1) << 6
  const padded = new Uint8Array(paddedLen)
  padded.set(bytes)
  padded[len] = 0x80
  const bitLen = len * 8
  const lo = bitLen % 0x100000000
  const hi = Math.floor(bitLen / 0x100000000)
  padded[paddedLen - 8] = lo & 0xff
  padded[paddedLen - 7] = (lo >>> 8) & 0xff
  padded[paddedLen - 6] = (lo >>> 16) & 0xff
  padded[paddedLen - 5] = (lo >>> 24) & 0xff
  padded[paddedLen - 4] = hi & 0xff
  padded[paddedLen - 3] = (hi >>> 8) & 0xff
  padded[paddedLen - 2] = (hi >>> 16) & 0xff
  padded[paddedLen - 1] = (hi >>> 24) & 0xff

  let a0 = 0x67452301
  let b0 = 0xefcdab89
  let c0 = 0x98badcfe
  let d0 = 0x10325476
  const m = new Uint32Array(16)

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      const j = offset + i * 4
      m[i] = padded[j] | (padded[j + 1] << 8) | (padded[j + 2] << 16) | (padded[j + 3] << 24)
    }
    let a = a0
    let b = b0
    let c = c0
    let d = d0
    for (let i = 0; i < 64; i++) {
      let f
      let g
      if (i < 16) {
        f = (b & c) | (~b & d)
        g = i
      } else if (i < 32) {
        f = (d & b) | (~d & c)
        g = (5 * i + 1) % 16
      } else if (i < 48) {
        f = b ^ c ^ d
        g = (3 * i + 5) % 16
      } else {
        f = c ^ (b | ~d)
        g = (7 * i) % 16
      }
      const next = (f + a + MD5_K[i] + m[g]) | 0
      a = d
      d = c
      c = b
      b = (b + rotl(next, MD5_S[i])) | 0
    }
    a0 = (a0 + a) | 0
    b0 = (b0 + b) | 0
    c0 = (c0 + c) | 0
    d0 = (d0 + d) | 0
  }

  const out = new Uint8Array(16)
  const words = [a0, b0, c0, d0]
  for (let i = 0; i < 4; i++) {
    const w = words[i]
    out[i * 4] = w & 0xff
    out[i * 4 + 1] = (w >>> 8) & 0xff
    out[i * 4 + 2] = (w >>> 16) & 0xff
    out[i * 4 + 3] = (w >>> 24) & 0xff
  }
  return out
}

/**
 * 字符串 / 字节的 MD5。字符串按 UTF-8 编码（TextEncoder）。
 * @param {string | Uint8Array} input
 * @returns {Uint8Array} 16 字节
 */
export function md5(input) {
  if (input instanceof Uint8Array) return md5Bytes(input)
  return md5Bytes(new TextEncoder().encode(String(input)))
}

/** 十六进制小写 MD5（调试用，例如自检时和 Node crypto 对比）。 */
export function md5Hex(input) {
  return Array.from(md5(input), (b) => b.toString(16).padStart(2, '0')).join('')
}

// ── base64（URL 安全变体：`/` → `_`，`+` → `-`，`=` 保留）──────────

const B64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

/**
 * 对字节做标准 base64，再替换 `/` → `_`、`+` → `-`（保留 `=` 填充）。
 * @param {Uint8Array} bytes
 * @returns {string}
 */
export function bytesToPicIdHash(bytes) {
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i]
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0
    out += B64_ALPHABET[b0 >> 2]
    out += B64_ALPHABET[((b0 & 0x03) << 4) | (b1 >> 4)]
    out += i + 1 < bytes.length ? B64_ALPHABET[((b1 & 0x0f) << 2) | (b2 >> 6)] : '='
    out += i + 2 < bytes.length ? B64_ALPHABET[b2 & 0x3f] : '='
  }
  return out.replace(/\//g, '_').replace(/\+/g, '-')
}

/**
 * 计算 `/<hash>/` 这一段（不含首尾斜杠、不含 picId）。
 * @param {string} picIdStr
 * @returns {string} 失败（非法 picId）返回空串
 */
export function picIdHash(picIdStr) {
  const id = String(picIdStr ?? '').trim()
  if (!/^\d+$/.test(id)) return ''
  const xored = new Uint8Array(id.length)
  for (let i = 0; i < id.length; i++) {
    xored[i] = id.charCodeAt(i) ^ PIC_ID_MAGIC.charCodeAt(i % PIC_ID_MAGIC.length)
  }
  return bytesToPicIdHash(md5Bytes(xored))
}

/** 归一化图片扩展名：小写；`jpeg` 保留；空/非法兜底 `jpg`。 */
export function normalizeFormat(format) {
  const f = String(format ?? '')
    .trim()
    .toLowerCase()
    .replace(/^\./, '')
  if (!f || !/^[a-z0-9]+$/.test(f)) return DEFAULT_FORMAT
  return f
}

/**
 * 把 picId（字符串！）换算成图片 URL。
 *
 * @param {string | number} picId 必须是未丢精度的 picId 字符串；数字会先转字符串，
 *   但调用方应优先传 `picIdStr`（数字 picId 可能已被 JSON.parse 舍入）。
 * @param {string} [format] 上游返回的 format（jpg / png / gif / jpeg）
 * @param {{ host?: string, thumbnail?: string }} [options]
 *   - host：默认 https://p1.music.126.net（p1/p2/p3 等价）
 *   - thumbnail：可选，例如 `100y100`；**默认不拼 `?param=`**（官方表情链路不拼）
 * @returns {string} 非法 picId 返回空串
 */
export function picIdToUrl(picId, format, options = {}) {
  const id = String(picId ?? '').trim()
  const hash = picIdHash(id)
  if (!hash) return ''
  const ext = normalizeFormat(format)
  const host = String(options.host || PIC_ID_HOST).replace(/\/+$/, '')
  const base = `${host}/${hash}/${id}.${ext}`
  return options.thumbnail ? `${base}?param=${encodeURIComponent(options.thumbnail)}` : base
}

/**
 * 归一化接口直接给的图片 URL：去空白、协议相对补 https、http 升级 https。
 * 非法 / 空 / `"null"` 返回空串。
 * @param {unknown} raw
 * @returns {string}
 */
export function normalizeImageUrl(raw) {
  let url = typeof raw === 'string' ? raw.trim() : ''
  if (!url || url === 'null' || url === 'undefined') return ''
  if (url.startsWith('//')) url = `https:${url}`
  else if (/^http:\/\//i.test(url)) url = `https://${url.slice('http://'.length)}`
  if (!/^https?:\/\//i.test(url)) return ''
  return url
}

/**
 * 取表情项的图片 URL。优先级（按实测契约）：
 *   1. 接口直接给的 `emojiImgUrl`（可能为 null / 空串 / http 链接；本页升级成 https）；
 *   2. `picIdStr`（字符串，未丢精度）；
 *   3. 字符串形式的 `picId`（仅当它确实是字符串；number 一律跳过，可能已被舍入）；
 *   4. 都没有 → 返回空串（页面显示占位）。
 *
 * @param {Record<string, any> | string} item 表情项（或直接是 picId 字符串）
 * @param {{ format?: string, thumbnail?: string }} [options]
 * @returns {string}
 */
export function emojiImageUrl(item, options = {}) {
  if (typeof item === 'string') return picIdToUrl(item, options.format, options)
  if (!item || typeof item !== 'object') return ''

  // 1) 直链优先（emojiImgUrl 有时为 null；bff/home/* 实测全是 null）
  const direct =
    normalizeImageUrl(item.emojiImgUrl) || normalizeImageUrl(item.imgUrl) || normalizeImageUrl(item.url)
  if (direct) return direct

  // 2) picIdStr（字符串，精确）
  const picIdStr = item.picIdStr === undefined || item.picIdStr === null ? '' : String(item.picIdStr).trim()
  if (/^\d+$/.test(picIdStr)) return picIdToUrl(picIdStr, options.format ?? item.format, options)

  // 3) picId 仅当是字符串时使用（number 可能已丢精度，不冒险）
  const picId = item.picId
  if (typeof picId === 'string' && /^\d+$/.test(picId.trim())) {
    return picIdToUrl(picId.trim(), options.format ?? item.format, options)
  }

  return ''
}
