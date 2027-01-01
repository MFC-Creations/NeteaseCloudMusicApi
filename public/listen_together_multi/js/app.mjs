/**
 * demo 入口。
 *
 * 这一版是「模型调试台」：先把接口响应 apply 进房间对象，把模型和变更日志
 * 摊开看，确认数据形状、字段来源和完整性，再谈正式界面。
 */
import { createStore } from './room-store.mjs'
import * as api from './api.mjs'
import { createImConnection } from './im.mjs'

const store = createStore()
const im = createImConnection({
  onMessage: (message) => {
    store.apply('im', message, { now: Date.now(), source: 'nim' })
  },
  onStatus: (status, detail) => {
    const el = document.getElementById('im-status')
    if (el) el.textContent = `IM: ${status}${detail ? ' ' + detail : ''}`
  },
})

const $ = (id) => document.getElementById(id)
const record = []

function log(line, kind = 'info') {
  const box = $('log')
  if (!box) return
  const item = document.createElement('div')
  item.className = `log-line ${kind}`
  item.textContent = `${new Date().toLocaleTimeString()} ${line}`
  box.prepend(item)
  while (box.children.length > 200) box.lastChild.remove()
}

/** 把一次接口调用记进录制流（导出 JSONL 用）。 */
function capture(kind, req, resp) {
  record.push({
    ts: Date.now(),
    kind,
    req: { ...req, cookie: undefined },
    resp,
  })
}

// ── 渲染 ────────────────────────────────────────────────────

function render() {
  const view = store.view()
  const report = store.describe()

  $('room-id').textContent = view.identity.roomId || '（未进房）'
  $('room-meta').textContent = [
    `chatRoomId=${view.identity.chatRoomId || '-'}`,
    `roomType=${view.identity.roomType || '-'}`,
    `roomBizType=${view.identity.roomBizType || '-'}`,
    `specialOperate=${view.identity.specialOperate}`,
    `closed=${view.identity.closed}`,
  ].join('  ')

  $('now-playing').textContent = view.nowPlaying.title
    ? `${view.nowPlaying.title} — ${view.nowPlaying.artists.join('/')}`
    : '（没有歌曲信息，snapshot 只给 id，需要 /song/detail 补）'
  $('now-playing-meta').textContent = [
    `songBizId=${view.nowPlaying.songBizId || '-'}`,
    `playedTime=${view.nowPlaying.playedTime}`,
    `duration=${view.nowPlaying.songDuration}`,
    `zan=${view.nowPlaying.zanCnt}`,
    `wait=${view.nowPlaying.waitSongCount}`,
    `version=${view.nowPlaying.version}`,
  ].join('  ')

  $('members').textContent = view.members.length
    ? view.members.map((m) => m.nickname || m.uid).join('、')
    : '（空）'
  $('members-meta').textContent = `online=${view.onlineCount} · 名单完整=${
    view.membersComplete ? '是' : '否（snapshot 只给部分）'
  }`

  $('queue').textContent = view.queue.length
    ? view.queue.map((item) => item.title || item.songId).join('、')
    : '（空）'
  $('queue-meta').textContent = `队列完整=${
    view.queueComplete ? '是' : '否（snapshot 只有前 4 首预览）'
  }`

  $('chat').textContent = view.chat.length
    ? view.chat.slice(-8).map((m) => `${m.uid}: ${m.text}`).join('\n')
    : '（空）'
  $('chat-meta').textContent = `历史完整=${
    view.chatComplete ? '是' : '否'
  } · 共 ${view.chat.length} 条`

  $('played').textContent = view.played.length
    ? view.played.map((item) => item.title || item.songId).join('、')
    : '（空）'
  $('played-meta').textContent = `共 ${view.played.length} 首 · 完整=${
    view.playedComplete ? '是' : '否'
  }`

  $('cooldown').textContent = `加歌冷却剩余 ${view.cooldown.remaining} 秒`
  $('texts').textContent = `${view.texts.current || ''} ${view.texts.next || ''}`.trim()

  $('missing').textContent = report.missing.length
    ? report.missing.join('、')
    : '（无缺失）'
  $('conflicts').textContent = report.conflicts.length
    ? report.conflicts.map((c) => `${c.field}: ${c.detail}`).join('\n')
    : '（无冲突）'

  const sources = Object.entries(report.sources)
    .map(([group, info]) => `${group} ← ${info.source}`)
    .join('\n')
  $('sources').textContent = sources || '（空）'

  $('model').textContent = JSON.stringify(store.room, null, 2)
}

// ── 动作 ────────────────────────────────────────────────────

async function run(label, fn) {
  try {
    const result = await fn()
    log(`${label} 完成`)
    return result
  } catch (error) {
    log(`${label} 失败：${error.message}`, 'err')
    return null
  }
}

const actions = {
  async status() {
    const body = await api.statusGet()
    capture('status', {}, body)
    store.apply('status', body, { now: Date.now(), source: 'status/get' })
  },
  async heartbeat() {
    const roomId = store.room.roomId
    const body = await api.heartbeat(roomId)
    capture('heartbeat', { roomId }, body)
    store.apply('heartbeat', body, { now: Date.now(), source: 'heartbeat' })
  },
  async queue() {
    const roomId = store.room.roomId
    const body = await api.waitSongList(roomId)
    capture('queue', { roomId }, body)
    store.apply('queue', body, { now: Date.now(), source: 'wait/song/list' })
  },
  async members() {
    const roomId = store.room.roomId
    const body = await api.roomUserList(roomId)
    capture('members', { roomId }, body)
    store.apply('members', body, { now: Date.now(), source: 'room/user/list' })
  },
  async chat() {
    const roomId = store.room.roomId
    const body = await api.msgHistory(roomId)
    capture('chat', { roomId }, body)
    store.apply('chat', body, { now: Date.now(), source: 'match/msg/history' })
  },
  async played() {
    const roomId = store.room.roomId
    const body = await api.playedSongList(roomId)
    capture('played', { roomId }, body)
    store.apply('played', body, { now: Date.now(), source: 'played/song/list' })
  },
  async matchPoll() {
    const body = await api.matchPoll({ wait: 0 })
    capture('matchPoll', {}, body)
    store.apply('match', body, { now: Date.now(), source: 'match/poll' })
  },
  async songMeta() {
    const songId = store.room.playback.song
      ? store.room.playback.song.songId
      : ''
    if (!songId) {
      log('没有当前歌曲 id，先拉快照', 'err')
      return
    }
    const body = await api.songDetail(songId)
    capture('songMeta', { songId }, body)
    const song = (body.data && body.data.songs && body.data.songs[0]) || {}
    store.apply('songMeta', song, { now: Date.now(), source: 'song/detail' })
  },
  async im() {
    const chatRoomId = store.room.chatRoomId
    if (!chatRoomId) {
      log('没有 chatRoomId，先拉快照', 'err')
      return
    }
    const body = await api.chatroomToken(chatRoomId)
    capture('chatroomToken', { roomId: chatRoomId }, body)
    const data = body.data || {}
    if (!data.accId || !data.token) {
      log('拿不到 IM 凭据：' + JSON.stringify(body).slice(0, 200), 'err')
      return
    }
    await im.connect({
      accId: data.accId,
      token: data.token,
      chatRoomId,
      nickname: 'demo',
      avatar: '',
    })
    log('IM 已连接')
  },
}

function bind() {
  for (const [name, handler] of Object.entries(actions)) {
    const button = document.querySelector(`[data-action="${name}"]`)
    if (button) {
      button.addEventListener('click', () => run(name, handler))
    }
  }

  $('cookie').value = localStorage.getItem('lt_cookie') || ''
  $('save-cookie').addEventListener('click', () => {
    const value = $('cookie').value.trim()
    localStorage.setItem('lt_cookie', value)
    api.state.cookie = value
    log(value ? 'cookie 已保存到 localStorage' : 'cookie 已清空')
  })
  api.state.cookie = $('cookie').value.trim()

  $('export').addEventListener('click', () => {
    const blob = new Blob([record.map((item) => JSON.stringify(item)).join('\n')], {
      type: 'application/x-ndjson',
    })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = `listen-together-${Date.now()}.jsonl`
    link.click()
    URL.revokeObjectURL(link.href)
    log(`已导出 ${record.length} 条录制记录`)
  })

  $('clear').addEventListener('click', () => {
    record.length = 0
    store.reset()
    log('已清空录制与模型')
  })
}

store.subscribe(() => render())
bind()
render()
log('模型调试台已就绪（正式界面待做）')
