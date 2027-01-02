/**
 * 成员推荐卡片（官方 RN 的 `rn-tt-user` 成员详情）。
 *
 * 点成员头像/名字后弹出的面板，数据来自
 * `/listentogether/multi/match/room/user/info`：
 *   - `data.multiLtRoomUserDTO`：昵称、头像、`rcmdSongCount`（共推荐了几首）、
 *     `likeCount`（已获得几个赞）、`follow`（是否已关注）、`leave`（是否已离开）；
 *   - `data.songInfoVo.songLists`：该成员的已播 / 待播歌曲，
 *     每条的 `status` 区分：`0` = 待播，`1/2` = 正在播 / 已播；
 *     歌曲的赞数在 `songInfo.zanCnt`，顶歌数在 `songInfo.upCnt`。
 *
 * 这里只做纯数据归一化，UI 交给 app.mjs 渲染（便于单测）。
 */
const str = (value) => (value === undefined || value === null ? '' : String(value))
const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0)

const normalizeSong = (entry) => {
  const song = (entry && (entry.songInfo || entry.song)) || {}
  return {
    bizId: str(song.bizId !== undefined ? song.bizId : entry && entry.bizId),
    songId: str(song.resourceId !== undefined ? song.resourceId : song.songId),
    title: str(song.title || song.name),
    artists: Array.isArray(song.artistName)
      ? song.artistName.map((a) => (typeof a === 'string' ? a : str(a && a.name)))
      : [],
    coverUrl: str(song.coverUrl),
    zanCnt: num(song.zanCnt),
    upCnt: num(song.upCnt),
    status: num(entry && entry.status),
    playing: Boolean(entry && entry.playing),
  }
}

/**
 * 归一化成员推荐详情。
 * @param {object} body 上游响应体 `{ code, data: { multiLtRoomUserDTO, songInfoVo } }`
 * @param {object} [fallback] 兜底成员（列表里已有的昵称/头像）
 */
export function normalizeMemberInfo(body, fallback = {}) {
  const data = (body && body.data) || {}
  const dto = data.multiLtRoomUserDTO || {}
  const songInfo = data.songInfoVo || {}
  const lists = Array.isArray(songInfo.songLists) ? songInfo.songLists : []

  const user = {
    uid: str(dto.userId || fallback.uid || ''),
    nickname: str(dto.nickname || fallback.nickname || '听友'),
    avatar: str(dto.avatarUrl || fallback.avatar || ''),
    rcmdSongCount: num(dto.rcmdSongCount),
    likeCount: num(dto.likeCount),
    follow: Boolean(dto.follow),
    leave: Boolean(dto.leave),
  }

  const played = []
  const waiting = []
  for (const entry of lists) {
    const song = normalizeSong(entry)
    // status=0 是待播；其余（1 正在播 / 2 已播）都算已播
    if (song.status === 0) waiting.push(song)
    else played.push(song)
  }

  const page = songInfo.page || {}
  return {
    user,
    played,
    waiting,
    cursor: str(page.cursor),
    more: page.more === true && Boolean(str(page.cursor)),
  }
}
