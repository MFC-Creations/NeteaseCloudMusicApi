/**
 * 多人一起听的可复用数据层。
 *
 * 这三个模块是**纯逻辑**（无 DOM、无网络），既能给浏览器用，也能被 Node 侧
 * 直接 import：
 *
 * ```js
 * // Node
 * import { createRoom, applyStatusSnapshot, selectView } from '@mf-creations/neteasecloudmusicapi/listen-together'
 * // 浏览器（服务端把本目录挂在 /listen-together 下）
 * import { createRoom } from '/listen-together/room-model.mjs'
 * ```
 */
export * from './room-model.mjs'
export * from './room-store.mjs'
export * from './sync.mjs'
