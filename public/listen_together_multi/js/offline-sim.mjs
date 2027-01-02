/**
 * 离线「活房间」模拟器：让 demo 在**不登录、不联网**的情况下也能完整体验。
 *
 * 关键点：模拟器实现与 `api.mjs` 相同的 `request(route, params)` 契约，
 * 返回和真实上游完全一致的响应形状 + IM 帧，因此前端走的是同一套
 * room-model / store / player / sync 代码路径，不是另一份假 UI。
 *
 * 它还支持「注入偏差」，用来现场演示硬 seek 对齐算法。
 */

export const LISTEN_STICKERS = Object.freeze([
  { emojiId: '3009', emojiGroupId: '3001', emojiName: '求UP', emojiImgUrl: 'https://p1.music.126.net/Rr8cgtWOBggaR70rrmIzHA==/109951167690335323.gif', width: 300, height: 300, format: 'gif' },
  { emojiId: '3006', emojiGroupId: '3001', emojiName: '击掌', emojiImgUrl: 'https://p1.music.126.net/lxA285-v8jSvcJxD1YDjsg==/109951166368227986.gif', width: 300, height: 300, format: 'gif' },
  { emojiId: '3010', emojiGroupId: '3001', emojiName: '摇摆', emojiImgUrl: 'https://p1.music.126.net/a8nAAW02-K7TC5nWwyYPgg==/109951166368203819.gif', width: 300, height: 300, format: 'gif' },
  { emojiId: '2731016', emojiGroupId: '3001', emojiName: '想切歌', emojiImgUrl: 'https://p1.music.126.net/yASanNjqIbz3-JMUW9zAag==/109951167690335088.gif', width: 300, height: 300, format: 'gif' },
  { emojiId: '3002', emojiGroupId: '3001', emojiName: 'hi', emojiImgUrl: 'https://p1.music.126.net/Tz0brSYCab9atwwkOQgcPg==/109951166368242023.gif', width: 300, height: 300, format: 'gif' },
  { emojiId: '3003', emojiGroupId: '3001', emojiName: '棒', emojiImgUrl: 'https://p1.music.126.net/wwYG_FKFjXOuR9gdXtEnnQ==/109951166368242005.gif', width: 300, height: 300, format: 'gif' },
  { emojiId: '3005', emojiGroupId: '3001', emojiName: '蹦迪', emojiImgUrl: 'https://p1.music.126.net/CkOFk0uhAAjd5lsLPf5lJQ==/109951166368234783.gif', width: 300, height: 300, format: 'gif' },
  { emojiId: '3007', emojiGroupId: '3001', emojiName: '陶醉', emojiImgUrl: 'https://p1.music.126.net/zxS5ekJuRrWPiGuv-1-7QA==/109951166368233763.gif', width: 300, height: 300, format: 'gif' },
  { emojiId: '3001', emojiGroupId: '3001', emojiName: 'bye', emojiImgUrl: 'https://p1.music.126.net/uNb_18IqV2XYfC8Lcji21Q==/109951166371461723.gif', width: 300, height: 300, format: 'gif' },
  { emojiId: '3004', emojiGroupId: '3001', emojiName: '抱抱', emojiImgUrl: 'https://p1.music.126.net/zFNse1bJtWlyBeQ4yQWFlQ==/109951166368226495.gif', width: 300, height: 300, format: 'gif' },
  { emojiId: '3008', emojiGroupId: '3001', emojiName: '哇哦', emojiImgUrl: 'https://p1.music.126.net/ck02pd_xipp_SgHnnLCDyw==/109951166368236137.gif', width: 300, height: 300, format: 'gif' },
  { emojiId: '6004', emojiGroupId: '3001', emojiName: '害羞', emojiImgUrl: 'https://p1.music.126.net/0HYKllm6UcQASj4GUikPJg==/109951166371262409.gif', width: 300, height: 300, format: 'gif' },
])


const svgUri = (svg) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`

/** 离线演示：自定义表情分组（供浏览器离线验证表情面板的分组 tab）。 */
const DEMO_SOCIAL_EMOJI_GROUPS = [
  { id: '9001', name: '离线自定义', edit: true, icon: '/social/duoduo/emoji.png' },
  { id: '9002', name: '离线收藏', edit: false, icon: '/social/duoduo/dxemoji.png' },
]

const socialSticker = (index, emojiName) => {
  const sticker = LISTEN_STICKERS[index] || LISTEN_STICKERS[0]
  return {
    emojiName,
    emojiImgUrl: sticker.emojiImgUrl,
    width: sticker.width,
    height: sticker.height,
    format: sticker.format,
  }
}

/** 分组内的贴纸：名称避开静态文字表情，可被 `[表情名]` 行内映射识别。 */
const DEMO_SOCIAL_EMOJI_DETAIL = {
  '9001': [
    socialSticker(0, '离线欢呼'),
    socialSticker(1, '离线比心'),
    socialSticker(2, '离线打call'),
    socialSticker(3, '离线摸鱼'),
  ],
  '9002': [
    socialSticker(4, '离线晚安'),
    socialSticker(5, '离线吃瓜'),
    socialSticker(6, '离线加油'),
  ],
}

function makeCover(title, hue, subtitle = '云村一起听') {
  const safe = title.replace(/[<>&]/g, '')
  return svgUri(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="hsl(${hue} 68% 58%)"/>
        <stop offset="55%" stop-color="hsl(${(hue + 45) % 360} 62% 42%)"/>
        <stop offset="100%" stop-color="hsl(${(hue + 110) % 360} 58% 22%)"/>
      </linearGradient>
      <radialGradient id="v"><stop offset="0%" stop-color="#fff" stop-opacity=".25"/><stop offset="70%" stop-color="#000" stop-opacity=".05"/><stop offset="100%" stop-color="#000" stop-opacity=".45"/></radialGradient>
    </defs>
    <rect width="600" height="600" fill="url(#g)"/>
    <circle cx="300" cy="300" r="230" fill="none" stroke="rgba(255,255,255,.14)" stroke-width="2"/>
    <circle cx="300" cy="300" r="180" fill="none" stroke="rgba(255,255,255,.10)" stroke-width="2"/>
    <circle cx="300" cy="300" r="120" fill="rgba(0,0,0,.22)"/>
    <circle cx="300" cy="300" r="100" fill="url(#v)"/>
    <circle cx="300" cy="300" r="34" fill="hsl(${hue} 70% 72%)"/>
    <circle cx="300" cy="300" r="7" fill="#181820"/>
    <text x="300" y="88" text-anchor="middle" font-size="28" font-family="sans-serif" fill="rgba(255,255,255,.9)" font-weight="600">${safe}</text>
    <text x="300" y="548" text-anchor="middle" font-size="19" font-family="sans-serif" fill="rgba(255,255,255,.72)">${subtitle}</text>
  </svg>`)
}

function makeAvatar(name, hue) {
  return svgUri(`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
    <defs><linearGradient id="a" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="hsl(${hue} 72% 62%)"/><stop offset="100%" stop-color="hsl(${(hue + 50) % 360} 65% 38%)"/></linearGradient></defs>
    <rect width="96" height="96" rx="48" fill="url(#a)"/>
    <circle cx="48" cy="38" r="16" fill="rgba(255,255,255,.88)"/>
    <path d="M16 88c4-20 16-30 32-30s28 10 32 30" fill="rgba(255,255,255,.88)"/>
  </svg>`)
}

const CATALOG = [
  {
    id: '3353550685', bizId: '1440213583', title: '夜航星', artists: ['不才'],
    album: '深夜电台', duration: 268000, hue: 205,
    lyric: '[00:00.00]夜航星 · 不才\n[00:12.40]把城市的灯 一盏一盏收进窗\n[00:24.80]耳机里有人在唱 同一段旧时光\n[00:38.20]隔着屏幕的风 也带着一点滚烫\n[00:52.60]我们各自孤单 却在同一首歌里相遇\n[01:10.00]一起听吧 今晚不必赶路\n[01:26.50]让旋律替我们 把沉默慢慢填满\n[01:45.00]当副歌落下 世界就慢了一拍\n[02:05.00]把城市的灯 一盏一盏收进窗\n[02:28.00]原来有人陪着 夜也可以很亮',
  },
  {
    id: '2164478974', bizId: '1440242221', title: 'Spectrum', artists: ['陈粒'],
    album: '小梦大半', duration: 231000, hue: 285,
    lyric: '[00:00.00]Spectrum · 陈粒\n[00:10.00]颜色在空气里散开\n[00:22.00]我们沿着光的边界走来\n[00:36.00]别急着把故事说完\n[00:50.00]留一点余白给下一段旋律\n[01:08.00]一起听 一起等 一起把黑夜变亮',
  },
  {
    id: '1816920826', bizId: '1439449127', title: '晚风告白', artists: ['告五人'],
    album: '带你飞', duration: 245000, hue: 330,
    lyric: '[00:00.00]晚风告白 · 告五人\n[00:15.00]晚风把话吹得很轻\n[00:30.00]怕吵醒你耳机里的安静\n[00:48.00]那就把这首歌 当作悄悄话',
  },
  {
    id: '2121024533', bizId: '1439412294', title: '霓虹时分', artists: ['落日飞车'],
    album: 'Cassa Nova', duration: 302000, hue: 18,
    lyric: '[00:00.00]霓虹时分 · 落日飞车\n[00:18.00]街角的灯牌闪了一下\n[00:34.00]整座城市开始轻轻摇晃\n[00:56.00]在同频的节拍里 我们慢慢靠近',
  },
  {
    id: '2669910025', bizId: '1439338370', title: 'Moon River (Live)', artists: ['房东的猫'],
    vip: true, // 演示：VIP/版权受限，加歌面板会显示「受限」徽标（canRcmd=false）
    album: ' Live Session', duration: 284000, hue: 165,
    lyric: "[00:00.00]Moon River · 房东的猫\n[00:20.00]Two men, I saw them making their way\n[00:42.00]And I'm going somewhere, I'm going somewhere\n[01:05.00]陪你听到月亮沉下去",
  },
  {
    id: '1408526234', bizId: '1412009123', title: '海边的房间', artists: ['橘子海'],
    album: '浪潮上岸', duration: 254000, hue: 195,
    lyric: '[00:00.00]海边的房间 · 橘子海\n[00:14.00]把窗打开 让浪声进来\n[00:32.00]吉他拨动 傍晚就慢了下来\n[00:50.00]你说这首歌 很像此刻的我们',
  },
  {
    id: '1889831420', bizId: '1429910345', title: '凌晨三点半', artists: ['陈鸿宇'],
    album: '三旬', duration: 219000, hue: 245,
    lyric: '[00:00.00]凌晨三点半 · 陈鸿宇\n[00:12.00]路灯还亮着 故事还没讲完\n[00:30.00]有人点了一首歌 房间就热闹起来\n[00:48.00]原来陪伴 不需要太多语言',
  },
  {
    id: '2791432651', bizId: '1452311890', title: '银河漫游指南', artists: ['棱镜'],
    album: '一次遥远', duration: 276000, hue: 265,
    lyric: '[00:00.00]银河漫游指南 · 棱镜\n[00:16.00]系好安全带 我们出发\n[00:34.00]沿着副歌 飞过安静的星云\n[00:54.00]下一站 是你推荐的歌',
  },
]

const MEMBERS = [
  { uid: '10000001', nickname: '星轨电台', avatar: makeAvatar('星', 12), rcmdSongCount: 7, likeCount: 42 },
  { uid: '10000002', nickname: '听众A', avatar: makeAvatar('A', 210), rcmdSongCount: 4, likeCount: 31 },
  { uid: '10000003', nickname: '听众B', avatar: makeAvatar('B', 340), rcmdSongCount: 3, likeCount: 18 },
  { uid: '10000004', nickname: '听众C', avatar: makeAvatar('C', 160), rcmdSongCount: 5, likeCount: 25 },
  { uid: '10000005', nickname: '听众D', avatar: makeAvatar('D', 280), rcmdSongCount: 2, likeCount: 9 },
  { uid: '10000006', nickname: '听众E', avatar: makeAvatar('E', 45), rcmdSongCount: 6, likeCount: 37 },
  { uid: '10000007', nickname: '听众F', avatar: makeAvatar('F', 190), rcmdSongCount: 8, likeCount: 53 },
  { uid: '10000008', nickname: '听众G', avatar: makeAvatar('G', 120), rcmdSongCount: 3, likeCount: 14 },
  { uid: '10000009', nickname: '深夜耳机', avatar: makeAvatar('深', 230), rcmdSongCount: 4, likeCount: 22 },
  { uid: '10000010', nickname: '一起听呀', avatar: makeAvatar('听', 300), rcmdSongCount: 1, likeCount: 11 },
]

const CHAT_LINES = [
  '这首歌前奏一出来就爱了 🎧',
  '今晚的氛围太舒服了',
  '下一首是谁点的呀～',
  '有人和我一样循环了三遍吗',
  '把歌单交出来！',
  '副歌一起听真的会起鸡皮疙瘩',
  '刚好加班，有你们陪着不困了',
  '点个赞 👍',
  '这首歌适合戴耳机听',
  '哈哈 推荐得太准了',
  '留一首给我点～',
  '深夜一起听最治愈了 ✨',
]

const pick = (arr, seed) => arr[Math.floor(Math.abs(seed)) % arr.length]
let seq = 0
const uid = () => `demo-msg-${++seq}`

/**
 * 歌曲红心接口（真实上游 `song/like` → `/api/song/like`）的 `like` 参数兼容
 * 布尔与字符串（api.mjs 传 'true'/'false'，直接调用时也可能传布尔）。
 * 缺省按上游语义视为「喜欢」。
 */
function parseLikeFlag(value) {
  if (value === undefined || value === null || value === '') return true
  if (typeof value === 'boolean') return value
  const text = String(value).trim().toLowerCase()
  return !(text === 'false' || text === '0' || text === 'no')
}

function catalogToSongInfo(song, zanCnt = 0, upCnt = 0) {
  return {
    resourceId: song.id,
    bizId: song.bizId,
    title: song.title,
    artistName: song.artists,
    coverUrl: makeCover(song.title, song.hue),
    zanCnt,
    upCnt,
    redAndCollectCnt: 0,
    uped: false,
  }
}

const addSongOrpheus = (songId) =>
  `orpheus://rnpage?component=rn-add-song&addSong?songId=${songId}`

/** 官方「候选加歌」高亮文本：模型会从 orpheus 深链里提取 suggestSongId。 */
function makeAddSongRichText(songId) {
  return {
    contentTextList: [
      { text: '去加歌', highlighted: true, orpheus: addSongOrpheus(songId) },
    ],
  }
}

/** 内置一起听表情（按名称取，找不到时退回第一个）。 */
const listenSticker = (name) =>
  LISTEN_STICKERS.find((item) => item.emojiName === name) || LISTEN_STICKERS[0]

function makeQueueEntry(song, member, zan = 0, up = 0) {
  return {
    songInfo: catalogToSongInfo(song, zan, up),
    rcmdUid: member.uid,
    nickname: member.nickname,
    rcmdType: 2,
    status: 0,
    uped: false,
    liked: false,
    playing: false,
    addTime: Date.now(),
    // 只有「我」推荐的歌才带 selfRcmd（官方：仅自己的歌有「删除」）
    selfRcmd: member.uid === MEMBERS[0].uid,
  }
}

const _auditionCache = new Map()
function _toBase64(bytes) {
  if (typeof btoa === 'function') {
    let bin = ''
    const CHUNK = 0x8000
    for (let i = 0; i < bytes.length; i += CHUNK) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK))
    }
    return btoa(bin)
  }
  if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64')
  return ''
}

/** 离线演示用：为每首歌合成一段 8 秒 WAV（data URI），让选歌面板的「试听」小播放器在无网络时也能用。 */
function makeDemoAudio(song) {
  const key = String(song.id)
  if (_auditionCache.has(key)) return _auditionCache.get(key)
  const sampleRate = 8000
  const seconds = 8
  const total = sampleRate * seconds
  const roots = [196, 220, 246.94, 261.63, 293.66, 329.63, 392, 440]
  const root = roots[Math.abs(Number(song.hue) || 0) % roots.length]
  const chords = [
    [1, 1.25, 1.5],
    [0.75, 0.9, 1.2],
    [0.66, 0.84, 1],
    [0.75, 1, 1.33],
  ]
  const pcm = new Int16Array(total)
  for (let i = 0; i < total; i++) {
    const t = i / sampleRate
    const step = Math.floor(t / 0.5) % chords.length
    const local = t % 0.5
    const env = Math.min(1, local / 0.02) * Math.exp(-local * 2.4)
    const fade = Math.min(1, t / 0.25) * Math.min(1, (seconds - t) / 0.5)
    let v = 0
    for (const ratio of chords[step]) {
      v += Math.sin(2 * Math.PI * root * ratio * t) * 0.2
    }
    const sample = Math.max(-1, Math.min(1, v * env * fade))
    pcm[i] = Math.round(sample * 32767)
  }
  const bytes = new Uint8Array(44 + pcm.length * 2)
  const dv = new DataView(bytes.buffer)
  const writeAscii = (off, text) => {
    for (let i = 0; i < text.length; i++) dv.setUint8(off + i, text.charCodeAt(i))
  }
  writeAscii(0, 'RIFF')
  dv.setUint32(4, 36 + pcm.length * 2, true)
  writeAscii(8, 'WAVE')
  writeAscii(12, 'fmt ')
  dv.setUint32(16, 16, true)
  dv.setUint16(20, 1, true)
  dv.setUint16(22, 1, true)
  dv.setUint32(24, sampleRate, true)
  dv.setUint32(28, sampleRate * 2, true)
  dv.setUint16(32, 2, true)
  dv.setUint16(34, 16, true)
  writeAscii(36, 'data')
  dv.setUint32(40, pcm.length * 2, true)
  for (let i = 0; i < pcm.length; i++) dv.setInt16(44 + i * 2, pcm[i], true)
  const uri = `data:audio/wav;base64,${_toBase64(bytes)}`
  _auditionCache.set(key, uri)
  return uri
}

export function createDemoRoom({ onFrame = () => {}, tickMs = 1000 } = {}) {
  // 个人红心列表（/likelist）：初始含非当前歌 Spectrum，当前歌《夜航星》未红心
  const likedIds = new Set(['2164478974'])
  let queue = CATALOG.map((song, i) => {
    const entry = makeQueueEntry(song, MEMBERS[(i + 6) % MEMBERS.length], 3 + i, i % 3)
    entry.liked = likedIds.has(song.id)
    return entry
  })
  let played = []
  /** song/like（兼容别名 like）或 playlist/tracks 改变红心后，同步队列/已播条目的展示用 liked 标记。 */
  function syncLikedFlag(songId, liked) {
    const sid = String(songId)
    for (const entry of [...queue, ...played]) {
      if (String(entry.songInfo?.resourceId || '') === sid) entry.liked = Boolean(liked)
    }
  }
  const baseTime = Date.now()
  // 历史记录里的发送者信息：官方记录带 sendUid / nickname / avatarUrl
  const chatMember = (memberUid) => {
    const m = MEMBERS.find((item) => item.uid === memberUid) || MEMBERS[1]
    return { sendUid: m.uid, nickname: m.nickname, avatarUrl: m.avatar }
  }
  // 聊天里歌曲卡片用的 resourceInfo（官方 resourceId/bizId/artistName/coverUrl 形状）
  const nightStar = catalogToSongInfo(CATALOG[0], 12, 1)
  const lateConfession = catalogToSongInfo(CATALOG[2], 6, 0)
  let chat = [
    // 无发送者的系统提示：uid 为空 → 模型判为 system（居中展示）
    { sendTime: baseTime - 950000, imChatRoomMsgBody: { text: '欢迎来到一起听房间，友善听歌、随缘点歌～' } },
    // 入场：msgType=2 保留发送者 → 普通消息，带歌曲卡片
    { ...chatMember('10000003'), sendTime: baseTime - 880000, msgType: 2, interactType: 0, resourceInfo: nightStar, imChatRoomMsgBody: { text: '听众B 来了，带来歌曲 夜航星 - 不才' } },
    { ...chatMember('10000007'), sendTime: baseTime - 820000, imChatRoomMsgBody: { text: '大家晚上好～今天点歌自由！' } },
    // 点赞互动：msgType=1 → 居中系统消息 + 歌曲卡片（mainStateText 是官方占位文案）
    {
      ...chatMember('10000006'),
      sendTime: baseTime - 760000,
      msgType: 1,
      interactType: 3,
      resourceInfo: nightStar,
      mainStateText: '听众E点赞了歌曲《夜航星》',
      imChatRoomMsgBody: { text: '听众E 表示《夜航星》唱到心坎里' },
    },
    // 推荐：msgType=2 + interactType=1 → 普通消息，带歌曲卡片与候选加歌深链
    {
      ...chatMember('10000008'),
      sendTime: baseTime - 700000,
      msgType: 2,
      interactType: 1,
      resourceInfo: lateConfession,
      imChatRoomMsgBody: {
        text: '听众G 推荐了歌曲「晚风告白」- 告五人',
        msgRichText: {
          contentTextList: [
            { text: '推荐了歌曲「晚风告白」- 告五人 ' },
            { text: '去加歌', highlighted: true, orpheus: addSongOrpheus('1816920826') },
          ],
        },
      },
    },
    // UP：msgType=2 保留发送者 → 普通消息，带歌曲卡片
    { ...chatMember('10000006'), sendTime: baseTime - 640000, msgType: 2, interactType: 0, resourceInfo: nightStar, imChatRoomMsgBody: { text: '听众E UP了：《夜航星》' } },
    // “来啦！ @ 听众A”：msgType=0 + interactType=8 且有 sendUid → 普通消息，不是系统提示
    { ...chatMember('10000003'), sendTime: baseTime - 580000, msgType: 0, interactType: 8, imChatRoomMsgBody: { text: '来啦！ @ 听众A' } },
    { ...chatMember('10000002'), sendTime: baseTime - 520000, imChatRoomMsgBody: { text: '来了来了，正好想找点新歌听' } },
    // 贴纸：文本保留 [击掌]，表情对象放 clientExt.emoji（官方发送形态）
    { ...chatMember('10000002'), sendTime: baseTime - 460000, clientExt: { emoji: listenSticker('击掌') }, imChatRoomMsgBody: { text: '[击掌]' } },
    // 行内 [表情名] 与 @ 提及：普通文本消息，渲染时由聊天层解析
    { ...chatMember('10000004'), sendTime: baseTime - 400000, imChatRoomMsgBody: { text: '太棒了[棒]' } },
    { ...chatMember('10000005'), sendTime: baseTime - 340000, imChatRoomMsgBody: { text: '@听众A 这首我也循环了好多遍' } },
    { ...chatMember('10000006'), sendTime: baseTime - 280000, imChatRoomMsgBody: { text: '这首前奏太抓人了 🎵' } },
    { ...chatMember('10000007'), sendTime: baseTime - 220000, imChatRoomMsgBody: { text: '副歌一起听真的会起鸡皮疙瘩' } },
    { ...chatMember('10000004'), sendTime: baseTime - 160000, imChatRoomMsgBody: { text: '下一首是谁点的呀～' } },
    { ...chatMember('10000008'), sendTime: baseTime - 100000, imChatRoomMsgBody: { text: '点个赞 👍' } },
    { ...chatMember('10000003'), sendTime: baseTime - 40000, imChatRoomMsgBody: { text: '有人和我一样循环了三遍吗' } },
  ]
  let version = 766
  let aggVersion = 766
  let startedAt = Date.now() - 49000
  let driftInjection = 0 // 人为制造的服务端偏差（毫秒），用于演示硬 seek
  let driftExpireAt = 0
  let tags = ['电子', '深夜', '一起听']
  let onlineCount = 10
  let cooldownUntil = 0
  // 房间公告（msg/history 的 pinnedMessage，官方 RN 单独渲染）
  const pinnedMsg = {
    sendUid: MEMBERS[0].uid,
    nickname: MEMBERS[0].nickname,
    sendTime: baseTime - 900000,
    imChatRoomMsgBody: { text: '房间公约：友好听歌、随缘点歌，别刷屏就好～' },
  }
  let timer = null
  let lastFrameAt = 0
  let hasAdvanced = false

  const roomId = 'sample_room_0001'
  const chatRoomId = '17132000001'

  const currentEntry = () => queue[0]
  const currentSong = () => CATALOG.find((s) => s.id === currentEntry().songInfo.resourceId) || CATALOG[0]

  /** 队列/已播条目对应的歌：曲库优先，未收录的歌（op=1 加进来的）用条目自身信息。 */
  function songForEntry(entry) {
    const info = entry?.songInfo || {}
    const catalogSong = CATALOG.find((s) => s.id === String(info.resourceId))
    if (catalogSong) return catalogSong
    return {
      id: String(info.resourceId || ''),
      bizId: String(info.bizId || ''),
      title: info.title || '',
      artists: Array.isArray(info.artistName) ? info.artistName : [],
      album: '',
      duration: 240000,
      hue: 200,
      lyric: '',
    }
  }

  /** 按 songId / bizId 在队列或已播里定位条目；未找到返回 null。 */
  function findSongEntry(songId, bizId) {
    const sid = songId !== undefined && songId !== null && String(songId) !== '' ? String(songId) : ''
    const bid = bizId !== undefined && bizId !== null && String(bizId) !== '' ? String(bizId) : ''
    if (!sid && !bid) return null
    const match = (entry) =>
      (bid && String(entry.songInfo?.bizId || '') === bid) ||
      (sid && String(entry.songInfo?.resourceId || '') === sid)
    return queue.find(match) || played.find(match) || null
  }

  /**
   * 解析一次歌曲操作的目标：优先按请求里的 songId/bizId 定位队列/已播条目；
   * 没带参数或找不到时回退当前播放曲。曲库里有但不在队列里的歌用曲库信息合成条目。
   */
  function resolveSongTarget(songId, bizId) {
    const entry = findSongEntry(songId, bizId)
    if (entry) {
      return { entry, song: songForEntry(entry) }
    }
    const catalogSong = CATALOG.find((s) => s.id === String(songId))
    if (catalogSong) {
      return {
        entry: { songInfo: catalogToSongInfo(catalogSong, 0, 0), liked: likedIds.has(catalogSong.id) },
        song: catalogSong,
      }
    }
    return { entry: currentEntry(), song: currentSong() }
  }

  function playedTimeMs() {
    const song = currentSong()
    const raw = Date.now() - startedAt + (Date.now() < driftExpireAt ? driftInjection : 0)
    return Math.max(0, Math.min(raw, song.duration))
  }

  function wrap(serverExt, extra = {}) {
    return {
      chatroomId: chatRoomId,
      idClient: uid(),
      from: '10000001',
      time: Date.now(),
      type: 'custom',
      text: '',
      custom: JSON.stringify({
        serverExt,
        clientExt: { bizType: 'listenTogether', ltType: 'MULTI_MATCH_SONG', roomId },
      }),
      ...extra,
    }
  }

  function emitPlayback(forceSync = false) {
    const song = currentSong()
    const entry = currentEntry()
    const frame = wrap({
      type: 30000,
      bizType: 3,
      content: {
        roomId,
        startTime: startedAt,
        playedTime: playedTimeMs(),
        songDuration: song.duration,
        playSong: {
          songId: song.id,
          songBizId: song.bizId,
          songRcmdUid: entry.rcmdUid,
          rcmdType: 2,
          songRelationId: entry.rcmdUid,
        },
        nextSongs: queue.slice(1, 5).map((e) => ({
          songId: e.songInfo.resourceId,
          songBizId: e.songInfo.bizId,
          songRcmdUid: e.rcmdUid,
          rcmdType: 2,
        })),
        playingSongZanCnt: entry.songInfo.zanCnt || 0,
        waitSongCount: queue.length - 1,
        version,
        forceSync,
      },
    })
    onFrame(frame)
    lastFrameAt = Date.now()
  }

  function emitMembers(leaveUserIds = []) {
    aggVersion += 1
    const sample = MEMBERS.slice(0, 5).map(({ uid: u, nickname, avatar }) => ({ uid: u, nickname, avatar }))
    onFrame(wrap({
      type: 30005,
      bizType: 3,
      content: {
        roomId,
        onlineNums: onlineCount,
        onlineUserInfos: sample,
        leaveUserIds,
        text: '正在一起听 %s 推荐的歌',
        playingSongRcmd: {
          uid: currentEntry().rcmdUid,
          nickname: currentEntry().nickname,
          avatar: makeAvatar(currentEntry().nickname.slice(0, 1), 230),
        },
        version: aggVersion,
        currentSongBizId: currentEntry().songInfo.bizId,
      },
    }))
  }

  /**
   * 广播一条 30008 操作同步帧。
   *
   * 注意：`redHeart` 是「目标歌曲当前是否已红心」的 0/1 状态，不是固定 1；
   * `op=3`（点赞）不会改变红心状态，`op=5`（红心）由调用方先把歌加入 likedIds。
   * `op=2`（顶歌）递增目标条目的 upCnt；`op=4`（切歌）不经过这里，走 advanceSong。
   */
  function emitSongOp(operateType = 3, target = null) {
    const { entry, song } = target || resolveSongTarget()
    if (operateType === 3) entry.songInfo.zanCnt = (entry.songInfo.zanCnt || 0) + 1
    if (operateType === 2) entry.songInfo.upCnt = (entry.songInfo.upCnt || 0) + 1
    version += 1
    const redHeart = likedIds.has(song.id) ? 1 : 0
    const collect = 0
    onFrame(wrap({
      type: 30008,
      bizType: 3,
      content: {
        roomId,
        songId: song.id,
        songBizId: entry.songInfo.bizId || song.bizId,
        zanCnt: entry.songInfo.zanCnt || 0,
        upCnt: entry.songInfo.upCnt || 0,
        redHeart,
        collect,
        redAndCollect: redHeart + collect,
        playedTime: playedTimeMs(),
        version,
        opUid: MEMBERS[0].uid,
        operateType,
      },
    }))
    return { entry, song }
  }

  /**
   * 发一条聊天消息，并写回历史数组（保证实时帧与 `msg/history` 一致）。
   *
   * opts：
   * - msgType / interactType：官方消息分类
   * - emoji：写进帧的 `clientExt.emoji`（官方发送形态），文本仍保留 `[名称]`
   * - resourceInfo：歌曲卡片（点赞/入场/推荐/UP）
   * - msgRichText：放进 `imChatRoomMsgBody`（推荐消息里带 addSong 深链）
   * - mainStateText：互动消息的官方占位文案（点赞/红心），也写进历史记录
   * - system：true 时发无发送者的系统消息（不写 sendUid/from/userId）
   */
  function emitChat(text, member = null, opts = {}) {
    const {
      msgType = 0,
      interactType = 0,
      emoji = null,
      resourceInfo = null,
      msgRichText = null,
      mainStateText = null,
      system = false,
    } = opts
    // system 与「缺省随机挑人」区分开：前者是无发送者的系统提示，后者是普通消息
    const who = system ? null : (member || pick(MEMBERS, Date.now() / 1000))
    const id = uid()
    const now = Date.now()
    const body = {
      text,
      ...(msgRichText ? { msgRichText } : {}),
    }
    const serverExt = {
      msgId: id,
      ...(who ? { userId: who.uid, nickname: who.nickname, avatarUrl: who.avatar } : {}),
      ...(msgType ? { msgType } : {}),
      ...(interactType ? { interactType } : {}),
      ...(resourceInfo ? { resourceInfo } : {}),
      ...(mainStateText ? { mainStateText } : {}),
      // 互动消息的正文与加歌链接放在 imChatRoomMsgBody；普通聊天只用帧顶层 text
      ...(msgType || interactType || msgRichText ? { imChatRoomMsgBody: body } : {}),
    }
    const clientExt = {
      bizType: 'listenTogether',
      ltType: 'MULTI_MATCH_SONG',
      roomId,
      ...(emoji ? { emoji } : {}),
    }
    onFrame({
      chatroomId: chatRoomId,
      idClient: id,
      ...(who ? { from: who.uid } : {}),
      time: now,
      type: 'text',
      text,
      custom: JSON.stringify({ serverExt, clientExt }),
    })
    // 写回历史数组：msgId 与帧 idClient 相同，历史与 IM 合并时不会重复
    chat.push({
      msgId: id,
      sendTime: now,
      msgType,
      interactType,
      clientExt,
      imChatRoomMsgBody: body,
      ...(emoji ? { emoji } : {}),
      ...(resourceInfo ? { resourceInfo } : {}),
      ...(mainStateText ? { mainStateText } : {}),
      ...(who ? { sendUid: who.uid, nickname: who.nickname, avatarUrl: who.avatar } : {}),
    })
  }

  function advanceSong() {
    const finished = queue.shift()
    if (finished) {
      played = [finished, ...played].slice(0, 12)
      hasAdvanced = true
    }
    if (!queue.length) {
      // 队列见底时循环补歌，保证模拟器可以一直跑
      const song = CATALOG[seq % CATALOG.length]
      const entry = makeQueueEntry(song, pick(MEMBERS, seq), 0, 0)
      entry.liked = likedIds.has(song.id)
      queue.push(entry)
    }
    startedAt = Date.now()
    version += 1
    emitPlayback(true)
    emitMembers()
    // 官方：切歌是带铃铛图标的系统提示，不是普通气泡；用无发送者的系统消息保持居中
    emitChat(`切歌提示：正在播放「${currentSong().title}」- ${currentSong().artists.join('/')}`, null, { msgType: 2, interactType: 0, system: true })
  }

  function tick() {
    const now = Date.now()
    // 漂移窗口内不自动切歌（进度被人为推到末尾），窗口结束后恢复
    if (playedTimeMs() >= currentSong().duration && now >= driftExpireAt) {
      advanceSong()
      return
    }
    if (now - lastFrameAt >= 4000) emitPlayback()
  }

  function statusBody() {
    const song = currentSong()
    const entry = currentEntry()
    return {
      code: 200,
      data: {
        status: 'RECONNECT_SUCCESS',
        multiLtRoomSnapshot: {
          roomId,
          multiRoomInfoDTO: {
            roomId,
            chatRoomId,
            creatorId: MEMBERS[0].uid,
            firstUserId: MEMBERS[0].uid,
            roomType: 'MULTI_MATCH_SONG',
            roomBizType: 2,
            roomClosed: false,
            roomCreateTime: startedAt - 3600000,
            alg: '',
          },
          multiLtRoomUserAgg: {
            onlineNums: onlineCount,
            onlineUserInfos: MEMBERS.slice(0, 6).map(({ uid: u, nickname, avatar }) => ({ uid: u, nickname, avatar })),
            version: aggVersion,
            currentSongBizId: entry.songInfo.bizId,
            text: '正在一起听 %s 推荐的歌',
            nextText: '下一首是 %s 推荐的歌',
            playingSongRcmd: { uid: entry.rcmdUid, nickname: entry.nickname },
            nextSongRcmd: { uid: queue[1]?.rcmdUid, nickname: queue[1]?.nickname },
          },
          roomPlaySongInfo: {
            startTime: startedAt,
            playedTime: playedTimeMs(),
            songDuration: song.duration,
            playSong: {
              songId: song.id,
              songBizId: song.bizId,
              songRcmdUid: entry.rcmdUid,
              rcmdType: 2,
              songRelationId: entry.rcmdUid,
            },
            playingSongZanCnt: entry.songInfo.zanCnt || 0,
            waitSongCount: queue.length - 1,
            nextSongs: queue.slice(1, 5).map((e) => ({
              songId: e.songInfo.resourceId,
              songBizId: e.songInfo.bizId,
              songRcmdUid: e.rcmdUid,
            })),
            version,
          },
          roomTagList: tags,
        },
        nextAddSongDuration: Math.max(0, Math.ceil((cooldownUntil - Date.now()) / 1000)),
        multiRoomPermission: { addSong: true, switchSong: true, topSong: true, specialOperate: false },
      },
    }
  }

  function catalogToSearchSong(song) {
    return {
      id: song.id,
      name: song.title,
      artists: song.artists.map((name) => ({ name })),
      album: { picUrl: makeCover(song.title, song.hue) },
      duration: song.duration,
    }
  }

  const PLAYLISTS = [
    {
      // 官方「我喜欢的音乐」= specialType 5 的歌单；曲目直接由 likelist（likedIds）派生
      id: 'demo_pl_1', name: '我喜欢的音乐', userId: 10000001, specialType: 5,
      coverImgUrl: makeCover('深夜电台', 220),
      rcmdTag: '和你正在听的很搭',
    },
    {
      id: 'demo_pl_2', name: '通勤电音', userId: 10000001,
      coverImgUrl: makeCover('通勤电音', 285),
      ids: ['1816920826', '2121024533'], rcmdTag: '氛围一致 · 电子',
    },
    {
      // 我创建的普通歌单（长按红心收藏的目标）
      id: 'demo_pl_4', name: '深夜循环', userId: 10000001,
      coverImgUrl: makeCover('深夜循环', 250),
      ids: ['3353550685', '1889831420', '2791432651'], rcmdTag: '适合单曲循环',
    },
    {
      // 收藏歌单：别人创建的
      id: 'demo_pl_3', name: '只收藏不解释', userId: 10000002,
      coverImgUrl: makeCover('收藏', 40),
      ids: ['2164478974', '2669910025'], rcmdTag: '你最近红心过',
    },
  ]
  // 非 specialType=5 歌单的曲目内存映射：/playlist/tracks add/del 直接维护
  const playlistTrackIds = new Map(
    PLAYLISTS.filter((pl) => pl.specialType !== 5).map((pl) => [pl.id, new Set(pl.ids || [])]),
  )
  const playlistIds = (pl) =>
    pl.specialType === 5 ? [...likedIds] : [...(playlistTrackIds.get(pl.id) || [])]
  const playlistCount = (pl) => playlistIds(pl).length
  const playlistSummary = (pl) => {
    const owner = MEMBERS.find((m) => String(m.uid) === String(pl.userId)) || MEMBERS[0]
    return {
      id: pl.id,
      name: pl.name,
      coverImgUrl: pl.coverImgUrl,
      cover: pl.coverImgUrl,
      trackCount: playlistCount(pl),
      creatorId: pl.userId,
      userId: pl.userId,
      creator: { userId: pl.userId, nickname: owner.nickname },
      specialType: pl.specialType || 0,
    }
  }

  /**
   * 歌曲红心喜欢/取消：官方走 `song/like`（fork 的 `song_like.js` → `/api/song/like`）。
   * 注意 fork 的 `like` 路由是 `/api/radio/like`（电台喜欢），不是歌曲红心；
   * demo 保留 `like` 作为兼容别名。参数 `{ id, like, uid? }`，单账号 demo 忽略 uid。
   */
  const handleSongLike = ({ id, like } = {}) => {
    const songId = id !== undefined && id !== null && String(id) !== '' ? String(id) : ''
    if (!songId) return { code: 200, data: { result: false, liked: false, failedMsg: '缺少歌曲 id' } }
    const want = parseLikeFlag(like)
    if (want) likedIds.add(songId)
    else likedIds.delete(songId)
    syncLikedFlag(songId, want)
    return { code: 200, data: { result: true, liked: want } }
  }

  // 离线演示：可变的自定义表情数据（支持收藏/删除/上传，仅改模拟器内存）
  const demoSocialEmojiDetail = Object.fromEntries(
    Object.entries(DEMO_SOCIAL_EMOJI_DETAIL).map(([groupId, list]) => [
      groupId,
      list.map((item, index) => ({
        ...item,
        emojiId: String(900000 + Number(groupId) * 100 + index),
        emojiGroupId: String(groupId),
      })),
    ]),
  )
  let demoEmojiSeq = 1

  const routes = {
    'listentogether/multi/match/status/get': () => statusBody(),
    'listentogether/multi/match/heartbeat': () => ({
      code: 200,
      data: {
        roomPlaySongInfo: statusBody().data.multiLtRoomSnapshot.roomPlaySongInfo,
        nextAddSongDuration: Math.max(0, Math.ceil((cooldownUntil - Date.now()) / 1000)),
        roomInfoDTO: { roomClosed: false },
      },
    }),
    // 官方 RN 按游标翻页（size=20）：cursor 是下一页起始偏移
    'listentogether/multi/match/wait/song/list': ({ page }) => {
      const pg = typeof page === 'string' ? JSON.parse(page) : (page || {})
      const size = Number(pg.size) || 20
      const offset = Number(pg.cursor) || 0
      const slice = queue.slice(offset, offset + size)
      const next = offset + slice.length
      return {
        code: 200,
        data: {
          songLists: slice.map((entry, i) => ({ ...entry, playing: offset + i === 0 })),
          roomTagList: tags,
          page: { size, cursor: String(next), more: next < queue.length },
        },
      }
    },
    'listentogether/multi/match/room/user/list': () => ({
      code: 200,
      data: { multiLtRoomUserDTOList: MEMBERS, totalUserNum: onlineCount },
    }),
    // 邀请面板候选（互关好友 + 群聊；不包含我自己）
    'listentogether/multi/mutual/follows/get/v2': () => ({
      code: 200,
      data: {
        mutualFollowLists: MEMBERS.slice(1).map((m, i) => ({
          userInfo: { userId: Number(m.uid), nickname: m.nickname, avatarUrl: m.avatar },
          online: i % 3 !== 2,
          inRoom: false,
          description: i % 3 !== 2 ? '在线' : '离线',
        })),
        multiGroupLists: [{ groupId: 88001, groupMemberNum: 6 }, { groupId: 88002, groupMemberNum: 12 }],
      },
    }),
    // 发送邀请：模拟器记录一条系统提示，方便离线看到反馈
    'listentogether/multi/invite': ({ inviteUids, groupIds }) => {
      const uids = String(inviteUids || '').split(',').filter(Boolean)
      const groups = String(groupIds || '').split(',').filter(Boolean)
      emitChat(`已向 ${uids.length} 位好友、${groups.length} 个群聊发送一起听邀请`, null, { msgType: 1, system: true })
      return { code: 200, data: { result: true } }
    },
    // 成员推荐详情（官方 rn-tt-user 成员卡片）：统计 + 该成员的已播/待播歌曲
    'listentogether/multi/match/room/user/info': ({ userId }) => {
      const uid = String(userId || '')
      const member = MEMBERS.find((item) => item.uid === uid) || MEMBERS[1]
      const mine = [...played, ...queue].filter(
        (entry) => String(entry.rcmdUid || '') === uid,
      )
      return {
        code: 200,
        data: {
          multiLtRoomUserDTO: {
            userId: member.uid,
            nickname: member.nickname,
            avatarUrl: member.avatar,
            rcmdSongCount: member.rcmdSongCount || 0,
            likeCount: member.likeCount || 0,
            follow: false,
            leave: false,
          },
          songInfoVo: {
            songLists: mine,
            roomTagList: [],
            page: { size: 100, cursor: '', more: false },
          },
        },
      }
    },
    // 官方「听过的」支持 热度(sort=1)/时间(sort=2) 两种排序
    'listentogether/multi/match/played/song/list': ({ sort }) => {
      const s = Number(sort) || 1
      const list = s === 1
        ? [...played].sort((a, b) => (b.songInfo?.zanCnt || 0) - (a.songInfo?.zanCnt || 0))
        : [...played]
      return {
        code: 200,
        data: { songLists: list, version, page: { size: 20, cursor: '', more: false } },
      }
    },
    // 聊天历史游标：page.cursor 是下一页（更早）起点 sendTime
    'listentogether/multi/match/msg/history': ({ size, cursor }) => {
      const sz = Number(size) || 50
      const cur = Number(cursor) || 0
      const pool = cur ? chat.filter((m) => m.sendTime < cur) : chat
      const records = pool.slice(-sz)
      return {
        code: 200,
        data: {
          // 保留每条记录自带的 msgType / interactType（系统消息与普通聊天区分）
          records: records.map((m, i) => ({ ...m, serverSeq: i })),
          page: {
            size: sz,
            cursor: records.length ? String(records[0].sendTime) : '',
            more: pool.length > sz,
          },
          pinnedMessage: pinnedMsg,
        },
      }
    },
    // 官方 rn-tt-search 加歌前调用的权限检查：canRcmd=false 的歌会被过滤
    'listentogether/multi/song/privilege/check': ({ ids }) => {
      let list = []
      try { list = JSON.parse(ids) } catch { list = [] }
      const map = {}
      for (const id of list) {
        const hit = CATALOG.find((s) => s.id === String(id))
        map[String(id)] = { canRcmd: Boolean(hit && !hit.vip) }
      }
      return { code: 200, data: { songPirviledgeMap: map } }
    },
    'song/detail': ({ ids }) => {
      const song = CATALOG.find((s) => s.id === String(ids).split(',')[0]) || currentSong()
      return {
        code: 200,
        songs: [{
          id: Number(song.id),
          name: song.title,
          artists: song.artists.map((name) => ({ name })),
          album: { name: song.album, picUrl: makeCover(song.title, song.hue) },
          duration: song.duration,
        }],
      }
    },
    'lyric/new': ({ id }) => {
      const song = CATALOG.find((s) => s.id === String(id)) || currentSong()
      return { code: 200, lrc: { lyric: song.lyric }, tlyric: { lyric: '' } }
    },
    'cloudsearch': ({ keywords }) => {
      const kw = String(keywords || '').trim().toLowerCase()
      const hits = kw
        ? CATALOG.filter((s) =>
            s.title.toLowerCase().includes(kw) ||
            s.artists.some((a) => a.toLowerCase().includes(kw)),
          )
        : []
      const songs = (hits.length ? hits : CATALOG.slice(0, 5)).map(catalogToSearchSong)
      return { code: 200, result: { songs, songCount: songs.length } }
    },
    // 点歌面板三条数据源：/api/search/get（ar/al 歌形）、我的歌单、歌单推荐
    'search': ({ s, keywords, limit, offset }) => {
      const kw = String(keywords || s || '').trim().toLowerCase()
      const size = Number(limit) || 15
      const start = Math.max(0, Number(offset) || 0)
      const hits = kw
        ? CATALOG.filter((c) =>
            c.title.toLowerCase().includes(kw) ||
            c.artists.some((a) => a.toLowerCase().includes(kw)),
          )
        : []
      const songs = hits.slice(start, start + size).map((c) => ({
        id: Number(c.id),
        name: c.title,
        ar: c.artists.map((name) => ({ name })),
        al: { picUrl: makeCover(c.title, c.hue) },
        alias: [],
      }))
      return { code: 200, result: { songs, songCount: hits.length } }
    },
    'user/playlist': ({ limit, offset }) => {
      const size = Number(limit) || 30
      const start = Math.max(0, Number(offset) || 0)
      const page = PLAYLISTS.slice(start, start + size)
      return {
        code: 200,
        playlist: page.map(playlistSummary),
        more: start + page.length < PLAYLISTS.length,
      }
    },
    // 长按红心弹出「我创建的歌单」：我喜欢的音乐(specialType=5) + 2 个普通创建歌单。
    // 同时返回顶层 playlist 与 data.playlist，前端两种读取方式都能兼容。
    'user/playlist/create': ({ uid, limit, offset }) => {
      const owner = uid !== undefined && uid !== null && String(uid) !== ''
        ? String(uid)
        : MEMBERS[0].uid
      const created = PLAYLISTS.filter((pl) => String(pl.userId) === owner)
      const size = Number(limit) || 100
      const start = Math.max(0, Number(offset) || 0)
      const page = created.slice(start, start + size)
      const playlist = page.map(playlistSummary)
      const more = start + page.length < created.length
      return { code: 200, playlist, more, data: { playlist, more } }
    },
    // 歌曲红心喜欢/取消：真正写个人红心/喜欢歌单的接口是 song/like（/api/song/like）；
    // fork 的 `like` 是 /api/radio/like（电台喜欢），不是歌曲红心，这里仅保留兼容别名。
    // 成功后返回 { code:200, data:{ result:true, liked } }，并同步队列/已播条目的 liked 标记。
    'song/like': handleSongLike,
    'like': handleSongLike,
    // 已喜欢歌曲 id 列表：上游 /api/song/like/get 的形状是顶层 ids
    'likelist': () => ({ code: 200, ids: [...likedIds] }),
    // 收藏单曲到歌单 / 从歌单删除：op=add|del，tracks 支持逗号字符串或数组。
    // 我喜欢的音乐（specialType=5）与 song/like 保持同步；其他歌单维护内存曲目表与 trackCount。
    'playlist/tracks': ({ op, pid, tracks }) => {
      const pidStr = pid !== undefined && pid !== null && String(pid) !== '' ? String(pid) : ''
      if (!pidStr) return { code: 200, data: { result: false, failedMsg: '缺少歌单 id' } }
      const rawTracks = Array.isArray(tracks) ? tracks : String(tracks ?? '').split(',')
      const ids = rawTracks.map((item) => String(item).trim()).filter(Boolean)
      if (!ids.length) return { code: 200, data: { result: false, failedMsg: '缺少歌曲 id' } }
      const pl = PLAYLISTS.find((p) => p.id === pidStr) || null
      const add = String(op ?? 'add').trim().toLowerCase() !== 'del'
      if (pl && pl.specialType === 5) {
        for (const songId of ids) {
          if (add) likedIds.add(songId)
          else likedIds.delete(songId)
          syncLikedFlag(songId, add)
        }
      } else {
        // 未知 pid 也接受：维护内存映射，避免模拟器直接报未模拟
        let set = playlistTrackIds.get(pidStr)
        if (!set) {
          set = new Set()
          playlistTrackIds.set(pidStr, set)
        }
        for (const songId of ids) {
          if (add) set.add(songId)
          else set.delete(songId)
        }
      }
      return { code: 200, data: { result: true } }
    },
    // 开始页选歌用：列歌单曲目（v3/song/detail 形状：songs[] + ar/al）
    'playlist/track/all': ({ id, limit, offset }) => {
      const pl = PLAYLISTS.find((p) => p.id === String(id))
      const size = Number(limit) || 1000
      const start = Math.max(0, Number(offset) || 0)
      const songs = (pl ? playlistIds(pl) : []).map((sid) => {
        // 通过 playlist/tracks 收藏进来的未收录歌曲也要能列出（用最小歌形兜底）
        const s = CATALOG.find((c) => c.id === sid) || {
          id: sid, title: `歌曲 ${sid}`, artists: ['云村'], hue: 200, duration: 240000,
        }
        return {
          id: Number(s.id),
          name: s.title,
          ar: s.artists.map((name) => ({ name })),
          al: { picUrl: makeCover(s.title, s.hue) },
          dt: s.duration,
        }
      })
      return { code: 200, songs: songs.slice(start, start + size) }
    },
    // 真实接口（fork → /api/listen/together/multi/playlist/song/rcmd）的 data 直接是数组：
    // 每项 { songData: { id, name, artists, album }, rcmdTag }，不是 { data: { songs } }
    'listentogether/multi/playlist/song/rcmd': ({ playlistId }) => {
      const pl = PLAYLISTS.find((p) => p.id === String(playlistId))
      const songs = (pl ? playlistIds(pl) : []).map((id) => {
        const s = CATALOG.find((c) => c.id === id) || {
          id, title: `歌曲 ${id}`, artists: ['云村'], hue: 200, duration: 240000,
        }
        return {
          songData: {
            id: Number(s.id),
            name: s.title,
            artists: s.artists.map((name) => ({ name })),
            album: { picUrl: makeCover(s.title, s.hue) },
            alias: [],
          },
          rcmdTag: pl ? pl.rcmdTag : '',
        }
      })
      return { code: 200, data: songs }
    },
    // 离线演示：返回合成的 WAV（data URI），选歌面板的「试听」小播放器可直接播放
    'song/url/v1': ({ id }) => {
      const song = CATALOG.find((s) => s.id === String(id))
      if (!song) return { code: 200, data: [{ url: '', proxyUrl: '', code: 404 }] }
      return {
        code: 200,
        data: [{ id: Number(song.id), url: makeDemoAudio(song), proxyUrl: '', code: 200, type: 'wav', time: 8000 }],
      }
    },
    'user/account': () => ({
      code: 200,
      account: { id: '10000001', anonymousUser: false },
      profile: { userId: '10000001', nickname: '星轨电台' },
    }),
    // 离线演示：自定义表情分组（让表情面板离线也能显示自定义分组 tab）
    'social/emoji/groups': () => ({
      code: 200,
      data: { emojiGroups: DEMO_SOCIAL_EMOJI_GROUPS },
    }),
    'social/emoji/groups/detail/page': ({ emojiGroupId }) => {
      const id = String(emojiGroupId || '')
      return {
        code: 200,
        data: {
          emojis: demoSocialEmojiDetail[id] || [],
          page: { cursor: '', more: false },
        },
      }
    },
    'social/emoji/collect': ({ emojiId, emojiGroupId } = {}) => {
      const gid = String(emojiGroupId || '')
      const eid = String(emojiId || '')
      let source = (demoSocialEmojiDetail[gid] || []).find((item) => String(item.emojiId) === eid)
      if (!source) {
        // 一起听聊天贴纸（3001）不在演示自定义分组数据里，从内置清单兜底
        const builtin = LISTEN_STICKERS.find((item) => String(item.emojiId) === eid)
        if (builtin) source = { ...builtin, emojiGroupId: gid }
      }
      if (!source) return { code: 200, data: { result: false, toast: '找不到要收藏的表情' } }
      const targetId = '9001'
      const target = demoSocialEmojiDetail[targetId]
      if (target.some((item) => item.emojiImgUrl === source.emojiImgUrl)) {
        return { code: 200, data: { result: true, toast: '已经收藏过了' } }
      }
      demoEmojiSeq += 1
      target.unshift({
        ...source,
        emojiId: String(990000 + demoEmojiSeq),
        emojiGroupId: targetId,
        emojiName: source.emojiName || '收藏表情',
      })
      return { code: 200, data: { result: true, toast: '收藏成功' } }
    },
    'social/emoji/cancel': ({ emojiIds } = {}) => {
      let ids = []
      try {
        const parsed = JSON.parse(String(emojiIds || '[]'))
        ids = Array.isArray(parsed) ? parsed.map(String) : []
      } catch {
        ids = String(emojiIds || '').split(',').map((x) => x.trim()).filter(Boolean)
      }
      const set = new Set(ids)
      let removed = 0
      for (const gid of Object.keys(demoSocialEmojiDetail)) {
        const before = demoSocialEmojiDetail[gid].length
        demoSocialEmojiDetail[gid] = demoSocialEmojiDetail[gid].filter(
          (item) => !set.has(String(item.emojiId)),
        )
        removed += before - demoSocialEmojiDetail[gid].length
      }
      return removed
        ? { code: 200, data: { result: true, toast: '删除成功' } }
        : { code: 200, data: { result: false, toast: '没有找到要删除的表情' } }
    },
    'social/emoji/upload': ({ imgDataUrl, width, height, name } = {}) => {
      if (!imgDataUrl) return { code: 200, data: { result: false, toast: '没有图片' } }
      const target = demoSocialEmojiDetail['9001']
      demoEmojiSeq += 1
      const emojiId = String(980000 + demoEmojiSeq)
      target.unshift({
        emojiId,
        emojiGroupId: '9001',
        emojiName: String(name || '离线表情').replace(/\.[^.]+$/, '') || '离线表情',
        emojiImgUrl: imgDataUrl,
        width: Number(width) || 160,
        height: Number(height) || 160,
        format: 'png',
      })
      return {
        code: 200,
        data: { result: true, toast: '上传成功', emojiMap: [{ emojiId, picId: emojiId }] },
      }
    },
    'social/emoji/bff/home/all': () => ({
      code: 200,
      data: {
        emojis: [
          { emojiName: '装可爱', picId: '109951173244080531', format: 'jpg' },
          { emojiName: '离线应援', picId: '109951163626281959', format: 'jpg' },
        ],
      },
    }),
    // 写操作在模拟器里会真实改动模拟房间，并通过 IM 帧广播给 UI
    'listentogether/multi/match/song/operate': ({ operate, songId, bizId }) => {
      const op = Number(operate)
      if (op === 4) {
        // 切歌：与自动切歌共用 advanceSong，保证 queue / played / startedAt / version 与当前曲一致
        advanceSong()
      } else if (op === 1) {
        // 加歌：优先按 songId 匹配；未收录的 ID 也允许加入队列
        const song = CATALOG.find((s) => s.id === String(songId)) ||
          (songId ? {
            id: String(songId),
            bizId: String(bizId || songId),
            title: `歌曲 ${songId}`,
            artists: ['云村'],
            album: '一起听',
            duration: 240000,
            hue: 200,
            lyric: '',
          } : null)
        if (song) {
          const entry = makeQueueEntry(song, MEMBERS[0], 0, 0)
          entry.liked = likedIds.has(song.id)
          queue.push(entry)
          cooldownUntil = Date.now() + 15000
          // 官方：推荐歌曲在聊天里是普通消息（msgType=2, interactType=1），
          // 带歌曲卡片 resourceInfo 与「候选加歌」msgRichText 深链
          emitChat(`${MEMBERS[0].nickname} 推荐了歌曲「${song.title}」- ${song.artists.join('/')}`, MEMBERS[0], {
            msgType: 2,
            interactType: 1,
            resourceInfo: catalogToSongInfo(song),
            msgRichText: makeAddSongRichText(song.id),
          })
          emitPlayback()
        }
      } else if (op === 2) {
        const idx = queue.findIndex((e) =>
          (songId !== undefined && songId !== null && e.songInfo.resourceId === String(songId)) ||
          (bizId !== undefined && bizId !== null && e.songInfo.bizId === String(bizId)),
        )
        if (idx >= 0) {
          const item = queue[idx]
          if (idx > 0) {
            // 待播曲：顶到待播第一位（当前曲之后）
            queue.splice(idx, 1)
            queue.splice(1, 0, item)
          }
          // 当前曲（idx=0）也允许 UP：不移动队列，只递增 upCnt 并广播 30008
          item.uped = true
          const upSong = songForEntry(item)
          // 顶歌广播 30008（upCnt+1），随后发 UP 聊天并同步 30000
          emitSongOp(2, { entry: item, song: upSong })
          emitChat(`${MEMBERS[0].nickname} UP了：《${item.songInfo.title}》`, MEMBERS[0], {
            msgType: 2, interactType: 0, resourceInfo: item.songInfo,
          })
          emitPlayback(true)
        }
      } else if (op === 3) {
        // 点赞：只给目标歌曲 zanCnt+1，不加入个人红心（红心走 op=5 + song/like）
        const target = resolveSongTarget(songId, bizId)
        emitSongOp(3, target)
        const title = target.song.title
        emitChat(`${MEMBERS[0].nickname} 表示《${title}》唱到心坎里`, MEMBERS[0], {
          msgType: 1,
          interactType: 3,
          resourceInfo: target.entry.songInfo,
          mainStateText: `${MEMBERS[0].nickname}点赞了歌曲《${title}》`,
        })
      } else if (op === 5) {
        // 红心广播：demo 里同步加入 likedIds；真实上游还需单独调 song/like
        const target = resolveSongTarget(songId, bizId)
        likedIds.add(target.song.id)
        syncLikedFlag(target.song.id, true)
        emitSongOp(5, target)
        const title = target.song.title
        emitChat(`${MEMBERS[0].nickname}红心了：《${title}》`, MEMBERS[0], {
          msgType: 1,
          interactType: 5,
          resourceInfo: target.entry.songInfo,
          mainStateText: `${MEMBERS[0].nickname}红心了：《${title}》`,
        })
      } else if (op === 7) {
        queue = queue.filter((e, i) => i === 0 || (e.songInfo.resourceId !== String(songId) && e.songInfo.bizId !== String(bizId)))
        version += 1
        emitPlayback(true)
      } else {
        emitSongOp(op)
      }
      return { code: 200, data: { result: true } }
    },
    'listentogether/multi/chat/send': ({ text, msg, emoji }) => {
      const content = String(text || msg || '').trim()
      let emojiObj = emoji
      if (typeof emoji === 'string') {
        try { emojiObj = JSON.parse(emoji) } catch { emojiObj = null }
      }
      if (content) emitChat(content, MEMBERS[0], emojiObj ? { emoji: emojiObj } : {})
      return { code: 200, data: { result: true } }
    },
    'listentogether/multi/match/ack': () => ({ code: 200, data: { success: true } }),
    'listentogether/multi/match/exit': () => ({ code: 200, data: { success: true } }),
    // 退出房间后的「听歌记录」H5 接口（mp.music.163.com/.../result.html 调 /multi/record）
    'listentogether/multi/record': () => {
      // 演示用：已播优先，不够 3 首用即将播的补齐
      const pop = [...played, ...queue].slice(0, 3).map((entry, i) => ({
        songName: entry.songInfo.title,
        artistNames: entry.songInfo.artistName,
        picUrl: entry.songInfo.coverUrl,
        listenUserCnt: 6 - i,
        likeCnt: 22 - i * 8,
      }))
      return {
        code: 200,
        data: {
          totalUserCount: onlineCount,
          popSongSource: 'OWNER',
          user: { avatarUrl: MEMBERS[0].avatar, nickname: MEMBERS[0].nickname },
          listenUserList: MEMBERS.slice(1, 8).map((m) => ({ uid: m.uid, nickname: m.nickname, avatarUrl: m.avatar })),
          popSongDTOList: pop,
          totalRcmdSongCount: 3,
          totalLikeCount: 42,
          totalCollectCount: 5,
          totalSongCount: Math.max(played.length, 1),
          sendZanCount: 2,
          listenTime: 27 * 60 * 1000,
        },
      }
    },
  }

  // 适配 fork demo 的额外只读接口：落地页预览与匹配轮询（离线模式用）
  routes['listentogether/multi/landing/info'] = () => {
    const cur = currentSong()
    return {
      code: 200,
      data: {
        roomStatus: 'AVAILABLE',
        inviter: { uid: MEMBERS[0].uid, nickname: MEMBERS[0].nickname, avatar: MEMBERS[0].avatar },
        others: MEMBERS.slice(1, 5).map((m) => ({ uid: m.uid, nickname: m.nickname, avatar: m.avatar })),
        roomCreator: { userId: MEMBERS[0].uid, nickname: MEMBERS[0].nickname, avatarUrl: MEMBERS[0].avatar },
        totalUserNums: onlineCount,
        songData: cur ? { id: Number(cur.id), name: cur.name, duration: cur.duration } : null,
        expire: -2,
      },
    }
  }
  routes['listentogether/multi/match/poll'] = () => ({ code: 200, data: { events: [] } })

  async function request(route, params = {}) {
    const tSend = Date.now()
    const handler = routes[route]
    if (!handler) {
      const error = new Error(`演示模式暂未模拟该接口：${route}`)
      error.code = 501
      error.tSend = tSend
      error.tRecv = tSend
      throw error
    }
    const body = handler(params)
    const tRecv = Date.now() + 12 // 模拟一次轻量 RTT
    return { body, tSend, tRecv }
  }

  return {
    request,
    catalog: CATALOG,
    members: MEMBERS,
    start() {
      if (timer) return
      emitPlayback(true)
      emitMembers()
      timer = setInterval(tick, tickMs)
    },
    stop() {
      if (timer) clearInterval(timer)
      timer = null
    },
    /** 人为让服务端进度跳 N 秒，持续 8 秒，用来演示硬 seek 纠偏。 */
    injectDrift(seconds) {
      driftInjection = Math.round(seconds * 1000)
      driftExpireAt = Date.now() + 8000
      emitPlayback(true)
    },
    /** 模拟一位成员加入/离开。 */
    toggleMember() {
      onlineCount = onlineCount > 8 ? onlineCount - 1 : onlineCount + 1
      emitMembers()
    },
    /** 强制切到下一首。 */
    nextSong() {
      advanceSong()
    },
    get state() {
      return {
        roomId,
        chatRoomId,
        onlineCount,
        version,
        driftInjection: driftInjection / 1000,
        hasAdvanced,
        queueLength: queue.length,
      }
    },
  }
}
