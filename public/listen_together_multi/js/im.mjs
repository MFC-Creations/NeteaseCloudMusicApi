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
  const state = { status: 'idle', accId: '', chatRoomId: '' }

  const dispose = (reason) => {
    generation++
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

  /**
   * 连接聊天室。
   *
   * @param {{ accId: string, token: string, chatRoomId: string, nickname?: string, avatar?: string }} params
   */
  const connect = async (params) => {
    const { accId, token, chatRoomId, nickname = '', avatar = '' } = params
    if (!accId || !token || !chatRoomId) {
      throw new Error('缺少 IM 凭据：需要 accId / token / chatRoomId')
    }

    emitStatus('loading')
    const Chatroom = await loadSdk()

    // 旧实例的回调必须先失效，否则重连后旧房间的消息会写进新房间
    dispose('reconnect')

    const mine = ++generation
    const instance = Chatroom.getInstance({
      appKey: CHATROOM_APP_KEY,
      account: accId,
      token,
      chatroomId: String(chatRoomId),
      chatroomNick: nickname,
      chatroomAvatar: avatar,
      autoconnect: false,
      chatroomAddresses: [
        'chatwl01.yunxinfw.com:443',
        'chatwl02.yunxinfw.com:443',
      ],
      secure: true,
      binaryWebsocket: false,
      onmsgs: (messages) => {
        if (mine !== generation) return
        for (const message of messages || []) {
          if (handlers.onMessage) handlers.onMessage(message)
        }
      },
    })

    chatroom = instance
    state.accId = accId
    state.chatRoomId = String(chatRoomId)

    await instance.connect()
    if (mine !== generation) return
    state.status = 'connected'
    emitStatus('connected', { chatRoomId: state.chatRoomId })
    return instance
  }

  return {
    get status() {
      return state.status
    },
    get chatRoomId() {
      return state.chatRoomId
    },
    connect,
    dispose,
  }
}
