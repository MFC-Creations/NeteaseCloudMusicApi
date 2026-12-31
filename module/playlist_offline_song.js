// 歌单底部的已下架歌曲
const createOption = require('../util/option.js')

module.exports = (query, request) => {
  return request(
    '/api/playlist/offline/song/get/',
    { playlistId: query.id },
    createOption(query),
  )
}
