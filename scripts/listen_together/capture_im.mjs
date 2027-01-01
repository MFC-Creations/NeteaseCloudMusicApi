#!/usr/bin/env node
/**
 * 多人一起听 —— 云信 IM 帧采集脚本（开发工具）。
 *
 * 房间内的实时消息（播放状态 30000、成员变化 30005、聊天 0……）只走云信 NIM
 * 聊天室，HTTP 接口拿不到。这个脚本会：
 *
 *   1. 准备 SDK（首次会从 npm registry 下载 @yxim/nim-web-sdk 的 Node 版到
 *      `.cache/nim-sdk/`，之后直接复用；`.cache/` 已在 .gitignore 里）；
 *   2. 用仓库的 `main.js` 建一个房间（默认私房）、取 `chatroom/token` 凭据；
 *   3. 在 Node 里连上聊天室，把收到的每一帧原样写成 JSONL；
 *   4. 按要求发聊天消息 / 操作歌曲，触发对应广播；
 *   5. 收尾退房。
 *
 * 注意事项
 *   - 只读研究用：会真的建房、发消息、点赞；用完会自动退房。
 *   - Cookie 只从 `--cookie` 或环境变量 `NETEASE_COOKIE` 读，**不会**写进输出。
 *   - IM 的 token 是账号级凭据，**不会**写进输出文件（只记录「有没有拿到」）。
 *
 * 用法
 *   NETEASE_COOKIE="<整串 Cookie>" node scripts/listen_together/capture_im.mjs \
 *     --out data/im-frames.jsonl --roomType 1 --text "测试消息" --operate 3
 */
import fs from 'node:fs'
import path from 'node:path'
import https from 'node:https'
import zlib from 'node:zlib'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)

const USAGE = `用法：
  node scripts/listen_together/capture_im.mjs [选项]

选项：
  --cookie <s>     整串 Cookie（推荐用环境变量 NETEASE_COOKIE）
  --out <file>     帧输出 JSONL，默认 data/im-frames.jsonl
  --roomType <n>   房间类型：1=私房（默认），2=公房
  --songId <id>    初始歌曲 id，默认 3468568235
  --joinRoom <id>  加入既有房间（不建房，直接 match/ack 进去；inviterUid 服务端不校验）
  --inviterUid <s> 加入房间时用的 inviterUid，默认 0
  --text <s>       连上之后发一条聊天消息
  --operate <n>    发消息后再做一次歌曲操作（1=加歌 2=顶歌 3=点赞 4=切歌 5=红心）
  --wait <sec>     收尾前再等多少秒等广播（默认 60）
  --keep           不退房（默认收尾会退房；加入别人的公房时建议 --keep）
  --help           打印这段说明

输出每行形如 { ts, kind: 'frame'|'action'|'meta', ... }。`

/** 聊天室 appKey（与 mini 推送的 appKey 不同，别混）。 */
const CHATROOM_APP_KEY = '3a6a3e48f6854dfa4e4464f3bdaec3b4'

const CACHE_DIR = path.resolve(process.cwd(), '.cache/nim-sdk')
const SDK_FILE = path.join(
  CACHE_DIR,
  'package/dist/SDK/NIM_Web_Chatroom_nodejs.js',
)

const parseArgs = (argv) => {
  const options = {
    cookie: '',
    out: 'data/im-frames.jsonl',
    roomType: 1,
    songId: '3468568235',
    joinRoom: '',
    inviterUid: '0',
    text: '',
    operate: 0,
    wait: 60,
    keep: false,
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
      case '--roomType':
        options.roomType = Number(next()) || 1
        break
      case '--songId':
        options.songId = String(next() || options.songId)
        break
      case '--joinRoom':
        options.joinRoom = String(next() || '')
        break
      case '--inviterUid':
        options.inviterUid = String(next() || '0')
        break
      case '--text':
        options.text = next() || ''
        break
      case '--operate':
        options.operate = Number(next()) || 0
        break
      case '--wait':
        options.wait = Number(next()) || 0
        break
      case '--keep':
        options.keep = true
        break
      case '--help':
      case '-h':
        options.help = true
        break
      default:
        if (arg.startsWith('--')) {
          console.error(`[capture] 未知参数：${arg}`)
          options.help = true
        }
    }
  }
  return options
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const getJson = (url) =>
  new Promise((resolve, reject) => {
    https
      .get(url, { headers: { accept: 'application/json' } }, (res) => {
        let body = ''
        res.on('data', (chunk) => (body += chunk))
        res.on('end', () => {
          try {
            resolve(JSON.parse(body))
          } catch (error) {
            reject(error)
          }
        })
      })
      .on('error', reject)
  })

const download = (url, target) =>
  new Promise((resolve, reject) => {
    https
      .get(url, (res) => {
        if (
          res.statusCode >= 300 &&
          res.statusCode < 400 &&
          res.headers.location
        ) {
          res.resume()
          download(res.headers.location, target).then(resolve, reject)
          return
        }
        const chunks = []
        res.on('data', (chunk) => chunks.push(chunk))
        res.on('end', () => {
          fs.writeFileSync(target, Buffer.concat(chunks))
          resolve()
        })
      })
      .on('error', reject)
  })

/** 首次运行时把 SDK 拉到 `.cache/nim-sdk/`。 */
async function ensureSdk() {
  if (fs.existsSync(SDK_FILE)) return SDK_FILE
  console.log('[capture] 下载云信 SDK 到 .cache/nim-sdk/ …')
  fs.mkdirSync(CACHE_DIR, { recursive: true })
  const meta = await getJson('https://registry.npmjs.org/@yxim/nim-web-sdk')
  const version = meta['dist-tags'].latest
  const tarball = meta.versions[version].dist.tarball
  const tgz = path.join(CACHE_DIR, 'nim-web-sdk.tgz')
  await download(tarball, tgz)
  execFileSync('tar', ['xzf', tgz, '-C', CACHE_DIR], { stdio: 'ignore' })
  if (!fs.existsSync(SDK_FILE)) {
    throw new Error('SDK 解压后没找到 ' + SDK_FILE)
  }
  console.log(`[capture] SDK 就绪（${version}）`)
  return SDK_FILE
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  if (options.help) {
    console.log(USAGE)
    return
  }
  const cookie = options.cookie || process.env.NETEASE_COOKIE || ''
  if (!cookie) {
    console.error(
      '[capture] 没有 Cookie：用 --cookie 或环境变量 NETEASE_COOKIE',
    )
    console.error(USAGE)
    process.exitCode = 1
    return
  }

  const outFile = path.resolve(process.cwd(), options.out)
  fs.mkdirSync(path.dirname(outFile), { recursive: true })
  const write = (record) => {
    fs.appendFileSync(outFile, `${JSON.stringify(record)}\n`)
  }

  const sdkFile = await ensureSdk()
  // SDK 里会写 global.navigator，Node 26 上是只读 getter，得先放开
  Object.defineProperty(globalThis, 'navigator', {
    value: globalThis.navigator,
    writable: true,
    configurable: true,
  })
  const Chatroom = require(sdkFile)

  await require('../../generateConfig.js')()
  const api = require('../../main.js')

  // 上一次可能还在房间里，先退干净，不然建房会返回 MULTI_ACK_ALREADY_IN_ROOM
  const before = await api.listentogether_multi_match_status_get({ cookie })
  const beforeInfo =
    (before.body &&
      before.body.data &&
      before.body.data.multiLtRoomSnapshot &&
      before.body.data.multiLtRoomSnapshot.multiRoomInfoDTO) ||
    {}
  if (beforeInfo.roomId) {
    console.log('[capture] 先退出上一个房间：', beforeInfo.roomId)
    await api.listentogether_multi_match_exit({
      cookie,
      roomId: beforeInfo.roomId,
    })
    await sleep(1500)
  }

  let createBody = {}
  let info = {}
  if (options.joinRoom) {
    // 加入既有房间：服务端不校验 inviterUid，随便填
    const ack = await api.listentogether_multi_match_ack({
      cookie,
      roomId: options.joinRoom,
      inviterUid: options.inviterUid,
      agree: true,
    })
    createBody = ack.body || {}
    info =
      (createBody.data &&
        createBody.data.multiLtRoomSnapshot &&
        createBody.data.multiLtRoomSnapshot.multiRoomInfoDTO) ||
      {}
    console.log(
      `[capture] 加入房间 ${options.joinRoom} → code=${createBody.code}`,
    )
  } else {
    const created = await api.listentogether_multi_room_create({
      cookie,
      type: String(options.roomType),
      songId: options.songId,
    })
    createBody = created.body || {}
    info =
      (createBody.data &&
        createBody.data.multiLtRoomSnapshot &&
        createBody.data.multiLtRoomSnapshot.multiRoomInfoDTO) ||
      {}
  }
  if (!info.chatRoomId) {
    console.error(
      '[capture] 建房/进房失败：',
      JSON.stringify(createBody).slice(0, 300),
    )
    process.exitCode = 1
    return
  }
  const roomId = info.roomId
  console.log(
    `[capture] 房间 ${roomId} | chatRoomId ${info.chatRoomId} | bizType ${info.roomBizType}`,
  )

  const cred = await api.listentogether_multi_chatroom_token({
    cookie,
    roomId: info.chatRoomId,
  })
  const credData = (cred.body && cred.body.data) || {}
  if (!credData.accId || !credData.token) {
    console.error(
      '[capture] 拿不到 IM 凭据：',
      JSON.stringify(cred.body).slice(0, 200),
    )
    process.exitCode = 1
    return
  }
  write({
    ts: Date.now(),
    kind: 'meta',
    roomId,
    chatRoomId: info.chatRoomId,
    roomBizType: info.roomBizType,
    roomType: info.roomType,
    accIdPresent: true,
    tokenPresent: true,
  })

  const frames = []
  let connected = false
  let instance = null
  const connectedPromise = new Promise((resolve) => {
    const onReady = () => {
      connected = true
      resolve()
    }
    instance = Chatroom.getInstance({
      appKey: CHATROOM_APP_KEY,
      account: credData.accId,
      token: credData.token,
      chatroomId: String(info.chatRoomId),
      chatroomNick: 'capture',
      chatroomAvatar: '',
      autoconnect: false,
      chatroomAddresses: [
        'chatwl01.yunxinfw.com:443',
        'chatwl02.yunxinfw.com:443',
      ],
      secure: true,
      binaryWebsocket: false,
      onmsgs: (msgs) => {
        for (const msg of msgs || []) {
          frames.push(msg)
          write({ ts: Date.now(), kind: 'frame', msg })
          const custom = (() => {
            try {
              return JSON.parse(msg.custom || '{}')
            } catch {
              return {}
            }
          })()
          const ext = custom.serverExt || {}
          console.log(
            `[帧] type=${ext.type === undefined ? msg.type : ext.type} text=${String(msg.text || '').slice(0, 40)}`,
          )
        }
      },
      onconnect: () => {
        console.log('[capture] IM 已连接')
        onReady()
      },
      onerror: (error) =>
        console.log('[capture] IM error', JSON.stringify(error).slice(0, 200)),
      ondisconnect: (error) =>
        console.log(
          '[capture] IM disconnect',
          JSON.stringify(error).slice(0, 200),
        ),
    })
  })

  await instance.connect()
  await Promise.race([connectedPromise, sleep(20000)])
  if (!connected) {
    console.error('[capture] IM 没连上')
    process.exitCode = 1
    return
  }

  if (options.text) {
    const sent = await api.listentogether_multi_chat_send({
      cookie,
      roomId,
      chatRoomId: info.chatRoomId,
      text: options.text,
    })
    write({
      ts: Date.now(),
      kind: 'action',
      action: 'chatSend',
      code: sent.body && sent.body.code,
      resp: sent.body,
    })
    console.log('[capture] 聊天消息已发：code=', sent.body && sent.body.code)
    await sleep(5000)
  }

  if (options.operate) {
    const op = await api.listentogether_multi_match_song_operate({
      cookie,
      roomId,
      songId: options.songId,
      operate: String(options.operate),
    })
    write({
      ts: Date.now(),
      kind: 'action',
      action: 'songOperate',
      operate: options.operate,
      code: op.body && op.body.code,
      resp: op.body,
    })
    console.log(
      '[capture] 歌曲操作已发：operate=',
      options.operate,
      'code=',
      op.body && op.body.code,
    )
  }

  console.log(`[capture] 再等 ${options.wait}s 收广播 …`)
  await sleep(options.wait * 1000)

  // 帧类型统计
  const byType = {}
  for (const msg of frames) {
    let ext = {}
    try {
      ext = JSON.parse(msg.custom || '{}').serverExt || {}
    } catch {
      /* 忽略 */
    }
    const type = ext.type === undefined ? `chat(${msg.type})` : ext.type
    byType[type] = (byType[type] || 0) + 1
  }
  console.log('[capture] 帧统计：', JSON.stringify(byType))
  console.log('[capture] 共', frames.length, '帧 →', outFile)

  if (!options.keep) {
    await api.listentogether_multi_match_exit({ cookie, roomId })
    console.log('[capture] 已退房')
  }
  process.exit(0)
}

main().catch((error) => {
  console.error('[capture] 脚本异常：', (error && error.stack) || error)
  process.exitCode = 1
})
