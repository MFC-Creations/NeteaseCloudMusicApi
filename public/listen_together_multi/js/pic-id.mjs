/**
 * 极简 MD5 + 网易云 picId → CDN URL。
 *
 * 官方客户端是原生桥 `getImageUrlByDocId` → `ImageUrlUtils.b(long)`：
 *   hash = MD5(id 与 magic 逐字节 XOR) 经 Base64 后 `/`→`_`、`+`→`-`
 *   URL  = http://p1|p2.music.126.net/<hash>/<id>.jpg
 * （magic 串、奇偶定 host、固定 `.jpg`、无 query —— 见 ncm_reverse 的
 *  `g8-imageurl-classes6` 反编译证据；本文件实现已验证与官方 `emojiImgUrl` 一致。）
 *
 * 输入只处理数字字符串：**picId 必须保持字符串**，18 位整数转成 Number 会舍入，
 * 拼出来的 URL 会指向另一张图（相邻 id 是真实存在的资源，不会 404，更隐蔽）。
 */

const SHIFT = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4,
  11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6,
  10, 15, 21,
]

const K = Array.from({ length: 64 }, (_, i) =>
  Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0,
)

function rotl(value, bits) {
  return ((value << bits) | (value >>> (32 - bits))) >>> 0
}

/** 纯 JS MD5（浏览器没有 crypto.subtle MD5）。输入按 UTF-8 编码。 */
export function md5(text) {
  const bytes = new TextEncoder().encode(String(text))
  const bitLength = bytes.length * 8
  const total = (((bytes.length + 8) >>> 6) + 1) * 64
  const buffer = new Uint8Array(total)
  buffer.set(bytes)
  buffer[bytes.length] = 0x80
  const view = new DataView(buffer.buffer)
  view.setUint32(total - 8, bitLength >>> 0, true)
  view.setUint32(total - 4, Math.floor(bitLength / 0x100000000), true)

  let a0 = 0x67452301
  let b0 = 0xefcdab89
  let c0 = 0x98badcfe
  let d0 = 0x10325476

  for (let offset = 0; offset < total; offset += 64) {
    const M = new Uint32Array(16)
    for (let i = 0; i < 16; i++)
      M[i] = view.getUint32(offset + i * 4, true)

    let A = a0
    let B = b0
    let C = c0
    let D = d0
    for (let i = 0; i < 64; i++) {
      let F
      let g
      if (i < 16) {
        F = (B & C) | (~B & D)
        g = i
      } else if (i < 32) {
        F = (D & B) | (~D & C)
        g = (5 * i + 1) % 16
      } else if (i < 48) {
        F = B ^ C ^ D
        g = (3 * i + 5) % 16
      } else {
        F = C ^ (B | ~D)
        g = (7 * i) % 16
      }
      F = (F + A + K[i] + M[g]) >>> 0
      A = D
      D = C
      C = B
      B = (B + rotl(F, SHIFT[i])) >>> 0
    }
    a0 = (a0 + A) >>> 0
    b0 = (b0 + B) >>> 0
    c0 = (c0 + C) >>> 0
    d0 = (d0 + D) >>> 0
  }

  const words = [a0, b0, c0, d0]
  let out = ''
  for (const word of words) {
    for (let i = 0; i < 4; i++)
      out += ((word >>> (i * 8)) & 0xff).toString(16).padStart(2, '0')
  }
  return out
}

const MAGIC = '3go8&$8*3*3h0k(2)2'

/**
 * @param {string} picId 纯数字字符串（大整数）
 * @param {string} [format] jpg/jpeg/png/gif/webp；其它值兜底 jpg
 * @param {number} [size] 传了就追加 `?param=<size>y<size>`（缩略图；官方表情链路不拼）
 */
export function picIdToUrl(picId, format = 'jpg', size = 0) {
  const id = String(picId === undefined || picId === null ? '' : picId).trim()
  if (!/^\d+$/.test(id)) return ''
  let xored = ''
  for (let i = 0; i < id.length; i++) {
    xored += String.fromCharCode(
      id.charCodeAt(i) ^ MAGIC.charCodeAt(i % MAGIC.length),
    )
  }
  const hash = md5(xored)
  let binary = ''
  for (let i = 0; i < hash.length; i += 2) {
    binary += String.fromCharCode(parseInt(hash.slice(i, i + 2), 16))
  }
  const encoded = btoa(binary).replace(/\//g, '_').replace(/\+/g, '-')
  const ext = /^(jpg|jpeg|png|gif|webp)$/i.test(format)
    ? format.toLowerCase()
    : 'jpg'
  const query = Number(size) > 0 ? `?param=${size}y${size}` : ''
  return `https://p1.music.126.net/${encoded}/${id}.${ext}${query}`
}
