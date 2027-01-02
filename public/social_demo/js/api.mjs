/**
 * 社交表情 Demo 的接口封装（纯浏览器 ESM，零依赖，无构建）。
 *
 * 约定：
 * - 只调用本仓库的路由（相对路径，同源），不直接拼上游 `/api/...`；
 * - 所有请求自动加 `timestamp=Date.now()`，绕开 server.js 里 2 分钟的响应缓存；
 * - 手填 cookie 保存在 localStorage[`social_demo_cookie`]，非空时自动以 `cookie=` query 带上；
 *   留空则不带 cookie，由服务端用 `NETEASE_COOKIE` 兜底；
 * - 大整数安全解析：emojiId / picId / tabIconId 等可能超过 Number.MAX_SAFE_INTEGER，
 *   这里把 15 位以上的裸整数改写成字符串，避免精度丢失（与仓库其它 demo 同一思路）；
 * - fetch 在 HTTP 4xx/5xx 时**不会抛异常**，必须自己读 body 的 `code` / `msg`；
 * - 每个请求都会通过 `setLogHandler` 注入的钩子输出一条请求日志 + 一条响应/错误日志，
 *   日志里的 cookie 一律打码成 `***`，不会把 cookie 明文写进页面日志。
 */

/** localStorage 里保存 cookie 的 key。 */
export const STORAGE_KEY = 'social_demo_cookie'

/** 默认超时（毫秒）。 */
const DEFAULT_TIMEOUT_MS = 20000
/** 上传需要先传 NOS 再调上游，给更宽的超时。 */
const UPLOAD_TIMEOUT_MS = 90000
/** 单页上限（服务端也会 clamp 到 1..50）。 */
export const MAX_PAGE_SIZE = 50

const state = {
  /** 页面手填的 cookie；空串表示不带，服务端用 NETEASE_COOKIE 兜底。 */
  cookie: '',
  /** 日志钩子：(entry: { level: 'request' | 'response' | 'error', text: string }) => void */
  log: null,
}

/**
 * 自定义错误：带 `code`（业务 code 或 HTTP status）、`status`、`body`，方便页面展示可读原因。
 */
export class ApiError extends Error {
  /**
   * @param {string} message
   * @param {{ code?: number | string, status?: number, body?: unknown, cause?: unknown }} [meta]
   */
  constructor(message, meta = {}) {
    super(message)
    this.name = 'ApiError'
    this.code = meta.code
    this.status = meta.status
    this.body = meta.body
    if (meta.cause !== undefined) this.cause = meta.cause
  }
}

/** 注入日志钩子（app.mjs 用它把请求/响应写进页面底部日志）。 */
export function setLogHandler(handler) {
  state.log = typeof handler === 'function' ? handler : null
}

function emit(level, text) {
  if (!state.log) return
  try {
    state.log({ level, text })
  } catch {
    // 日志钩子自己出错不能影响请求
  }
}

// ── cookie 状态 / localStorage ───────────────────────────────

function getStorage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null
  } catch {
    // 某些隐私模式下访问 localStorage 会抛异常
    return null
  }
}

/** 从 localStorage 读取 cookie 到内存状态，返回读到的值。 */
export function loadCookieFromStorage() {
  const storage = getStorage()
  let saved = ''
  if (storage) {
    try {
      saved = storage.getItem(STORAGE_KEY) || ''
    } catch {
      saved = ''
    }
  }
  state.cookie = saved.trim()
  return state.cookie
}

/** 当前生效的 cookie（空串 = 不带，服务端用 NETEASE_COOKIE 兜底）。 */
export function getCookie() {
  return state.cookie
}

/**
 * 设置 cookie：更新内存状态，并（默认）同步到 localStorage[`social_demo_cookie`]。
 * 传空串会移除 localStorage 里的 key。
 */
export function setCookie(value, { persist = true } = {}) {
  state.cookie = String(value ?? '').trim()
  if (persist) {
    const storage = getStorage()
    if (storage) {
      try {
        if (state.cookie) storage.setItem(STORAGE_KEY, state.cookie)
        else storage.removeItem(STORAGE_KEY)
      } catch {
        // 写不进去也不影响本次会话使用
      }
    }
  }
  return state.cookie
}

// ── 解析 / 错误处理 ──────────────────────────────────────────

/**
 * 大整数安全的 JSON 解析：把 15 位以上的裸整数改写成字符串，其余结构原样保留。
 * 服务端用 preserveBigInt 把上游大整数转成了字符串，这里是双保险。
 */
const BIG_INT_RE = /([:\[,]\s*)(-?\d{15,})(?=\s*[,\]}])/g
const parseJsonSafe = (text) => JSON.parse(String(text).replace(BIG_INT_RE, '$1"$2"'))

/** 从错误响应里挑一个人类可读的消息（上游字段名不统一：msg / message / data.toast）。 */
function pickErrorMessage(body, fallback) {
  if (body && typeof body === 'object') {
    const candidates = [
      body.msg,
      body.message,
      body.data?.msg,
      body.data?.message,
      body.data?.toast,
      body.body?.msg,
      body.body?.message,
    ]
    for (const candidate of candidates) {
      if (typeof candidate === 'string' && candidate.trim()) return candidate.trim()
    }
  }
  return fallback
}

/** 响应摘要：写进日志，方便不看 network 也能知道返回了什么。 */
function summarizeBody(body) {
  const data = body && typeof body === 'object' ? body.data : undefined
  if (!data || typeof data !== 'object') {
    const msg = pickErrorMessage(body, '')
    return msg ? `msg=${msg}` : ''
  }
  const bits = []
  const plural = (name, list) => {
    if (Array.isArray(list)) bits.push(`${name}=${list.length}`)
  }
  plural('emojiGroups', data.emojiGroups)
  plural('emojis', data.emojis)
  plural('expressions', data.expressions)
  if (data.page && typeof data.page === 'object') {
    bits.push(`page=${JSON.stringify({ size: data.page.size, cursor: data.page.cursor, more: data.page.more })}`)
  }
  if (data.emojiCount && typeof data.emojiCount === 'object') {
    bits.push(`emojiCount=${data.emojiCount.availableNum}/${data.emojiCount.totalLimitNum}`)
  }
  if (data.result !== undefined) bits.push(`result=${data.result}`)
  if (typeof data.toast === 'string' && data.toast) bits.push(`toast=${data.toast}`)
  if (Array.isArray(data.emojiMap)) bits.push(`emojiMap=${JSON.stringify(data.emojiMap)}`)
  if (Array.isArray(data)) bits.push(`data[${data.length}]`)
  return bits.join(' ')
}

/** 业务写操作（collect / cancel / upload）在 code=200 时仍可能返回 result=false。 */
function unwrapAction(body, fallbackMessage) {
  const data = body && typeof body === 'object' && body.data && typeof body.data === 'object' ? body.data : {}
  if (data.result === false) {
    const message = pickErrorMessage(body, '') || fallbackMessage
    throw new ApiError(message, { code: body?.code, body })
  }
  return data
}

/**
 * 统一请求。
 *
 * @param {string} path 以 `/` 开头的本仓库路由
 * @param {{
 *   params?: Record<string, string | number | undefined | null>,
 *   method?: string,
 *   formData?: FormData,
 *   timeoutMs?: number,
 * }} [options]
 * @returns {Promise<any>} 解析后的 JSON（code=200 才正常返回，否则抛 ApiError）
 */
async function request(path, options = {}) {
  const { params = {}, method = 'GET', formData, timeoutMs = DEFAULT_TIMEOUT_MS } = options

  // 组装 query：空值跳过；自动补 cookie（非空）与 timestamp（每次都是新值）
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue
    query.set(key, String(value))
  }
  const hasCookie = Boolean(state.cookie)
  if (hasCookie) query.set('cookie', state.cookie)
  query.set('timestamp', String(Date.now()))

  const url = `${path}?${query.toString()}`
  // 日志用：同样参数，但把 cookie 打码，避免明文进日志
  const logQuery = new URLSearchParams(query)
  if (hasCookie) logQuery.set('cookie', '***')
  const logUrl = `${path}?${logQuery.toString()}`

  emit('request', `→ ${method} ${logUrl}${hasCookie ? '（已带 cookie）' : '（未带 cookie，服务端 NETEASE_COOKIE 兜底）'}`)

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const startedAt = nowMs()
  let response
  try {
    response = await fetch(url, {
      method,
      body: formData,
      signal: controller.signal,
      credentials: 'same-origin',
      cache: 'no-store',
    })
  } catch (error) {
    clearTimeout(timer)
    const elapsed = Math.round(nowMs() - startedAt)
    const aborted = error && (error.name === 'AbortError' || error.code === 20)
    const message = aborted
      ? `请求超时（${Math.round(timeoutMs / 1000)} 秒无响应）`
      : `网络请求失败：${error?.message || error}`
    emit('error', `← ${method} ${path} ${elapsed}ms ${message}`)
    throw new ApiError(message, { cause: error })
  }
  clearTimeout(timer)
  const elapsed = Math.round(nowMs() - startedAt)

  const text = await response.text()
  let body
  let jsonOk = true
  try {
    body = parseJsonSafe(text)
  } catch {
    jsonOk = false
  }

  // 非 JSON 响应（例如代理错误页 / 路由还没实现时的 HTML / 空响应）
  if (!jsonOk || body === null || typeof body !== 'object') {
    const snippet = String(text || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120)
    const hint =
      response.status === 404
        ? `接口不存在（HTTP 404${snippet && !snippet.startsWith('<') ? `：${snippet}` : '，上传路由可能尚未就绪'}）`
        : `响应不是 JSON（HTTP ${response.status}${snippet ? `：${snippet}` : ''}）`
    emit('error', `← ${method} ${path} ${elapsed}ms ${hint}`)
    throw new ApiError(hint, { status: response.status, body: text })
  }

  const code = body.code !== undefined && body.code !== null ? body.code : response.status
  const ok = response.ok && code === 200
  if (!ok) {
    // 注意：fetch 对 4xx/5xx 不抛异常，这里显式按业务 code 判断
    const message = pickErrorMessage(body, `接口返回失败（code=${code}）`)
    emit('error', `← ${method} ${path} ${elapsed}ms HTTP ${response.status} code=${code} msg=${message}`)
    throw new ApiError(message, { code, status: response.status, body })
  }

  const summary = summarizeBody(body)
  emit('response', `← ${method} ${path} ${elapsed}ms code=200${summary ? ` ${summary}` : ''}`)
  return body
}

/** performance.now 在浏览器与 Node 22 都有；降级用 Date.now。 */
function nowMs() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now()
}

// ── 账号 / 登录态 ────────────────────────────────────────────

/**
 * GET /user/account —— 登录态检查。
 *
 * 实测注意：**未登录时上游也返回 code=200**，只是没有 account / account.id；
 * 判据是 `account.id` 是否非空，不是 code。
 * 另外实测本仓库该路由返回的 `account` / `profile` 在**顶层**（没有包一层 data），
 * 页面同时兼容 `data.account` 与顶层 `account`。
 */
export function userAccount() {
  return request('/user/account')
}

// ── 我的表情 / 一起听贴纸 ────────────────────────────────────

/**
 * GET /social/emoji/groups?resourceType=3
 * resourceType：3=一起听房间（默认），2=私信。
 * 返回 `{code:200, data:{emojiGroups:[...]}}`；兼容 `data` 直接是数组的老/新形状。
 */
export async function getEmojiGroups({ resourceType = 3 } = {}) {
  const body = await request('/social/emoji/groups', { params: { resourceType: String(resourceType) } })
  const raw = body.data
  /** @type {any[]} */
  const groups = Array.isArray(raw)
    ? raw
    : Array.isArray(raw?.emojiGroups)
      ? raw.emojiGroups
      : []
  return { body, groups }
}

/**
 * GET /social/emoji/groups/detail/page?emojiGroupId=&cursor=&size=50
 * - `size` 上限 50（服务端再 clamp 到 1..50）；
 * - `cursor` 取上一页 `data.page.cursor`，且只有 `page.more === true` 才能继续；
 * - `emojiImgUrl` 可能为空串 / 缺失，此时用 `picIdStr` 拼 URL；
 * - 返回 `{emojis:[...], emojiCount:{availableNum,totalLimitNum}, page:{size,cursor,more}}`。
 */
export async function getGroupDetailPage({ emojiGroupId, cursor = '', size = MAX_PAGE_SIZE } = {}) {
  const body = await request('/social/emoji/groups/detail/page', {
    params: {
      emojiGroupId: String(emojiGroupId ?? ''),
      cursor: cursor === undefined || cursor === null ? '' : String(cursor),
      size: Math.min(Math.max(Number(size) || MAX_PAGE_SIZE, 1), MAX_PAGE_SIZE),
    },
  })
  const data = body.data && typeof body.data === 'object' ? body.data : {}
  return {
    body,
    emojis: Array.isArray(data.emojis) ? data.emojis : [],
    emojiCount: data.emojiCount && typeof data.emojiCount === 'object' ? data.emojiCount : null,
    page: {
      size: data.page?.size ?? null,
      cursor: data.page?.cursor ?? '',
      more: data.page?.more === true,
    },
  }
}

// ── 收藏 / 删除 ──────────────────────────────────────────────

/**
 * GET /social/emoji/collect?emojiId=<id>&emojiGroupId=<gid>
 * 把某组（非自定义组）的表情加入自己的自定义表情（组 1）。
 * 两个 id 都必须传字符串；返回 `data:{result, toast}`。
 */
export async function collectEmoji({ emojiId, emojiGroupId } = {}) {
  const body = await request('/social/emoji/collect', {
    params: {
      emojiId: String(emojiId ?? ''),
      emojiGroupId: String(emojiGroupId ?? ''),
    },
  })
  return unwrapAction(body, '收藏失败')
}

/**
 * GET /social/emoji/cancel?emojiIds=<JSON 数组字符串>
 * 从自定义表情里删除；`emojiIds` 传 JSON 数组字符串（如 `["12345"]`）。
 * 返回 `data:{result, toast}`。
 */
export async function cancelEmoji(emojiIds) {
  const ids = (Array.isArray(emojiIds) ? emojiIds : [emojiIds]).map((id) => String(id))
  const body = await request('/social/emoji/cancel', {
    params: { emojiIds: JSON.stringify(ids) },
  })
  return unwrapAction(body, '删除失败')
}

// ── 上传 ─────────────────────────────────────────────────────
// 上游 `/api/social/emoji/upload` 本身只收 `imgs`（picId 列表），不接收文件。
// 本仓库路由扩展了 `imgFile`：multipart/form-data 传图片 → 服务端先传 NOS 拿 picId
// → 再把 picId 调上游加入自定义表情；返回 `data:{toast, result, emojiMap:[{emojiId,picId}]}`。
// 也兼容 GET 直接传 `imgs='[{"picId":"...","format":"jpg","width":0,"height":0}]'` 跳过 NOS。
// 本页走 multipart：字段 `imgFile`（文件）+ `width` + `height`；cookie 走 query（也可放 form）。

/**
 * POST /social/emoji/upload?cookie=...&timestamp=...
 * @param {{ file: File | Blob, width?: number, height?: number }} input
 * @returns {Promise<{ toast?: string, result?: boolean, emojiMap?: Array<{ emojiId: string, picId: string }> }>}
 */
export async function uploadEmoji({ file, width, height } = {}) {
  if (!file) throw new ApiError('没有选择要上传的图片文件')
  const formData = new FormData()
  // 文件字段名固定为 imgFile（路由契约）
  formData.append('imgFile', file, file.name || 'emoji.png')
  // 选图后由页面用 Image 读出的 naturalWidth / naturalHeight
  if (Number.isFinite(Number(width)) && Number(width) > 0) formData.append('width', String(Math.round(Number(width))))
  if (Number.isFinite(Number(height)) && Number(height) > 0) formData.append('height', String(Math.round(Number(height))))
  // 不要手动设置 Content-Type，交给浏览器生成 multipart boundary
  const body = await request('/social/emoji/upload', {
    method: 'POST',
    formData,
    timeoutMs: UPLOAD_TIMEOUT_MS,
  })
  return unwrapAction(body, '上传失败')
}

// ── 评论大表情（只读） ───────────────────────────────────────

/**
 * GET /social/emoji/bff/home/groups?scene=comment
 * scene：`comment`（评论，9 组）/ `NOTE_COMMENT`（笔记评论，12 组）/ 空串（路由归一为 comment）。
 * 返回 `data:{emojiGroups:[{id,name,tabIconId,showIconId,titleIconId,groupType,edit,using,spanCount,uiStyle,type}]}`。
 */
export async function getBffHomeGroups({ scene = 'comment' } = {}) {
  const body = await request('/social/emoji/bff/home/groups', { params: { scene } })
  const raw = body.data
  const groups = Array.isArray(raw) ? raw : Array.isArray(raw?.emojiGroups) ? raw.emojiGroups : []
  return { body, groups }
}

/**
 * GET /social/emoji/bff/home/detail?groupId=<gid>&type=0&scene=comment
 * `groupId` 用 `bff/home/groups` 返回的 `id`（可为负数，如 -1 / -2 / -3）；
 * `emojiImgUrl` 实测常为 null，必须用 `picIdStr` 拼 URL；`vip` / `vipMessage` / `vipUrl` 为会员标记。
 * 返回 `data:{emojis:[...]}`（不是 `data` 数组）。
 */
export async function getBffHomeDetail({ groupId, type = 0, scene = 'comment' } = {}) {
  const body = await request('/social/emoji/bff/home/detail', {
    params: {
      groupId: String(groupId ?? ''),
      type: String(type ?? 0),
      scene,
    },
  })
  const data = body.data && typeof body.data === 'object' ? body.data : {}
  return { body, emojis: Array.isArray(data.emojis) ? data.emojis : [] }
}

/**
 * GET /social/emoji/bff/home/all
 * 返回 `data:{emojis:[...]}`（**是 data.emojis，不是 data 数组**），实测 149 项；
 * `picId` 是精确字符串，`emojiName` 可用于 `[表情名]` 文本表情字典。
 */
export async function getBffHomeAll() {
  const body = await request('/social/emoji/bff/home/all')
  const raw = body.data
  const emojis = Array.isArray(raw) ? raw : Array.isArray(raw?.emojis) ? raw.emojis : []
  return { body, emojis }
}

/**
 * GET /comment/expression/list?updateTime=0
 * 返回 `data:{expressions:[{id,name,artistId,tabIconId,showIconId,picIds,albumId,enable,activityInterestId,startUsingText}], updateTime}`。
 * 注意：`enable` 实测全部为 false，**不要拿它过滤**；`picIds` 是 picId 字符串数组。
 */
export async function getExpressionList() {
  const body = await request('/comment/expression/list', { params: { updateTime: 0 } })
  const data = body.data && typeof body.data === 'object' ? body.data : {}
  return {
    body,
    expressions: Array.isArray(data.expressions) ? data.expressions : [],
    updateTime: data.updateTime ?? null,
  }
}
