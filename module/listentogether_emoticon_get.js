const { body, json, createOption } = require('../util/lisentogether.js')

// 一起听聊天表情：scenes 是 JSON 数组字符串。
//
// 这是**双人房**（FRIEND / MATCH_SONG）的场景表情；多人房（MULTI_MATCH_SONG）
// 聊天面板的贴纸来自 `/social/emoji/groups?resourceType=3`，与这个接口无关。
// 官方默认 `scenes = ["FRIEND","MATCH_SONG"]`；传其它值（如 `["chat"]`）会返回空数组。
const DEFAULT_SCENES = ['FRIEND', 'MATCH_SONG']

module.exports = (query, request) => {
  const scenes =
    query.scenes === undefined || query.scenes === null || query.scenes === ''
      ? DEFAULT_SCENES
      : query.scenes
  const option = createOption(query, 'eapi')
  option.preserveBigInt = true
  return request(
    `/api/listen/together/emoticon/get`,
    body(query, { scenes: json(scenes) }),
    option,
  )
}
