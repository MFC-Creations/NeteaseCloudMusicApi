#!/usr/bin/env node
/**
 * 多人一起听 —— 采集结果回放脚本（开发工具）。
 *
 * 用途
 *   把 `collect.mjs` 采到的 JSONL 按时间顺序回放进房间模型
 *   （`public/listen_together_multi/js/room-model.mjs`），验证
 *   「接口响应到底能不能 apply 进房间对象」。
 *
 * 说明
 *   - apply 全是纯函数，回放不会碰网络，也不会改仓库里的任何文件。
 *   - 每条记录打印一行：时间 | 步骤 | 变更字段 | 跳过原因。
 *   - 模型 apply 抛错时跳过该条继续跑，最后在总结里报告失败条数。
 *   - `--json` 时把最终的 `selectView(room)` 与 `describe(room)` 以 JSON
 *     打到 stdout（方便脚本消费），其余日志一律走 stderr。
 *
 * 用法
 *   node scripts/listen_together/replay.mjs data/room.jsonl
 *   node scripts/listen_together/replay.mjs /tmp/room.jsonl --json
 */
import fs from 'node:fs'
import path from 'node:path'

const USAGE = `用法：
  node scripts/listen_together/replay.mjs <file.jsonl> [--json]

选项：
  --json    把最终的 selectView(room) 与 describe(room) 以 JSON 打到 stdout
  --help    打印这段说明`

/** 日志一律走 stderr，stdout 只留给 --json 的结果。 */
const log = (...args) => console.error(...args)

const num = (value) => {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

const str = (value) => {
  if (value === undefined || value === null) return ''
  return String(value)
}

/** 记录时间：优先 ISO 字符串，其次数字毫秒。 */
const timeOf = (record) => {
  const ts = record && record.ts
  if (typeof ts === 'number') return ts
  const parsed = Date.parse(str(ts))
  return Number.isNaN(parsed) ? 0 : parsed
}

const formatTime = (record) => {
  const ts = record && record.ts
  if (ts === undefined || ts === null || ts === '') return '-'
  const parsed = Date.parse(str(ts))
  return Number.isNaN(parsed) ? str(ts) : new Date(parsed).toISOString()
}

/** 读 JSONL，跳过空行；坏行不中断，单独计数。 */
const readRecords = (file) => {
  const text = fs.readFileSync(file, 'utf8')
  const records = []
  let broken = 0
  const lines = text.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim()
    if (!line) continue
    try {
      const record = JSON.parse(line)
      if (record && typeof record === 'object') {
        records.push(record)
      } else {
        broken++
      }
    } catch (error) {
      broken++
      log(`[replay] 第 ${i + 1} 行不是合法 JSON，已跳过：${error.message}`)
    }
  }
  return { records, broken }
}

/**
 * 把一条记录 apply 进房间。
 *
 * @returns {{ changed: string[], skipped: string[], failed: boolean }}
 */
const applyRecord = (model, room, record) => {
  const changed = []
  const skipped = []
  const ctx = { now: timeOf(record), source: str(record.step) || 'replay' }
  const kind = str(record.kind)
  // IM 采集脚本写的是 kind='frame' / 'action'，没有 step
  const step =
    str(record.step) || (kind === 'frame' || kind === 'action' ? kind : '')
  // collect 脚本把上游响应放在 resp，IM 采集脚本把帧放在 msg
  const body =
    record.resp !== undefined
      ? record.resp
      : record.msg !== undefined
        ? record.msg
        : record.body

  if (kind === 'error') {
    const error = record.error || {}
    skipped.push(`上游错误 code=${error.code} msg=${error.msg}`)
    return { changed, skipped, failed: false }
  }

  if (kind === 'meta') {
    // IM 采集的元信息里有房间身份，先把模型的身份铺上
    if (record.roomId) room.roomId = str(record.roomId)
    if (record.chatRoomId) room.chatRoomId = str(record.chatRoomId)
    if (record.roomBizType) room.roomBizType = Number(record.roomBizType)
    if (record.roomType) room.roomType = str(record.roomType)
    skipped.push('采集元信息，不参与回放')
    return { changed, skipped, failed: false }
  }

  switch (step) {
    case 'status': {
      const result = model.applyStatusSnapshot(room, body, ctx)
      changed.push(...result.changed)
      skipped.push(...result.skipped)
      break
    }
    case 'heartbeat': {
      const result = model.applyHeartbeat(room, body, ctx)
      changed.push(...result.changed)
      skipped.push(...result.skipped)
      break
    }
    case 'queue': {
      const result = model.applyQueue(room, body, ctx)
      changed.push(...result.changed)
      skipped.push(...result.skipped)
      break
    }
    case 'members': {
      const result = model.applyMembers(room, body, ctx)
      changed.push(...result.changed)
      skipped.push(...result.skipped)
      break
    }
    case 'chat': {
      const result = model.applyChatHistory(room, body, ctx)
      changed.push(...result.changed)
      skipped.push(...result.skipped)
      break
    }
    case 'matchPoll': {
      const data = (body && body.data) || {}
      const events = Array.isArray(data.events) ? data.events : []
      if (!events.length) {
        skipped.push('无匹配事件')
        break
      }
      for (const event of events) {
        const result = model.applyMatchEvent(room, event, ctx)
        changed.push(...result.changed.map((item) => `${item}(${event.type})`))
        skipped.push(...result.skipped)
      }
      break
    }
    case 'songDetail': {
      // /song/detail 的响应是 { code, data: { songs: [...] } }
      const data = (body && body.data) || body || {}
      const songs = data.songs || []
      if (!songs.length) {
        skipped.push('没有歌曲信息')
        break
      }
      const result = model.applySongMeta(room, songs[0], ctx)
      changed.push(...result.changed)
      skipped.push(...result.skipped)
      break
    }
    case 'frame': {
      // IM 采集脚本写出来的原始帧
      const result = model.applyImMessage(room, body, ctx)
      changed.push(...result.changed)
      skipped.push(...result.skipped)
      break
    }
    case 'action': {
      skipped.push(`动作记录（${str(body && body.action)}）`)
      break
    }
    case 'im': {
      const result = model.applyImMessage(room, body, ctx)
      changed.push(...result.changed)
      skipped.push(...result.skipped)
      break
    }
    case 'played': {
      const result = model.applyPlayedSongs(room, body, ctx)
      changed.push(...result.changed)
      skipped.push(...result.skipped)
      break
    }
    case 'roomCreate': {
      // 建房响应里就带房间快照，直接当 status 用
      const result = model.applyStatusSnapshot(room, body, ctx)
      changed.push(...result.changed)
      skipped.push(...result.skipped)
      break
    }
    case 'roomExit': {
      room.closed = true
      changed.push('closed')
      break
    }
    default: {
      skipped.push(`未知步骤 ${step || kind || '(空)'}`)
      break
    }
  }

  return { changed, skipped, failed: false }
}

const join = (items) => (items && items.length ? items.join(', ') : '-')

async function main() {
  const argv = process.argv.slice(2)
  const file = argv.find((arg) => !arg.startsWith('--'))
  const asJson = argv.includes('--json')

  if (argv.includes('--help') || argv.includes('-h')) {
    log(USAGE)
    return
  }

  if (!file) {
    log('[replay] 缺少输入文件。')
    log('')
    log(USAGE)
    process.exitCode = 1
    return
  }

  const target = path.resolve(process.cwd(), file)
  if (!fs.existsSync(target)) {
    log(`[replay] 文件不存在：${target}`)
    process.exitCode = 1
    return
  }

  const model =
    await import('../../public/listen_together_multi/js/room-model.mjs')
  const room = model.createRoom()

  const { records, broken } = readRecords(target)
  records.sort((a, b) => timeOf(a) - timeOf(b))

  log(
    `[replay] 读取 ${records.length} 条记录（坏行 ${broken} 条），按 ts 升序回放`,
  )

  let applied = 0
  let failed = 0
  let skippedRecords = 0

  for (const record of records) {
    let result
    try {
      result = applyRecord(model, room, record)
    } catch (error) {
      failed++
      const message = (error && error.message) || String(error)
      log(
        `${formatTime(record)} | ${str(record.step) || '-'} | - | apply 失败：${message}`,
      )
      continue
    }

    if (result.failed) failed++
    else if (result.changed.length) applied++
    else skippedRecords++

    log(
      `${formatTime(record)} | ${str(record.step) || '-'} | ${join(
        result.changed,
      )} | ${join(result.skipped)}`,
    )
  }

  const describe = model.describe(room)
  const play = room.playback
  const song = play.song || {}
  const meta = play.songMeta || {}

  log('')
  log('=== 回放总结 ===')
  log(
    `房间身份: roomId=${room.roomId || '-'} chatRoomId=${
      room.chatRoomId || '-'
    } roomType=${room.roomType || '-'} roomBizType=${room.roomBizType}`,
  )
  log(
    `播放: songId=${song.songId || '-'} title=${meta.title || '-'} playedTime=${
      play.playedTime
    }/${play.songDuration} version=${play.version} zan=${play.zanCnt}`,
  )
  log(
    `队列: ${room.queue.items.length} 条（complete=${room.queue.complete}）｜成员: ${
      room.members.list.length
    } 条（online=${room.members.onlineCount}，complete=${room.members.complete}）｜聊天: ${
      room.chat.messages.length
    } 条`,
  )
  log(
    `记录: 共 ${records.length} 条，apply 成功 ${applied} 条，无变更 ${skippedRecords} 条，失败 ${failed} 条（另有坏行 ${broken} 条）`,
  )
  log(
    `describe.missing: ${describe.missing.length ? describe.missing.join(', ') : '无'}`,
  )
  log(
    `describe.partial: members=${describe.partial.members} queue=${
      describe.partial.queue
    }`,
  )
  const conflictItems = describe.conflicts.map(
    (item) => `${item.field}(${item.detail})`,
  )
  const conflictText = describe.conflicts.length
    ? conflictItems.join('; ')
    : '无'
  log(`describe.conflicts: ${conflictText}`)

  if (asJson) {
    console.log(
      JSON.stringify(
        {
          selectView: model.selectView(room),
          describe,
        },
        null,
        2,
      ),
    )
  }
}

main().catch((error) => {
  log('[replay] 脚本异常：', (error && error.stack) || error)
  process.exitCode = 1
})
