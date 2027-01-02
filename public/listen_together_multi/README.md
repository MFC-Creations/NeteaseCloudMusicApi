# 多人一起听 · 房间对象模型（demo 设计文档）

> 面向**接手这个 demo 的人**。这一版交付的不是界面，而是「多人一起听房间」的数据模型 + 一套采集/回放工具链。
> 目标：把「一个房间由哪些字段构成、每个字段归哪个接口管、哪些是残缺的、多个来源怎么合并」先定死，正式 UI 等数据形状确认后再做。
> 代码 `public/listen_together_multi/` ｜ 测试 `test/listen-together-room-model.test.js` ｜ 采集/回放 `scripts/listen_together/`
> ｜ 接口事实 `public/docs/home.md` 多人一起听章节 ｜ IM 协议 `public/docs/im-protocol.md`

## 1. 为什么中间要有一层「房间对象」

上游**没有「房间」这个接口**，只有互相独立的一堆切片：

| 来源 | 给什么 | 残缺在哪 |
|---|---|---|
| `/listentogether/multi/match/status/get` | 房间身份、当前播放、成员**一部分**、待播**前 4 首**预览、权限、冷却 | `onlineUserInfos` 只是子集；`nextSongs` 只有 4 首；`playSong` 只有 id，没有歌名封面 |
| `/listentogether/multi/match/heartbeat` | 播放进度、冷却、房间是否关闭 | 不含成员/队列 |
| `/listentogether/multi/match/wait/song/list` | 全量待播队列（分页） | 不含当前播放那首的歌名 |
| `/listentogether/multi/match/room/user/list` | 成员目录 | 返回形状待确认（§5.2） |
| `/listentogether/multi/match/msg/history` | 聊天/互动历史 | 正文位置待确认（§5.2） |
| NIM 聊天室（IM） | 房间内实时增量 | 只有增量没有基线；可能乱序、可能来自旧房间 |

这层解决四件事：

1. **合成**：快照 / 心跳 / 队列 / 成员 / 聊天 / IM 增量合成**一个**房间对象；UI 只读对象，不直接读接口。
2. **把不完整显式化**：每个集合带 `complete`，每个字段组记来源（`meta.sources`），UI 不允许把 partial 当全量渲染。
3. **处理乱序与重复**：`version` 单调仲裁、成员按 uid 合并、队列全量替换、聊天按 id 去重。
4. **可回放**：apply 全是纯函数，采到的响应能离线重放，验证「接口来了到底能不能 apply 进去」。

## 2. 房间对象模型

结构见 `js/room-model.mjs` 的 `createRoom()`。下表按模型里的分组列，**只写模型里真实存在的字段**。

### 2.1 身份

| 字段 | 含义 | 权威来源 | 全量？ |
|---|---|---|---|
| `roomId` | 一起听业务房间 ID（UUID_毫秒） | `status/get` → `multiLtRoomSnapshot.multiRoomInfoDTO.roomId`（回退 `snapshot.roomId`）；匹配 `ready` 事件也会写 | 是 |
| `chatRoomId` | 云信聊天室 ID（纯数字） | `status/get` → `multiRoomInfoDTO.chatRoomId` | 是 |
| `roomType` | `MULTI_MATCH_SONG` / `FOLLOW_LISTEN` | `status/get` → `multiRoomInfoDTO.roomType` | 是，但三类房取值相同（§5.3） |
| `roomBizType` | 1 私密 / 2 公开 / 3 匹配房实测 | `status/get` → `multiRoomInfoDTO.roomBizType` | 是，但 `2` 区分不了公房/匹配房 |
| `specialOperate` | 特殊房标记（决定走 `/match/*` 还是 `/special/*`） | `status/get` → `data.multiRoomPermission.specialOperate` | 是，服务端下发、可能变 |
| `closed` | 房间是否已关闭 | `status/get` → `multiRoomInfoDTO.roomClosed`；`heartbeat` → `data.roomInfoDTO.roomClosed` | 是 |
| `creatorId` / `firstUserId` | 房主 / 首位成员 | `status/get` → `multiRoomInfoDTO.*` | 是 |
| `tags` | 房间标签 | `status/get` → `snapshot.roomTagList`；IM 30006 | 是 |

### 2.2 播放

| 字段 | 含义 | 权威来源 | 全量？ |
|---|---|---|---|
| `playback.song` | `{songId, songBizId, rcmdUid, rcmdType, songRelationId, alg}` | `status/get`、heartbeat → `roomPlaySongInfo.playSong`；IM 30000 | **否**：只有 id，没有歌名/封面/时长 |
| `playback.songMeta` | `{title, artists, album, coverUrl, duration}` | `/song/detail` → `applySongMeta` | 是，但只覆盖当前这一首 |
| `playback.playedTime` | 已播毫秒 | `roomPlaySongInfo.playedTime` | 是 |
| `playback.songDuration` | 当前歌总时长毫秒 | `roomPlaySongInfo.songDuration` | 是 |
| `playback.startedAt` | 本曲开始时刻（毫秒） | `roomPlaySongInfo.startTime` | 是 |
| `playback.zanCnt` | 当前歌累计赞数 | `roomPlaySongInfo.playingSongZanCnt` | 是 |
| `playback.waitSongCount` | 待播数量 | `roomPlaySongInfo.waitSongCount` | 是 |
| `playback.version` | 播放状态版本，单调递增 | `roomPlaySongInfo.version` | 是 |
| `playback.nextSongs` | 待播**前 4 首预览** | `roomPlaySongInfo.nextSongs` | **否**：是预览不是全量队列，全量走 `/wait/song/list` |

### 2.3 集合

| 字段 | 含义 | 权威来源 | 全量？ |
|---|---|---|---|
| `queue.items` | 队列条目 `{bizId, songId, title, artists, coverUrl, upCnt, zanCnt, rcmdUid, nickname, liked, playing}` | `/match/wait/song/list` → `data.songLists[]` | 全量**替换**；含当前正在播那首，需按 `bizId` 过滤；受 `page.more` 限制 |
| `queue.cursor` / `queue.more` | 分页游标 / 是否还有下一页 | `data.page.cursor` / `data.page.more` | 是 |
| `queue.complete` | 队列是否已拉全 | `applyQueue` 后置 `true` | — |
| `members.list` | `[{uid, nickname, avatar}]` | 快照 `multiLtRoomUserAgg.onlineUserInfos`（**部分**）；`/match/room/user/list`（**全量**）；IM 30005 | 快照来源 → `membersPartial = true` |
| `members.onlineCount` | 在线人数 | `multiLtRoomUserAgg.onlineNums` / `data.onlineNums` / IM 30005 | 是 |
| `members.complete` | 名单是否全量 | `applyMembers` 后置 `true` | — |
| `chat.messages` | `[{id, seq, uid, type, text, emoji, onlyCanSeeUserIds, ts}]` | `/match/msg/history` → `records[]`；IM type 0 | 是（历史接口本身分页） |
| `chat.complete` | 历史是否已拉过 | `applyChatHistory` 后置 `true` | — |

### 2.4 权限、冷却、文案与匹配

| 字段 | 含义 | 权威来源 | 全量？ |
|---|---|---|---|
| `permissions.addSong` / `switchSong` / `topSong` / `specialOperate` | 当前用户能做什么 | `status/get` → `data.multiRoomPermission.*` | 是 |
| `cooldown.remaining` | 加歌冷却剩余秒数（0 = 可加歌） | `data.nextAddSongDuration`（`status/get` 与 heartbeat 都带） | 是，服务端算好的秒数 |
| `cooldown.sampledAt` | 该冷却值的采样时刻 | `ctx.now` | — |
| `texts.current` | 房间当前文案 | `multiLtRoomUserAgg.text`，`%s` 替换为 `playingSongRcmd.nickname` | 是 |
| `texts.next` | 下一首文案 | `multiLtRoomUserAgg.nextText`，`%s` 替换为 `nextSongRcmd.nickname` | 是 |
| `match` | `{type, roomId, chatRoomId, creatorId, roomType, failedType, at}` | `/match/poll` 的 `data.events[]`（`ready` / `failed`） | 事件级 |

### 2.5 元信息

| 字段 | 含义 |
|---|---|
| `meta.updatedAt` | 最近一次 apply 的时刻（`ctx.now`） |
| `meta.sources` | `{字段组: {source, at}}`——**这个字段组上一次是被哪个接口、什么时候更新的** |
| `meta.flags.membersPartial` | 成员名单来自 partial 快照（`status/get` 置 `true`，`/room/user/list` 置 `false`） |
| `meta.flags.queuePartial` | 队列不完整标记——**目前恒为 `false`**，没有任何路径置 `true`（§5.5） |
| `meta.flags.songMetaMissing` | 还没有歌名/封面（初值 `true`，`applySongMeta` 后 `false`） |
| `meta.conflicts` | 字段冲突 `{field, detail}`，按 `field:detail` 去重；目前只有 `roomBizType`（heartbeat vs snapshot） |
| `lastNotice` | 最近一条通知 `{type, text, ts}`，IM 30004/30009 时才懒创建；`selectView()` **没有暴露它**（§5.5） |

`meta.sources` 里实际会出现的字段组与写入方：`identity`/`playback`/`members`/`tags`/`permissions`
← `applyStatusSnapshot`；`playback`/`cooldown` ← `applyHeartbeat`；`queue` ← `applyQueue`；
`members` ← `applyMembers`；`chat` ← `applyChatHistory`；`songMeta` ← `applySongMeta`；`im` ← `applyImMessage`。
注意：**`status/get` 不写 `cooldown` 来源，`applyMatchEvent` 根本不写来源**——「冷却来自哪个接口」
和「匹配事件来自哪个接口」在 `meta.sources` 里查不到。

## 3. apply 规则与仲裁

### 3.1 播放状态：`version` 单调仲裁

- `status/get` 与 heartbeat：读 `roomPlaySongInfo.version`，若 `incomingVersion && incomingVersion < room.playback.version`
  → **整块播放字段跳过**（记 `skipped: 'playback(version 落后)'`），但身份/成员/文案/权限**照常应用**。
- IM 30000：`version >= room.playback.version` 才接受，否则跳过。
- `version` 缺失或为 0 时不参与比较（不会误跳过）；`version` 相等时两处都会应用，
  `setIf` 保证只有真正变化的字段才进 `changed`。

### 3.2 成员：按 uid 合并

`mergeMembers` 用 `Map` 以 `uid` 为键，后到的字段覆盖先到的。合并语义是**只增不减**——
模型里没有「成员离开」的处理，退房成员会一直留在名单里（`/room/user/list` 的 DTO 带 `leave` 字段，但 `normalizeUser` 不读它）。

### 3.3 队列：全量替换 + complete 标记

`applyQueue` 直接 `room.queue.items = items`，并置 `complete = true`、`queuePartial = false`。
当前播放的那首也在 `songLists` 里，视图层 `selectView()` 按 `bizId` 把它从待播列表剔掉。

### 3.4 冷却：服务端给秒数，本地不推算

`data.nextAddSongDuration` 直接进 `cooldown.remaining`，`cooldown.sampledAt` 记采样时刻。
呼应 `home.md` 的实测结论：加歌成功后服务端重置该值，加歌失败不启动冷却，心跳/快照里递减——
**本地不要自己倒计时**，否则和服务端对不上。

### 3.5 ID 按字符串存，文案里的 `%s`

`songId` / `songBizId` / `uid` / `roomId` / `chatRoomId` 一律 `String()`（`idStr()`）。
原因：15 位以上的 ID 会被 `JSON.parse` 舍入成近似值，`home.md` 也提醒 `songBizId` 是数字类型、
本地比对时转 String 可避免精度问题。代价：回传给上游（如 `song/operate`）时注意类型。
`resolveText(template, ref)` 把 `%s` 换成 `ref.nickname`（没有昵称退回 `ref.uid`），没有 `%s` 就原样返回。
`text` 用 `playingSongRcmd`，`nextText` 用 `nextSongRcmd`。

### 3.6 通用规则

- `setIf`：值没变不进 `changed`；`null`/`undefined` 不写入。
- `parseJson` 失败 → `null`；`arr()` 收到非数组 → `[]`；`normalizeSong`/`normalizeUser` 返回 `null` 的条目被过滤。
- 所有 apply 都是**纯函数**（只改传入的 room，不碰 DOM、不发请求）→ 可回放。
- `room-store.mjs` 负责分发 apply、通知订阅者，并把 `{changed, skipped, context, at}` 记进 journal（上限 200 条）。
  `apply('match', payload)` 读 `payload.data.events`（也兼容直接传 `events` 数组），有事件才记 `changed: ['match']`。

## 4. 云信 IM 怎么融进来

### 4.1 两条通道，分工不同

| 通道 | 承载什么 | 入口 |
|---|---|---|
| musicLink WebSocket（HTTP 桥接兜底） | **匹配通知**（进入匹配池 → 候选 `ready` / `failed`） | 直连 `/im/service/link/info` 的 `linkAddress`（wss://msg.music.163.com/notify?token=…），或调 `/listentogether/multi/match/poll`（2027-01-03 起上游关闭 HTTP 轮询，该接口已自动桥接 WS） |
| NIM 聊天室 | **房间内消息**：30000 播放 / 30004 通知 / 30005 成员 / 30006 标签 / 30008 歌曲操作 / 30009 暂停 / 0 聊天 | `Chatroom.getInstance(...)` |

房间内的播放状态、成员变化、聊天**不在 HTTP 总线上**，反过来匹配通知也不在 NIM 聊天室里。
匹配成功后必须立刻调 `/match/ack`（`roomId` + `inviterUid = creatorId` + `agree = true`），
否则约 30 秒后会话过期、`status/get` 转空。

### 4.2 凭据

- `/listentogether/multi/chatroom/token`，**`roomId` 传纯数字 `chatRoomId`**（不是带下划线的 roomId）；
  返回 `data.accId` / `data.token` / `data.addr`。
- appKey = `3a6a3e48f6854dfa4e4464f3bdaec3b4`（`im.mjs` 的 `CHATROOM_APP_KEY`）。这是**聊天室 appKey**，
  和 mini 推送那条通道的 appKey 不是同一个，别混。
- `token` 是账号级凭据：只在浏览器内存里用，不落盘、不打日志、不进录制文件。
- 该接口会校验出口 IP，容器/代理后可能返回 `yunxinCode: 414, clientip invalid`。
- **`data.addr` 不能直接当聊天室地址用**：实测它是 NIM **link 服务器**数组
  （如 `["link15-bgp.yunxinfw.com:443","link12.yunxinfw.com:443",...]`）；`chatroom/addr`
  返回的 `addr` 同样是 `link*`（含 `:9092` 端口）。把它传给 `chatroomAddresses`，SDK 会对
  link 服务器做 `socket.io` 握手并被浏览器 CORS 拦截。

### 4.3 浏览器直连的前提与降级

- 前提：HTTPS 页面（走 WSS）、`chatRoomId` 正确、`accId`/`token` 有效、appKey 匹配、客户端时间大致同步。
- **聊天室地址从 NIM LBS 动态解析**（`im.mjs` 的 `resolveChatroomAddresses`）：
  1. 调用方/上游明确给了 `chatwl*` → 直接用（`link*`/`weblink*` 会被 `filterChatroomAddresses` 滤掉）；
  2. 请求 `https://lbs.netease.im/lbs/webconf.jsp/`，从 `common.link` 里筛 `chatwl*` 并去重。
     实测返回 200 且回显 `Origin`（浏览器可直接跨域请求）；备用地址
     `https://lbs-sdk.netease.im/lbs/webconf.jsp`、`https://lbs-sg.yunxinfw.com/lbs/webconf.jsp`；
     成功结果在内存里缓存，重连不重复请求；
  3. LBS 全部失败（单次 3s 超时）→ 回退 `chatwl01.yunxinfw.com:443` / `chatwl02.yunxinfw.com:443`，
     60s 内不重复等 LBS 超时。
- **SDK 没有随仓库分发**：`im.mjs` 从 CDN 拉
  `https://unpkg.com/@yxim/nim-web-sdk@9.21.21/dist/SDK/NIM_Web_Chatroom.js`（浏览器版聊天室 SDK，
  全局名 `window.Chatroom`）。拉不到就抛错 →
  房间仍可以只用 HTTP 快照渲染（**降级成「只有 HTTP 快照」模式**）。
  想内网/离线用：把 nim-web-sdk 下载到本地，用 `?sdk=<url>` 或 `window.LT_SDK_URL` 指过去。
- 调试：`binaryWebsocket: false` 时 WebSocket 面板能直接看到 JSON 帧。

### 4.4 断线重连：旧实例回调必须失效

`im.mjs` 用 `generation` 计数器 + `dispose()`：`connect()` 先 `dispose('reconnect')` 销毁旧实例并 `generation++`，
新实例的 `onmsgs` 里 `if (mine !== generation) return`。少了这一步，**旧房间的消息会被写进新房间**。

### 4.5 按 `serverExt.type` 分流

| type | 语义 | 模型落点 |
|---|---|---|
| `0` | 聊天 | `chat.messages` |
| `30000` | 播放状态 / 心跳 / 队列版本 | `playback.*` |
| `30004` | 单条通知 | `room.lastNotice` |
| `30005` | 在线成员 | `members.list` / `members.onlineCount` |
| `30006` | 房间标签 | `tags` |
| `30008` | 点赞 / 顶歌 / 红心 | `queue.items[*].zanCnt` / `.upCnt` |
| `30009` | 房间暂停 / 挂起 | `room.lastNotice` |
| 其它 | 未知 | `skipped: '未知 type=...'` |

每条消息先过房间校验：`clientExt.roomId`（或 `serverExt.roomId`）与当前 `roomId` 不一致直接丢弃。

> ⚠️ **载荷层级还没对上**：`im-protocol.md` 记的是业务载荷放在 `serverExt.content` 里，
> 而 `applyImMessage` 是从 `serverExt` **平铺**读字段。见 §5.2，用真实帧确认后再收紧。

## 5. 还没解决的问题 / 需要采集

### 5.1 上游返回是否完整：哪些字段要另外补

| 缺什么 | 快照里给的是什么 | 补的接口 | 模型里谁负责 |
|---|---|---|---|
| 歌名 / 封面 / 时长 | 只有 `songId`/`songBizId` | `/song/detail` | `applySongMeta` → `playback.songMeta` |
| 完整成员名单 | `onlineUserInfos` 只是子集 | `/listentogether/multi/match/room/user/list` | `applyMembers` |
| 全量待播队列 | `nextSongs` 只有前 4 首预览 | `/listentogether/multi/match/wait/song/list` | `applyQueue` |
| 聊天历史 | 快照没有 | `/listentogether/multi/match/msg/history` | `applyChatHistory` |
| 已播歌曲列表 | 快照没有 | `/listentogether/multi/match/played/song/list` | `applyPlayedSongs` → `played.items` |
| 成员推荐统计 | 快照没有 | `/listentogether/multi/match/room/user/info` | **模型未接**（`api.mjs` 有 `roomUserInfo`） |

### 5.2 已确认的真实响应形状（2027-01-01 实采）

下面的形状都是拿真实账号采到的，模型已按它们改过（`/match/room/user/list`、`/match/msg/history`、
IM 载荷层级、`playSong` 点歌人字段这四处先前都是猜的，现在有依据了）：

| 接口 | 真实返回 | 模型怎么读 |
|---|---|---|
| `/match/status/get` | `data.multiLtRoomSnapshot{ multiRoomInfoDTO{roomId, chatRoomId, roomType, roomBizType, creatorId, firstUserId, alg, roomClosed}, multiLtRoomUserAgg{onlineNums, onlineUserInfos[], version, currentSongBizId, text, nextText, playingSongRcmd, nextSongRcmd}, roomPlaySongInfo{version, playSong{songId, songBizId, songRcmdUid, rcmdType, songRelationId}, playedTime, songDuration, playingSongZanCnt, waitSongCount, nextSongs[]}, roomTagList[] }` + `data.nextAddSongDuration` + `data.multiRoomPermission{addSong, switchSong, topSong, specialOperate}` | 逐字段落到 `identity` / `playback` / `members` / `tags` / `permissions` / `cooldown` |
| `/match/room/user/list` | `data.multiLtRoomUserDTOList[]{userId, nickname, avatarUrl, relationId, leave, currentUser, currentSongRcmdUser, rcmdSongCount, likeCount, follow}` + `data.totalUserNum` | `applyMembers` 读 `multiLtRoomUserDTOList`，`leave:true` 的成员不进名单，人数读 `totalUserNum` |
| `/match/wait/song/list` | `data.songLists[]{songInfo{resourceId, bizId, title, artistName[], coverUrl, upCnt, zanCnt, redAndCollectCnt, uped}, rcmdUid, userSubjectId, nickname, rcmdType, status, uped, liked, playing, playEnd, addTime, selfRcmd}` + `data.roomTagList` + `data.page` | `applyQueue` 整份替换队列，并顺手收 `roomTagList`（比快照全） |
| `/match/msg/history` | `data.records[]` + `data.page{size, cursor, more}`（另有 `pinnedMessage` / `artistTag` 等字段）。record 的真实字段是 `sendUid`、`sendTime`、`interactType`、`msgType`、`nickname`、`avatarUrl`、`imChatRoomMsgBody{text, mainStateText}`、`emoji`、`onlyCanSeeUserIds`、`clientExt`、`serverExt`，而 `msgId` / `messageId` **是 null** | 正文取 `records[].imChatRoomMsgBody.text`，uid 取 `sendUid`，时间取 `sendTime`，表情取 `records[].emoji`；因为 id 为 null，去重键退回 `uid+ts+text` |
| `/match/played/song/list` | `data.songLists[]`（与队列同构，多 `playEnd`/`addTime`/`status`）+ `data.version` + `data.page` | `applyPlayedSongs` → `played.items` |
| `/match/heartbeat` | `data.roomPlaySongInfo` + `data.nextAddSongDuration` + `data.roomInfoDTO.roomClosed` | `applyHeartbeat`（按 `version` 仲裁） |
| IM 消息 | 载荷可能在 `serverExt.content` 里（对象或 JSON 字符串），也可能平铺在 `serverExt` 上 | `applyImMessage` 两种都认：先解 `serverExt.content` 再与外层合并 |

**仍然只有「部分」的**：`status/get` 的 `onlineUserInfos` 依旧只是成员的子集（实测在线 11 人只给 6 条），
`roomPlaySongInfo.nextSongs` 依旧只有前 4 首预览——这两条要靠 `room/user/list` 与 `wait/song/list` 补全。

### 5.3 版本号与房间类型

- **`multiLtRoomUserAgg.version` 与 `roomPlaySongInfo.version` 的关系没验证**：模型只用后者做仲裁，
  前者单独记在 `playback.aggVersion`（不参与仲裁）。两者是否同源、是否同步递增，会影响
  「一个 version 够不够仲裁全房间状态」。实测私房里两者都是 `3`，但只采样了一次，**不构成证据**。
- **`roomBizType` 判断不了「是不是匹配房」**：`home.md` 实测私房=1、公房=2、匹配房=2 或 3；
  `2` 时好友公房和匹配房同值，得结合上下文（这个房是不是走 `/match` 进的）。
  `roomType` 更没用——三类房都是 `MULTI_MATCH_SONG`。
- 匹配房有个旁证：`multiRoomInfoDTO.alg` 在匹配房里是一大坨匹配算法 JSON，在好友房里是空串——
  **模型目前没有采集 `alg` 字段**，值得加上。
- **特殊房**：看 `data.multiRoomPermission.specialOperate`，`true` 时接口要换到 `/listentogether/multi/special/*`。
  模型存了这个字段，但 `api.mjs` 的路径硬编码 `/multi/match/*`，**没有按 `specialOperate` 切换路由**。

### 5.4 FLT（关注一起听）房

只能靠 `roomType === 'FOLLOW_LISTEN'` 认出来。但 FLT 房在 App 端是随机触发的活动房（疑似由 nim mini 下发），只有部分流行艺人才有，
点歌只能由房主单独发起、成员数受限，因此**本仓库暂未适配 FLT 房的完整流程**；模型的 `IM_TYPE` 里也没有 FLT 的 `40xxx` 消息类型（`im-protocol.md` §7.2 列的那批）。

### 5.5 模型层面的已知 gap

读代码时发现、**已经修掉**的：

1. ~~`meta.flags.queuePartial` 永远是 `false`~~ → 只拿到快照预览时置 `true`，`applyQueue` 之后置回 `false`。
2. ~~成员合并不删除~~ → `/room/user/list` 的 `leave:true` 不进名单，IM 30005 的 `leaveUserIds` 会把成员移除。
3. ~~`status/get` 不写 `meta.sources.cooldown`~~ → 已补；`applyMatchEvent` 仍不写来源（匹配事件不是房间状态）。
4. ~~`room.lastNotice` 不在默认结构里、`selectView()` 没暴露~~ → 已补进 `createRoom()` 与 `selectView()`。
5. ~~`applySongMeta` 只认归一化形状，`/song/detail` 原始对象会解析成空~~ → 现在两种形状都认（`title||name`、
   `coverUrl||album.picUrl`）。
6. ~~`api.mjs` 的 `waitSongList` 传对象会变成 `[object Object]`~~ → 现在自动 `JSON.stringify`。
7. ~~`api.mjs` 硬编码 `/multi/match/*`~~ → `msgHistory` / `songOperate` 按 `specialOperate` 切到 `/multi/special/*`。

仍然没解决的：

- **IM 消息的真实样本还没采到**：模型对 `serverExt.content` 与平铺两种形态都做了兼容，但没有真实帧验证过，
  30000/30004/30005/30006/30008 的字段名仍是按 `im-protocol.md` 推的。
- **`multiLtRoomUserAgg.version` 与 `roomPlaySongInfo.version` 的关系**未验证（见 5.3）。
- **成员进退**：IM 30005 给的是子集，模型目前是「合并 + 按 leaveUserIds 移除」，没有做全量对账。
- **30008（歌曲操作广播）没抓到**：`song/operate` 点赞后 75 秒内没有对应帧，触发条件待查
  （也可能是「红心/顶歌」才广播，点赞不广播）。
- **`serverExt.bizType`**（恒为 3）语义未知，和房间的 `roomBizType`（1/2/3）不是一回事。

### 5.6 待采集清单（接口 × 动作）

| 动作 | 触发接口 | 要观察什么 |
|---|---|---|
| 建好友公房 / 私房 | `/room/create`（`type=2` / `type=1`） | `roomBizType`、`specialOperate`、`chatRoomId`、`nextAddSongDuration` —— **私房已采两轮，见 5.8** |
| 匹配进房 | `/match` → `/match/poll` → `/match/ack` | `ready` 事件字段、`roomBizType` 是 2 还是 3、`alg` 是否非空 |
| 心跳 | `/match/heartbeat` | `nextAddSongDuration` 是否递减、`roomInfoDTO.roomClosed` |
| 切歌 | `/match/song/operate`（`operate=4`） | `version` 变化、`playSong.songBizId` 变化 |
| 加歌 | `/match/song/operate`（`operate=1`） | 冷却是否被服务端重置、队列是否追加 |
| 顶歌 | `/match/song/operate`（`operate=2`） | `upCnt` 变化 |
| 红心 | `/match/song/operate`（`operate=5`） | IM 30008 里的 `redHeart`/`collect`（红心**不**进个人收藏） |
| 点赞 | `/match/song/operate`（`operate=3`） | `playingSongZanCnt` |
| 成员进退 | 进出房间 | 30005 的 `onlineUserInfos` 子集 vs `/room/user/list` 全量的差异 |
| 聊天 | `/chat/send` | type 0 帧、`interactType`、`onlyCanSeeUserIds` |
| 特殊房 | 服务端下发 `specialOperate=true` 的房 | `/match/*` 与 `/special/*` 的返回差异 |

### 5.7 采集 / 回放脚本

脚本仍在完善中，**参数以 `--help` 为准**：

```bash
node scripts/listen_together/collect.mjs --help
NETEASE_COOKIE="<整串 Cookie>" node scripts/listen_together/collect.mjs \
  --steps status,heartbeat,queue,members,chat --rounds 3 --interval 5
node scripts/listen_together/replay.mjs data/room.jsonl --json
```

- `collect.mjs`：用仓库的 `main.js` 当库调用接口，把上游响应**原样**写成 JSONL（每行 `{ts, kind, step, round, req, resp}`）。
  默认步骤 `status,heartbeat,queue,members,chat,played,matchPoll,songDetail`；
  另有两个**写操作**步骤必须显式指定才会跑：`match`（进匹配池）、`roomCreate`（真的建房，配 `--roomType 1|2`），
  以及配套的 `roomExit`（退房）。
  **Cookie 只从 `--cookie` 或环境变量 `NETEASE_COOKIE` 读，绝不会写进输出文件**（输出里只有 `cookiePresent` 标记）；
  默认写到 `data/room.jsonl`（追加），属本地产物（`.gitignore` 已忽略 `data/*.jsonl`），别提交。
- `replay.mjs`：按 `step` 把记录 apply 进模型，逐步打印「时间 | 步骤 | 变更字段 | 跳过原因」，最后给总结；`--json` 时把
  `selectView(room)` 与 `describe(room)` 以 JSON 打到 stdout，其余日志走 stderr。
  `roomCreate` 的响应里就带房间快照，回放时按 status 处理；`roomExit` 置 `closed`。

IM 帧用另一个脚本抓（它会自己建房、连聊天室、发消息/操作歌曲、收尾退房）：

```bash
NETEASE_COOKIE="<整串 Cookie>" node scripts/listen_together/capture_im.mjs \
  --out data/im-frames.jsonl --roomType 1 --text "测试消息" --operate 3 --wait 75
```

- 首次运行会把 `@yxim/nim-web-sdk` 的 **Node 版**下载到 `.cache/nim-sdk/`（`.gitignore` 已忽略），之后直接复用；
  Node 版只依赖内置模块，用 Node 自带的 WebSocket 连聊天室，**不需要浏览器**。
- 脚本会先把账号从上一个房间里退干净（否则建房返回 `MULTI_ACK_ALREADY_IN_ROOM`），
  再建房 → 取 `chatroom/token` → 连上聊天室 → 发消息 / 操作歌曲 → 等广播 → 退房。
- 输出每行 `{ ts, kind: 'frame'|'action'|'meta', ... }`；`frame` 里是**原始帧**，
  `replay.mjs` 能直接把它 apply 进模型。

一次「私房 × 2」的完整采集（建房 → 状态 → 心跳 → 队列 → 成员 → 聊天 → 已播 → 歌曲信息 → 发消息 → 歌曲操作 → 退房，跑两轮）：

```bash
NETEASE_COOKIE="<整串 Cookie>" node scripts/listen_together/collect.mjs \
  --out data/lt-private.jsonl \
  --steps roomCreate,status,heartbeat,queue,members,chat,played,songDetail,chatSend,songOperate,roomExit \
  --rounds 2 --roomType 1 --songId 3468568235 --text "私房采集：测试消息" --operate 3
node scripts/listen_together/replay.mjs data/lt-private.jsonl
```

### 5.8 实采结果：私房 × 2（2027-01-01）

18 次调用全部 `code=200`，回放 19 条记录 **0 失败**，结论：

| 观察 | 结果 |
|---|---|
| 私房的 `roomBizType` | `1`（两次都是） |
| 私房的 `roomType` | `MULTI_MATCH_SONG`（两次都是）——**再次印证「`roomType` 区分不了房间类型」** |
| `multiLtRoomUserDTOList` | 自建房里只有房主自己（`totalUserNum: 1`），`leave:false` |
| 快照的 `onlineUserInfos` | 只有 1 条（就是自己） |
| 队列 | 2 条（初始歌 + 一首推荐），`wait/song/list` 里带 `roomTagList`（快照里也有一份） |
| 已播列表 | 空（刚建的房子还没切过歌） |
| 聊天历史 | 空 `records`，`page.more: true` |
| `playedTime` / `songDuration` | `453` / `217846`（毫秒） |
| `version` | `roomPlaySongInfo.version = 3`，`multiLtRoomUserAgg.version = 3`（本轮相同，仍需多样本验证） |
| `specialOperate` | `false` |

据此补上的模型能力：`applyPlayedSongs`、`alg` 字段、`cooldown` 来源、`members.total`、`leave` 过滤、
`serverExt.content` 解包、`imChatRoomMsgBody.text` / `clientExt.emoji`。

### 5.9 实采：公房（10 人在听）——各接口到底给全了没

用同一个账号 ack 进一个公房（`roomBizType=2`、10 人在线），把每个接口给的量和真实全量对比：

| 数据 | 快照 `status/get` | 专用接口 | 完整？ |
|---|---|---|---|
| 在线成员名单 | `onlineUserInfos` **6 条**（在线 10 人） | `/room/user/list` → `multiLtRoomUserDTOList` **10 条** + `totalUserNum: 10` | ❌ 快照只有 60%，**必须用专用接口** |
| 待播队列 | `nextSongs` **4 首**（预览） | `/wait/song/list` → **20 条** + `page{cursor:'20', more:true}` | ❌ 快照只是预览，**必须用专用接口** |
| 聊天历史 | 没有 | `/match/msg/history` → **19 条** + `page{cursor, more:true}` | ✅ 专用接口全量、可翻页 |
| 已播列表 | 没有 | `/match/played/song/list` → 0 条 + `version` | ✅（这房当时还没切过歌） |
| 房间标签 | `roomTagList`（1 个） | 队列响应里也带一份 | ✅ |
| IM 30005 成员名单 | — | **5 条**（在线 10 人） | ❌ 比快照还少，IM 名单也不全 |

结论（对模型设计的直接影响）：

- **成员名单要靠 `/room/user/list`**：快照 6/10、IM 5/10，都不全；`members.complete` 只有这个接口能置 true。
- **队列要靠 `/wait/song/list`**：快照的 `nextSongs` 永远只是 4 首预览。
- **聊天历史靠 `/match/msg/history`**：19 条且可翻页；IM 只负责「之后新增的」。
- 播放状态、标签、歌曲操作计数：快照和 IM 帧都是全量，可以直接用。

### 5.10 实采：公房里的云信 IM 帧（150 秒 20 帧）

公房里有人说话、点赞、加歌，帧的种类比私房全得多：

| 帧 | 次数 | 载荷 |
|---|---|---|
| 30000 播放 | 6 | `content{serverSeq, roomId, startTime, playedTime, songDuration, playSong{songId, songBizId, songRcmdUid, rcmdType}, nextSongs[], waitSongCount, version, forceSync}` |
| 30005 成员 | 6 | `content{onlineNums:10, onlineUserInfos[5], text, playingSongRcmd, version, currentSongBizId, nextSongBizId, nextSongRcmd, nextText}` |
| **30008 歌曲操作** | **3** | `content{songId, songBizId, zanCnt:7, upCnt:2, redHeart:1, collect:0, playedTime, version, opUid, operateType:3}` |
| **30006 标签** | 1 | `content{tagList:['电子'], version}` |
| 聊天 | 4 | 见下 |

**30008 之前在私房里没抓到**，公房里有别人点赞/加歌就出现了——说明它广播的是
**别人的歌曲操作**，自己点赞不一定触发广播（私房那次 75 秒内没等到）。

**聊天帧有三种**（都在同一批帧里）：

1. **普通聊天**：正文在**帧顶层** `text`，`serverExt` 带 `userId/nickname/msgId/gender/avatarUrl`，
   `clientExt` 带 `{bizType:'listenTogether', ltType:'MULTI_MATCH_SONG', roomId, clientSessionId}`。
2. **互动消息**（点赞/加歌）：顶层 `text` 只是一个空格，真实文案在
   `serverExt.imChatRoomMsgBody.text`（另有 `mainStateText` / `mainStateUids` / `msgRichText`），
   `serverExt.msgType`（1/2）与 `interactType`（1=推荐加歌、3=点赞）说明是哪种互动，
   `serverExt.resourceInfo` 里带着歌曲信息（`resourceId`/`bizId`/`title`/`artistName`/`coverUrl`/`zanCnt`/`upCnt`）。
3. **表情消息**：`serverExt.emoji` 有值。

公房里这些帧的 `custom.clientExt` 是**空对象**，房间 id 在 `content.roomId` 里——所以模型按
`clientExt.roomId || content.roomId` 两处都查。

### 5.11 实采：私房的云信 IM 帧（2027-01-01）

用 `capture_im.mjs` 在 Node 里连上聊天室抓到的帧，一共 5 帧（75 秒窗口）：

| 帧 | 顶层 | `custom.serverExt` | 说明 |
|---|---|---|---|
| 聊天 | `type: 'text'`、`text: '消息正文'`、`time` | `{gender, avatarUrl, nickname, msgId, userId}`，**没有 type** | 聊天帧没有 `serverExt.type`，正文在**帧顶层**的 `text`；`custom.clientExt` 带 `{bizType:'listenTogether', ltType:'MULTI_MATCH_SONG', roomId}` |
| 播放 | — | `{type: 30000, bizType: 3, id: 0, content: {...}}` | 载荷在 `serverExt.content`（实测是**对象**，协议文档写的是 JSON 字符串，两种都要认）：`serverSeq / roomId / startTime / playedTime / songDuration / playSong{songId, songBizId, songRcmdUid} / nextSongs / waitSongCount / version / forceSync` |
| 成员 | — | `{type: 30005, bizType: 3, content: {...}}` | 载荷同样在 `content`：`onlineNums / onlineUserInfos[] / text / playingSongRcmd / version / currentSongBizId / nextSongBizId / nextSongRcmd / nextText / roomId` |

实测行为：

- **聊天消息是立即的**：发出去 5 秒内就收到对应的聊天帧。
- **状态帧是定时广播的**：75 秒里收到 2 轮 30000 + 30005（约 30~40 秒一轮），和聊天不同。
- **`song/operate`（点赞）没有产生 30008 帧**：接口返回 `code=200`、`data.result=true`、
  `data.failedMsg="你觉得这首歌很好听！"`、`data.roomSongInfo{...}`，但 75 秒内没收到 30008 广播；
  顺带发现 `roomSongInfo.playingSongZanCnt` 仍是 `0`。**30008 的触发条件还没搞清**。
- 退房后聊天室会被服务端关掉：IM 收到 `disconnect {code:'kicked', reason:'chatroomClosed'}`。
- `serverExt.bizType` 恒为 `3`（私房/公房/匹配房都是），**和房间的 `roomBizType` 不是一回事**，别混用。

据此把模型改成：聊天取顶层 `text`、其余取 `serverExt.content`（对象或字符串都认），
并新增 `applyPlayedSongs` 等能力；`test/listen-together-room-model.test.js` 里直接用这批真实帧当 fixture。

### 5.12 旁观模式：模型不要求「你在房间里」

实测（同一个公房，先退房再打）：**除 `status/get` 外，所有读取接口都不校验成员身份**。

| 数据 | 不入房怎么拿 |
|---|---|
| 房况预览（在场的人、在播的歌） | `/listentogether/multi/landing/info/get` → `roomStatus` / `inviter` / `others[]` / `songData` |
| 成员名单 | `/listentogether/multi/match/room/user/list` |
| 全量队列 / 聊天历史 / 已播列表 | `wait/song/list` / `msg/history` / `played/song/list` |
| 房间实时消息 | `/listentogether/multi/chatroom/token` 拿 `accId`+`token` → 云信 SDK 连上 → 收 30000/30005/30008/聊天 |

实测旁观者（不是成员）90 秒收到 **11 帧**别人的实时消息——所以「只读旁观」完全成立，
模型也不需要区分「我是成员」还是「我在旁观」。

唯一拿不到的是 `status/get` 那份**权威快照**（它只认自己的房间），旁观时播放状态要靠
`wait/song/list` + `room/user/info` + IM 的 30000 帧拼。

代价与前提：都需要**有效登录态**（自己的账号），不是匿名可读；
`chatroom/token` 校验出口 IP（内网/代理可能 `414 clientip invalid`）。

> 对 demo 的意义：可以先做「旁观模式」——只要一个 roomId 就能把房间实时渲染出来，
> 不必真的 join（join 会把自己算进成员、出现在别人的成员列表里）。
> 模型已经能同时吃「快照 / 队列 / 成员 / 聊天 / IM」这五种来源，旁观只差 `status/get` 那一份。

## 5.13 demo 的三种用法（2027-01-01 落地）

`public/listen_together_multi/` 现在是一个**房间视图**，不是调试台：

| 模式 | 怎么进 | 能看到什么 |
|---|---|---|
| **离线样例**（默认） | 打开页面即可，无需登录 | 归档里的脱敏样例（房间快照 + 6 种 IM 帧）走一遍完整渲染 |
| **我的房间** | 登录后「拉快照」/ 匹配进房 | 自己的房间：播放进度、队列、成员、聊天、冷却 |
| **旁观** | `?observe=<roomId>`，或填 roomId 点「旁观这个房间」 | **不加入房间**地看别人的房间：房况、在场的人、全量队列、聊天历史 |

URL 参数：`?observe=<roomId>&chat=<chatRoomId>` 可以直接分享成旁观链接；
再加 `&join=1` 会在旁观后直接尝试加入（**仍需先勾上「允许写操作」**）。

### 写操作分层与「加入」的例外

| 按钮 | 旁观态 | 说明 |
|---|---|---|
| 加入这个房间 / 候选行的「加入」 | ✅ 可用（只要写开关是开的） | 它是**从旁观切到成员**的动作，旁观态下不能禁 |
| 发言 / 点赞当前歌 / 进匹配池 | ❌ 禁用 | 旁观别人的房间不该改动它 |

写开关没开时全部写按钮禁用（徽标显示「只读模式」）；开了之后徽标显示
「写操作已开启（旁观时只允许「加入」）」。

### 从旁观进房间

旁观是只读的，页面右上角的 **「加入这个房间」** 按钮才会真正进房（属于写操作，
要先勾上「允许写操作」）。调用 `/listentogether/multi/match/ack`。

> **`inviterUid` 要给有效 uid**：填 `0` 或不在房间里的 uid 会返回
> `data.success=false` + `data.failedType="MULTI_ACK_MATCH_INVALID"`（实测；
> 早前「服务端不校验」的说法有误）。demo 依次尝试
> **落地页房主 → 房间成员里的任意一人 → 0**，取第一个成功的；
> 房主 uid 来自 `landing/info` 的 `inviter.uid`，但它**可能是 null**，
> 所以成员兜底很关键。加入成功后自动切到「我的房间」模式并开始心跳。

### 匿名能看到什么（实测）

不登录（无 `MUSIC_U`）时，上游的登录墙是硬的：

| 接口 | 匿名 | 说明 |
|---|---|---|
| `/listentogether/multi/landing/info` | ✅ | 唯一能用的：房主、在场的人、在播的歌 |
| `room/user/list`、`wait/song/list`、`msg/history`、`played/song/list`、`chatroom/token` | ❌ 301 | 都要登录态 |

所以**匿名旁观 = 只能看落地页预览**（房况 + 在场的人 + 在播的歌）；成员全量、队列、
聊天、IM 帧都需要登录。demo 会把每个接口的结果分别处理：能拿的 apply 进模型，
拿不到的（301）单独列出来，不会一个失败就整体报错。

> 浏览器 `fetch` 遇到 HTTP 301 **不会抛异常**（只把响应体交回来），所以
> `api.mjs` 里显式判断了业务 `code`，否则「需要登录」会被当成「数据为空」。

### 怎么判断登录态

页面头部有一个登录态徽标，用 `/user/account`（上游 `/api/nuser/account/get`）判定：

| 返回 | 结论 |
|---|---|
| `data.account.id` / `data.profile.userId` 非空 | 已登录（徽标显示 uid） |
| `data.account.anonymousUser === true` | 游客（只有 `MUSIC_A`、没有 `MUSIC_U`） |
| 都为空 / 接口 301 | 未登录 |

**注意：未登录时 `/user/account` 也返回 `code=200`**，只是 id 为空——所以判据是
「有没有 id」，不能只看 code。另一种（被动的）判据是受保护接口回 `301`：
demo 在旁观时会把每个失败接口记下来，301 就意味着需要登录。

### 已经在房间里怎么办

页面加载时（登录态）会先查一次 `status/get`：

- 已经在某个房间里 → 直接把那个房间显示出来（房间信息齐全），模式切「我的房间」，
  并按成员模式启动心跳；日志提示「你已在房间 <roomId>（房主 …）」；
- 不在任何房间 → 提示「你当前不在任何房间里」。

**「退出房间」**按钮在房间头部（写操作，要先开写开关）：调用
`/listentogether/multi/match/exit`，成功后清空模型、停掉定时同步、模式回到「未入房」。

### 云信 SDK 的加载

用**浏览器版 Chatroom 构建**（只要聊天室能力，比整包小一半）：

```
https://unpkg.com/@yxim/nim-web-sdk@9.21.21/dist/SDK/NIM_Web_Chatroom.js
```

- **版本钉死**（`@9.21.21`，不用 `@latest`）：`@latest` 会随上游发版漂移，demo 行为
  会在没改代码的情况下变掉，出问题也不好复现。要升级就改 `js/im.mjs` 里这一处 +
  重新验一遍 IM 链路。也可以 `?sdk=<url>` 指向自建/本地副本（离线或内网用）。
- **全局名按构建不同**：`NIM_Web_Chatroom.js` 挂 `window.Chatroom`；整包
  `NIM_Web_SDK.js` 挂 `window.SDK.Chatroom`。`js/im.mjs` 里两种都试。

### 冷启动旁观拿不到 chatRoomId

`landing/info` 不返回 `chatRoomId`，其它旁观接口也不返回（实测 `room/user/info`、
`played/song/list`、`follow/listen/room/latest/info` 都没有）。所以**只填 roomId
时连不上 IM**（也就收不到实时帧）；要么手动填 chatRoomId，要么用「进匹配池收候选」
——匹配事件的 `ready` 里带 roomId + chatRoomId。

## 5.14 与旧版完整 demo 的差距（2027-01-01 对照）

对照对象：旧 demo `api-enhanced/public/listen_together_multi/`（Vue3 + petite-vue，约 20 个视图 /
14 个方法域）。**旧 demo 的交互面宽得多，但它的数据层是散的**（多接口字段直接拍进
`this.playingInfo` / `this.roomInfo`），答不出「这个字段来自哪个接口、是否完整、有没有冲突」。

### 旧 demo 有、这版还缺的（按用户价值排序）

| 领域 | 缺什么 |
|---|---|
| 音频 | **没有 `<audio>`、没有 `/song/url/v1`**：播放/暂停、进度跟随与纠偏、音量、音质降级、歌词、Media Session、快捷键 |
| 队列 | 顶歌/删除/切歌/加歌（**这轮已补上入口**）、已播排序与增量、队列来源标注 |
| 选歌 | 搜索/试听/我的歌单/收藏（这版只能手填歌曲 id） |
| 聊天 | 分页加载更早、未读数与分隔线、@ 提及、表情/贴纸面板、草稿、消息右键菜单 |
| 成员 | 成员卡（点开看 TA 的点歌贡献）、成员名单刷新节流 |
| 房间 | 创建房间 UI（接口已在 `api.mjs` 里但没有入口）、分享落地页、分享链接、邀请面板 |
| 其它 | 大厅/匹配面板 UI、设置与主题、诊断面板 |

### 这版有、旧 demo 没有的

- **旁观模式**：只填 roomId 实时看别人的房间，全程不加入（旧 demo 没这个概念）。
- **写操作分层**：默认只读 / 旁观禁写 / 「加入」例外。
- **模型层**：`meta.sources`（字段来自哪个接口）、`meta.conflicts`（字段冲突）、`complete`（集合是否全量）。
- **离线样例 + IM 帧回放**：不登录也能看完整界面。
- **JSONL 录制导出**、**变更日志**（哪个接口改了哪些字段）、**登录态检测**、**单元测试**。

### 从旧 demo 抄来的「结构」（不是 UI）

- **代际令牌（epoch）**：换房/进房/退房时自增，在途请求回来发现代际变了就丢弃——
  防「上一个房间的队列/成员/聊天写进新房间」。这版已实现（旧 demo 有 5 个独立令牌）。
- **成员名单唯一来源**：`/room/user/list` 是唯一权威，整体替换；快照与 IM 帧里的名单只当补充。
- **冷却以服务端秒数为准**，本地只做展示（旧 demo 的 `syncCooldownFromDuration` 同思路）。
- **不要抄的**：全局单 `message` 字符串承载所有反馈、共享单例 `state`、手写 130 行
  `resetLocalState`、把本地倒计时当冷却真值。

### 这轮修掉的实际缺陷

| 缺陷 | 影响 |
|---|---|
| 启动竞态 | 离线样例与「恢复已在房间」并行跑，样例会把刚恢复的真实房间覆盖掉 |
| 默认 `mode='member'` | 没进房也显示「我的房间」 |
| `status/get` 无快照仍设 member | 模式显示错 |
| 点赞不带 `songBizId` | 上游按 bizId 定位歌曲，只给 songId 可能落空 |
| 退出房间不断 IM | 聊天室随退房被服务端关掉，本地连接悬着 |
| 定时同步只能停不能开 | 只能停 |
| 旁观时队列过滤漏当前歌 | 只按 songBizId 比，旁观时没有 songBizId |
| IM 文本 latin1 乱码 | 中文变乱码（旧 demo 有 `fixMojibake`） |
| 浏览器 JSON.parse 丢大整数 | >15 位 ID（emojiId/picId）被舍入 |
| 成员名单只增不减 | 退房成员永远留在名单里 |

## 5.15 本地播放器与进度对齐（不用变速）

### 播放模型

- **播放列表是本地的**：进房时用服务端队列初始化，之后由本地播放器推进；
  本地列表才是播放的依据，不是服务端快照。
- **下一首提前猜**：猜法 = 「服务端队列里当前歌之后的第一首」（`sync.mjs` 的 `predictNext`）。
  猜错了（服务端队列变了）**立刻**按服务端队列重建本地列表（当前这首保留在队首）。
- **服务端换歌了** → 本地立刻切过去。

### 进度对齐公式

服务端返回的 `playedTime` 是在**请求往返途中**某个时刻采到的，本地拿到它时已经又过去了一点。
采样时刻取**往返中点**：

```
采样时刻 ≈ t_send + RTT/2
服务端此刻播到 = playedTime + (now - t_send) - RTT/2
```

（`t_send` = 请求发出的本地时刻，`t_recv` = 收到响应的本地时刻，`RTT = t_recv - t_send`。
IM 推送帧没有往返，用**到达时刻**当采样时刻，RTT = 0。）

- 偏差 **≥ 2 秒** → **硬 seek**（`audio.currentTime = 目标`）；
- 偏差小于阈值 → 不动（避免每 5 秒一跳）；
- 采样超过 **15 秒**就作废（房间安静下来后旧数据不能用来 seek）；
- 页面上的「强制同步」按钮随时手动 seek 一次（用同一个公式）。

**明确不用变速**（`playbackRate`）：变速会改音高/语速，听感比偶尔跳一下更糟。
这里只做「偏差太大就硬 seek」。

### 相关文件

| 文件 | 职责 |
|---|---|
| `js/sync.mjs` | 纯函数：`computeServerNow` / `deviation` / `needHardSeek` / `predictNext`（可单测） |
| `js/player.mjs` | `<audio>` 播放器：本地列表、下一首预测与重建、硬 seek 对齐、取音频直链 |
| `js/room-model.mjs` | 记录 `playback.sampledAt`（= t_send）与 `playback.sampledRtt`，`selectView` 用中点公式外推 |

音频直链走 `/song/url/v1?id=&level=`（xeapi 通道，需要登录态；CDN 给的是 http，播放器里统一升成 https 避免混合内容）。

## 5.16 聊天表情：显示、发送与增删改（2027-01-02）

> 接口字段与实测形状见 `public/docs/home.md` §12.7；增删改 / 上传的独立页面见 `public/social_demo/`。

**数据来源（多人房）**：`/social/emoji/groups?resourceType=3`（实测 1 自定义 / 4001 多多西西 / 3001 一起听）
→ `/social/emoji/groups/detail/page`（`cursor` 分页，`size≤50`）。
**不要用** `/listentogether/emoticon/get`：那是双人房 `FRIEND` / `MATCH_SONG` 的场景表情
（默认 `scenes=["FRIEND","MATCH_SONG"]`，传 `chat` 等会返回空数组）。

**显示**

- 贴纸消息：历史 / IM 的 `emoji`（或 `clientExt.emoji`）有 8 个字段；优先用 `emojiImgUrl` 出大图，
  没有再用 `picIdStr` 换算。**不要用数字 `picId`**：18 位会被 `JSON.parse` 舍入成相邻 id——
  那还是真实存在的另一张图，不报错，更隐蔽。正文是降级文案时不要重复显示。
- 文字表情：正文里的 `[表情名]` 用字典替换成行内小图。字典 = 本地静态表
  （`emoji-text.mjs`：APK sourcemap 的 60 个小黄脸 + 23 个多多西西）+ `/social/emoji/bff/home/all`
  （149 个评论大表情，只给 picId）；同名时保留静态表。
- 互动消息：`mainStateUids[0]` 等于当前 uid 用 `mainStateText`，否则用 `text`（`resolveChatText`）；
  **不要**因为 `msgRichText` 为空就丢弃消息（实测 42 条历史里全为 null）。
- 同一条消息会同时从 IM 和历史来：id 对不上、时间戳差几毫秒。模型 `mergeChat` 按
  「id 相等 或 发送人 + 正文 + 表情相同且时间差 ≤ 2s」合并（否则自己的消息会显示两遍）。

**发送**

- 贴纸：`chat/send`，`msgType: 0`，`text: "[emojiName]"`（自定义组 1 或 `emojiName` 为空 → 降级文案），
  `emoji` 放 8 字段对象；浏览器 GET 传 `JSON.stringify(emoji)`，服务端 `parse` 回对象写进
  `clientExt.emoji`。官方多人房还会带 `ignoreUserIds: [当前 uid]`。
- 文字表情：点选只把 `[名称]` 插进输入框，发送走普通文本，**不带** `clientExt.emoji`。
- 双人房场景表情不是这个形态：`POST /listentogether/emoticon/report {roomId, emoticonType}`；
  `give_pls` 走 `/listentogether/ask/for/vip {roomId, type}`。
- 发送后消息异步落库：立即拉一次历史 + 900ms 后再拉一次（IM 也会推）；模型合并去重。

**增删改 / 上传（另开页面）**

- 收藏：`social/emoji/collect {emojiId, emojiGroupId}`（都传字符串）；
  取消：`social/emoji/cancel {emojiIds: "[\"<emojiId>\"]"}`（元素是 `emojiId`，不是 `picId`）。
- 上传：上游只收 `imgs`（`[{picId,width,height,format}]`），图片二进制先走 NOS。
  本仓库路由支持 `POST /social/emoji/upload` multipart `imgFile`：服务端 `/api/nos/token/alloc`
  （bucket `yyimgs`）+ `nosup-hz1.127.net` 上传拿到 `picId`（= `docId`）再调上游；
  也支持 `imgs` 透传。实测 `docId` 即 `picId`，换算出的 URL 与 NOS `objectKey` 前缀一致。
- 完整交互与示例见 `public/social_demo/`。

**文件**

- `js/emoji.mjs`：`md5` / `picIdToUrl` / 归一化 / `[名]` 行内替换 / `toSendEmoji`（8 字段 + 正文规则）。
- `js/pic-id.mjs`：纯 JS MD5 + `picIdToUrl`（magic XOR → MD5 → base64 → `<hash>/<id>.<ext>`；
  官方表情链路不拼 `?param=`，缩略图用 `?param=100y100`）。
- `js/emoji-text.mjs`：静态文字表情表 → picId。
- `samples/listen-together-chat-sample.json`：离线聊天样例（文本 / 行内文字表情 / 一起听贴纸 /
  自定义表情降级文案 / 推荐与点赞互动）。

## 5.17 向独立项目（ncm-multi-listen）学习的一轮升级（2027-01-02 深夜）

参考独立项目 `ncm-multi-listen` 的真实账号踩坑记录，把属于「契约/模型」的精华吸收进了本 demo（**没有照搬它的整体 UI**，保持我们的卡片调试台 + 模型纯净 + 目录自包含）：

1. **离线活房间模拟器**（`js/offline-sim.mjs`）：
   - 点「**离线活房间（免登录）**」或带 **`?sim=1`** 打开，**不需要 cookie、不碰真实账号**；
   - 通过 `api.mjs` 的 `state.transport` 钩子把模拟器的 `request(route, params)` 接入，页面其余 `api.*`、模型、store、同步算法全部走与真实房间相同的路径；
   - 模拟进度推进、到时长自动切歌、定期广播 30000 / 30005 / 30008 与聊天帧；本地播放器切到 `virtual: true`（虚拟时钟，不依赖音频解码）；
   - 模拟器内写操作默认放行（`canWrite()` 对离线模拟直接 true），点「离线样例（静态）」或「清空」即退出模拟并恢复真实 transport。
   - 「**模拟偏差+8s**」按钮：把模拟服务端进度拨快 8 秒，现场验证硬 seek 纠偏。
2. **模型层修正**：
   - 聊天主键优先 `serverExt.msgId`（历史 `record.serverExt.msgId` 与 IM `custom.serverExt.msgId` 同源；顶层 `msgId` 实测恒为 `null`）。双方都有 id 时只按 id 合并，**不同 id 的同文本消息不再被 2s 窗口误合并**；无主键系统提示退回 3s 窗口兜底。
   - **乐观聊天**：`localChat` / `localChatRemove` 进 store，发送先上屏、失败撤回还原输入框，成功后 0.4/1.4/3.2s 拉历史对账；贴纸也走本地乐观上屏。
   - **播放准入统一**：version 落后或（有 `tSend` 时）同版本采样中点更旧的整块跳过；同曲进度防倒退只挡 `playedTime` 不回退赞数/版本；**`heartbeat` 接受进度时刷新 `sampledAt/sampledRtt`**（修旧 `sampledAt` 重复外推）；`30008` 不再无条件覆盖版本和进度；`selectView` 对超过 15s 的样本停止外推。
   - **换歌清理元数据**：换歌立即清 `songMeta` 并置 `songMetaMissing`，`applySongMeta` 按 `ctx.songId` 丢弃迟到的旧歌响应；在 `/song/detail` 未返回前用队列同曲标题/封面兜底显示。
   - **消息维度补齐**：`pinnedMessage`（PIN 条）与 `chat.cursor/more`（「更早」游标翻页，保持滚动位置）、队列 `uped`/`selfRcmd`、歌曲卡片 `song` 与 `suggestSongId`、系统/普通消息边界（`!uid || msgType===1` 居中）、贴纸图正常渲染时不显示「升级 App」占位文案。
   - **IM latin1 乱码保守修复 `fixMojibake`**（此前 README 写了但模型里漏实现，这次真正补上并测了）。
3. **播放器修正**（`player.mjs` / `sync.mjs`）：
   - 补上真正落盘的 **`playbackMatchesCurrent` 当前曲校验**（`align` 前先比本地当前曲与服务端采样曲，不匹配 skip；本地未加载完新音频时不拿旧 `audio.currentTime/duration` 去 seek）；
   - 本地自然播完自动切歌开启 **15s 宽限窗口**：只忽略仍停在刚播完那首的旧快照，服务端一旦切到别的歌立即跟随；`predictNext` 按 `bizId` 优先匹配；
   - 音质阶梯 `exhigh → standard` 降级 + `http→https` 升级 + URL 缓存与 `loadSeq` 防快速切歌竞态。
4. **交互与渲染**（借鉴的小模块都是纯函数、零外部依赖）：
   - `js/morph.mjs`：按 `data-key` 的轻量 DOM 增量更新，列表刷新不再重建 `<img>`（实测节点复用、不闪烁）；
   - `js/lyrics.mjs`：**歌词面板**（`/lyric/new`）。**重点实测发现**：`/lyric/new` 的 `lrc.lyric` 常是换行分隔的 YRC JSON 行（`{"t":...,"c":[{"tx":...}]}`），不是纯 LRC！consumer 用纯 LRC 正则解析晴天只拿到 1 行垃圾文本；`lyrics.mjs` **两种格式都兼容**，同一首歌能正确解析出 62 行；
   - `js/song-op.mjs`：**切歌 `operate=4` 打服务端当前曲**（移除了原先队列行上误导性的「切歌」按钮，只保留顶/删）；操作区拆成 👍 点赞（`operate=3`）、♥ 红心（`/song/like` 写喜欢列表 + `operate=5` 广播，注意 `/like` 是电台喜欢！）、↑ UP、切歌（`operate=4`）；
   - `js/picker-songs.mjs` + **选歌/推荐面板**：`搜索`（`/cloudsearch` + `canRcmd` 批量预检，`canRcmd !== true` 整行置灰禁用）、`歌单推荐（置顶）`（推荐裸数组置顶打「荐」标 + `/playlist/track/all` 曲目分页并过滤重叠）、`我的歌单`（`/user/playlist`，`specialType=5` 识别喜欢歌单）；
   - `js/member-card.mjs`：点成员行弹「成员推荐卡」（`room/user/info`：`共推荐 N 首 · 获赞 N` + 已播/待播分栏）；
   - `js/media.mjs`：封面/头像 URL 加 `?param=宽y高`，小图不再下载原尺寸大图；
   - `im.mjs`：补 `onconnect` 真在线判定、15s 连接超时、指数退避自动重连（房间关闭/被踢/401/403 不重连）。
5. **反向避坑（没有照抄 consumer 的地方）**：保留了我们的 `mainStateText`/`mainStateUids`/`resolveChatText`（consumer 模型里删掉了）、`type: IM_TYPE.CHAT` 与 `msgType` 分离，以及模型零外部 import（不引 HTML 组件进模型）。

## 6. 目录结构与运行方式

| 文件 | 职责 |
|---|---|
| `public/listen_together_multi/index.html` | 调试台页面：操作按钮 + 渲染摘要 + 模型 JSON + 日志 |
| `public/listen_together_multi/css/tokens.css` | 页面样式 |
| `public/listen_together_multi/js/room-model.mjs` | **房间对象模型**：纯函数，无 DOM、无请求、无副作用 |
| `public/listen_together_multi/js/room-store.mjs` | 持有房间对象、apply 分发、订阅通知、变更日志（journal） |
| `public/listen_together_multi/js/sync.mjs` | 进度对齐算法（纯函数）：采样中点、硬 seek 判定、下一首预测 |
| `public/listen_together_multi/js/player.mjs` | 本地播放器：本地列表、下一首预测与重建、硬 seek 对齐 |
| `public/listen_together_multi/js/api.mjs` | 本仓库路由的薄封装：GET + 自动 `timestamp` + 可选 cookie |
| `public/listen_together_multi/js/im.mjs` | 云信 NIM 聊天室连接（CDN SDK + generation 失效旧回调） |
| `public/listen_together_multi/js/emoji.mjs` | 表情纯函数：picId→URL、归一化、`[名]` 行内替换、贴纸发送体 |
| `public/listen_together_multi/js/pic-id.mjs` | 纯 JS MD5 + picId → CDN URL |
| `public/listen_together_multi/js/emoji-text.mjs` | 静态文字表情表（小黄脸 60 + 多多西西 23） |
| `public/listen_together_multi/js/app.mjs` | 页面逻辑：按钮 → api → `store.apply` → 渲染 |
| `public/listen_together_multi/js/morph.mjs` | 轻量 keyed DOM 增量渲染（`morph(el, html)`，防图片闪烁） |
| `public/listen_together_multi/js/lyrics.mjs` | 歌词解析（兼容 `/lyric/new` 的 YRC JSON 行与 `/lyric` 标准 LRC）与当前行定位 |
| `public/listen_together_multi/js/song-op.mjs` | `song/operate` 目标曲目解析（`operate=4` 打服务端当前曲等） |
| `public/listen_together_multi/js/picker-songs.mjs` | 选歌歌形归一、推荐裸数组解析、推荐置顶去重合并 |
| `public/listen_together_multi/js/member-card.mjs` | 成员推荐详情归一（`room/user/info`） |
| `public/listen_together_multi/js/media.mjs` | 网易云图片 CDN `?param=宽y高` 尺寸参数 |
| `public/listen_together_multi/js/offline-sim.mjs` | **离线活房间模拟器**（免登录、纯前端、模拟 IM 帧与路由响应） |
| `public/listen_together_multi/samples/listen-together-chat-sample.json` | 离线聊天样例（含表情消息） |
| `public/social_demo/` | 社交表情管理页：分组 / 分页 / 收藏 / 删除 / 上传 / 评论大表情 |

```bash
node app.js
# http://localhost:3000/listen_together_multi/
```

- 页面是静态资源（`server.js` 用 `express.static` 挂 `public`），**没有构建步骤**，改完刷新即可。
- **cookie**：可以留空——服务端 `util/option.js` 会回退到环境变量 `NETEASE_COOKIE`；
  也可以在页面输入框手填，点「保存 cookie」存进 `localStorage`（key `lt_cookie`），之后每个请求都带 `cookie=` 查询参数。
- **防缓存**：`api.mjs` 每次请求自动追加 `timestamp`，绕开服务端 2 分钟响应缓存。
- 页面是**房间视图**（当前播放 / 待播队列 / 已播 / 成员 / 聊天 / 房间信息 / 候选房号），
  每个面板都建立在「字段来源 + 完整性标记」之上，而不是直接读接口——partial 数据要标出来，不能当成全量渲染。
- `js/` 下的模型层是**自包含**的（相对路径引用），整目录复制到别的项目即可用，不必依赖本仓库的包路径。

## 7. 怎么把它接进你自己的播放器

这一节是给「要用 LLM 参照这个 demo 做集成」的人写的：照着抄就能接上，不用读全部源码。

### 7.1 三条复用路径

**A. 只要接口**——直接调本仓库的路由（都返回标准 `{code, data}`）：

```
GET /listentogether/multi/match/status/get          # 房间快照（成员限定）
GET /listentogether/multi/landing/info?roomId=…     # 房况预览（不需要是成员）
GET /listentogether/multi/match/room/user/list?roomId=…
GET /listentogether/multi/match/wait/song/list?roomId=…&page={"size":50}
GET /listentogether/multi/match/msg/history?roomId=…&direction=0&size=50
GET /listentogether/multi/match/played/song/list?roomId=…
GET /listentogether/multi/chatroom/token?roomId=<chatRoomId>   # 云信 IM 凭据
POST /listentogether/multi/match?…   /match/ack   /match/cancel   （匹配相关）
```

形状与坑见 `public/docs/home.md` 的「多人一起听相关」整章。

**B. 想要数据层**——房间对象模型是**纯函数、无 DOM 依赖**，就在 demo 目录里
（`public/listen_together_multi/js/`，ESM）：

```js
// 浏览器（相对 import，或整目录拷走）
import { createRoom, applyStatusSnapshot, selectView } from './js/room-model.mjs'
// Node（22.12+ 支持 import/require ESM）
const model = await import('@mf-creations/neteasecloudmusicapi/public/listen_together_multi/js/room-model.mjs')
```

**C. 想要对齐算法**——`js/sync.mjs`（纯函数）：
`computeServerNow` / `needHardSeek` / `predictNext`。

> **建议直接复制，不要依赖包路径**：`public/listen_together_multi/js/` 下就这几个文件
> （room-model / room-store / sync / api + 表情 emoji / pic-id / emoji-text），彼此用**相对路径**引用，整个目录自包含。
> 复制到你项目里改改就能用——实测独立开发者就是这么干的（他们把模型层抄了一份改，
> 而不是 import 包里的深层路径）；用 `@yao-pkg/pkg` 打二进制时尤其如此：
> pkg 对 ESM 支持有限，依赖 `node_modules` 深层路径也不现实。

### 7.2 最小接入示例

```js
const room = createRoom()
const tSend = Date.now()
const body = await fetch('/listentogether/multi/match/status/get').then((r) => r.json())
const tRecv = Date.now()

applyStatusSnapshot(room, body, { now: tRecv, tSend, tRecv, source: 'status/get' })

const view = selectView(room)
// view.identity / view.nowPlaying / view.queue / view.members / view.chat / view.cooldown
```

**关键点：apply 时一定要带上 `tSend` / `tRecv`**（服务端进度是在往返途中采到的，
对齐公式要用它们算中点，见 §5.15）。IM 推送帧没有往返，`applyImMessage` 用到达时刻即可。

### 7.3 字段 → 你的界面怎么接

| 你要显示的 | 模型字段 | 数据来源接口 | 完整吗 |
|---|---|---|---|
| 房间号 / 聊天室号 | `identity.roomId` / `identity.chatRoomId` | status/get（成员）或 landing/info（旁观） | ✅ |
| 房型 | `identity.roomType` / `roomBizType` / `specialOperate` | status/get | ❌ 旁观拿不到（只有 status/get 给房型） |
| 正在播放的歌 | `nowPlaying.title/artists/coverUrl` | snapshot 只给 id，标题要 `/song/detail` 补 | ❌ 要补 |
| 播放进度 | `nowPlaying.playedTime` / `ratio` | 服务端采样 + 本地外推 | ✅（用 `sampledAt`/`sampledRtt`） |
| 待播队列 | `queue.items` + `queueComplete` | `/wait/song/list` | ✅ 全量；快照的 4 首只是 `queuePreview` |
| 成员 | `members.list` + `membersComplete` | `/room/user/list` | ✅ 全量；snapshot 只给子集 |
| 聊天 | `chat.messages` + `chatComplete` | `/match/msg/history` | ✅ 历史；实时走 IM |
| 加歌冷却 | `cooldown.remaining` | status/get / heartbeat | ✅ 服务端秒数（本地别自己算） |
| 房间标签 | `tags` | snapshot / 队列响应 | ✅ |
| 字段来源/冲突/缺失 | `describe(room)` | — | ✅ |

### 7.4 进度对齐怎么接（三步）

1. 每次拿服务端进度时记下 `tSend`（发请求前）和 `tRecv`（拿到响应后），一起 apply；
2. 拿音频直链：`GET /song/url/v1?id=<songId>&level=standard`（**需要登录态**；
   CDN 给的是 http，记得升 https，否则 https 页面会被混合内容拦掉）；
3. 每次模型更新后调 `align(playback)`：偏差 ≥ 2s 自动硬 seek；也可以给用户一个「强制同步」按钮。

### 7.5 已经替你踩掉的坑

- `roomType` 区分不了房型（好友私房/公房/匹配房都是 `MULTI_MATCH_SONG`）；
- `status/get` 是**唯一**成员限定的接口，其余读取接口旁观也能用；
- 匿名（无 `MUSIC_U`）时**只有 `landing/info` 能用**，其余 301；
- `inviterUid` 看场景：分享/历史房间的 ack 要有效 uid；**匹配房官方固定传 `0`**（不 @ 任何人，传真实 uid 会生成「来啦！ @ 邀请人」，而匹配房 creator 可能是官方号）；`landing/info` 传 `0` 时 `inviter` 为 `null`。demo 依次尝试 `0` → 房主 → 成员；
- 匹配事件的载荷藏在 `/api/im/service/polling/msg` 的 `msgList` 里（按 `topic` 过滤）；
- 成员名单要靠 `/room/user/list` 才全（快照与 IM 都只给子集）；
- >15 位的 ID 会被 `JSON.parse` 舍入（模型侧已按字符串处理）；
- IM 文本偶发 latin1 乱码（模型侧已修）；
- 换房时在途响应会写串房间（用代际令牌挡住）。

### 7.6 还没做的（按「社交强度」排序，先不做社交重的）

| 功能 | 社交强度 | 备注 |
|---|---|---|
| @ 提及、消息右键菜单、草稿 | 中 | 纯前端 + 聊天接口 |
| 邀请成员面板 | 中 | `/multi/invite` + `mutual/follows` 已有接口 |
| 分享落地页做成独立页面 | 低 | 现在是 `?invite=<roomId>&inviterUid=…` 的落地卡片 |
| 扫码登录 | 低 | 仓库有 `/login/qr/*` |

> **已补**（2027-01-02）：表情/贴纸面板与社交表情接口——一起听 demo 的显示/发送见 §5.16，增删改 / 上传见 `public/social_demo/`。

### 7.7 自己写播放器时，照抄这几段

多数人不会 import 这个包，而是**照着 demo 抄一份改**。那就直接抄这几段——
它们是 demo 里最容易写错、而抄对了最省事的地方。

**① 播放采样合并（version 仲裁 + 同曲防倒退）**

```js
const sameSong = (a, b) => {
  if (!a || !b) return false
  const aBiz = String(a.songBizId || ''), bBiz = String(b.songBizId || '')
  if (aBiz && bBiz) return aBiz === bBiz
  return String(a.songId || '') === String(b.songId || '')
}

const acceptPlayback = (room, incoming) => {
  const cur = room.playback
  if (incoming.version !== undefined && cur.version && incoming.version < cur.version) return false
  if (!room.playback.policy.noRewind) return true
  if (sameSong(cur.song, incoming.song)
      && incoming.playedTime !== undefined && cur.playedTime !== undefined
      && incoming.playedTime < cur.playedTime) return false
  return true
}
```

**② 进度对齐（最容易写出「切歌跳尾」的地方）**

```js
// 服务端进度是在请求往返途中采到的，采样时刻取往返中点
const target = computeServerNow({ playedTime, sampledAt, sampledRtt, now: Date.now() })

// ⚠️ 必须先校验：服务端采样属于「本地当前这一首」吗？
// 不校验的后果：本地自动切到下一首，服务端 ~1s 后才切，期间拿旧歌的进度
// 去 seek 新歌 → 新歌直接跳到尾部 → 连续触发 ended 把后面几首也带过。
if (!playbackMatchesCurrent(playback)) return { action: 'skip' }

if (Math.abs(target - local) >= 2) audio.currentTime = target   // 硬 seek，不用变速
```

`sampledAt` / `sampledRtt` 从服务端响应头 `X-LT-Sent-At` / `X-LT-Recv-At` 取
（本仓库已透出），比在浏览器里量 fetch 更准。

**③ 匹配进房的 inviterUid 顺序**

```js
// 先试 0：官方客户端匹配 ack 固定传 0（不 @ 任何人）
// 传真实 uid 会让服务端生成「来啦！ @ 邀请人」，而匹配房的 creator 可能是
// 「一起听官方号」，传它就会 @ 到官方号。分享/历史房间才需要有效 uid。
for (const uid of ['0', creatorId, memberUid]) {
  const res = await matchAck(roomId, uid, true)
  if (res.data.success !== false) break        // 否则 MULTI_ACK_MATCH_INVALID
}
```

**④ 旁观（不入房）能读什么**

| 数据 | 接口 | 匿名可用 |
|---|---|---|
| 房况预览、在场的人、在播的歌 | `/listentogether/multi/landing/info` | ✅ |
| 全量成员 | `/listentogether/multi/match/room/user/list` | ❌ 需登录 |
| 全量队列 | `/listentogether/multi/match/wait/song/list` | ❌ |
| 聊天历史 | `/listentogether/multi/match/msg/history` | ❌ |
| IM 实时帧 | `/listentogether/multi/chatroom/token` + 云信 SDK | ❌ |

**⑤ IM 帧怎么分流**

| 帧 | 位置 | 说明 |
|---|---|---|
| 聊天 | **帧顶层** `text`（顶层 `type` 是字符串 `'text'`） | 互动消息顶层 `text` 是空格，真文案在 `serverExt.imChatRoomMsgBody.text`；**消息主键在 `serverExt.msgId`**（与历史同源，去重首选） |
| 30000 播放 | `serverExt.content` | `playSong` / `playedTime` / `version` |
| 30005 成员 | `serverExt.content` | `onlineUserInfos` 是**子集**，全量要另外拉 |
| 30006 标签 | `serverExt.content` | `tagList` |
| 30008 歌曲操作 | `serverExt.content` | `zanCnt` / `upCnt` / `redHeart` / `collect` / `opUid` / `operateType` |

**⑥ 其它容易踩的**

- 分享落地页参数有两套，**别混**：多人房 `multishare` 用 `roomId + inviterUid + isFLT + roomType`；双人邀请页 `share` 用 `roomId + inviterId + songId`。
- 匹配窗口是 `maxWaitTimeMills`（实测 30 秒），过窗未 ack 会话就过期。
- 搜歌用 `/cloudsearch`（旧 `/search` 的结果没有专辑 `picUrl`，封面会全空）。
- 房间页顶部那个「N 人在听」的绿色胶囊是 `rn-colisteners` 的**在听星环**（按歌曲找同听的人），**不是**多人一起听房间——两者接口撞名。
- 昵称/uid 这类大 ID 一律按字符串处理（`JSON.parse` 会把 15 位以上的 ID 舍入）。
- IM 文本偶发 latin1 乱码：**不要无脑 `latin1→utf8`**（会弄坏正常文本）；模型已内置 `fixMojibake`（只在无中文且能严格按 UTF-8 解码出中文时替换）。

## 8. 跑测试

```bash
pnpm exec mocha -r intelli-espower-loader -t 20000 \
  main.test.js test/listentogether-multi.test.js test/im-polling.test.js \
  test/listen-together-room-model.test.js test/listen-together-emoji.test.js \
  test/listen-together-im.test.js test/listen-together-features.test.js \
  test/listen-together-offline-sim.test.js test/listen-together-musiclink.test.js --exit
```

纯离线单测（不联网；当前共 **152** 条通过），覆盖快照/心跳/队列/成员/IM/聊天去重与乐观上屏、emoji/picId 算法、NIM LBS 地址解析、歌词（YRC JSON + LRC）、切歌/红心目标解析、选歌推荐置顶、成员卡、模拟器契约，以及用假 `Audio` 测播放器的「切歌跳尾守卫」与 15s 宽限窗口。

**浏览器端到端也测过**：
- 离线活房间（不带 `NETEASE_COOKIE` 启动服务）10/10 项交互检查通过、桌面与 390px 移动端均无横向溢出、最大图片 140px；
- 真实账号建**私房**冒烟：LBS 解析连上 `chatwl*`、乐观聊天与历史回声合并为 1 条、贴纸大图渲染、`morph` 保留原图片节点、👍 与 ♥ 红心链路成功，结束后已自动退房清理。

纯离线单测覆盖快照 / 心跳 / 队列 / 成员 / IM 消息 / 匹配事件 / 歌名补齐 / `describe` / store 分发。
注意：**测试里的样本是手写的快照结构，不是线上真实响应**——单测通过不等于形状对，真实形状要靠 §5.6 的采集来确认。

> ⚠️ `intelli-espower-loader` 会用老解析器改写源码，测试里**不要在 `it()` 回调里写 `await import(...)`**
> （会报 `Parse Error: Unexpected token`）。ESM 模块统一在文件顶部用 `require`（Node 22.12+ 支持 `require(esm)`）
> 或顶层动态 `import()` 引入。
