const assert = require('assert')

let createDemoRoom
let model
let storeMod

try {
  ;({
    createDemoRoom,
  } = require('../public/listen_together_multi/js/offline-sim.mjs'))
  model = require('../public/listen_together_multi/js/room-model.mjs')
  storeMod = require('../public/listen_together_multi/js/room-store.mjs')
} catch (error) {
  const dynamicImport = new Function('specifier', 'return import(specifier)')
  before(async () => {
    ;({ createDemoRoom } = await dynamicImport(
      '../public/listen_together_multi/js/offline-sim.mjs',
    ))
    model = await dynamicImport(
      '../public/listen_together_multi/js/room-model.mjs',
    )
    storeMod = await dynamicImport(
      '../public/listen_together_multi/js/room-store.mjs',
    )
  })
}

// 注意：不调用 sim.start()（不启动定时器），只同步调 request，纯本地无网络，秒级结束。
describe('离线活房间模拟器（offline-sim.mjs）', () => {
  let sim

  afterEach(() => {
    if (sim) sim.stop()
    sim = null
  })

  it('status/queue/members/chat/pinned 与我们的房间模型完全兼容', async () => {
    const store = storeMod.createStore()
    sim = createDemoRoom({
      onFrame: (f) => store.apply('im', f, { now: Date.now() }),
    })

    const st = await sim.request('listentogether/multi/match/status/get', {})
    store.apply('status', st.body, {
      now: Date.now(),
      tSend: st.tSend,
      tRecv: st.tRecv,
    })
    const q = await sim.request('listentogether/multi/match/wait/song/list', {
      page: JSON.stringify({ size: 50 }),
    })
    store.apply('queue', q.body, {})
    const m = await sim.request('listentogether/multi/match/room/user/list', {})
    store.apply('members', m.body, {})
    const c = await sim.request('listentogether/multi/match/msg/history', {
      size: 50,
    })
    store.apply('chat', c.body, {})

    const view = store.view()
    assert.strictEqual(view.identity.roomId, 'sample_room_0001')
    assert.ok(view.nowPlaying.songId, '有服务端当前歌曲 id')
    assert.ok(view.queue.length >= 5)
    assert.ok(view.members.length >= 5)
    assert.ok(view.chat.length >= 10)
    assert.ok(view.pinnedMessage && view.pinnedMessage.text, '解析出置顶消息')
  })

  it('模拟贴纸发送（emoji 字符串）经 chat/send 后渲染对象带图片地址', async () => {
    const room = model.createRoom()
    sim = createDemoRoom({
      onFrame: (f) =>
        model.applyImMessage(room, f, { now: f.time || Date.now() }),
    })
    room.roomId = sim.state.roomId
    const emoji = JSON.stringify({
      emojiName: '击掌',
      emojiId: 3006,
      emojiGroupId: '3001',
      picId: '109951166368227986',
      emojiImgUrl:
        'https://p1.music.126.net/lxA285-v8jSvcJxD1YDjsg==/109951166368227986.gif',
      format: 'gif',
      width: 300,
      height: 300,
    })
    const r = await sim.request('listentogether/multi/chat/send', {
      text: '[击掌]',
      emoji,
    })
    assert.strictEqual(r.body.code, 200)
    assert.strictEqual(r.body.data.result, true)
    const sent = room.chat.messages[room.chat.messages.length - 1]
    assert.ok(sent && sent.emoji && typeof sent.emoji === 'object')
    assert.strictEqual(sent.emoji.emojiName, '击掌')
  })

  it('加歌权限（VIP 受限歌 canRcmd=false）与推荐接口裸数组形状符合线上契约', async () => {
    sim = createDemoRoom({})
    const limitedId = sim.catalog.find((s) => s.vip).id
    const okId = sim.catalog.find((s) => !s.vip).id
    const priv = await sim.request(
      'listentogether/multi/song/privilege/check',
      {
        ids: JSON.stringify([limitedId, okId]),
      },
    )
    assert.strictEqual(
      priv.body.data.songPirviledgeMap[limitedId].canRcmd,
      false,
    )
    assert.strictEqual(priv.body.data.songPirviledgeMap[okId].canRcmd, true)

    const rcmd = await sim.request('listentogether/multi/playlist/song/rcmd', {
      playlistId: '1',
      roomId: sim.state.roomId,
    })
    assert.ok(
      Array.isArray(rcmd.body.data),
      'playlist/song/rcmd 的 data 必须是裸数组',
    )
    if (rcmd.body.data.length) {
      assert.ok(rcmd.body.data[0].songData, '每项带 songData')
    }
  })

  it('曲库详情 /song/detail 用顶层 songs（v3 形状）', async () => {
    sim = createDemoRoom({})
    const id = sim.catalog[0].id
    const detail = await sim.request('song/detail', { ids: id })
    assert.ok(Array.isArray(detail.body.songs), 'songs 在顶层')
    assert.ok(
      Array.isArray(detail.body.songs[0].ar) || detail.body.songs[0].artists,
    )
  })
})
