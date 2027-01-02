// 社交-上传自定义表情
//
// 上游 `/api/social/emoji/upload` 只收 `imgs`（JSON 数组，每项
// `{ picId, width, height, format }`），**图片二进制不经过这个接口**：
// 官方客户端先把图片传到网易云图片服务（NOS）拿 picId，再调这个接口入库。
//
// 浏览器端没有 NOS 上传能力，所以这里支持两种调用：
// 1. `imgFile`（multipart 表单文件，字段名 `imgFile`）：本仓库先走 NOS 图片
//    上传拿 picId（docId 即 picId），再自动调上游 upload。可选 `width` / `height`。
// 2. `imgs`（JSON 数组字符串）：已有 picId 时直接透传（与上游一致）。
const uploadPlugin = require('../plugins/upload')
const { getFileExtension } = require('../util/fileHelper')
const { body, json, createOption } = require('../util/lisentogether.js')

const IMAGE_FORMATS = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp'])

const resolveFormat = (filename) => {
  const ext = String(getFileExtension(filename) || '').toLowerCase()
  if (IMAGE_FORMATS.has(ext)) return ext
  return 'jpg'
}

module.exports = async (query, request) => {
  const option = createOption(query, 'eapi')
  option.preserveBigInt = true

  // 分支 1：直接传图片文件 → 先上 NOS 拿 picId
  if (query.imgFile && query.imgFile.name) {
    const format = resolveFormat(query.imgFile.name)
    // alloc 的 ext 不认 jpeg 就退回 jpg；URL 扩展名不影响内容
    const uploadInfo = await uploadPlugin(query, request, {
      ext: format === 'jpeg' ? 'jpg' : format,
    })
    const picId = String(uploadInfo.imgId || '')
    if (!picId || picId === '-1') {
      return {
        status: 500,
        body: { code: 500, msg: '图片上传失败：没有拿到 picId' },
      }
    }
    const width = Math.max(0, Math.round(Number(query.width) || 0))
    const height = Math.max(0, Math.round(Number(query.height) || 0))
    const imgs = JSON.stringify([{ picId, format, width, height }])
    return request(`/api/social/emoji/upload`, { imgs }, option)
  }

  // 分支 2：已有 picId，直接透传 imgs
  if (query.imgs === undefined || query.imgs === null || query.imgs === '') {
    return {
      status: 400,
      body: {
        code: 400,
        msg: '请提供 imgFile（上传图片文件）或 imgs（JSON 数组字符串）',
      },
    }
  }
  const imgs = json(query.imgs)
  try {
    const parsed = JSON.parse(imgs)
    if (!Array.isArray(parsed)) throw new Error('not array')
  } catch {
    return {
      status: 400,
      body: { code: 400, msg: 'imgs 需要是 JSON 数组字符串' },
    }
  }
  // 透传分支：保持与上游一致，除 imgs 外其它非传输参数一并转发
  return request(`/api/social/emoji/upload`, body(query, { imgs }), option)
}
