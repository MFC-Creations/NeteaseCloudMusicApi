/**
 * 本地播放器：按**本地列表**播放，用服务端进度做对齐。
 *
 * 设计（按用户要求）：
 * - 播放列表是本地的：进入房间时用服务端队列初始化，之后由本地播放器推进；
 * - 下一首**提前猜**：猜法是「服务端队列里当前歌之后的第一首」（`predictNext` 按 bizId 优先）；
 * - 偏差太大就**硬 seek**（不用变速 `playbackRate`）；也可以手动点「强制同步」；
 * - **本地自动切歌的 15s 宽限**：本地音频自然播完切到下一首后，服务端可能晚 ~1s 才切。
 *   宽限内只忽略「还停在刚才那首旧歌」的快照；服务端一旦切到**别的歌**（含切回更早的歌）
 *   立即跟随，15s 后回到服务端真值。
 *
 * 进度对齐的算法见 sync.mjs（纯函数，可单测）。
 */
import { computeServerNow, needHardSeek, predictNext } from './sync.mjs'

export const AHEAD_GRACE_MS = 15000

/** 队列条目 / 本地条目 / 服务端当前曲之间是不是「同一次播放」：bizId 优先，缺了再比 songId。 */
export function sameEntry(a, b) {
  if (!a || !b) return false
  const aBiz = String(a.bizId || a.songBizId || '')
  const bBiz = String(b.bizId || b.songBizId || '')
  if (aBiz && bBiz) return aBiz === bBiz
  const aId = String(a.songId || '')
  const bId = String(b.songId || '')
  return aId !== '' && aId === bId
}

export function createPlayer({ api, onLog = () => {}, onState = () => {}, virtual = false } = {}) {
  const audio = virtual ? null : new Audio()
  if (audio) audio.preload = 'auto'
  let lastTick = Date.now()

  const urlCache = new Map()
  let loadSeq = 0

  const state = {
    notReadyWarned: false,
    playlist: [], // [{ songId, title, artists, coverUrl, bizId, duration }]
    index: -1,
    playing: false,
    loading: false,
    error: '',
    url: '',
    urlSongId: '', // audio.src 当前对应哪首歌（切歌未 load 完时不读旧 audio 进度）
    virtualTime: 0, // virtual 模式（离线模拟器）的当前进度秒数
    pastKeys: [], // 本地已播过的条目 key（bizId 或 id:songId），最多留 30 个
    aheadSince: 0,
    aheadPrev: null, // 本地 ahead 前服务端还在播的那一首 { songId, bizId }
    lastSyncTarget: null,
    lastSyncAt: 0,
    syncCount: 0,
  }

  const emit = () =>
    onState({ ...state, current: state.playlist[state.index] || null })
  const log = (message, kind) => onLog(message, kind)

  const entryKey = (item) =>
    item
      ? item.bizId
        ? `biz:${item.bizId}`
        : `id:${item.songId || ''}`
      : ''

  const markPast = (item) => {
    const key = entryKey(item)
    if (!key) return
    state.pastKeys = [...state.pastKeys.filter((k) => k !== key), key].slice(-30)
  }

  const isPastEntry = (item, current) => {
    if (!item) return false
    if (current && sameEntry(item, current)) return false
    return state.pastKeys.includes(entryKey(item))
  }

  // ── 当前曲 / 音频源状态 ────────────────────────────────────
  function currentTime() {
    if (virtual) return state.virtualTime
    const local = state.playlist[state.index]
    if (
      local &&
      state.urlSongId &&
      String(state.urlSongId) === String(local.songId)
    ) {
      return Number(audio.currentTime) || 0
    }
    return 0
  }

  function durationMs() {
    const local = state.playlist[state.index]
    if (virtual) return Number(local && local.duration) || 0
    if (
      local &&
      state.urlSongId &&
      String(state.urlSongId) === String(local.songId) &&
      Number.isFinite(audio.duration) &&
      audio.duration > 0
    ) {
      return audio.duration * 1000
    }
    return Number(local && local.duration) || 0
  }

  function playbackMatchesCurrent(playback) {
    const local = state.playlist[state.index]
    const serverSong = playback && playback.song
    if (!local || !serverSong) return false
    return sameEntry(local, {
      songId: serverSong.songId,
      bizId: serverSong.songBizId || serverSong.bizId || '',
    })
  }

  function markLocalAhead() {
    const prev = state.playlist[state.index - 1]
    state.aheadSince = Date.now()
    if (prev) {
      state.aheadPrev = { songId: String(prev.songId || ''), bizId: String(prev.bizId || '') }
    }
  }

  function clearStaleWindow() {
    state.aheadSince = 0
    state.aheadPrev = null
  }

  // ── 取音频地址（音质阶梯 exhigh → standard）────────────────
  async function loadUrl(songId) {
    if (virtual) return ''
    const id = String(songId || '')
    if (!id) return ''
    if (state.urlSongId === id && state.url) return state.url
    const token = ++loadSeq
    state.loading = true
    state.error = ''
    emit()
    const cached = urlCache.get(id)
    if (cached) {
      if (token !== loadSeq) return ''
      state.url = cached
      state.urlSongId = id
      audio.src = cached
      state.loading = false
      emit()
      return cached
    }
    const levels = ['exhigh', 'standard']
    let lastError = ''
    for (const level of levels) {
      try {
        const body = await api.songUrl(id, level)
        // 期间又切到别的歌 → 本次请求作废，不写 audio.src
        if (token !== loadSeq) return ''
        const item = (body && body.data && body.data[0]) || {}
        const raw = item.proxyUrl || item.url || ''
        const url = String(raw).replace(/^http:/i, 'https:')
        if (url) {
          urlCache.set(id, url)
          state.url = url
          state.urlSongId = id
          audio.src = url
          state.loading = false
          emit()
          return url
        }
      } catch (error) {
        lastError = error.message || String(error)
      }
    }
    if (token !== loadSeq) return ''
    state.error = lastError
      ? '取音频地址失败：' + lastError
      : '拿不到音频地址（可能需要登录/会员或版权受限）'
    state.loading = false
    emit()
    return ''
  }

  // ── 播放控制 ──────────────────────────────────────────────
  function alignNowAfterStart() {
    if (virtual) return
    if (
      state.lastSyncTarget !== null &&
      state.lastSyncTarget !== undefined &&
      Number.isFinite(state.lastSyncTarget)
    ) {
      if (seekTo(state.lastSyncTarget)) {
        log(`起播对齐到 ${state.lastSyncTarget.toFixed(1)}s`)
      }
    }
  }

  async function playAt(index) {
    if (index < 0 || index >= state.playlist.length) return
    if (virtual) {
      const previous = state.playlist[state.index]
      if (previous && index !== state.index) markPast(previous)
      state.index = index
      state.virtualTime = 0
      state.playing = true
      emit()
      log(`播放（虚拟时钟）：${state.playlist[index].title || state.playlist[index].songId}`)
      return
    }
    const previous = state.playlist[state.index]
    if (previous && index !== state.index) markPast(previous)
    state.index = index
    const song = state.playlist[index]
    const url = await loadUrl(song.songId)
    if (!url) return
    // loadUrl 期间又切歌了 → 放弃这次播放启动
    if (state.playlist[state.index] !== song && state.playlist[state.index]?.songId !== song.songId) return
    try {
      await audio.play()
      alignNowAfterStart()
      state.playing = true
      log(`播放：${song.title || song.songId}`)
    } catch (error) {
      state.playing = false
      state.error = '播放被浏览器拦了：' + error.message
      log(state.error, 'err')
    }
    emit()
  }

  function toggle() {
    if (!state.playlist.length) return
    if (virtual) {
      if (state.index < 0) {
        playAt(0)
        return
      }
      state.playing = !state.playing
      lastTick = Date.now()
      emit()
      return
    }
    if (state.playing) {
      audio.pause()
      state.playing = false
    } else if (state.index < 0) {
      playAt(0)
      return
    } else {
      audio.play().then(
        () => {
          alignNowAfterStart()
          state.playing = true
          emit()
        },
        (error) => {
          state.error = '播放失败：' + error.message
          emit()
        },
      )
    }
    emit()
  }

  function seekTo(seconds) {
    if (!Number.isFinite(seconds)) return false
    if (virtual) {
      state.virtualTime = Math.max(0, seconds)
      emit()
      return true
    }
    const local = state.playlist[state.index]
    // 新音频还没 load 好（urlSongId 不匹配）或 duration 还没出来 → 不动 audio.currentTime
    if (
      !local ||
      String(state.urlSongId) !== String(local.songId) ||
      !Number.isFinite(audio.duration) ||
      audio.duration <= 0
    ) {
      return false
    }
    const target = Math.max(0, Math.min(seconds, audio.duration - 0.3))
    audio.currentTime = target
    return true
  }

  // ── 与服务端对齐 ──────────────────────────────────────────
  /**
   * @param {object} playback 模型里的 playback（含 song/playedTime/sampledAt/sampledRtt）
   * @param {object} opts { force: 强制同步 }
   * @returns {{ action: string, target: number|null, diff: number|null, reason?: string }}
   */
  function align(playback, opts = {}) {
    // 必须先校验：服务端采样属于本地当前这一首吗？
    // 本地自然切到下一首、服务端晚 ~1s 才切时，旧歌外推进度（接近尾部）不能 seek 到新歌上。
    if (!opts.force && !playbackMatchesCurrent(playback)) {
      return {
        action: 'skip',
        target: null,
        diff: null,
        reason: 'song-mismatch',
      }
    }

    const target = computeServerNow({
      playedTime: playback && playback.playedTime,
      sampledAt: playback && playback.sampledAt,
      sampledRtt: playback && playback.sampledRtt,
      now: Date.now(),
    })
    const local = currentTime()
    state.lastSyncTarget = target

    if (target === null) {
      return { action: 'skip', target: null, diff: null, reason: 'stale-sample' }
    }
    if (opts.force) {
      const ok = seekTo(target)
      state.syncCount += 1
      state.lastSyncAt = Date.now()
      log(
        ok
          ? `强制同步到 ${target.toFixed(1)}s`
          : '强制同步失败（音频还没就绪）',
        ok ? '' : 'err',
      )
      emit()
      return { action: ok ? 'seek' : 'skip', target, diff: ok ? target - local : null }
    }
    if (needHardSeek({ target, local })) {
      const ok = seekTo(target)
      state.syncCount += 1
      state.lastSyncAt = Date.now()
      if (ok) {
        log(`偏差 ${(target - local).toFixed(1)}s，已硬 seek 到 ${target.toFixed(1)}s`)
      } else if (!state.notReadyWarned) {
        state.notReadyWarned = true
        log(`与房间差 ${(target - local).toFixed(1)}s，等开始播放后自动对齐`)
      }
      emit()
      return { action: ok ? 'seek' : 'skip', target, diff: target - local }
    }
    return { action: 'ok', target, diff: target - local }
  }

  /**
   * 用服务端队列重建本地待播（当前这首保留在队首，过滤本地已播过的旧条目）。
   * 全量队列到达后还会补齐标题/封面；partial 队列不截断本地已有的后续条目。
   */
  function rebuildUpcoming(view) {
    const current = state.playlist[state.index]
    if (!current) return
    const currentKey = entryKey(current)
    const seen = new Set([currentKey])
    const upcoming = []
    const fromQueue = view.queue || []
    for (const item of fromQueue) {
      if (isPastEntry(item, current)) continue
      const key = entryKey(item)
      if (seen.has(key)) continue
      seen.add(key)
      const existing = state.playlist.find((it) => sameEntry(it, item))
      upcoming.push({
        ...item,
        title: item.title || existing?.title || item.songId,
        artists: item.artists?.length
          ? item.artists
          : existing?.artists || [],
        coverUrl: item.coverUrl || existing?.coverUrl || '',
      })
    }
    if (view.queueComplete === false) {
      // partial 队列（例如只拿到前 50 首）→ 保留本地额外的后续条目，不截断
      for (const item of state.playlist.slice(state.index + 1)) {
        const key = entryKey(item)
        if (seen.has(key)) continue
        seen.add(key)
        upcoming.push(item)
      }
    }
    state.playlist = [current, ...upcoming]
    state.index = 0
  }

  /**
   * 用服务端状态更新本地播放列表与当前歌曲。
   * @param {object} view selectView 的结果
   */
  async function applyModel(view) {
    if (!view || !view.nowPlaying) return
    const server = view.nowPlaying
    const serverId = server.songId ? String(server.songId) : ''
    const queue = view.queue || []
    const local = state.playlist[state.index]

    // 首次拿到服务端当前曲 → 初始化本地列表
    if (!local) {
      if (!serverId) return
      const item = {
        songId: serverId,
        title: server.title || serverId,
        artists: server.artists || [],
        coverUrl: server.coverUrl || '',
        bizId: String(server.songBizId || ''),
      }
      state.playlist = [item]
      state.index = 0
      rebuildUpcoming(view)
      if (!virtual) await loadUrl(item.songId)
      emit()
      return
    }

    // 服务端当前曲与本地当前一致 → 清掉 ahead 宽限窗口，补齐待播
    if (sameEntry(local, { songId: serverId, bizId: server.songBizId })) {
      clearStaleWindow()
      // 服务端补齐了歌名/封面时回填当前曲
      if (server.title) local.title = server.title
      if (server.artists && server.artists.length) local.artists = server.artists
      if (server.coverUrl) local.coverUrl = server.coverUrl
      rebuildUpcoming(view)
      emit()
      return
    }

    // 本地宽限窗口内：只忽略「还停在本地上次已播完那首」的旧服务端快照；
    // 若服务端切到了别的歌（包括切回更早的歌），立即跟随服务端。
    const inGrace =
      state.aheadSince && Date.now() - state.aheadSince < AHEAD_GRACE_MS
    if (inGrace && state.aheadPrev) {
      const staleSnapshot = sameEntry(
        { songId: serverId, bizId: server.songBizId },
        state.aheadPrev,
      )
      if (staleSnapshot) {
        rebuildUpcoming(view)
        emit()
        return
      }
    }
    if (state.aheadSince) clearStaleWindow()

    // 服务端换歌 → 跟随服务端
    const prevLocal = local
    const item = {
      songId: serverId,
      title: server.title || prevLocal.title || serverId,
      artists: server.artists?.length ? server.artists : prevLocal.artists || [],
      coverUrl: server.coverUrl || prevLocal.coverUrl || '',
      bizId: String(server.songBizId || ''),
    }
    markPast(prevLocal)
    state.playlist = [item]
    state.index = 0
    rebuildUpcoming(view)
    if (virtual) {
      state.virtualTime = 0
      emit()
      return
    }
    if (state.playing) {
      await playAt(0)
    } else {
      await loadUrl(item.songId)
      emit()
    }
  }

  /** 虚拟时钟推进（由外部 ~250ms~1s 定时器调用；真实 audio 模式下为空操作）。 */
  function tick() {
    const now = Date.now()
    const dt = Math.max(0, now - lastTick)
    lastTick = now
    if (!virtual || !state.playing) return
    const current = state.playlist[state.index]
    const durationSec = (Number(current && current.duration) || 0) / 1000
    state.virtualTime += dt / 1000
    if (durationSec && state.virtualTime >= durationSec) {
      state.virtualTime = 0
      if (state.index + 1 < state.playlist.length) {
        const endedSong = current
        state.aheadSince = Date.now()
        state.aheadPrev = endedSong
          ? { songId: String(endedSong.songId || ''), bizId: String(endedSong.bizId || '') }
          : null
        playAt(state.index + 1)
        return
      }
      state.playing = false
    }
    emit()
  }

  if (audio) audio.addEventListener('ended', () => {
    const endedSong = state.playlist[state.index]
    if (state.index + 1 < state.playlist.length) {
      state.aheadSince = Date.now()
      state.aheadPrev = endedSong
        ? { songId: String(endedSong.songId || ''), bizId: String(endedSong.bizId || '') }
        : null
      playAt(state.index + 1)
    } else {
      state.playing = false
      emit()
    }
  })
  if (audio) audio.addEventListener('play', () => {
    state.playing = true
    emit()
  })
  if (audio) audio.addEventListener('pause', () => {
    state.playing = false
    emit()
  })
  if (audio) audio.addEventListener('error', () => {
    if (!state.url) return
    state.error = '音频播放出错（可能 403 / 需要代理）'
    state.playing = false
    emit()
  })

  return {
    state,
    audio,
    applyModel,
    align,
    tick,
    toggle,
    playAt,
    seekTo,
    currentTime,
    durationMs,
    predictNext: () => predictNext(state.playlist.slice(state.index + 1), state.playlist[state.index]),
    markLocalAhead() {
      // 供手动切歌/外部乐观切歌调用：标记当前曲已播过并开 15s 宽限窗口
      const current = state.playlist[state.index]
      if (current) markPast(current)
      markLocalAhead()
    },
    clearStaleWindow,
    isPastEntry: (item) => isPastEntry(item, state.playlist[state.index]),
    get current() {
      return state.playlist[state.index] || null
    },
    setVolume(value) {
      if (audio) audio.volume = Math.max(0, Math.min(1, value))
      emit()
    },
    destroy() {
      if (audio) {
        audio.pause()
        audio.src = ''
      }
    },
  }
}
