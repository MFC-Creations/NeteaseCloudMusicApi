const assert = require('assert')

// 房间模型是 ESM（.mjs，浏览器原生 import）。Node 22.12+ 支持 require(esm)，
// 更老的 Node 退回动态 import（用 Function 构造，避开 espower 的解析器）。
let model
let storeModule
let sync
try {
  model = require('../public/listen_together_multi/js/room-model.mjs')
  storeModule = require('../public/listen_together_multi/js/room-store.mjs')
  sync = require('../public/listen_together_multi/js/sync.mjs')
} catch (error) {
  const dynamicImport = new Function('specifier', 'return import(specifier)')
  before(async () => {
    model = await dynamicImport(
      '../public/listen_together_multi/js/room-model.mjs',
    )
    storeModule = await dynamicImport(
      '../public/listen_together_multi/js/room-store.mjs',
    )
    sync = await dynamicImport('../public/listen_together_multi/js/sync.mjs')
  })
}

// 实测快照样本（好友私房 / 好友公房 / 匹配房三类的字段形状一致）
const snapshotBody = (bizType, roomId, chatRoomId) => ({
  code: 200,
  data: {
    status: 'RECONNECT_SUCCESS',
    multiLtRoomSnapshot: {
      roomId,
      multiRoomInfoDTO: {
        creatorId: 12625392267,
        firstUserId: 12625392267,
        roomId,
        chatRoomId,
        roomType: 'MULTI_MATCH_SONG',
        roomBizType: bizType,
        roomClosed: false,
      },
      multiLtRoomUserAgg: {
        onlineNums: 11,
        onlineUserInfos: [
          { uid: 1904464802, nickname: '酮Voo', avatar: 'http://x/1.jpg' },
          {
            uid: 12354583577,
            nickname: 'Yalvindortheris',
            avatar: 'http://x/2.jpg',
          },
        ],
        playingSongRcmd: { uid: 8415225158, nickname: '就我名字特殊' },
        version: 685,
        currentSongBizId: 1440248038,
        nextSongBizId: 1440295655,
        nextText: '正在一起听 %s 推荐的歌',
        nextSongRcmd: { uid: 1612448668, nickname: 'Vexvolt' },
        text: '正在一起听 %s 推荐的歌',
      },
      roomPlaySongInfo: {
        startTime: 1798776552504,
        playedTime: 62065,
        songDuration: 481500,
        playSong: {
          songId: 2077114452,
          songBizId: 1440248038,
          songRcmdUid: 8415225158,
          rcmdType: 2,
          songRelationId: 168911817,
        },
        playingSongZanCnt: 1,
        waitSongCount: 21,
        nextSongs: [
          { songId: 2098481937, songBizId: 1440295655, rcmdUid: 1612448668 },
        ],
        version: 685,
        roomBizType: bizType,
      },
      roomTagList: ['电子', '流行'],
    },
    nextAddSongDuration: 0,
    realOnlineTime: 30,
    multiRoomPermission: {
      addSong: true,
      switchSong: true,
      topSong: true,
      specialOperate: false,
    },
  },
})

describe('room model · status snapshot', () => {
  it('applies identity, playback, members and permissions', () => {
    const room = model.createRoom()
    const result = model.applyStatusSnapshot(
      room,
      snapshotBody(2, 'room_1', '17132099443'),
      { now: 1000, source: 'status/get' },
    )

    assert.ok(result.changed.length > 0)
    assert.strictEqual(room.roomId, 'room_1')
    assert.strictEqual(room.chatRoomId, '17132099443')
    assert.strictEqual(room.roomType, 'MULTI_MATCH_SONG')
    assert.strictEqual(room.roomBizType, 2)
    assert.strictEqual(room.closed, false)
    assert.strictEqual(room.playback.song.songId, '2077114452')
    assert.strictEqual(room.playback.song.songBizId, '1440248038')
    assert.strictEqual(room.playback.playedTime, 62065)
    assert.strictEqual(room.playback.version, 685)
    assert.strictEqual(room.playback.zanCnt, 1)
    assert.strictEqual(room.playback.waitSongCount, 21)
    assert.strictEqual(room.members.onlineCount, 11)
    assert.strictEqual(room.tags.join(','), '电子,流行')
    assert.strictEqual(room.permissions.addSong, true)
    assert.strictEqual(room.specialOperate, false)
    assert.strictEqual(room.cooldown.remaining, 0)
    assert.strictEqual(room.meta.sources.playback.source, 'status/get')
  })

  it('marks the member list as partial when it comes from a snapshot', () => {
    const room = model.createRoom()
    model.applyStatusSnapshot(room, snapshotBody(1, 'room_2', '17136079957'))
    assert.strictEqual(room.meta.flags.membersPartial, true)
    assert.strictEqual(room.members.complete, false)
    assert.strictEqual(room.members.list.length, 2)
  })

  it('resolves the %s placeholder in the room texts', () => {
    const room = model.createRoom()
    model.applyStatusSnapshot(room, snapshotBody(2, 'room_3', '17136048096'))
    assert.strictEqual(room.texts.current, '正在一起听 就我名字特殊 推荐的歌')
    assert.strictEqual(room.texts.next, '正在一起听 Vexvolt 推荐的歌')
  })

  it('ignores a snapshot whose playback version is older', () => {
    const room = model.createRoom()
    model.applyStatusSnapshot(room, snapshotBody(2, 'room_4', '17132099443'))
    const before = room.playback.playedTime

    const stale = snapshotBody(2, 'room_4', '17132099443')
    stale.data.multiLtRoomSnapshot.roomPlaySongInfo.version = 100
    stale.data.multiLtRoomSnapshot.roomPlaySongInfo.playedTime = 1
    const result = model.applyStatusSnapshot(room, stale)

    assert.ok(result.skipped.length > 0)
    assert.strictEqual(room.playback.playedTime, before)
    assert.strictEqual(room.playback.version, 685)
  })
})

describe('room model · heartbeat', () => {
  it('updates the playback and the cooldown', () => {
    const room = model.createRoom()
    model.applyStatusSnapshot(room, snapshotBody(2, 'room_5', '17132099443'))
    const result = model.applyHeartbeat(
      room,
      {
        code: 200,
        data: {
          roomPlaySongInfo: {
            version: 686,
            playedTime: 63000,
            songDuration: 481500,
            playSong: { songId: 2077114452, songBizId: 1440248038 },
            playingSongZanCnt: 2,
            waitSongCount: 21,
          },
          nextAddSongDuration: 42,
          roomInfoDTO: { roomClosed: false },
        },
      },
      { now: 2000 },
    )

    assert.ok(result.changed.includes('playback.playedTime'))
    assert.strictEqual(room.playback.playedTime, 63000)
    assert.strictEqual(room.playback.version, 686)
    assert.strictEqual(room.cooldown.remaining, 42)
    assert.strictEqual(room.cooldown.sampledAt, 2000)
  })
})

describe('room model · queue', () => {
  it('replaces the queue and marks it complete', () => {
    const room = model.createRoom()
    model.applyStatusSnapshot(room, snapshotBody(2, 'room_6', '17132099443'))
    const result = model.applyQueue(
      room,
      {
        code: 200,
        data: {
          songLists: [
            {
              songInfo: {
                resourceId: 2098481937,
                bizId: 1440295655,
                title: 'the bird',
                artistName: ['irukanotane'],
                coverUrl: 'http://cover',
                upCnt: 2,
              },
              rcmdUid: 1612448668,
              nickname: 'Vexvolt',
              liked: false,
            },
            {
              songInfo: {
                resourceId: 2077114452,
                bizId: 1440248038,
                title: '当前播放的歌',
              },
              rcmdUid: 8415225158,
            },
          ],
          page: { more: false, cursor: '20' },
        },
      },
      { now: 3000 },
    )

    assert.ok(result.changed.includes('queue.items'))
    assert.strictEqual(room.queue.complete, true)
    assert.strictEqual(room.meta.flags.queuePartial, false)
    assert.strictEqual(room.queue.items.length, 2)
    assert.strictEqual(room.queue.items[0].title, 'the bird')
    assert.deepStrictEqual(room.queue.items[0].artists, ['irukanotane'])
    assert.strictEqual(room.queue.cursor, '20')

    // 视图里要把当前播放的歌从待播列表里剔掉
    const view = model.selectView(room)
    assert.strictEqual(view.queue.length, 1)
    assert.strictEqual(view.queue[0].songId, '2098481937')
  })
})

describe('room model · members', () => {
  it('marks the member list complete', () => {
    const room = model.createRoom()
    model.applyStatusSnapshot(room, snapshotBody(2, 'room_7', '17132099443'))
    model.applyMembers(
      room,
      {
        code: 200,
        data: {
          userList: [
            { uid: 1904464802, nickname: '酮Voo' },
            { uid: 1904464803, nickname: '新人' },
          ],
          onlineNums: 12,
        },
      },
      { now: 4000 },
    )

    assert.strictEqual(room.members.complete, true)
    assert.strictEqual(room.meta.flags.membersPartial, false)
    assert.strictEqual(room.members.list.length, 3)
    assert.strictEqual(room.members.onlineCount, 12)
  })
})

describe('room model · im messages (真实帧)', () => {
  // 以下三个 fixture 是 2027-01-01 实采的云信聊天室帧（私房，聊天 + 播放 + 成员）
  const roomId = 'b9cb982e7408497d9e07966d589a1975_1798781054310'

  const chatFrame = {
    chatroomId: '17136408284',
    idClient: '685913658c2046e999f1fa06d7de3ffc',
    from: '12625392267',
    fromNick: 'probe',
    custom: JSON.stringify({
      serverExt: {
        gender: 1,
        avatarUrl: 'http://p1.music.126.net/a.jpg',
        nickname: 'XSlimeWazReal',
        msgId: 20906520199,
        isAnnualReportLottery: false,
        userId: 12625392267,
      },
      appName: 'music',
      clientExt: {
        bizType: 'listenTogether',
        ltType: 'MULTI_MATCH_SONG',
        roomId,
      },
      clientInfo: { anticheatToken: 'token' },
      msgTag: { msgUserSource: null, userMsgGenerationMode: null },
    }),
    time: 1798781055406,
    type: 'text',
    text: '来自采集脚本的测试消息 1798781055044',
  }

  const playbackFrame = {
    chatroomId: '17136408284',
    idClient: '7e422ca667fc4ddc8cbbf8aef176168e',
    from: '12625392267',
    custom: JSON.stringify({
      serverExt: {
        type: 30000,
        bizType: 3,
        id: 0,
        content: {
          serverSeq: 1798781084550,
          cantShowInSongPlay: true,
          ignoreUserIds: [],
          onlyCanSeeUserIds: null,
          roomId,
          startTime: 1798781054445,
          playedTime: 30103,
          songDuration: 217846,
          playSong: {
            songId: 3468568235,
            songBizId: 1440348523,
            alg: '',
            songRcmdUid: 12625392267,
            rcmdType: 1,
            songRelationId: 168910901,
          },
          nextSongs: [
            {
              songId: 3468568235,
              songBizId: 1440348523,
              songRcmdUid: 12625392267,
              rcmdType: 1,
            },
          ],
          waitSongCount: 2,
          version: 3,
          forceSync: true,
        },
      },
      appName: 'music',
      clientExt: {
        bizType: 'listenTogether',
        ltType: 'MULTI_MATCH_SONG',
        roomId,
      },
    }),
    time: 1798781084550,
  }

  const membersFrame = {
    chatroomId: '17136408284',
    idClient: 'eae80b4fef1446149b00ed2b5c836c16',
    from: '12625392267',
    custom: JSON.stringify({
      serverExt: {
        type: 30005,
        bizType: 3,
        content: {
          serverSeq: 1798781084555,
          roomId,
          onlineNums: 1,
          onlineUserInfos: [
            {
              uid: 12625392267,
              avatar: 'http://p4.music.126.net/b.jpg',
              nickname: 'XSlimeWazReal',
            },
          ],
          text: '正在等待好友加入...',
          playingSongRcmd: { uid: 12625392267, nickname: 'XSlimeWazReal' },
          version: 3,
          currentSongBizId: 1440348523,
          nextSongBizId: 1440348523,
          nextText: '正在一起听',
        },
      },
      appName: 'music',
      clientExt: {
        bizType: 'listenTogether',
        ltType: 'MULTI_MATCH_SONG',
        roomId,
      },
    }),
    time: 1798781084555,
  }

  it('applies the chat frame: the text lives at the top level', () => {
    const room = model.createRoom()
    room.roomId = roomId
    const result = model.applyImMessage(room, chatFrame, { now: 1798781055406 })

    assert.ok(result.changed.includes('chat.messages'))
    assert.strictEqual(room.chat.messages.length, 1)
    assert.strictEqual(
      room.chat.messages[0].text,
      '来自采集脚本的测试消息 1798781055044',
    )
    assert.strictEqual(room.chat.messages[0].uid, '12625392267')
    assert.strictEqual(room.chat.messages[0].ts, 1798781055406)
  })

  it('applies the playback frame: the payload is serverExt.content', () => {
    const room = model.createRoom()
    room.roomId = roomId
    const result = model.applyImMessage(room, playbackFrame, {
      now: 1798781084550,
    })

    assert.ok(result.changed.includes('playback.song'))
    assert.strictEqual(room.playback.song.songId, '3468568235')
    assert.strictEqual(room.playback.song.songBizId, '1440348523')
    assert.strictEqual(room.playback.song.rcmdUid, '12625392267')
    assert.strictEqual(room.playback.playedTime, 30103)
    assert.strictEqual(room.playback.songDuration, 217846)
    assert.strictEqual(room.playback.startedAt, 1798781054445)
    assert.strictEqual(room.playback.waitSongCount, 2)
    assert.strictEqual(room.playback.version, 3)
    assert.strictEqual(room.playback.nextSongs.length, 1)
  })

  it('applies the members frame: online users and room texts', () => {
    const room = model.createRoom()
    room.roomId = roomId
    const result = model.applyImMessage(room, membersFrame, {
      now: 1798781084555,
    })

    assert.ok(result.changed.includes('members.list'))
    assert.strictEqual(room.members.onlineCount, 1)
    assert.strictEqual(room.members.list.length, 1)
    assert.strictEqual(room.members.list[0].nickname, 'XSlimeWazReal')
    assert.strictEqual(room.texts.current, '正在等待好友加入...')
    assert.strictEqual(room.texts.next, '正在一起听')
    assert.strictEqual(room.playback.aggVersion, 3)
  })

  it('drops messages of another room', () => {
    const room = model.createRoom()
    model.applyStatusSnapshot(
      room,
      snapshotBody(2, 'other_room', '17132099443'),
    )
    const result = model.applyImMessage(room, chatFrame, { now: 1798781055406 })

    assert.strictEqual(result.changed.length, 0)
    assert.ok(result.skipped[0].includes('roomId'))
  })

  it('skips unknown message types', () => {
    const room = model.createRoom()
    const result = model.applyImMessage(
      room,
      { custom: JSON.stringify({ serverExt: { type: 99999 } }) },
      { now: 1798781055406 },
    )
    assert.strictEqual(result.changed.length, 0)
    assert.ok(result.skipped[0].includes('99999'))
  })

  it('removes members that left via the im members message', () => {
    const room = model.createRoom()
    model.applyMembers(
      room,
      {
        code: 200,
        data: {
          multiLtRoomUserDTOList: [
            { userId: '1', nickname: '甲' },
            { userId: '2', nickname: '乙' },
          ],
        },
      },
      { now: 1000 },
    )
    model.applyImMessage(
      room,
      {
        msgId: 'm3',
        from: '1',
        custom: JSON.stringify({
          serverExt: {
            type: 30005,
            content: { onlineNums: 1, leaveUserIds: ['2'] },
          },
        }),
      },
      { now: 9500 },
    )

    assert.strictEqual(room.members.list.length, 1)
    assert.strictEqual(room.members.list[0].uid, '1')
    assert.strictEqual(room.members.onlineCount, 1)
  })
})

describe('room model · match event and song meta', () => {
  it('applies a ready match event', () => {
    const room = model.createRoom()
    const result = model.applyMatchEvent(
      room,
      {
        type: 'ready',
        roomId: '494c0f8d663689f6949f143d728f1f46_1798726495197',
        chatRoomId: '17132099443',
        creatorId: 1745189992,
        roomType: 'MULTI_MATCH_SONG',
      },
      { now: 9000 },
    )

    assert.ok(result.changed.includes('match'))
    assert.strictEqual(room.match.type, 'ready')
    assert.strictEqual(room.match.creatorId, '1745189992')
    assert.strictEqual(
      room.roomId,
      '494c0f8d663689f6949f143d728f1f46_1798726495197',
    )
    assert.strictEqual(room.chatRoomId, '17132099443')
  })

  it('fills the song meta and clears the missing flag', () => {
    const room = model.createRoom()
    model.applyStatusSnapshot(room, snapshotBody(2, 'room_11', '17132099443'))
    assert.strictEqual(room.meta.flags.songMetaMissing, true)

    model.applySongMeta(room, {
      title: '晴天',
      artists: [{ name: '周杰伦' }],
      album: { picUrl: 'http://cover' },
      duration: 217846,
    })

    assert.strictEqual(room.playback.songMeta.title, '晴天')
    assert.deepStrictEqual(room.playback.songMeta.artists, ['周杰伦'])
    assert.strictEqual(room.playback.songMeta.coverUrl, 'http://cover')
    assert.strictEqual(room.meta.flags.songMetaMissing, false)
  })
})

describe('room model · describe', () => {
  it('reports missing fields and partial collections', () => {
    const room = model.createRoom()
    model.applyStatusSnapshot(room, snapshotBody(2, 'room_12', '17132099443'))
    const report = model.describe(room)

    assert.ok(report.missing.includes('playback.songMeta'))
    assert.ok(report.missing.includes('queue.items'))
    assert.strictEqual(report.partial.members, true)
    // 只拿到快照时队列只是前 4 首预览，算 partial
    assert.strictEqual(report.partial.queue, true)
    assert.strictEqual(report.sources.identity.source, 'status/get')

    model.applyQueue(room, {
      code: 200,
      data: {
        songLists: [{ songInfo: { resourceId: 1, bizId: 2 } }],
        page: {},
      },
    })
    assert.strictEqual(model.describe(room).partial.queue, false)
  })
})

describe('room store', () => {
  it('routes a polling response into the model and notifies subscribers', () => {
    const store = storeModule.createStore()
    const events = []
    store.subscribe((room, event) => events.push(event))

    store.apply(
      'match',
      {
        code: 200,
        data: {
          events: [
            {
              type: 'ready',
              roomId: 'r_1',
              chatRoomId: '17132099443',
              creatorId: 1745189992,
            },
          ],
        },
      },
      { now: 100 },
    )

    assert.strictEqual(store.room.match.type, 'ready')
    assert.strictEqual(store.room.roomId, 'r_1')
    assert.strictEqual(store.room.chatRoomId, '17132099443')
    assert.strictEqual(events.length, 1)
    assert.ok(events[0].changed.includes('match'))
  })

  it('resets the room', () => {
    const store = storeModule.createStore()
    store.apply('status', snapshotBody(2, 'r_2', '17132099443'))
    assert.ok(store.room.roomId)
    store.reset()
    assert.strictEqual(store.room.roomId, '')
  })
})

describe('room model · real response shapes', () => {
  it('reads members from multiLtRoomUserDTOList and totalUserNum', () => {
    const room = model.createRoom()
    model.applyMembers(
      room,
      {
        code: 200,
        data: {
          totalUserNum: 7,
          multiLtRoomUserDTOList: [
            {
              userId: 12625392267,
              nickname: 'XSlimeWazReal',
              avatarUrl: 'http://x/a.jpg',
              rcmdSongCount: 3,
              likeCount: 12,
              follow: false,
              leave: false,
            },
            { userId: 999, nickname: '已离开', leave: true },
          ],
        },
      },
      { now: 1000 },
    )

    assert.strictEqual(room.members.complete, true)
    assert.strictEqual(room.members.total, 7)
    assert.strictEqual(room.members.list.length, 1)
    assert.strictEqual(room.members.list[0].uid, '12625392267')
    assert.strictEqual(room.members.list[0].rcmdSongCount, 3)
  })

  it('reads the chat text from imChatRoomMsgBody and emoji from clientExt', () => {
    const room = model.createRoom()
    model.applyChatHistory(
      room,
      {
        code: 200,
        data: {
          records: [
            {
              msgId: 'r1',
              uid: 12625392267,
              msgType: 0,
              imChatRoomMsgBody: { text: '晚上好' },
              clientExt: JSON.stringify({ emoji: { emojiName: '开心' } }),
              createTime: 100,
            },
          ],
        },
      },
      { now: 1000 },
    )

    assert.strictEqual(room.chat.messages.length, 1)
    assert.strictEqual(room.chat.messages[0].text, '晚上好')
    assert.strictEqual(room.chat.messages[0].emoji.emojiName, '开心')
  })

  it('removes members that left via the im members message', () => {
    const room = model.createRoom()
    model.applyMembers(
      room,
      {
        code: 200,
        data: {
          multiLtRoomUserDTOList: [
            { userId: '1', nickname: '甲' },
            { userId: '2', nickname: '乙' },
          ],
        },
      },
      { now: 1000 },
    )
    model.applyImMessage(
      room,
      {
        msgId: 'm3',
        from: '1',
        custom: JSON.stringify({
          serverExt: JSON.stringify({
            type: 30005,
            onlineNums: 1,
            leaveUserIds: ['2'],
          }),
        }),
      },
      { now: 9500 },
    )

    assert.strictEqual(room.members.list.length, 1)
    assert.strictEqual(room.members.list[0].uid, '1')
    assert.strictEqual(room.members.onlineCount, 1)
  })

  it('accepts the raw song/detail object', () => {
    const room = model.createRoom()
    model.applyStatusSnapshot(room, snapshotBody(2, 'room_22', '17132099443'))
    model.applySongMeta(room, {
      id: 2077114452,
      name: '晴天',
      artists: [{ name: '周杰伦' }],
      album: { name: '叶惠美', picUrl: 'http://cover' },
      duration: 240000,
    })

    assert.strictEqual(room.playback.songMeta.title, '晴天')
    assert.deepStrictEqual(room.playback.songMeta.artists, ['周杰伦'])
    assert.strictEqual(room.playback.songMeta.coverUrl, 'http://cover')
    assert.strictEqual(room.playback.songMeta.duration, 240000)
  })
})

describe('room model · played songs', () => {
  it('applies the played list', () => {
    const room = model.createRoom()
    const result = model.applyPlayedSongs(
      room,
      {
        code: 200,
        data: {
          songLists: [
            {
              songInfo: {
                resourceId: 3468568235,
                bizId: 1440401898,
                title: 'TIMEOFMYLIFE',
                artistName: ['z u y a'],
                coverUrl: 'http://cover',
                upCnt: 1,
                zanCnt: 2,
              },
              rcmdUid: 12625392267,
              nickname: 'XSlimeWazReal',
              liked: true,
              status: 1,
              playEnd: 217846,
              addTime: 1798779828000,
            },
          ],
          version: 3,
          page: { size: 20, cursor: '0_0', more: false },
        },
      },
      { now: 1000 },
    )

    assert.ok(result.changed.includes('played.items'))
    assert.strictEqual(room.played.complete, true)
    assert.strictEqual(room.played.items.length, 1)
    assert.strictEqual(room.played.items[0].title, 'TIMEOFMYLIFE')
    assert.strictEqual(room.played.items[0].playEnd, 217846)
    assert.strictEqual(room.played.items[0].liked, true)
    assert.strictEqual(room.meta.sources.played.source, 'played/song/list')
    assert.strictEqual(model.selectView(room).played.length, 1)
  })
})

describe('room model · chat history (真实 record)', () => {
  it('reads sendUid / sendTime / imChatRoomMsgBody.text', () => {
    const room = model.createRoom()
    const result = model.applyChatHistory(
      room,
      {
        code: 200,
        data: {
          records: [
            {
              sendUid: 12625392267,
              messageId: null,
              bizType: 'listenTogether',
              ltType: 'MULTI_MATCH_SONG',
              avatarUrl: 'http://p2.music.126.net/a.jpg',
              nickname: 'XSlimeWazReal',
              sendTime: 1798781619355,
              interactType: 0,
              msgType: 0,
              subType: null,
              imChatRoomMsgBody: {
                text: '结构采样 1798781618940',
                mainStateUids: [],
                mainStateText: '结构采样 1798781618940',
              },
              emoji: null,
              onlyCanSeeUserIds: null,
              targetUids: [],
              roomId: 'ee0b25ce1d29b527da722e842feadcef_1798781618666',
              clientExt: {
                bizType: 'listenTogether',
                roomId: 'ee0b25ce1d29b527da722e842feadcef_1798781618666',
                ltType: 'MULTI_MATCH_SONG',
              },
              serverExt: { gender: 1, nickname: 'XSlimeWazReal' },
              msgId: null,
            },
          ],
        },
      },
      { now: 1000 },
    )

    assert.ok(result.changed.includes('chat.messages'))
    assert.strictEqual(room.chat.messages.length, 1)
    const message = room.chat.messages[0]
    assert.strictEqual(message.uid, '12625392267')
    assert.strictEqual(message.nickname, 'XSlimeWazReal')
    assert.strictEqual(message.text, '结构采样 1798781618940')
    assert.strictEqual(message.ts, 1798781619355)
    assert.strictEqual(message.interactType, 0)
    // msgId/messageId 都是 null，去重键要退回 uid+ts+text
    assert.strictEqual(room.chat.messages[0].id, '')
  })
})

describe('room model · 公房 IM 帧（真实）', () => {
  // 2027-01-01 在公房（10 人在听）实采：30008 歌曲操作、30006 标签、互动消息
  const roomId = '494c0f8d663689f6949f143d728f1f46_1798726495197'

  const songOpFrame = {
    chatroomId: '17132099443',
    idClient: 'x',
    from: '8195174324',
    type: 'custom',
    text: '',
    custom: JSON.stringify({
      serverExt: {
        type: 30008,
        bizType: 3,
        id: 0,
        content: {
          serverSeq: 1798782024314,
          roomId,
          songId: 3353550685,
          songBizId: 1440213583,
          zanCnt: 7,
          upCnt: 2,
          redHeart: 1,
          collect: 0,
          playedTime: 301516,
          version: 763,
          opUid: 8195174324,
          operateType: 3,
        },
      },
      clientExt: {},
    }),
  }

  const tagFrame = {
    chatroomId: '17132099443',
    from: '12300472150',
    type: 'custom',
    text: '',
    custom: JSON.stringify({
      serverExt: {
        type: 30006,
        bizType: 3,
        content: {
          serverSeq: 1798782120062,
          roomId,
          tagList: ['电子'],
          version: 764,
        },
      },
      clientExt: {},
    }),
  }

  const interactFrame = {
    chatroomId: '17132099443',
    from: '12300472150',
    type: 'text',
    text: ' ',
    custom: JSON.stringify({
      serverExt: {
        bizType: 'listenTogether',
        msgType: 2,
        interactType: 1,
        serverSeq: 1798782119988,
        roomId,
        nickname: 'Fhikari',
        avatarUrl: 'http://p4.music.126.net/a.jpg',
        operateSendUid: 12300472150,
        imChatRoomMsgBody: {
          mainStateText: 'Fhikari推荐了歌曲：《天作之合》',
          mainStateUids: [12300472150],
          text: 'Fhikari推荐了歌曲：《天作之合 - PHONO RECORDS》',
          msgRichText: null,
        },
        resourceInfo: {
          coverUrl: 'http://p3.music.126.net/b.jpg',
          resourceId: 3468434705,
          bizId: 1440467699,
          upCnt: 0,
          zanCnt: 0,
          artistName: ['PHONO RECORDS'],
          title: '天作之合',
        },
      },
      clientExt: {},
    }),
  }

  it('applies the song-operation frame', () => {
    const room = model.createRoom()
    room.roomId = roomId
    model.applyStatusSnapshot(
      room,
      {
        code: 200,
        data: {
          multiLtRoomSnapshot: {
            multiRoomInfoDTO: { roomId, chatRoomId: '17132099443' },
            roomPlaySongInfo: {
              version: 762,
              playedTime: 301000,
              playSong: { songId: 3353550685, songBizId: 1440213583 },
              playingSongZanCnt: 6,
            },
          },
        },
      },
      { now: 1000 },
    )

    const result = model.applyImMessage(room, songOpFrame, {
      now: 1798782024314,
    })
    assert.ok(result.changed.includes('lastSongOp'))
    assert.strictEqual(room.playback.zanCnt, 7)
    assert.strictEqual(room.playback.playedTime, 301516)
    assert.strictEqual(room.playback.version, 763)
    assert.strictEqual(room.lastSongOp.operateType, 3)
    assert.strictEqual(room.lastSongOp.opUid, '8195174324')
    assert.strictEqual(room.lastSongOp.redHeart, 1)
    assert.strictEqual(room.lastSongOp.songBizId, '1440213583')
  })

  it('applies the tag frame', () => {
    const room = model.createRoom()
    room.roomId = roomId
    const result = model.applyImMessage(room, tagFrame, { now: 1798782120062 })
    assert.ok(result.changed.includes('tags'))
    assert.deepStrictEqual(room.tags, ['电子'])
  })

  it('reads the interaction message text from imChatRoomMsgBody', () => {
    const room = model.createRoom()
    room.roomId = roomId
    model.applyImMessage(room, interactFrame, { now: 1798782119988 })

    assert.strictEqual(room.chat.messages.length, 1)
    const message = room.chat.messages[0]
    // 顶层 text 是空格，真实文案在 imChatRoomMsgBody.text
    assert.strictEqual(
      message.text,
      'Fhikari推荐了歌曲：《天作之合 - PHONO RECORDS》',
    )
    assert.strictEqual(message.interactType, 1)
    assert.strictEqual(message.msgType, 2)
    assert.strictEqual(message.nickname, 'Fhikari')
    assert.strictEqual(message.song.songId, '3468434705')
    assert.strictEqual(message.song.title, '天作之合')
    assert.deepStrictEqual(message.song.artists, ['PHONO RECORDS'])
  })
})

describe('room model · 聊天文案与表情（2027-01-02 实测形状）', () => {
  it('stores both mainStateText and text, and picks by mainStateUids[0]', () => {
    const room = model.createRoom()
    model.applyChatHistory(room, {
      code: 200,
      data: {
        records: [
          {
            msgId: 'm1',
            sendUid: 10000005,
            nickname: '听众D',
            sendTime: 1798726620000,
            msgType: 2,
            interactType: 1,
            imChatRoomMsgBody: {
              text: '听众D推荐了歌曲：《晴天 - 周杰伦》',
              mainStateText: '听众D推荐了歌曲：《晴天》',
              mainStateUids: [10000005],
              msgRichText: null,
            },
            emoji: null,
            clientExt: JSON.stringify({ roomId: 'r_1' }),
          },
        ],
      },
    })
    const message = room.chat.messages[0]
    // `type` 是 IM 帧类型（聊天恒为 0），`msgType` 才是官方消息类型
    assert.strictEqual(message.type, 0)
    assert.strictEqual(message.msgType, 2)
    assert.strictEqual(message.mainStateText, '听众D推荐了歌曲：《晴天》')
    assert.deepStrictEqual(message.mainStateUids, ['10000005'])
    assert.strictEqual(message.msgRichText, null)
    // 主态 uid 命中当前用户 → 主态文案；否则用客态 text
    assert.strictEqual(
      model.resolveChatText(message, '10000005'),
      '听众D推荐了歌曲：《晴天》',
    )
    assert.strictEqual(
      model.resolveChatText(message, '12625392267'),
      '听众D推荐了歌曲：《晴天 - 周杰伦》',
    )
    // 不传 uid 时退回客态文案
    assert.strictEqual(
      model.resolveChatText(message, ''),
      '听众D推荐了歌曲：《晴天 - 周杰伦》',
    )
  })

  it('keeps an emoji object exactly as sent (8 fields, picId string)', () => {
    const emoji = {
      emojiName: '',
      emojiId: 10075538,
      emojiGroupId: 1,
      width: 600,
      height: 600,
      format: 'gif',
      emojiImgUrl:
        'http://p1.music.126.net/vfM-tcU3COICeLmh3QNHfw==/109951169419221000.gif',
      picId: '109951169419221000',
    }
    const room = model.createRoom()
    model.applyChatHistory(room, {
      code: 200,
      data: {
        records: [
          {
            msgId: 'm2',
            sendUid: 10000002,
            nickname: '听众A',
            sendTime: 1000,
            msgType: 0,
            interactType: 0,
            imChatRoomMsgBody: { text: '（升级APP到最新版本即可查看该消息）' },
            emoji,
            clientExt: JSON.stringify({ emoji }),
          },
        ],
      },
    })
    const message = room.chat.messages[0]
    assert.deepStrictEqual(message.emoji, emoji)
    assert.strictEqual(message.emoji.picId, '109951169419221000')
  })

  it('reads mainStateText from an IM interaction frame', () => {
    const room = model.createRoom()
    room.roomId = 'r_1'
    model.applyImMessage(
      room,
      {
        chatroomId: '17132000001',
        from: '12300472150',
        type: 'text',
        text: ' ',
        time: 1798782119988,
        custom: JSON.stringify({
          serverExt: {
            bizType: 'listenTogether',
            msgType: 2,
            interactType: 1,
            roomId: 'r_1',
            nickname: 'Fhikari',
            operateSendUid: 12300472150,
            imChatRoomMsgBody: {
              mainStateText: 'Fhikari推荐了歌曲：《天作之合》',
              mainStateUids: [12300472150],
              text: 'Fhikari推荐了歌曲：《天作之合 - PHONO RECORDS》',
              msgRichText: null,
            },
          },
          clientExt: {},
        }),
      },
      { now: 1798782119988 },
    )
    const message = room.chat.messages[0]
    assert.strictEqual(message.mainStateText, 'Fhikari推荐了歌曲：《天作之合》')
    assert.strictEqual(
      model.resolveChatText(message, '12300472150'),
      'Fhikari推荐了歌曲：《天作之合》',
    )
  })

  it('dedupes the same message arriving from IM and history', () => {
    const room = model.createRoom()
    room.roomId = 'r_1'
    // IM：带 idClient，时间戳 ...134
    model.applyImMessage(
      room,
      {
        chatroomId: '17132000001',
        idClient: '9ace0e91166f4aedb1753f51352d083d',
        from: '12625392267',
        time: 1798883187134,
        type: 'text',
        text: '去重测试',
        custom: JSON.stringify({
          serverExt: { nickname: 'XSlimeWazReal', roomId: 'r_1' },
          clientExt: { roomId: 'r_1' },
        }),
      },
      { now: 1798883187134 },
    )
    // 历史：msgId 为 null，时间戳 ...140（差 6ms）
    model.applyChatHistory(room, {
      code: 200,
      data: {
        records: [
          {
            msgId: null,
            sendUid: 12625392267,
            nickname: 'XSlimeWazReal',
            sendTime: 1798883187140,
            msgType: 0,
            interactType: 0,
            imChatRoomMsgBody: { text: '去重测试' },
            emoji: null,
            clientExt: JSON.stringify({ roomId: 'r_1' }),
          },
        ],
      },
    })
    assert.strictEqual(room.chat.messages.length, 1)
    assert.strictEqual(
      room.chat.messages[0].id,
      '9ace0e91166f4aedb1753f51352d083d',
    )
  })

  it('keeps distinct messages with the same text sent >2s apart', () => {
    const room = model.createRoom()
    const records = [1798883000000, 1798883005000].map((sendTime, i) => ({
      msgId: null,
      sendUid: 12625392267,
      nickname: 'XSlimeWazReal',
      sendTime,
      msgType: 0,
      interactType: 0,
      imChatRoomMsgBody: { text: '哈哈' },
      emoji: null,
      clientExt: JSON.stringify({ roomId: 'r_1' }),
    }))
    model.applyChatHistory(room, { code: 200, data: { records } })
    assert.strictEqual(room.chat.messages.length, 2)
  })

  it('dedupes a sticker whose picId is a number in history and a string in IM', () => {
    const room = model.createRoom()
    room.roomId = 'r_1'
    model.applyImMessage(
      room,
      {
        chatroomId: '17132000001',
        idClient: 'im-sticker-1',
        from: '10000002',
        time: 1798884000000,
        type: 'text',
        text: '（升级App到最新版本即可查看该消息）',
        custom: JSON.stringify({
          serverExt: {
            nickname: '听众A',
            roomId: 'r_1',
            emoji: {
              emojiName: '',
              emojiId: 10075538,
              emojiGroupId: 1,
              format: 'gif',
              picId: '109951169419221000',
            },
          },
          clientExt: { roomId: 'r_1' },
        }),
      },
      { now: 1798884000000 },
    )
    model.applyChatHistory(room, {
      code: 200,
      data: {
        records: [
          {
            msgId: null,
            sendUid: 10000002,
            nickname: '听众A',
            sendTime: 1798884000008,
            msgType: 0,
            interactType: 0,
            imChatRoomMsgBody: { text: '（升级App到最新版本即可查看该消息）' },
            emoji: {
              emojiName: '',
              emojiId: 10075538,
              emojiGroupId: 1,
              format: 'gif',
              picId: 109951169419221000,
            },
            clientExt: JSON.stringify({ roomId: 'r_1' }),
          },
        ],
      },
    })
    assert.strictEqual(room.chat.messages.length, 1)
    assert.strictEqual(room.chat.messages[0].emoji.emojiId, 10075538)
  })
})

describe('room model · 旁观模式', () => {
  const landingBody = {
    code: 200,
    data: {
      roomStatus: 'AVAILABLE',
      inviter: { uid: 10000001, nickname: '听众A', avatar: 'http://x/a.jpg' },
      others: [
        { uid: 10000002, nickname: '听众B', avatar: 'http://x/b.jpg' },
        { uid: 10000003, nickname: '听众C', avatar: 'http://x/c.jpg' },
      ],
      artistRoomInfo: null,
      songData: { id: 3353550685, name: 'big song', duration: 695040 },
      expire: null,
    },
  }

  it('applies the landing preview as an observer', () => {
    const room = model.createRoom()
    const result = model.applyLandingInfo(room, landingBody, {
      now: 1000,
      roomId: 'sample_room_0001',
    })

    assert.ok(result.changed.includes('roomId'))
    assert.strictEqual(room.roomId, 'sample_room_0001')
    assert.strictEqual(room.mode, 'observer')
    assert.strictEqual(room.roomStatus, 'AVAILABLE')
    assert.strictEqual(room.members.list.length, 3)
    assert.strictEqual(room.members.onlineCount, 3)
    assert.strictEqual(room.inviterUid, '10000001')
    assert.strictEqual(room.inviterNickname, '听众A')
    assert.strictEqual(room.playback.song.songId, '3353550685')
    assert.strictEqual(room.playback.songMeta.title, 'big song')
    assert.strictEqual(room.playback.songMeta.duration, 695040)
    // 旁观拿不到房型字段
    assert.strictEqual(room.roomType, '')
    assert.strictEqual(room.meta.sources.identity.source, 'landing/info')
  })

  it('keeps the observer mode when the members list arrives later', () => {
    const room = model.createRoom()
    model.applyLandingInfo(room, landingBody, {
      now: 1000,
      roomId: 'sample_room_0001',
    })
    model.applyMembers(
      room,
      {
        code: 200,
        data: {
          totalUserNum: 8,
          multiLtRoomUserDTOList: [
            { userId: '10000002', nickname: '听众B', leave: false },
          ],
        },
      },
      { now: 1100 },
    )
    assert.strictEqual(room.mode, 'observer')
    assert.strictEqual(room.members.total, 8)
    assert.strictEqual(room.members.complete, true)
  })

  it('estimates the playback progress from the sampling time', () => {
    const room = model.createRoom()
    room.playback.song = { songId: '1', songBizId: '2', rcmdUid: '3' }
    room.playback.playedTime = 302268 // 毫秒
    room.playback.songDuration = 695040
    room.playback.sampledAt = 1000

    const view = model.selectView(room, 1000 + 5000)
    assert.strictEqual(view.nowPlaying.playedTime, 307268)
    assert.ok(view.nowPlaying.ratio > 0.44 && view.nowPlaying.ratio < 0.45)
  })
})

describe('sync math', () => {
  it('estimates the server position with the round-trip midpoint', () => {
    const { computeServerNow, needHardSeek, deviation } = sync
    const tSend = 1000000
    const rtt = 400
    const now = tSend + 1000

    // 服务端说播了 30s，请求往返 400ms → 采样约在 t_send+200ms
    const target = computeServerNow({
      playedTime: 30000,
      sampledAt: tSend,
      sampledRtt: rtt,
      now,
    })
    assert.ok(Math.abs(target - 30.8) < 0.001, 'target=' + target)
    // 本地 30.9s 比服务端估计的 30.8s 靠前 0.1s → 不用硬 seek
    assert.ok(Math.abs(deviation({ target, local: 30.9 }) + 0.1) < 0.001)
    assert.strictEqual(needHardSeek({ target, local: 30.9 }), false)
    // 本地落后 2.8s → 硬 seek
    assert.strictEqual(needHardSeek({ target, local: 28 }), true)
  })

  it('refuses to trust a stale sample', () => {
    const { computeServerNow } = sync
    const tSend = 1000000
    assert.strictEqual(
      computeServerNow({
        playedTime: 30000,
        sampledAt: tSend,
        sampledRtt: 0,
        now: tSend + 60000,
      }),
      null,
    )
  })

  it('predicts the next song from the server queue', () => {
    const { predictNext } = sync
    const queue = [{ songId: '2' }, { songId: '3' }]
    // 当前歌不在队列里 → 队首就是下一首
    assert.strictEqual(predictNext(queue, '1').songId, '2')
    // 当前歌在队列里 → 取它**之后**那首
    assert.strictEqual(predictNext(queue, '2').songId, '3')
    // 当前歌是队尾 → 没有下一首
    assert.strictEqual(predictNext(queue, '3'), null)
    assert.strictEqual(predictNext([], '1'), null)
  })
})
