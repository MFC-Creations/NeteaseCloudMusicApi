#!/usr/bin/env node
/**
 * 多人一起听 —— 房间接口采集脚本（开发工具）。
 *
 * 用途
 *   用仓库自己的 `main.js` 当库调用「多人一起听」相关接口，把每次上游响应
 *   **完整原样**地落成 JSONL（每行一个 JSON），供 `replay.mjs` 回放进
 *   `public/listen_together_multi/js/room-model.mjs` 做验证：
 *   「接口返回能不能 apply 进房间模型」。
 *
 * 注意事项
 *   - 只读研究用。默认的步骤全是读接口；`match` 步骤会真的进入匹配池，
 *     需要显式 `--steps match` 才会执行。
 *   - Cookie 只从 `--cookie` 参数或环境变量 `NETEASE_COOKIE` 读取，
 *     **绝不会**写进输出文件或日志，输出里只留 `cookiePresent` 标记。
 *   - Cookie 走命令行会进 shell history，用环境变量更安全。
 *   - 输出默认写到 `data/room.jsonl`（追加写），属于本地产物，别提交进仓库。
 *
 * 用法
 *   node scripts/listen_together/collect.mjs --cookie "<整串 Cookie>"
 *   NETEASE_COOKIE="<整串 Cookie>" node scripts/listen_together/collect.mjs \
 *     --out /tmp/room.jsonl --steps status,heartbeat,queue,members,chat \
 *     --interval 5 --rounds 3 --roomId 123456789
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)

const USAGE = `用法：
  node scripts/listen_together/collect.mjs --cookie "<整串 Cookie>" [选项]

选项：
  --cookie <s>     整串 Cookie（推荐改用环境变量 NETEASE_COOKIE，避免进 shell history）
  --out <file>     输出 JSONL 路径，默认 data/room.jsonl（追加写）
  --steps <a,b,c>  采集步骤，默认
                   status,heartbeat,queue,members,chat,played,matchPoll,songDetail
                   可选步骤还有 match（会进入匹配池，慎用）、
                   roomCreate（会真的建房）、roomExit（退房）
  --interval <sec> 两轮采样之间的间隔秒数，默认 5
  --rounds <n>     采样轮数，默认 1
  --roomId <id>    一起听 roomId；不给就尝试从 status / matchPoll 响应里自动发现
  --songId <id>    歌曲 id（songDetail 步骤用；不给就用房间里正在播的歌）
  --matchAck       matchPoll 时顺带 ack 上游消息（默认不 ack）
  --roomType <n>   roomCreate 的房间类型：1=私房（默认），2=公房
  --text <s>       chatSend 步骤发送的文本
  --joinRoomId <s> roomJoin 步骤加入的既有房间（不建房，直接 ack 进去）
  --inviterUid <s> roomJoin 用的 inviterUid（服务端不校验，随便填）
  --operate <n>    songOperate 步骤的操作码：1=加歌 2=顶歌 3=点赞 4=切歌 5=红心 7=删除
  --help           打印这段说明

说明：
  - 输出每行形如 { ts, kind, step, round, req, resp }，resp 是上游响应原样保存。
  - 上游返回非 200 或抛错时，写一行 { ts, kind: 'error', step, error: { code, msg } }。
  - Cookie 不会出现在输出文件与日志里。`

/** 默认步骤（全部是读接口）。 */
const DEFAULT_STEPS = [
  'status',
  'heartbeat',
  'queue',
  'members',
  'chat',
  'played',
  'matchPoll',
  'songDetail',
]

/**
 * 步骤定义。
 *
 * `params` 返回**不含 cookie** 的请求参数（会原样记进 JSONL 的 `req`）；
 * `call` 负责把参数交给 `main.js` 导出的同名函数。
 */
const STEP_DEFS = {
  status: {
    label: '房间状态快照 status/get',
    roomRequired: false,
    params: () => ({}),
    call: (api, params) => api.listentogether_multi_match_status_get(params),
  },
  heartbeat: {
    label: '房间心跳 heartbeat',
    roomRequired: true,
    params: ({ roomId }) => ({ roomId }),
    call: (api, params) => api.listentogether_multi_match_heartbeat(params),
  },
  queue: {
    label: '待播队列 wait/song/list',
    roomRequired: true,
    params: ({ roomId }) => ({ roomId, page: '{"size":20}' }),
    call: (api, params) =>
      api.listentogether_multi_match_wait_song_list(params),
  },
  members: {
    label: '房间成员 room/user/list',
    roomRequired: true,
    params: ({ roomId }) => ({ roomId }),
    call: (api, params) =>
      api.listentogether_multi_match_room_user_list(params),
  },
  chat: {
    label: '聊天历史 msg/history',
    roomRequired: true,
    params: ({ roomId }) => ({ roomId, direction: 0, size: 20 }),
    call: (api, params) => api.listentogether_multi_match_msg_history(params),
  },
  played: {
    label: '已播放列表 played/song/list',
    roomRequired: true,
    params: ({ roomId }) => ({ roomId, sort: 1, size: 20 }),
    call: (api, params) =>
      api.listentogether_multi_match_played_song_list(params),
  },
  matchPoll: {
    label: '匹配事件轮询 match/poll',
    roomRequired: false,
    params: ({ matchAck }) => ({ limit: 100, wait: 0, ack: matchAck }),
    call: (api, params) => api.listentogether_multi_match_poll(params),
  },
  songDetail: {
    label: '歌曲详情 song/detail',
    roomRequired: false,
    params: ({ songId }) => (songId ? { ids: String(songId) } : null),
    call: (api, params) => api.song_detail(params),
  },
  roomCreate: {
    label: '创建房间 room/create（会真的建房）',
    roomRequired: false,
    params: ({ songId, roomType }) =>
      songId ? { type: String(roomType), songId: String(songId) } : null,
    call: (api, params) => api.listentogether_multi_room_create(params),
  },
  chatSend: {
    label: '发送聊天消息 chat/send（会真的发言）',
    roomRequired: true,
    params: ({ roomId, chatRoomId, text }) =>
      roomId && chatRoomId && text ? { roomId, chatRoomId, text } : null,
    call: (api, params) => api.listentogether_multi_chat_send(params),
  },
  songOperate: {
    label: '歌曲操作 song/operate（会真的操作）',
    roomRequired: true,
    params: ({ roomId, songId, operate }) =>
      roomId && songId && operate
        ? { roomId, songId, operate: String(operate) }
        : null,
    call: (api, params) => api.listentogether_multi_match_song_operate(params),
  },
  roomJoin: {
    label: '加入既有房间 match/ack（服务端不校验 inviterUid）',
    roomRequired: false,
    params: ({ joinRoomId, inviterUid }) =>
      joinRoomId
        ? { roomId: joinRoomId, inviterUid: inviterUid || '0', agree: true }
        : null,
    call: (api, params) => api.listentogether_multi_match_ack(params),
  },
  roomExit: {
    label: '退出房间 match/exit',
    roomRequired: true,
    params: ({ roomId }) => ({ roomId, exitType: '1' }),
    call: (api, params) => api.listentogether_multi_match_exit(params),
  },
  match: {
    label: '发起匹配 match（会进入匹配池，慎用）',
    roomRequired: false,
    params: ({ songId }) => (songId ? { songId: String(songId) } : null),
    call: (api, params) => api.listentogether_multi_match(params),
  },
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const nowIso = () => new Date().toISOString()

const str = (value) => {
  if (value === undefined || value === null || value === '') return ''
  return String(value)
}

/** 解析命令行参数，只认长参数。 */
const parseArgs = (argv) => {
  const options = {
    cookie: '',
    out: 'data/room.jsonl',
    steps: DEFAULT_STEPS.slice(),
    interval: 5,
    rounds: 1,
    roomId: '',
    songId: '',
    chatRoomId: '',
    matchAck: false,
    roomType: 1,
    text: '',
    operate: 0,
    joinRoomId: '',
    inviterUid: '0',
    help: false,
  }

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    const next = () => argv[++i]
    switch (arg) {
      case '--cookie':
        options.cookie = next() || ''
        break
      case '--out':
        options.out = next() || options.out
        break
      case '--steps': {
        const raw = next() || ''
        options.steps = raw
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean)
        break
      }
      case '--interval':
        options.interval = Number(next()) || 0
        break
      case '--rounds':
        options.rounds = Math.max(1, Number(next()) || 1)
        break
      case '--roomId':
        options.roomId = str(next())
        break
      case '--chatRoomId':
        options.chatRoomId = str(next())
        break
      case '--songId':
        options.songId = str(next())
        break
      case '--matchAck':
        options.matchAck = true
        break
      case '--roomType':
        options.roomType = Number(next()) || 1
        break
      case '--text':
        options.text = str(next())
        break
      case '--operate':
        options.operate = Number(next()) || 0
        break
      case '--joinRoomId':
        options.joinRoomId = str(next())
        break
      case '--inviterUid':
        options.inviterUid = str(next()) || '0'
        break
      case '--help':
      case '-h':
        options.help = true
        break
      default:
        if (arg.startsWith('--')) {
          console.error(`[collect] 未知参数：${arg}`)
          options.help = true
        }
        break
    }
  }

  if (options.interval < 0) options.interval = 0
  if (options.rounds < 1) options.rounds = 1
  return options
}

/** 上游报错（request 层 reject 的是 `{ status, body }`）归一化成 { code, msg }。 */
const describeError = (error) => {
  const body = (error && error.body) || {}
  let code = 'ERROR'
  if (body.code !== undefined && body.code !== null) {
    code = body.code
  } else if (error && error.status !== undefined && error.status !== null) {
    code = error.status
  }
  const msg =
    body.msg ||
    body.message ||
    (error && error.message) ||
    String(error) ||
    'unknown error'
  return { code, msg }
}

/** 从 status / heartbeat 响应里捞 roomId。 */
const pickRoomId = (body) => {
  const data = (body && body.data) || {}
  const snapshot = data.multiLtRoomSnapshot || {}
  const info = snapshot.multiRoomInfoDTO || {}
  return str(info.roomId) || str(snapshot.roomId)
}

/** 从 status 响应里捞 chatRoomId。 */
const pickChatRoomId = (body) => {
  const data = (body && body.data) || {}
  const snapshot = data.multiLtRoomSnapshot || {}
  const info = snapshot.multiRoomInfoDTO || {}
  return str(info.chatRoomId)
}

/** 从 status / heartbeat 响应里捞正在播放的 songId。 */
const pickSongId = (body) => {
  const data = (body && body.data) || {}
  const snapshot = data.multiLtRoomSnapshot || {}
  const play = data.roomPlaySongInfo || snapshot.roomPlaySongInfo || {}
  const song = play.playSong || {}
  return str(song.songId)
}

/** 从 matchPoll 响应里捞 roomId。 */
const pickPollRoomId = (body) => {
  const data = (body && body.data) || {}
  const events = Array.isArray(data.events) ? data.events : []
  for (const event of events) {
    const roomId = str(event && event.roomId)
    if (roomId) return roomId
  }
  return ''
}

async function main() {
  const options = parseArgs(process.argv.slice(2))

  if (options.help) {
    console.log(USAGE)
    return
  }

  const cookie = options.cookie || process.env.NETEASE_COOKIE || ''
  if (!cookie) {
    console.error('[collect] 没有找到 Cookie。')
    console.error(
      '[collect] 请用 --cookie "<整串 Cookie>" 或环境变量 NETEASE_COOKIE 提供。',
    )
    console.error('')
    console.error(USAGE)
    process.exitCode = 1
    return
  }

  const unknown = options.steps.filter((name) => !STEP_DEFS[name])
  if (unknown.length) {
    console.error(`[collect] 未知步骤：${unknown.join(', ')}`)
    console.error(`[collect] 可用步骤：${Object.keys(STEP_DEFS).join(', ')}`)
    process.exitCode = 1
    return
  }
  if (!options.steps.length) {
    console.error('[collect] --steps 不能为空。')
    process.exitCode = 1
    return
  }

  const outFile = path.resolve(process.cwd(), options.out)
  fs.mkdirSync(path.dirname(outFile), { recursive: true })

  console.log(`[collect] 输出文件：${outFile}`)
  console.log(
    `[collect] cookiePresent: true（来源：${options.cookie ? '--cookie 参数' : 'NETEASE_COOKIE 环境变量'}，不会写入输出）`,
  )
  console.log(
    `[collect] 步骤：${options.steps.join(', ')}｜轮数：${options.rounds}｜间隔：${options.interval}s`,
  )

  // 写记录
  const writeRecord = (record) => {
    fs.appendFileSync(outFile, `${JSON.stringify(record)}\n`)
  }

  writeRecord({
    ts: nowIso(),
    kind: 'meta',
    step: 'meta',
    cookiePresent: true,
    cookieSource: options.cookie ? 'argv' : 'env',
    steps: options.steps,
    rounds: options.rounds,
    interval: options.interval,
    roomId: options.roomId,
    songId: options.songId,
  })

  // 仓库自己的入口：main.js 导出每个 module/*.js 的同名函数
  const generateConfig = require('../../generateConfig.js')
  try {
    await generateConfig()
  } catch (error) {
    console.error(
      `[collect] generateConfig 失败（部分接口可能受影响）：${
        (error && error.message) || error
      }`,
    )
  }
  const api = require('../../main.js')

  const state = {
    roomId: options.roomId,
    songId: options.songId,
    chatRoomId: options.chatRoomId,
  }
  let ok = 0
  let failed = 0

  for (let round = 1; round <= options.rounds; round++) {
    for (const name of options.steps) {
      const def = STEP_DEFS[name]
      const params = def.params({
        roomId: state.roomId,
        chatRoomId: state.chatRoomId,
        songId: state.songId,
        matchAck: options.matchAck,
        roomType: options.roomType,
        text: options.text,
        operate: options.operate,
        joinRoomId: options.joinRoomId,
        inviterUid: options.inviterUid,
      })

      if (!params) {
        failed++
        writeRecord({
          ts: nowIso(),
          kind: 'error',
          step: name,
          round,
          error: {
            code: 'MISSING_PARAM',
            msg: '缺少必要参数（roomId / songId）',
          },
        })
        console.log(`[collect] round ${round} ${name} -> 缺少参数，已跳过`)
        continue
      }

      if (def.roomRequired && !params.roomId) {
        failed++
        writeRecord({
          ts: nowIso(),
          kind: 'error',
          step: name,
          round,
          error: {
            code: 'NO_ROOM_ID',
            msg: '没有 roomId：用 --roomId 指定，或先采到 status / matchPoll 的响应',
          },
        })
        console.log(`[collect] round ${round} ${name} -> 没有 roomId，已跳过`)
        continue
      }

      // req 里不出现 cookie
      const req = { ...params }
      try {
        const res = await def.call(api, { cookie, ...params })
        const body = res && res.body !== undefined ? res.body : res
        writeRecord({
          ts: nowIso(),
          kind: 'response',
          step: name,
          round,
          status: res && res.status,
          req,
          resp: body,
        })
        ok++

        if (name === 'roomJoin' && params.roomId) {
          state.roomId = params.roomId
          console.log(`[collect] 加入房间：${state.roomId}`)
        }

        // 建房响应里的 roomId 一定要覆盖旧的（多轮采样要换房）
        const found =
          name === 'matchPoll' ? pickPollRoomId(body) : pickRoomId(body)
        if (found && (name === 'roomCreate' || !state.roomId)) {
          state.roomId = found
          console.log(`[collect] roomId：${found}`)
        }
        if (name === 'roomExit') {
          state.roomId = ''
        }
        if (!state.songId) {
          const songId = pickSongId(body)
          if (songId) state.songId = songId
        }
        if (!state.chatRoomId) {
          const chatRoomId = pickChatRoomId(body)
          if (chatRoomId) {
            state.chatRoomId = chatRoomId
            console.log(`[collect] 自动发现 chatRoomId：${chatRoomId}`)
          }
        }

        const code = body && body.code !== undefined ? body.code : '?'
        console.log(`[collect] round ${round} ${name} -> code=${code}`)
      } catch (error) {
        failed++
        const detail = describeError(error)
        writeRecord({
          ts: nowIso(),
          kind: 'error',
          step: name,
          round,
          error: detail,
        })
        console.log(
          `[collect] round ${round} ${name} -> 失败 code=${detail.code} msg=${detail.msg}`,
        )
      }
    }

    if (round < options.rounds) await sleep(options.interval * 1000)
  }

  console.log(`[collect] 完成：成功 ${ok} 条，失败 ${failed} 条 → ${outFile}`)
}

main().catch((error) => {
  console.error('[collect] 脚本异常：', (error && error.stack) || error)
  process.exitCode = 1
})
