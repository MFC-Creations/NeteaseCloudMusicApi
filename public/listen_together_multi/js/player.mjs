/**
 * 本地播放器：按**本地列表**播放，用服务端进度做对齐。
 *
 * 设计（按用户要求）：
 * - 播放列表是本地的：进入房间时用服务端队列初始化，之后由本地播放器推进；
 * - 下一首**提前猜**：猜法是「服务端队列里当前歌之后的第一首」；
 *   猜错了（服务端队列变了）**立刻**按服务端队列重建本地列表；
 * - 偏差太大就**硬 seek**（不用变速）；也可以手动点「强制同步」。
 *
 * 进度对齐的算法见 sync.mjs（纯函数，可单测）。
 */
import {
  computeServerNow,
  needHardSeek,
  predictNext,
} from '/listen-together/sync.mjs'

export function createPlayer({ api, onLog = () => {}, onState = () => {} } = {}) {
  const audio = new Audio()
  audio.preload = 'auto'

  const state = {
    notReadyWarned: false,
    playlist: [], // [{ songId, title, artists, coverUrl, bizId }]
    index: -1,
    playing: false,
    loading: false,
    error: '',
    url: '',
    urlSongId: '',
    lastSyncTarget: null, // 上次对齐到的位置（秒）
    lastSyncAt: 0, // 上次对齐的本地时刻
    syncCount: 0,
  }

  const emit = () => onState({ ...state, current: state.playlist[state.index] || null })

  const log = (message, kind) => onLog(message, kind)

  // ── 取音频地址 ─────────────────────────────────────────────
  async function loadUrl(songId) {
    if (!songId) return ''
    if (state.urlSongId === songId && state.url) return state.url
    state.loading = true
    state.error = ''
    emit()
    try {
      const body = await api.songUrl(songId)
      const item = (body && body.data && body.data[0]) || {}
      // CDN 给的是 http，页面走 https 时会被浏览器当混合内容拦掉 → 升成 https
      const raw = item.proxyUrl || item.url || ''
      const url = raw.replace(/^http:/i, 'https:')
      if (!url) {
        state.error = '拿不到音频地址（可能需要登录/会员或版权受限）'
        state.loading = false
        emit()
        return ''
      }
      state.url = url
      state.urlSongId = songId
      audio.src = url
      state.loading = false
      emit()
      return url
    } catch (error) {
      state.error = '取音频地址失败：' + error.message
      state.loading = false
      emit()
      return ''
    }
  }

  // ── 播放控制 ──────────────────────────────────────────────
  async function playAt(index) {
    if (index < 0 || index >= state.playlist.length) return
    state.index = index
    const song = state.playlist[index]
    const url = await loadUrl(song.songId)
    if (!url) return
    try {
      await audio.play()
      // 起播先对齐到房间位置（否则会从 0 开始播，再被硬 seek 拉过去）
      if (state.lastSyncTarget !== null && state.lastSyncTarget !== undefined) {
        if (seekTo(state.lastSyncTarget)) {
          log(`起播对齐到 ${state.lastSyncTarget.toFixed(1)}s`)
        }
      }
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
    if (state.playing) {
      audio.pause()
      state.playing = false
    } else {
      if (state.index < 0) {
        playAt(0)
        return
      }
      audio.play().then(
        () => {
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
    if (!Number.isFinite(seconds) || !audio.duration) return false
    const target = Math.max(0, Math.min(seconds, audio.duration - 0.3))
    audio.currentTime = target
    return true
  }

  // ── 与服务端对齐 ──────────────────────────────────────────
  /**
   * @param {object} playback 模型里的 playback（含 playedTime/sampledAt/sampledRtt）
   * @param {object} opts { force: 强制同步 }
   * @returns {{ action: string, target: number|null, diff: number|null }}
   */
  function align(playback, opts = {}) {
    const target = computeServerNow({
      playedTime: playback && playback.playedTime,
      sampledAt: playback && playback.sampledAt,
      sampledRtt: playback && playback.sampledRtt,
      now: Date.now(),
    })
    const local = audio.currentTime || 0
    state.lastSyncTarget = target

    if (target === null) {
      // 样本不可信（太旧）：什么都不做，别乱 seek
      return { action: 'skip', target: null, diff: null }
    }
    if (opts.force) {
      const ok = seekTo(target)
      state.syncCount += 1
      state.lastSyncAt = Date.now()
      log(
        ok
          ? `强制同步到 ${target.toFixed(1)}s`
          : '强制同步失败（还没拿到音频长度）',
        ok ? '' : 'err',
      )
      emit()
      return { action: 'seek', target, diff: target - local }
    }
    if (needHardSeek({ target, local })) {
      const ok = seekTo(target)
      state.syncCount += 1
      state.lastSyncAt = Date.now()
      if (ok) {
        log(`偏差 ${(target - local).toFixed(1)}s，已硬 seek 到 ${target.toFixed(1)}s`)
      } else if (!state.notReadyWarned) {
        // 音频还没 load 完（用户还没点播放）——这不算错，提醒一次就够
        state.notReadyWarned = true
        log(`与房间差 ${(target - local).toFixed(1)}s，等开始播放后自动对齐`)
      }
      emit()
      return { action: 'seek', target, diff: target - local }
    }
    return { action: 'ok', target, diff: target - local }
  }

  /**
   * 用服务端状态更新本地播放列表与当前歌曲。
   *
   * @param {object} view selectView 的结果
   */
  async function applyModel(view) {
    if (!view) return
    const currentSongId = view.nowPlaying && view.nowPlaying.songId
    const queue = view.queue || []
    const local = state.playlist[state.index]

    // 1) 服务端换歌了 → 立刻切过去
    if (currentSongId && (!local || String(local.songId) !== String(currentSongId))) {
      const title = view.nowPlaying.title || currentSongId
      const item = {
        songId: String(currentSongId),
        title,
        artists: view.nowPlaying.artists || [],
        coverUrl: view.nowPlaying.coverUrl || '',
        bizId: view.nowPlaying.songBizId || '',
      }
      const rest = queue.filter(
        (song) => String(song.songId) !== String(currentSongId),
      )
      state.playlist = [item, ...rest]
      state.index = 0
      if (state.playing) {
        await playAt(0)
      } else {
        await loadUrl(item.songId)
        emit()
      }
      return
    }

    // 2) 当前歌没变 → 检查「下一首」预测是否错了
    const predicted = predictNext(queue, currentSongId)
    const localNext = state.playlist[state.index + 1]
    if (
      predicted &&
      (!localNext || String(localNext.songId) !== String(predicted.songId))
    ) {
      // 猜错了 → 立刻按服务端队列重建本地列表（当前这首保留在队首）
      const current = state.playlist[state.index]
      const rest = queue.filter(
        (song) => String(song.songId) !== String(currentSongId),
      )
      state.playlist = current ? [current, ...rest] : rest
      log('下一首预测与服务器不一致，已按服务器队列更新', 'err')
      emit()
    }
  }

  // 播完自动下一首
  audio.addEventListener('ended', () => {
    if (state.index + 1 < state.playlist.length) {
      playAt(state.index + 1)
    } else {
      state.playing = false
      emit()
    }
  })
  audio.addEventListener('play', () => {
    state.playing = true
    emit()
  })
  audio.addEventListener('pause', () => {
    state.playing = false
    emit()
  })
  audio.addEventListener('error', () => {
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
    toggle,
    playAt,
    seekTo,
    get current() {
      return state.playlist[state.index] || null
    },
    setVolume(value) {
      audio.volume = Math.max(0, Math.min(1, value))
      emit()
    },
    destroy() {
      audio.pause()
      audio.src = ''
    },
  }
}
