/**
 * 房间 store：持有唯一的房间对象，负责把各种接口响应 apply 进去并通知订阅者。
 *
 * UI 只订阅 store，不直接调接口、不直接改模型。
 */
import * as model from './room-model.mjs'

export function createStore() {
  let room = model.createRoom()
  const listeners = new Set()
  const journal = []
  const JOURNAL_LIMIT = 200

  const notify = (result, context) => {
    const event = { ...result, context, at: Date.now() }
    journal.push(event)
    if (journal.length > JOURNAL_LIMIT) journal.shift()
    for (const listener of listeners) {
      try {
        listener(room, event)
      } catch (error) {
        console.error('[store] listener failed', error)
      }
    }
    return event
  }

  const store = {
    /** 调整播放准入策略（例如关掉同曲防倒退 / 采样时刻排序）。 */
    setPlaybackPolicy(policy) {
      room.playback.policy = { ...room.playback.policy, ...policy }
    },
    get room() {
      return room
    },

    /** 订阅变更，返回取消订阅函数。 */
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },

    /**
     * 应用一次接口响应。
     *
     * @param {'status'|'landing'|'heartbeat'|'queue'|'members'|'played'|'chat'|'match'|'im'|'songMeta'} kind
     * @param {object} payload 上游响应体或消息
     * @param {{ now?: number, source?: string }} [ctx]
     */
    apply(kind, payload, ctx = {}) {
      let result = { changed: [], skipped: [] }
      switch (kind) {
        case 'status':
          result = model.applyStatusSnapshot(room, payload, ctx)
          break
        case 'landing':
          result = model.applyLandingInfo(room, payload, ctx)
          break
        case 'heartbeat':
          result = model.applyHeartbeat(room, payload, ctx)
          break
        case 'queue':
          result = model.applyQueue(room, payload, ctx)
          break
        case 'members':
          result = model.applyMembers(room, payload, ctx)
          break
        case 'played':
          result = model.applyPlayedSongs(room, payload, ctx)
          break
        case 'chat':
          result = model.applyChatHistory(room, payload, ctx)
          break
        case 'localChat':
          result = model.applyLocalChat(
            room,
            payload && payload.message ? payload.message : payload,
            ctx,
          )
          break
        case 'localChatRemove':
          result = model.removeLocalChat(
            room,
            payload && payload.id !== undefined ? payload.id : payload,
            ctx,
          )
          break
        case 'match': {
          // 轮询响应形状是 { code, data: { events: [...] } }，也兼容直接传事件数组
          const payload_ = payload || {}
          const events =
            (payload_.data && payload_.data.events) || payload_.events || []
          for (const event of events) {
            model.applyMatchEvent(room, event, ctx)
          }
          result = { changed: events.length ? ['match'] : [], skipped: [] }
          break
        }
        case 'im':
          result = model.applyImMessage(room, payload, ctx)
          break
        case 'songMeta':
          result = model.applySongMeta(room, payload, ctx)
          break
        default:
          result = { changed: [], skipped: [`未知 kind=${kind}`] }
      }
      return notify(result, { kind, source: ctx.source || kind })
    },

    /** 换房间时重置模型。 */
    reset() {
      room = model.createRoom()
      return notify({ changed: ['reset'], skipped: [] }, { kind: 'reset' })
    },

    /** 变更日志（调试用）。 */
    journal,

    /** 给 UI 的视图对象。 */
    view() {
      return model.selectView(room)
    },

    /** 完整性报告。 */
    describe() {
      return model.describe(room)
    },
  }

  return store
}
