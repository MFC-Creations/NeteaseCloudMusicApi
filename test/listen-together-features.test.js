const assert = require('assert')

let lyrics
let songOp
let picker
let memberCard
let media
let model
let storeMod
let playerMod

try {
  lyrics = require('../public/listen_together_multi/js/lyrics.mjs')
  songOp = require('../public/listen_together_multi/js/song-op.mjs')
  picker = require('../public/listen_together_multi/js/picker-songs.mjs')
  memberCard = require('../public/listen_together_multi/js/member-card.mjs')
  media = require('../public/listen_together_multi/js/media.mjs')
  model = require('../public/listen_together_multi/js/room-model.mjs')
  storeMod = require('../public/listen_together_multi/js/room-store.mjs')
  playerMod = require('../public/listen_together_multi/js/player.mjs')
} catch (error) {
  const dynamicImport = new Function('specifier', 'return import(specifier)')
  before(async () => {
    lyrics = await dynamicImport(
      '../public/listen_together_multi/js/lyrics.mjs',
    )
    songOp = await dynamicImport(
      '../public/listen_together_multi/js/song-op.mjs',
    )
    picker = await dynamicImport(
      '../public/listen_together_multi/js/picker-songs.mjs',
    )
    memberCard = await dynamicImport(
      '../public/listen_together_multi/js/member-card.mjs',
    )
    media = await dynamicImport('../public/listen_together_multi/js/media.mjs')
    model = await dynamicImport(
      '../public/listen_together_multi/js/room-model.mjs',
    )
    storeMod = await dynamicImport(
      '../public/listen_together_multi/js/room-store.mjs',
    )
    playerMod = await dynamicImport(
      '../public/listen_together_multi/js/player.mjs',
    )
  })
}

describe('歌词解析 parseLrc：兼容 YRC 逐行 JSON 与标准 LRC', () => {
  it('parses /lyric/new YRC JSON lines ({"t":...,"c":[{"tx":...}]})', () => {
    const yrc = [
      '{"t":-1,"c":[{"tx":"作曲: "},{"tx":"Yaw Ni"}]}',
      '{"t":0,"c":[{"tx":"第一句"}]}',
      '{"t":12500,"c":[{"tx":"第二句"}]}',
    ].join('\n')
    const lines = lyrics.parseLrc(yrc)
    assert.strictEqual(lines.length, 3)
    assert.strictEqual(lines[0].time, -1)
    assert.strictEqual(lines[0].content, '作曲: Yaw Ni')
    assert.strictEqual(lines[1].time, 0)
    assert.strictEqual(lines[2].time, 12500)
    assert.strictEqual(lines[2].content, '第二句')
    assert.strictEqual(lyrics.activeLine(lines, 12000), 1)
    assert.strictEqual(lyrics.activeLine(lines, 12500), 2)
  })

  it('parses standard LRC with multiple tags and merges translations', () => {
    const lrc = '[00:00.00][00:10.00]重复副歌\n[00:05.50]中间句'
    const trans = '[00:05.53]中间句翻译\n[00:10.00]副歌翻译'
    const lines = lyrics.parseLrc(lrc, trans)
    assert.deepStrictEqual(
      lines.map((l) => l.time),
      [0, 5500, 10000],
    )
    assert.strictEqual(lines[1].translation, '中间句翻译')
    assert.strictEqual(lines[2].content, '重复副歌')
  })

  it('does not produce fake single-line JSON text for non-lyric junk', () => {
    assert.deepStrictEqual(
      lyrics.parseLrc('{"t":0,"c":[{"tx":"只有一句"}]}').length,
      1,
    )
  })
})

describe('song/operate 目标解析 resolveSongOpTarget', () => {
  const view = { nowPlaying: { songId: '111', songBizId: '9001' } }

  it('operate=4 切歌定位服务端当前曲，而不是本地 ahead 显示的下一首', () => {
    const target = songOp.resolveSongOpTarget({
      operate: 4,
      view,
      displayed: { songId: '222', songBizId: '9002' },
      requested: { songId: '333', bizId: '9003' },
    })
    assert.deepStrictEqual(target, { songId: '111', bizId: '9001' })
  })

  it('加歌 bizId 为空；顶歌/删歌用行上的 songId/bizId；点赞用服务端当前曲', () => {
    assert.deepStrictEqual(
      songOp.resolveSongOpTarget({
        operate: 1,
        view,
        requested: { songId: '555' },
      }),
      { songId: '555', bizId: '' },
    )
    assert.deepStrictEqual(
      songOp.resolveSongOpTarget({
        operate: 2,
        view,
        requested: { songId: '666', bizId: '9666' },
      }),
      { songId: '666', bizId: '9666' },
    )
    assert.deepStrictEqual(songOp.resolveSongOpTarget({ operate: 3, view }), {
      songId: '111',
      bizId: '9001',
    })
  })
})

describe('选歌归一化 / 推荐置顶合并 / 成员卡 / 图片尺寸', () => {
  it('normalizeRcmdList 兼容裸数组 data（真实形状）与 songData.artists/album', () => {
    const body = {
      code: 200,
      data: [
        {
          songData: {
            id: 11,
            name: '推荐A',
            artists: [{ name: '歌手甲' }],
            album: { picUrl: 'http://cover-a.jpg' },
          },
          rcmdTag: '大家可能喜欢',
        },
        {
          songData: {
            id: 11,
            name: '重复',
          },
        },
      ],
    }
    const list = picker.normalizeRcmdList(body)
    assert.strictEqual(list.length, 1)
    assert.strictEqual(list[0].id, '11')
    assert.strictEqual(list[0].artists[0].name, '歌手甲')
    assert.strictEqual(list[0].coverUrl, 'http://cover-a.jpg')
    assert.strictEqual(list[0].rcmdTag, '大家可能喜欢')
  })

  it('mergeRcmdWithTracks 把推荐置顶并去重歌单里的重叠项', () => {
    const merged = picker.mergeRcmdWithTracks(
      [{ id: '1', name: 'R1' }],
      [
        { id: '1', name: '重复R1' },
        { id: '2', name: 'T2' },
        { id: '2', name: '重复T2' },
      ],
    )
    assert.deepStrictEqual(
      merged.map((s) => s.id),
      ['1', '2'],
    )
  })

  it('normalizeMemberInfo 区分成员累计统计与歌曲 status（0=待播，其余已播）', () => {
    const body = {
      code: 200,
      data: {
        multiLtRoomUserDTO: {
          userId: '42',
          nickname: '某成员',
          rcmdSongCount: 15,
          likeCount: 99,
        },
        songInfoVo: {
          songLists: [
            {
              status: 0,
              songInfo: { resourceId: 1, title: '待播1', upCnt: 3 },
            },
            {
              status: 2,
              songInfo: { resourceId: 2, title: '已播1', zanCnt: 8 },
            },
          ],
        },
      },
    }
    const info = memberCard.normalizeMemberInfo(body)
    assert.strictEqual(info.user.rcmdSongCount, 15)
    assert.strictEqual(info.user.likeCount, 99)
    assert.strictEqual(info.waiting.length, 1)
    assert.strictEqual(info.played.length, 1)
    assert.strictEqual(info.played[0].zanCnt, 8)
  })

  it('imgUrl 给网易云图片追加 param 尺寸参数', () => {
    assert.ok(
      media
        .imgUrl('https://p1.music.126.net/hash/1.jpg', 100)
        .includes('param=100y100'),
    )
    assert.strictEqual(
      media.imgUrl('data:image/svg+xml;utf8,abc', 100),
      'data:image/svg+xml;utf8,abc',
    )
  })
})

describe('room-model 增量改进（采样时刻 / 去重 / 乐观聊天 / 歌词守卫）', () => {
  it('心跳 playedTime 不变时也刷新 sampledAt（不重复外推）', () => {
    const room = model.createRoom()
    model.applyHeartbeat(
      room,
      {
        code: 200,
        data: {
          roomPlaySongInfo: {
            version: 1,
            playedTime: 10000,
            playSong: { songId: 1, songBizId: 10 },
          },
        },
      },
      { now: 1000 },
    )
    assert.strictEqual(room.playback.sampledAt, 1000)
    model.applyHeartbeat(
      room,
      {
        code: 200,
        data: {
          roomPlaySongInfo: {
            version: 1,
            playedTime: 10000,
            playSong: { songId: 1, songBizId: 10 },
          },
        },
      },
      { now: 2000 },
    )
    assert.strictEqual(room.playback.sampledAt, 2000)
  })

  it('换歌清空旧 songMeta，且晚到的旧歌 /song/detail 响应被丢弃', () => {
    const room = model.createRoom()
    model.applyHeartbeat(
      room,
      {
        code: 200,
        data: {
          roomPlaySongInfo: {
            version: 1,
            playedTime: 1000,
            songDuration: 100000,
            playSong: { songId: 1, songBizId: 10 },
          },
        },
      },
      { now: 1000 },
    )
    model.applySongMeta(room, { name: '歌1' }, { songId: '1' })
    assert.strictEqual(room.playback.songMeta.title, '歌1')

    // 服务端切到 songId=2
    model.applyHeartbeat(
      room,
      {
        code: 200,
        data: {
          roomPlaySongInfo: {
            version: 2,
            playedTime: 0,
            songDuration: 200000,
            playSong: { songId: 2, songBizId: 20 },
          },
        },
      },
      { now: 2000 },
    )
    assert.strictEqual(room.playback.songMeta, null)
    assert.strictEqual(room.meta.flags.songMetaMissing, true)

    // 上一首歌迟到的 song/detail 回来 → 忽略
    const r = model.applySongMeta(room, { name: '歌1' }, { songId: '1' })
    assert.ok(r.skipped.length > 0)
    assert.strictEqual(room.playback.songMeta, null)
  })

  it('30008 旧版本 / 更小 playedTime 不会把版本和进度倒拉回去', () => {
    const room = model.createRoom()
    room.roomId = 'r_1'
    room.playback.song = { songId: '1', songBizId: '10' }
    room.playback.version = 10
    room.playback.playedTime = 50000
    model.applyImMessage(
      room,
      {
        time: 1000,
        custom: {
          serverExt: {
            type: 30008,
            songBizId: '10',
            version: 9,
            playedTime: 1000,
            zanCnt: 7,
            roomId: 'r_1',
          },
        },
      },
      { now: 1000 },
    )
    assert.strictEqual(room.playback.version, 10)
    assert.strictEqual(room.playback.playedTime, 50000)
    assert.strictEqual(room.playback.zanCnt, 7)
  })

  it('历史与 IM 用 serverExt.msgId 精确合并；同文本不同 msgId 不误合并', () => {
    const room = model.createRoom()
    room.roomId = 'r_1'
    model.applyImMessage(
      room,
      {
        chatroomId: '1',
        idClient: 'rand-client-a',
        from: '9',
        time: 100000,
        type: 'text',
        text: '同一句',
        custom: {
          serverExt: {
            msgId: 888001,
            userId: 9,
            nickname: '甲',
            roomId: 'r_1',
          },
        },
      },
      { now: 100000 },
    )
    model.applyChatHistory(room, {
      code: 200,
      data: {
        records: [
          {
            msgId: null,
            messageId: null,
            sendUid: 9,
            nickname: '甲',
            sendTime: 100000,
            msgType: 0,
            serverExt: { msgId: 888001, nickname: '甲' },
            imChatRoomMsgBody: { text: '同一句' },
          },
          {
            msgId: null,
            sendUid: 9,
            nickname: '甲',
            sendTime: 100500,
            msgType: 0,
            serverExt: { msgId: 888002, nickname: '甲' },
            imChatRoomMsgBody: { text: '同一句' },
          },
        ],
      },
    })
    assert.strictEqual(room.chat.messages.length, 2)
    assert.ok(room.chat.messages.every((m) => m.id))
  })

  it('IM latin1 乱码通过 fixMojibake 还原成中文', () => {
    const room = model.createRoom()
    const chinese = '晚上好'
    const mojibake = Buffer.from(chinese, 'utf8').toString('latin1')
    model.applyImMessage(
      room,
      {
        from: '9',
        time: 1000,
        type: 'text',
        text: mojibake,
        custom: JSON.stringify({
          serverExt: { msgId: 12345, nickname: mojibake, roomId: 'r_1' },
        }),
      },
      { now: 1000 },
    )
    assert.strictEqual(room.chat.messages[0].text, chinese)
    assert.strictEqual(room.chat.messages[0].nickname, chinese)
  })

  it('localChat 乐观上屏 → 真实回声替换（无重复），失败可 removeLocalChat', () => {
    const store = storeMod.createStore()
    store.apply('localChat', {
      message: { id: 'local_1', uid: '9', text: '测试', ts: 1000 },
    })
    assert.strictEqual(store.room.chat.messages.length, 1)
    assert.strictEqual(store.room.chat.messages[0].pending, true)

    store.apply('chat', {
      code: 200,
      data: {
        records: [
          {
            sendUid: 9,
            sendTime: 1050,
            serverExt: { msgId: 777 },
            imChatRoomMsgBody: { text: '测试' },
          },
        ],
      },
    })
    assert.strictEqual(store.room.chat.messages.length, 1)
    assert.strictEqual(store.room.chat.messages[0].id, '777')
    assert.strictEqual(Boolean(store.room.chat.messages[0].pending), false)

    store.apply('localChat', {
      message: { id: 'local_2', uid: '9', text: '会撤回', ts: 2000 },
    })
    store.apply('localChatRemove', { id: 'local_2' })
    assert.strictEqual(store.room.chat.messages.length, 1)
  })

  it('解析置顶消息 pinnedMessage 与分页游标 more/cursor，selectView 不外推过期样本', () => {
    const room = model.createRoom()
    model.applyChatHistory(
      room,
      {
        code: 200,
        data: {
          records: [],
          pinnedMessage: {
            nickname: '房主',
            imChatRoomMsgBody: { text: '公约' },
          },
          page: { size: 50, cursor: 'cursor_older', more: true },
        },
      },
      { now: 1000 },
    )
    assert.strictEqual(room.pinnedMessage.text, '公约')
    assert.strictEqual(room.chat.cursor, 'cursor_older')
    assert.strictEqual(room.chat.more, true)

    room.playback.playedTime = 10000
    room.playback.sampledAt = 10000
    room.playback.sampledRtt = 0
    const view = model.selectView(room, 60000)
    // 样本距今 50s（>15s）→ 不再线性外推 50s
    assert.strictEqual(view.nowPlaying.playedTime, 10000)
  })
})

describe('player：切歌跳尾守卫、音频源隔离与本地 15s 宽限窗口', () => {
  class FakeAudio {
    constructor() {
      this.src = ''
      this.currentTime = 0
      this.duration = 0
      this.volume = 0.8
      this.listeners = {}
      this.playCalls = 0
    }
    addEventListener(type, fn) {
      if (!this.listeners[type]) this.listeners[type] = []
      this.listeners[type].push(fn)
    }
    emit(type) {
      for (const fn of this.listeners[type] || []) fn()
    }
    async play() {
      this.playCalls++
    }
    pause() {}
    destroy() {}
  }

  async function makeTestPlayer() {
    const fakeAudio = new FakeAudio()
    const prevAudio = globalThis.Audio
    globalThis.Audio = function AudioCtor() {
      return fakeAudio
    }
    try {
      const api = {
        songUrl: async () => ({
          code: 200,
          data: [{ url: 'https://cdn/x.mp3' }],
        }),
      }
      const player = playerMod.createPlayer({ api })
      fakeAudio.duration = 200
      return {
        player,
        fakeAudio,
        restore: () => (globalThis.Audio = prevAudio),
      }
    } catch (e) {
      globalThis.Audio = prevAudio
      throw e
    }
  }

  it('服务端给的是旧歌采样时 align 直接 skip（切歌跳尾守卫）', async () => {
    const { player, fakeAudio, restore } = await makeTestPlayer()
    try {
      await player.applyModel({
        nowPlaying: {
          songId: '1',
          songBizId: '10',
          title: '旧歌',
          playedTime: 195000,
        },
        queue: [{ songId: '2', bizId: '20', title: '新歌' }],
        queueComplete: true,
      })
      player.state.playing = true
      // 模拟本地自然播完自动切到 index=1 的新歌（音频 urlSongId 也已是新歌）
      await player.playAt(1)
      assert.strictEqual(player.state.playlist[player.state.index].songId, '2')
      fakeAudio.currentTime = 1
      fakeAudio.duration = 200
      const result = player.align({
        song: { songId: '1', songBizId: '10' },
        playedTime: 195000,
        sampledAt: Date.now(),
        sampledRtt: 0,
      })
      assert.strictEqual(result.action, 'skip')
      assert.strictEqual(result.reason, 'song-mismatch')
      assert.strictEqual(fakeAudio.currentTime, 1, '新歌进度不应被旧歌采样改写')
    } finally {
      restore()
    }
  })

  it('本地播完自动切歌后的 15s 内：旧快照不拉回，服务端切到别的歌立即跟随', async () => {
    const { player, restore } = await makeTestPlayer()
    try {
      await player.applyModel({
        nowPlaying: {
          songId: '1',
          songBizId: '10',
          title: '第一首',
          playedTime: 50000,
        },
        queue: [
          { songId: '1', bizId: '10', title: '第一首' },
          { songId: '2', bizId: '20', title: '第二首' },
          { songId: '3', bizId: '30', title: '第三首' },
        ],
        queueComplete: true,
      })
      // 本地自然播完第 1 首 → 进第 2 首并开宽限窗口
      player.audio.emit('ended')
      await new Promise((r) => setTimeout(r, 20))
      assert.strictEqual(player.state.playlist[player.state.index].songId, '2')

      // 服务端还停在第 1 首（旧快照）→ 忽略
      await player.applyModel({
        nowPlaying: { songId: '1', songBizId: '10', title: '第一首' },
        queue: [{ songId: '2', bizId: '20', title: '第二首' }],
        queueComplete: true,
      })
      assert.strictEqual(
        player.state.playlist[player.state.index].songId,
        '2',
        '宽限期内服务端旧歌快照不应把本地拉回第一首',
      )

      // 服务端直接切到第 3 首（别的歌）→ 立即跟随
      await player.applyModel({
        nowPlaying: { songId: '3', songBizId: '30', title: '第三首' },
        queue: [{ songId: '3', bizId: '30', title: '第三首' }],
        queueComplete: true,
      })
      assert.strictEqual(
        player.state.playlist[player.state.index].songId,
        '3',
        '服务端主动切到第三首应立即跟随',
      )
    } finally {
      restore()
    }
  })
})
