/**
 * 接口封装：只认本仓库的路由，不自己拼上游 path。
 *
 * 约定：
 * - 全部 GET + query，和仓库其它 demo 一致；
 * - 每个请求都带 `timestamp`，绕开 server.js 里 2 分钟的响应缓存；
 * - cookie 可以不传——服务端会用 NETEASE_COOKIE 兜底；页面上也可以手填。
 */

export const state = {
  cookie: '',
}

/** 需要登录的接口统一带上 cookie。 */
function auth(params) {
  if (!state.cookie) return params
  return { ...params, cookie: state.cookie }
}

export async function get(path, params = {}) {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(auth(params))) {
    if (value === undefined || value === null || value === '') continue
    query.set(key, String(value))
  }
  query.set('timestamp', String(Date.now()))
  const url = `${path}?${query.toString()}`
  const response = await fetch(url, { credentials: 'include' })
  const text = await response.text()
  try {
    return JSON.parse(text)
  } catch {
    return { code: response.status, msg: text.slice(0, 200) }
  }
}

/** 特殊房（specialOperate=true）要走 /multi/special/*，其余走 /multi/match/*。 */
const roomPath = (specialOperate) =>
  specialOperate ? '/listentogether/multi/special' : '/listentogether/multi/match'

// ── 房间状态 ────────────────────────────────────────────────
export const statusGet = () => get('/listentogether/multi/match/status/get')

export const heartbeat = (roomId) =>
  get('/listentogether/multi/match/heartbeat', { roomId })

export const waitSongList = (roomId, page) =>
  get('/listentogether/multi/match/wait/song/list', {
    roomId,
    // 上游的 page 是 JSON 字符串，传对象要自己序列化
    page: typeof page === 'object' && page ? JSON.stringify(page) : page,
  })

export const roomUserList = (roomId) =>
  get('/listentogether/multi/match/room/user/list', { roomId })

export const roomUserInfo = (roomId, userId) =>
  get('/listentogether/multi/match/room/user/info', { roomId, userId })

export const msgHistory = (roomId, options = {}) =>
  get(`${roomPath(options.specialOperate)}/msg/history`, { roomId, ...options })

export const playedSongList = (roomId, options = {}) =>
  get('/listentogether/multi/match/played/song/list', { roomId, ...options })

export const songDetail = (ids) => get('/song/detail', { ids })

export const chatroomToken = (roomId) =>
  get('/listentogether/multi/chatroom/token', { roomId })

export const songPrivilegeCheck = (ids) =>
  get('/listentogether/multi/song/privilege/check', { ids })

// ── 匹配 ────────────────────────────────────────────────────
export const matchPoll = (options = {}) =>
  get('/listentogether/multi/match/poll', options)

export const matchEnter = (songId) =>
  get('/listentogether/multi/match', { songId })

export const matchAck = (roomId, inviterUid, agree = true) =>
  get('/listentogether/multi/match/ack', { roomId, inviterUid, agree })

export const matchCancel = () => get('/listentogether/multi/match/cancel')

export const matchExit = (roomId, exitType) =>
  get('/listentogether/multi/match/exit', { roomId, exitType })

// ── 房间操作 ────────────────────────────────────────────────
export const songOperate = (roomId, operate, song) =>
  get(`${roomPath(song && song.specialOperate)}/song/operate`, {
    roomId,
    operate,
    ...song,
  })

export const chatSend = (payload) =>
  get('/listentogether/multi/chat/send', payload)

export const roomCreate = (payload) =>
  get('/listentogether/multi/room/create', payload)
