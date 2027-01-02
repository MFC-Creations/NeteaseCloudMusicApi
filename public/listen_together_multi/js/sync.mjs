/**
 * 播放进度对齐（纯函数，无 DOM 依赖，便于单测）。
 *
 * 核心问题：服务端返回的 `playedTime` 是在**请求往返途中**某个时刻采到的，
 * 本地拿到它时已经又过去了一点时间。直接拿它 seek 会慢半拍。
 *
 * 采样时刻的估计：取请求往返的**中点**
 *
 *   采样时刻 ≈ t_send + RTT/2
 *
 * 于是「服务端此刻应该播到」=
 *
 *   server_playedTime + (now - t_send) - RTT/2
 *
 * 其中 RTT = t_recv - t_send。IM 推送帧没有请求往返，用**到达时刻**当采样时刻
 * （RTT = 0）。
 *
 * 明确**不使用变速**（playbackRate）来掩盖偏差：变速会改变音高/语速，
 * 听感比偶尔跳一下更糟。这里只做「偏差超过阈值就硬 seek」。
 */

/** 采样超过这个时长就不信任了（房间可能已经安静下来/数据已过期）。 */
export const DEFAULT_MAX_SAMPLE_AGE = 15000

/** 偏差超过这个值就硬 seek（秒）。 */
export const DEFAULT_HARD_SEEK = 2

/**
 * 算出「服务端此刻应该播到第几秒」。
 *
 * @param {object} params
 * @param {number} params.playedTime 服务端返回的已播放毫秒
 * @param {number} [params.sampledAt] 请求发出的本地时刻（毫秒 epoch）
 * @param {number} [params.sampledRtt] 请求往返耗时（毫秒）
 * @param {number} [params.now] 当前本地时刻
 * @param {number} [params.maxAge] 采样最长可信时长
 * @returns {number|null} 目标进度（秒）；样本不可信时返回 null
 */
export function computeServerNow({
  playedTime,
  sampledAt = 0,
  sampledRtt = 0,
  now = Date.now(),
  maxAge = DEFAULT_MAX_SAMPLE_AGE,
} = {}) {
  if (!Number.isFinite(playedTime)) return null
  if (!sampledAt) return null

  const age = now - sampledAt
  // 采样还没发生（时钟跳变）或太旧 → 不可信
  if (age < 0 || age > maxAge) return null

  const seconds = (playedTime + age - sampledRtt / 2) / 1000
  return seconds > 0 ? seconds : 0
}

/**
 * 目标进度与本地进度的偏差（秒，正数=服务端更靠前）。
 *
 * @param {{ target: number|null, local: number }} params
 * @returns {number|null}
 */
export function deviation({ target, local } = {}) {
  if (target === null || target === undefined) return null
  if (!Number.isFinite(local)) return null
  return target - local
}

/**
 * 是否需要硬 seek。
 *
 * @param {{ target: number|null, local: number, threshold?: number }} params
 * @returns {boolean}
 */
export function needHardSeek({
  target,
  local,
  threshold = DEFAULT_HARD_SEEK,
} = {}) {
  const diff = deviation({ target, local })
  if (diff === null) return false
  return Math.abs(diff) >= threshold
}

/**
 * 「下一首」预测：以服务端的队列为准。
 * 优先按 `bizId`（同一次点歌的唯一标识）定位，队列条目缺 bizId 时才退回 `songId`——
 * 同一首歌可能被重复推荐进队列，只比 songId 会命中错位置。
 *
 * @param {Array<{songId: string}>} queue 服务端待播队列
 * @param {string|{songId?: string, songBizId?: string, bizId?: string}} currentSongOrId 当前正在播的歌或 songId
 * @returns {object|null} 预测的下一首
 */
export function predictNext(queue, currentSongOrId) {
  if (!Array.isArray(queue) || !queue.length) return null
  const currentObj =
    currentSongOrId && typeof currentSongOrId === 'object'
      ? currentSongOrId
      : { songId: currentSongOrId }
  const currentId = String(currentObj.songId || '')
  const currentBiz = String(
    currentObj.bizId !== undefined && currentObj.bizId !== ''
      ? currentObj.bizId
      : currentObj.songBizId || '',
  )
  const index = queue.findIndex(
    (item) => {
      if (currentBiz && item.bizId) return String(item.bizId) === currentBiz
      return currentId !== '' && String(item.songId || '') === currentId
    },
  )
  // 当前歌在队列里 → 取它**之后**那首；不在队列里 → 队首就是下一首
  if (index >= 0) return queue[index + 1] || null
  return queue[0]
}
