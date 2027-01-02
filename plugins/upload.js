const { default: axios } = require('axios')
const createOption = require('../util/option.js')
const { getUploadData } = require('../util/fileHelper')

/**
 * 上传图片到网易云图片服务（NOS）。
 *
 * @param {object} query 请求参数（`imgFile` 为上传的文件，来自 express-fileupload）
 * @param {Function} request 请求函数（用于 `/api/nos/token/alloc`）
 * @param {{ bucket?: string, ext?: string }} [options]
 *   bucket 默认 `yyimgs`（图片服务）；ext 默认 `jpg`。表情上传按原格式传 gif/png/jpg。
 */
module.exports = async (query, request, options = {}) => {
  const bucket = options.bucket || 'yyimgs'
  const ext = options.ext || 'jpg'
  const data = {
    bucket,
    ext,
    filename: query.imgFile.name,
    local: false,
    nos_product: 0,
    return_body: `{"code":200,"size":"$(ObjectSize)"}`,
    type: 'other',
  }
  const res = await request(
    `/api/nos/token/alloc`,
    data,
    createOption(query, 'weapi'),
  )

  const res2 = await axios({
    method: 'post',
    url: `https://nosup-hz1.127.net/${bucket}/${res.body.result.objectKey}?offset=0&complete=true&version=1.0`,
    headers: {
      'x-nos-token': res.body.result.token,
      'Content-Type': query.imgFile.mimetype || 'image/jpeg',
    },
    data: getUploadData(query.imgFile),
  })

  return {
    url_pre: 'https://p1.music.126.net/' + res.body.result.objectKey,
    imgId: res.body.result.docId,
  }
}
