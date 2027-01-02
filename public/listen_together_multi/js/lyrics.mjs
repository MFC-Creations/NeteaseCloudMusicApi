/**
 * 歌词解析与按时间定位（纯函数，便于单测）。
 *
 * **重要实测坑（2027-01-02）**：`/lyric/new`（上游 `/api/song/lyric/v1`）的
 * `lrc.lyric` 并不总是标准 LRC 文本 `[mm:ss.xxx]`！很多歌曲返回的是**换行分隔的
 * 逐行 JSON 对象（YRC 逐字歌词）**，例如：
 *
 *   {"t":0,"c":[{"tx":"作词: "},{"tx":"周杰伦","or":"..."}]}
 *   {"t":1000,"c":[{"tx":"作曲: "},{"tx":"周杰伦"}]}
 *
 * 如果直接拿 LRC 正则去 parse，整首歌词只会产出 0～1 行垃圾文本。
 * 这里两种格式都支持（也可通过 `parseLrc` 解析 `/lyric` 的标准 LRC）。
 */

const LRC_TAG_RE = /\[(-?\d{1,3}):(\d{1,2})(?:[.:](\d{1,4}))?\]/g

/** 把一行歌词拆成 { time, text } 列表；不是已知格式返回空数组。 */
function parseLineEntries(line) {
  const trimmed = line.trim()
  if (!trimmed) return []

  // 形式 1：逐行 JSON { "t": ms, "c": [{ "tx": "..." }] }
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const obj = JSON.parse(trimmed)
      const t = Number(obj.t)
      if (Number.isFinite(t) && Array.isArray(obj.c)) {
        const content = obj.c
          .map((part) => (part && typeof part === 'object' ? part.tx || '' : String(part || '')))
          .join('')
          .trim()
        return [{ time: Math.round(t), content }]
      }
    } catch {
      return []
    }
  }

  // 形式 2：标准 LRC（支持一行多个时间标签）
  const matches = [...trimmed.matchAll(LRC_TAG_RE)]
  if (!matches.length) return []
  const content = trimmed.replace(/\[[^\]]*\]/g, '').trim()
  return matches.map((m) => {
    const min = Number(m[1])
    const sec = Number(m[2])
    const frac = m[3] ? Number(m[3]) / 10 ** m[3].length : 0
    return { time: Math.round((min * 60 + sec + frac) * 1000), content }
  })
}

function parseToMap(raw) {
  const map = new Map()
  if (!raw || typeof raw !== 'string') return map
  const trimmed = raw.trim()
  // 兼容少数情况下整段是 JSON 数组 [{ t, c }, ...]
  if (trimmed.startsWith('[') && trimmed.includes('"c"') && trimmed.includes('"t"')) {
    try {
      const arr = JSON.parse(trimmed)
      if (Array.isArray(arr)) {
        for (const obj of arr) {
          for (const e of parseLineEntries(JSON.stringify(obj))) {
            if (!map.has(e.time) || e.content) map.set(e.time, e.content)
          }
        }
        return map
      }
    } catch {
      // 落回逐行解析
    }
  }
  for (const line of raw.split(/\r?\n/)) {
    for (const entry of parseLineEntries(line)) {
      // 同一时间戳保留非空文本（重复标签行以非空为准）
      if (!map.has(entry.time) || (entry.content && !map.get(entry.time))) {
        map.set(entry.time, entry.content)
      }
    }
  }
  return map
}

export function parseLrc(text, translationText = '') {
  const main = parseToMap(text)
  const trans = parseToMap(translationText)
  return [...main.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([time, content]) => {
      let translation = trans.get(time) || ''
      if (!translation) {
        // YRC 主时间与翻译时间偶发差几毫秒：找 ±60ms 内最近的翻译
        for (const [tTime, tText] of trans.entries()) {
          if (Math.abs(tTime - time) <= 60 && tText) {
            translation = tText
            break
          }
        }
      }
      return { time, content, translation }
    })
}

export function activeLine(lines, timeMs) {
  if (!Array.isArray(lines) || !lines.length) return -1
  let lo = 0
  let hi = lines.length - 1
  let found = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (lines[mid].time <= timeMs) {
      found = mid
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  return found
}
