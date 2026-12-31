// 歌单底部的「已下架歌曲」入口，清单内容由 playlist_offline_song 获取
const createOption = require('../util/option.js')

module.exports = (query, request) => {
  return request(
    '/api/playlist/offline/song/entrance/get',
    { playlistId: query.id, ackTime: 0, clientShowState: true },
    createOption(query, 'eapi'),
  )
}
