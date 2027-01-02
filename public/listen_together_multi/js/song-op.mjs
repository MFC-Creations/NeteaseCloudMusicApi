/**
 * 歌曲操作（`song/operate`）的目标曲目解析。
 *
 * 官方语义（上游 `songs.js` / `home.md` 第 8 节）：
 *   - `operate=1` 加歌：新增一首，`bizId` 必须为空；
 *   - `operate=2` 顶歌 / `operate=7` 删歌：定位到队列里那一首（用行上的 songId/bizId）；
 *   - `operate=3` 点赞 / `operate=5` 红心：作用于**当前播放曲**；
 *   - `operate=4` 切歌：**切掉当前正在播放的歌曲、改播队列里的下一首**。
 *
 * 切歌最容易搞错的一点：要定位的是**服务端当前播放曲**的 `songId` / `songBizId`，
 * 而不是本地「提前切歌」（ahead）推算出来的那一首——本地 ahead 时服务端还没换歌，
 * 发过去的 bizId 服务端认不出，切歌会失败。
 */
export const SONG_OPERATE = Object.freeze({
  ADD: 1,
  TOP: 2,
  ZAN: 3,
  CUT: 4,
  RED_HEART: 5,
  DELETE: 7,
})

const str = (value) => (value === undefined || value === null ? '' : String(value))

/**
 * 解析一次歌曲操作的目标曲目。
 *
 * @param {object} params
 * @param {number} params.operate 操作类型
 * @param {object} params.view 房间视图（`nowPlaying` 为服务端当前播放曲）
 * @param {object} [params.displayed] 界面显示的当前曲（本地 ahead 时可能是下一首）
 * @param {object} [params.requested] 调用方指定的曲目（队列行操作）
 * @returns {{ songId: string, bizId: string }}
 */
export function resolveSongOpTarget({ operate, view = {}, displayed, requested } = {}) {
  const op = Number(operate)
  const server = view.nowPlaying || {}
  const shown = displayed || server
  const asked = requested || {}

  // 切歌：始终定位服务端当前播放曲（本地 ahead 的曲不算）
  if (op === SONG_OPERATE.CUT) {
    if (server.songId) {
      return { songId: str(server.songId), bizId: str(server.songBizId) }
    }
    return { songId: str(shown.songId), bizId: str(shown.songBizId) }
  }

  // 加歌：新增一首，bizId 必须为空
  if (op === SONG_OPERATE.ADD) {
    return { songId: str(asked.songId || shown.songId || ''), bizId: '' }
  }

  // 队列行操作（顶歌 / 删歌）：用行上明确的 songId/bizId
  if (asked.songId) {
    return {
      songId: str(asked.songId),
      bizId: str(asked.bizId || asked.songBizId || ''),
    }
  }

  // 点赞 / 红心：作用于服务端当前播放曲（与旧版 demo 的 playingInfo 一致）。
  // 本地 ahead 时界面显示的是下一首，服务端其实还没换歌，赞它会落空。
  if (op === SONG_OPERATE.ZAN || op === SONG_OPERATE.RED_HEART) {
    if (server.songId) {
      return { songId: str(server.songId), bizId: str(server.songBizId) }
    }
    return { songId: str(shown.songId), bizId: str(shown.songBizId) }
  }

  // 其余兜底：当前播放曲
  return {
    songId: str(shown.songId || server.songId || ''),
    bizId: str(shown.songBizId || server.songBizId || ''),
  }
}
