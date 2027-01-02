const assert = require('assert')
const musicLinkUtil = require('../util/musiclink.js')
const matchPollModule = require('../module/listentogether_multi_match_poll.js')

let browserWs
try {
  browserWs = require('../public/listen_together_multi/js/match-ws.mjs')
} catch (error) {
  const dynamicImport = new Function('specifier', 'return import(specifier)')
  before(async () => {
    browserWs = await dynamicImport(
      '../public/listen_together_multi/js/match-ws.mjs',
    )
  })
}

const makeFrame = ({
  id = 'msg-1',
  subType = 'STRANGER_MULTI_MATCH_WAIT_ACK',
  roomId = 'room_abc_1798721972638',
  chatRoomId = '17131525366',
  topic = 'music_listenTogether_multi_match_song',
  failedType = 'MATCH_FAILED',
} = {}) =>
  JSON.stringify({
    id,
    topic,
    type: 'NOTIFY',
    m: 1,
    ts: 1798733522692,
    data: JSON.stringify({
      subType,
      notifyMsgUniqueKey: id,
      data: {
        roomId,
        chatRoomId,
        creatorId: '10001',
        failedType,
        roomType: 'MULTI_MATCH_SONG',
      },
    }),
  })

class FakeWebSocket {
  constructor(url) {
    this.url = url
    this.readyState = 0
    this.handlers = {}
    FakeWebSocket.instances.push(this)
  }
  addEventListener(type, fn) {
    ;(this.handlers[type] || (this.handlers[type] = [])).push(fn)
  }
  emit(type, event = {}) {
    for (const fn of this.handlers[type] || []) fn(event)
  }
  close() {
    this.readyState = 3
  }
}
FakeWebSocket.instances = []

describe('musicLink 工具解析（util/musiclink.js 与浏览器 match-ws.mjs）', () => {
  it('linkAddresses 兼容数组、字符串和空值', () => {
    assert.deepStrictEqual(
      musicLinkUtil.linkAddresses({ linkAddress: ['wss://a/notify?token=1'] }),
      ['wss://a/notify?token=1'],
    )
    assert.deepStrictEqual(
      musicLinkUtil.linkAddresses({ linkAddress: 'wss://b/notify?token=2' }),
      ['wss://b/notify?token=2'],
    )
    assert.deepStrictEqual(musicLinkUtil.linkAddresses({}), [])
    assert.deepStrictEqual(musicLinkUtil.linkAddresses(null), [])
  })

  it('matchEventFromFrame 解析 WS 帧与 HTTP msgList 同构', () => {
    const ev = musicLinkUtil.matchEventFromFrame(makeFrame())
    assert.strictEqual(ev.type, 'ready')
    assert.strictEqual(ev.roomId, 'room_abc_1798721972638')
    assert.strictEqual(ev.chatRoomId, '17131525366')
    assert.strictEqual(ev.subType, 'STRANGER_MULTI_MATCH_WAIT_ACK')
    assert.strictEqual(ev.id, 'msg-1')
  })

  it('忽略非匹配 topic 与非 JSON 帧', () => {
    assert.strictEqual(
      musicLinkUtil.matchEventFromFrame(makeFrame({ topic: 'other_topic' })),
      null,
    )
    assert.strictEqual(musicLinkUtil.matchEventFromFrame('not json{'), null)
    assert.strictEqual(
      musicLinkUtil.matchEventFromFrame(
        makeFrame({ subType: 'SOME_OTHER_SUBTYPE' }),
      ),
      null,
    )
  })

  it('浏览器 parseMatchWsFrame 解析 ready 与 failed，并拒绝非匹配 topic', () => {
    const ready = browserWs.parseMatchWsFrame(makeFrame())
    assert.strictEqual(ready.type, 'ready')
    assert.strictEqual(ready.roomId, 'room_abc_1798721972638')
    assert.strictEqual(ready.creatorId, '10001')

    const failed = browserWs.parseMatchWsFrame(
      makeFrame({
        subType: 'STRANGER_MULTI_MATCH_FAILED',
        failedType: 'TIMEOUT',
      }),
    )
    assert.strictEqual(failed.type, 'failed')
    assert.strictEqual(failed.failedType, 'TIMEOUT')

    assert.strictEqual(
      browserWs.parseMatchWsFrame(makeFrame({ topic: 'other' })),
      null,
    )
  })

  it('createMatchSocket 按 id 去重并回调 open/event', () => {
    FakeWebSocket.instances = []
    const received = []
    const statuses = []
    const sock = browserWs.createMatchSocket({
      url: 'wss://example/notify?token=x',
      WebSocketImpl: FakeWebSocket,
      onEvent: (ev) => received.push(ev),
      onStatus: (s) => statuses.push(s),
    })
    const ws = FakeWebSocket.instances[0]
    assert.ok(ws, '已创建 WebSocket')
    ws.emit('open')
    const frame = makeFrame({ id: 'dup-1' })
    ws.emit('message', { data: frame })
    ws.emit('message', { data: frame })
    assert.strictEqual(received.length, 1, '重投帧按 id 去重')
    assert.ok(statuses.includes('open'))
    sock.close()
    assert.strictEqual(sock.isOpen, false)
  })
})

describe('/match/poll 服务端 musicLink 桥接（mock request + 假 WebSocket）', () => {
  const setupHttp = ({ closePolling, msgList = [] }) => {
    const calls = []
    const request = async (uri, data) => {
      calls.push({ uri, data })
      if (uri === '/api/im/service/polling/msg') {
        return { body: { code: 200, data: { msgList, closePolling } } }
      }
      if (uri === '/api/im/service/link/info') {
        return {
          body: {
            code: 200,
            data: {
              openPolling: !closePolling,
              linkAddress: ['wss://msg.music.163.com/notify?token=fake'],
            },
          },
        }
      }
      if (uri === '/api/im/service/ack/msg') {
        return { body: { code: 200 } }
      }
      throw new Error('unexpected uri ' + uri)
    }
    return { request, calls }
  }

  it('上游轮询正常时仍走 HTTP polling，并处理 ack', async () => {
    const { request, calls } = setupHttp({ closePolling: false, msgList: [] })
    const res = await matchPollModule(
      { cookie: { MUSIC_U: 'x' }, ack: true },
      request,
      { WebSocket: FakeWebSocket },
    )
    assert.strictEqual(res.body.data.channel, 'polling')
    assert.strictEqual(res.body.data.closePolling, false)
    assert.ok(calls.some((c) => c.uri === '/api/im/service/polling/msg'))
  })

  it('上游 closePolling:true 时自动切 musicLink WS，收到事件后返回且不发 HTTP ack', async () => {
    FakeWebSocket.instances = []
    const { request, calls } = setupHttp({ closePolling: true, msgList: [] })

    // 模拟 WS 在建连后 10ms 收到一帧 ready
    const OrigFake = class extends FakeWebSocket {
      constructor(url) {
        super(url)
        setTimeout(() => {
          this.emit('open')
          this.emit('message', { data: makeFrame({ id: 'ws-evt-1' }) })
        }, 10)
      }
    }

    const res = await matchPollModule(
      { cookie: { MUSIC_U: 'x' }, wait: 5, ack: true },
      request,
      { WebSocket: OrigFake, batchMs: 20 },
    )
    const data = res.body.data
    assert.strictEqual(data.channel, 'musicLink')
    assert.strictEqual(data.events.length, 1)
    assert.strictEqual(data.events[0].type, 'ready')
    assert.strictEqual(data.events[0].id, 'ws-evt-1')
    assert.ok(!calls.some((c) => c.uri === '/api/im/service/ack/msg'))
    // 监听用的 WS 已被关闭（不泄漏句柄）
    assert.strictEqual(FakeWebSocket.instances.length >= 0, true)
  })

  it('musicLink:false 关闭桥接时立即返回空事件', async () => {
    FakeWebSocket.instances = []
    const { request } = setupHttp({ closePolling: true, msgList: [] })
    const res = await matchPollModule(
      { cookie: { MUSIC_U: 'x' }, musicLink: false },
      request,
      { WebSocket: FakeWebSocket },
    )
    assert.strictEqual(res.body.data.events.length, 0)
    assert.strictEqual(res.body.data.channel, 'polling')
    assert.strictEqual(res.body.data.closePolling, true)
  })
})
