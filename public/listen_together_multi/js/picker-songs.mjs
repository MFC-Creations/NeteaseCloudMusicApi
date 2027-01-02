/**
 * 选歌面板里的歌形归一化（搜索 / 歌单曲目 / 歌单推荐）。
 *
 * 真实接口里同一首歌有好几种 JSON 形状：
 * - `playlist/track/all`、`cloudsearch`：`{ id, name, ar: [{name}], al: { picUrl } }`
 * - `playlist/song/rcmd`：`{ songData: { id, name, artists: [{name}], album: { picUrl } }, rcmdTag }`
 *   （注意内层用的是 `artists` / `album`，不是 v3 的 `ar` / `al`）
 * 这里统一成 `{ id, name, artists: [{name}], coverUrl, rcmdTag }`。
 */
const str2 = (value) => (value === undefined || value === null ? '' : String(value))

export function normalizeAddSong(item) {
  const sd = item?.songData || item || {}
  const rawArtists = sd.ar || sd.artists || []
  const artists = (Array.isArray(rawArtists) ? rawArtists : []).map((a) =>
    typeof a === 'string' ? { name: a } : { name: str2(a?.name || '') },
  )
  return {
    id: String(sd.id ?? sd.resourceId ?? ''),
    name: str2(sd.name || sd.title),
    artists,
    coverUrl: sd.al?.picUrl || sd.album?.picUrl || sd.coverUrl || '',
    rcmdTag: item?.rcmdTag || '',
  }
}

/**
 * 解析 `listentogether/multi/playlist/song/rcmd` 的推荐列表。
 *
 * 真实接口实测（fork → `/api/listen/together/multi/playlist/song/rcmd`）：
 * `data` **直接是数组**（每项 `{ songData, rcmdTag, alg, score }`），不是 `{ songs: [] }`。
 * 之前代码读 `data.songs || data.list`，永远拿到空数组 → 歌单推荐置顶形同虚设。
 *
 * 兼容三种形状：裸数组（真实）/ `{songs}` / `{list}`（旧兜底）。
 */
export function normalizeRcmdList(body) {
  const data = body?.data
  const list = Array.isArray(data)
    ? data
    : Array.isArray(data?.songs)
      ? data.songs
      : Array.isArray(data?.list)
        ? data.list
        : []
  const seen = new Set()
  const result = []
  for (const item of list) {
    const song = normalizeAddSong(item)
    if (!song.id || song.id === 'undefined') continue
    if (seen.has(song.id)) continue
    seen.add(song.id)
    result.push(song)
  }
  return result
}

/**
 * 官方 rn-tt-search 的合并顺序：推荐置顶（保留「荐」标与 rcmdTag），
 * 后面接去重后的歌单曲目。
 */
export function mergeRcmdWithTracks(rcmdSongs = [], tracks = []) {
  const rcmdIds = new Set((rcmdSongs || []).map((s) => String(s.id)))
  const tail = []
  const tailIds = new Set()
  for (const song of tracks || []) {
    const id = String(song.id)
    if (rcmdIds.has(id) || tailIds.has(id)) continue
    tailIds.add(id)
    tail.push(song)
  }
  return [...(rcmdSongs || []), ...tail]
}
