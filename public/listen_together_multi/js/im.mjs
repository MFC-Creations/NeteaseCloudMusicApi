/**
 * 云信（NIM）聊天室接入。
 *
 * 房间内的实时消息（播放状态 30000、成员变化 30005、标签 30006、歌曲操作 30008、
 * 聊天 0）只走 NIM 聊天室，不在 HTTP 轮询总线上；匹配通知才走 HTTP 轮询。
 * 协议细节见 `public/docs/im-protocol.md`。
 *
 * 凭据来自 `/listentogether/multi/chatroom/token`：
 *   roomId 传 chatRoomId（纯数字），返回 accId / token。
 *   token 是账号级 IM 凭据，只在浏览器内存里用，不落盘、不打日志。
 *
 * SDK 没有随仓库分发，默认从 CDN 拉；拉不到就降级成「只有 HTTP 快照」模式，
 * demo 仍然能看房间状态，只是不实时。
 */

/** 聊天室 appKey（与 mini 推送的 appKey 不同，别混）。 */
export const CHATROOM_APP_KEY = '3a6a3e48f6854dfa4e4464f3bdaec3b4'

/**
 * 云信 **Chatroom 浏览器版** SDK。
 *
 * 只用聊天室能力，所以取最小的那份构建（整包 `NIM_Web_SDK.js` 还带 IM，
 * 大一倍多）。
 *
 * **版本是钉死的**：`@latest` 会随上游发版漂移，demo 的行为就会在没有改代码的
 * 情况下变掉，出问题也不好复现。要升级就改这一处 + 重新验一遍 IM 链路。
 * 也可以用 `?sdk=<url>` 或 `window.LT_SDK_URL` 指向自建/本地副本。
 */
export const SDK_URL =
  'https://unpkg.com/@yxim/nim-web-sdk@9.21.21/dist/SDK/NIM_Web_Chatroom.js'

/**
 * 聊天室默认入口（LBS 解析失败时的兜底，与 NIM Web SDK 默认一致）。
 *
 * 注意：`/listentogether/multi/chatroom/token` 返回的 `addr` 实测是 NIM **link
 * 服务器**（`link*.yunxinfw.com`），不是聊天室入口。把它当 `chatroomAddresses`
 * 会让 SDK 去 `link*:9092/socket.io/...` 握手，被浏览器 CORS 拦截。
 * 聊天室入口是 `chatwl*`，从下面的 LBS 配置接口动态拿。
 */
export const DEFAULT_CHATROOM_ADDRS = [
  'chatwl01.yunxinfw.com:443',
  'chatwl02.yunxinfw.com:443',
]

/**
 * NIM Web SDK 的 LBS 配置接口。
 *
 * 响应 `common.link` 里同时有 `weblink*`（账号 link 服务器）和 `chatwl*`
 * （聊天室入口），只筛 `chatwl*`。该接口会回显 `Origin`，浏览器可直接跨域请求。
 * 主地址与 SDK 默认一致；备用来自响应里的 `lbs.backup` 和海外配置。
 */
export const CHATROOM_LBS_URLS = [
  'https://lbs.netease.im/lbs/webconf.jsp/',
  'https://lbs-sdk.netease.im/lbs/webconf.jsp',
  'https://lbs-sg.yunxinfw.com/lbs/webconf.jsp',
]

// 只有 chatwl* 是聊天室入口；link*/weblink* 是 NIM 账号 link 服务器（不返回 CORS 头）
const CHATROOM_ADDR_RE = /^chatwl[0-9a-z.-]+:\d{1,5}$/i
const LBS_FETCH_TIMEOUT_MS = 3000
const LBS_FAILURE_BACKOFF_MS = 60_000
let lbsAddrCache = null
let lbsFallbackUntil = 0

/** 只保留合法的 `chatwl*` 入口（去重）；字符串按逗号/空白拆分。 */
export function filterChatroomAddresses(addr) {
  const raw = Array.isArray(addr)
    ? addr
    : typeof addr === 'string'
      ? addr.split(/[,\s]+/)
      : []
  const clean = raw
    .map((item) => String(item || '').trim())
    .filter((item) => CHATROOM_ADDR_RE.test(item))
  return [...new Set(clean)]
}

/** 过滤后的地址；没有可用的 `chatwl*` 时回退到 `DEFAULT_CHATROOM_ADDRS`。 */
export function normalizeAddresses(addr) {
  const clean = filterChatroomAddresses(addr)
  return clean.length ? clean : [...DEFAULT_CHATROOM_ADDRS]
}

/** 从 LBS webconf 响应里提取聊天室入口（`common.link` 中筛 `chatwl*`）。 */
export function extractChatroomAddressesFromLbs(payload) {
  const common = payload && payload.common
  const links =
    common && Array.isArray(common.link)
      ? common.link
      : payload && Array.isArray(payload.link)
        ? payload.link
        : []
  return filterChatroomAddresses(links)
}

const fetchWithTimeout = async (
  fetchImpl,
  url,
  ms = LBS_FETCH_TIMEOUT_MS,
) => {
  const controller =
    typeof AbortController === 'function' ? new AbortController() : null
  const timer = controller ? setTimeout(() => controller.abort(), ms) : null
  try {
    return await fetchImpl(url, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      ...(controller ? { signal: controller.signal } : {}),
    })
  } finally {
    if (timer) clearTimeout(timer)
  }
}

async function fetchLbsChatroomAddresses(fetchImpl) {
  if (typeof fetchImpl !== 'function') return []
  for (const url of CHATROOM_LBS_URLS) {
    try {
      const response = await fetchWithTimeout(fetchImpl, url)
      if (!response || !response.ok) continue
      const payload = await response.json()
      const addrs = extractChatroomAddressesFromLbs(payload)
      if (addrs.length) return addrs
    } catch {
      // 某个 LBS 地址不可达/被 CORS 拦截就试下一个；全部失败再用兜底地址
    }
  }
  return []
}

/**
 * 解析最终用于 NIM SDK 的 `chatroomAddresses`：
 * 1. 调用方/上游明确给了 `chatwl*` → 直接用；
 * 2. 否则请求 LBS webconf 动态获取（浏览器可跨域）；
 * 3. LBS 不可用时回退写死的 `chatwl01/02`（60s 内不重复等超时）。
 *
 * @param {string[]|string} [addr] 上游返回的地址（可能只有 link*）
 * @param {{ fetchImpl?: Function, forceLbs?: boolean, onSource?: (source: string) => void }} [options]
 *   `onSource` 会收到 `explicit` / `cache` / `backoff` / `lbs` / `fallback`
 */
export async function resolveChatroomAddresses(
  addr,
  { fetchImpl = globalThis.fetch, forceLbs = false, onSource } = {},
) {
  const report = (source) => {
    if (typeof onSource === 'function') onSource(source)
  }
  const explicit = filterChatroomAddresses(addr)
  if (explicit.length) {
    report('explicit')
    return explicit
  }
  if (lbsAddrCache && !forceLbs) {
    report('cache')
    return [...lbsAddrCache]
  }
  // LBS 全部失败后 60s 内直接走兜底，避免每次重连都等满超时；到期后再试
  if (!forceLbs && lbsFallbackUntil > Date.now()) {
    report('backoff')
    return [...DEFAULT_CHATROOM_ADDRS]
  }
  const fromLbs = await fetchLbsChatroomAddresses(fetchImpl)
  if (fromLbs.length) {
    lbsAddrCache = fromLbs
    lbsFallbackUntil = 0
    report('lbs')
    return [...fromLbs]
  }
  lbsFallbackUntil = Date.now() + LBS_FAILURE_BACKOFF_MS
  report('fallback')
  return [...DEFAULT_CHATROOM_ADDRS]
}

/** 仅用于测试：清掉本会话的 LBS 缓存。 */
export function resetChatroomAddressCache() {
  lbsAddrCache = null
  lbsFallbackUntil = 0
}

let sdkPromise = null

/**
 * 找到 Chatroom 类。不同构建暴露的全局名不一样：
 * - `NIM_Web_Chatroom.js`（浏览器版）→ `window.Chatroom`
 * - `NIM_Web_SDK.js`（整包）→ `window.SDK.Chatroom`
 * - `NIM_Web_NIM.js` → 没有聊天室
 * 所以按顺序都试一遍。
 */
function resolveChatroomClass() {
  const scope = typeof window !== 'undefined' ? window : {}
  if (scope.Chatroom && typeof scope.Chatroom.getInstance === 'function') {
    return scope.Chatroom
  }
  if (scope.SDK && scope.SDK.Chatroom) return scope.SDK.Chatroom
  if (scope.NIM && scope.NIM.Chatroom) return scope.NIM.Chatroom
  return null
}

/** 加载 SDK（只加载一次）。地址可被 `window.LT_SDK_URL` 覆盖。 */
function loadSdk() {
  if (sdkPromise) return sdkPromise
  const url =
    (typeof window !== 'undefined' && window.LT_SDK_URL) || SDK_URL
  sdkPromise = new Promise((resolve, reject) => {
    const existing = resolveChatroomClass()
    if (existing) {
      resolve(existing)
      return
    }
    const script = document.createElement('script')
    script.src = url
    script.async = true
    script.onload = () => {
      const klass = resolveChatroomClass()
      if (klass) resolve(klass)
      else
        reject(
          new Error(
            'SDK 加载了但没找到 Chatroom（全局名对不上）：' + url,
          ),
        )
    }
    script.onerror = () =>
      reject(
        new Error(
          'NIM SDK 加载失败：' + url + '（网络不通就把它下到本地再用 ?sdk= 指过去）',
        ),
      )
    document.head.appendChild(script)
  })
  return sdkPromise
}

/**
 * 创建 IM 连接。
 *
 * @param {{ onMessage?: Function, onStatus?: Function }} handlers
 */
export function createImConnection(handlers = {}) {
  const emitStatus = (status, detail) => {
    if (handlers.onStatus) handlers.onStatus(status, detail)
  }

  let chatroom = null
  let generation = 0
  const state = {
    status: 'idle',
    accId: '',
    chatRoomId: '',
    addresses: [],
    addressSource: '',
  }
  let lastParams = null
  let retryTimer = null
  let connectTimer = null
  let attempts = 0

  const clearTimers = () => {
    if (retryTimer) {
      clearTimeout(retryTimer)
      retryTimer = null
    }
    if (connectTimer) {
      clearTimeout(connectTimer)
      connectTimer = null
    }
  }

  const dispose = (reason) => {
    generation++
    clearTimers()
    attempts = 0
    const instance = chatroom
    chatroom = null
    if (instance) {
      try {
        instance.destroy()
      } catch (error) {
        console.warn('[im] destroy failed', error)
      }
    }
    state.status = 'closed'
    emitStatus('closed', reason)
  }

  const scheduleReconnect = (mine, reason) => {
    if (mine !== generation || !lastParams) return
    clearTimers()
    // 指数退避：1s, 2s, 4s, 8s, 16s，上限 20s
    const delay = Math.min(20000, 1000 * 2 ** Math.min(attempts, 4))
    attempts += 1
    state.status = 'reconnecting'
    emitStatus('reconnecting', { message: `${Math.round(delay / 1000)}s 后重连（${reason}）` })
    retryTimer = setTimeout(() => {
      retryTimer = null
      if (mine === generation) open(mine)
    }, delay)
  }

  async function open(mine) {
    const params = lastParams
    if (!params || mine !== generation) return
    const {
      accId,
      token,
      chatRoomId,
      nickname = '',
      avatar = '',
      addresses: explicitAddresses = [],
    } = params

    state.status = 'connecting'
    emitStatus('connecting')
    try {
      const Chatroom = await loadSdk()
      if (mine !== generation) return
      let addressSource = ''
      const addresses = await resolveChatroomAddresses(explicitAddresses, {
        fetchImpl: params.fetchImpl,
        onSource: (source) => {
          addressSource = source
        },
      })
      if (mine !== generation) return
      const instance = Chatroom.getInstance({
        appKey: CHATROOM_APP_KEY,
        account: accId,
        token,
        chatroomId: String(chatRoomId),
        chatroomNick: nickname,
        chatroomAvatar: avatar,
        autoconnect: false,
        chatroomAddresses: addresses,
        secure: true,
        binaryWebsocket: false,
        onmsgs: (messages) => {
          if (mine !== generation) return
          for (const message of messages || []) {
            if (handlers.onMessage) handlers.onMessage(message)
          }
        },
        onconnect: () => {
          if (mine !== generation) return
          if (connectTimer) clearTimeout(connectTimer)
          connectTimer = null
          attempts = 0
          state.status = 'connected'
          emitStatus('connected', {
            chatRoomId: state.chatRoomId,
            addresses,
            addressSource,
          })
        },
        ondisconnect: (error) => {
          if (mine !== generation) return
          const reason = (error && (error.reason || error.message || error.code)) || 'disconnected'
          const code = error && error.code
          // 房间已关闭 / 被踢出 / 鉴权失败：不再重连（继续重连只会一直失败）
          if (
            reason === 'chatroomClosed' ||
            reason === 'kicked' ||
            code === 401 ||
            code === 403
          ) {
            state.status = 'closed'
            emitStatus('closed', String(reason))
            return
          }
          scheduleReconnect(mine, String(reason))
        },
      })

      chatroom = instance
      state.accId = accId
      state.chatRoomId = String(chatRoomId)
      state.addresses = addresses
      state.addressSource = addressSource

      // 15s 仍未触发 onconnect → 视作连接超时进入重连，避免「假在线」
      if (connectTimer) clearTimeout(connectTimer)
      connectTimer = setTimeout(() => {
        connectTimer = null
        if (mine !== generation || state.status === 'connected') return
        try {
          instance.destroy()
        } catch {
          // ignore
        }
        scheduleReconnect(mine, 'connect timeout')
      }, 15000)

      // connect() resolve 只表示 SDK 接受了连接调用，在线状态以 onconnect 为准
      await instance.connect()
    } catch (error) {
      if (mine !== generation) return
      scheduleReconnect(mine, (error && error.message) || 'connect failed')
    }
  }

  /**
   * 连接聊天室。
   *
   * @param {{ accId: string, token: string, chatRoomId: string, nickname?: string,
   *   avatar?: string, addresses?: string[]|string, fetchImpl?: Function }} params
   *   `addresses` 可传上游 `addr`：只有 `chatwl*` 会被直接用（link* 被过滤），
   *   否则从 NIM LBS 动态解析。
   */
  const connect = async (params) => {
    const { accId, token, chatRoomId } = params || {}
    if (!accId || !token || !chatRoomId) {
      throw new Error('缺少 IM 凭据：需要 accId / token / chatRoomId')
    }
    lastParams = { ...params }
    dispose('switch-room')
    lastParams = { ...params }
    const mine = generation
    await open(mine)
  }

  return {
    get status() {
      return state.status
    },
    get chatRoomId() {
      return state.chatRoomId
    },
    get addresses() {
      return state.addresses
    },
    get addressSource() {
      return state.addressSource
    },
    connect,
    dispose,
  }
}
