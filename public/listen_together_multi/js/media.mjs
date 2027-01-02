/**
 * 网易云图片 URL 的尺寸参数。
 *
 * 网易云图片 CDN 支持在 URL 后追加 `?param=宽y高`（例如 `?param=100y100`），
 * 会按需返回裁剪/缩放后的图片，不改变原图；列表小图不必再下载整张大图，
 * 正在播放的大封面也可以按实际展示尺寸取图。
 *
 * 只处理网易云图片域名：demo 的 data URI、二维码和其他 CDN 原样返回。
 */
const NETEASE_IMAGE_RE = /^https?:\/\/(?:[a-z0-9-]+\.)*(?:music\.126\.net|126\.net|127\.net)\//i

export function imgUrl(url, width, height = width) {
  if (!url || typeof url !== 'string') return ''
  if (!NETEASE_IMAGE_RE.test(url)) return url
  const w = Math.round(Number(width) || 0)
  const h = Math.round(Number(height) || 0)
  if (w <= 0 || h <= 0) return url
  try {
    const u = new URL(url)
    // 接口或调用方已经带了 param 就尊重原值
    if (!u.searchParams.has('param')) u.searchParams.set('param', `${w}y${h}`)
    return u.toString()
  } catch {
    return url
  }
}

export default imgUrl
