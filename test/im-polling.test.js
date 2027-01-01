const assert = require('assert')
const {
  LISTEN_SCENE,
  msgList,
  needsAck,
  matchEvent,
  ackIds,
} = require('../util/im-polling')
const pollingMsg = require('../module/im_service_polling_msg')
const ackMsg = require('../module/im_service_ack_msg')
const linkInfo = require('../module/im_service_link_info')
const matchPoll = require('../module/listentogether_multi_match_poll')
const { APP_CONF } = require('../util/config.json')

const READY_MESSAGE = {
  id: '3f2c9a7e5b1d4c8e9a0b7c6d5e4f3a2b',
  topic: 'music_listenTogether_multi_match_song',
  ts: 1798733522692,
  m: 0,
  data: JSON.stringify({
    notifyStartSendTimestamp: 1798733522692,
    data: {
      roomId: '15ebd6952c07e00121305146aa070e6d_1798721972638',
      chatRoomId: '17131525366',
      creatorId: 1340594025,
      firstUserId: 1340594025,
      roomType: 'MULTI_MATCH_SONG',
      matchedReason: null,
    },
    subType: 'STRANGER_MULTI_MATCH_WAIT_ACK',
  }),
}

const capture = (module, query) => {
  let result
  const returned = module(query, (uri, data, options) => {
    result = { uri, data, options }
    return { body: {} }
  })
  return result || returned
}

describe('im polling helpers', () => {
  it('reads the message list out of both response shapes', () => {
    assert.strictEqual(
      msgList({ data: { msgList: [READY_MESSAGE] } }).length,
      1,
    )
    assert.strictEqual(msgList({ msgList: [READY_MESSAGE] }).length, 1)
    assert.strictEqual(msgList({}).length, 0)
  })

  it('needs an ack when the mask bit is unset or missing', () => {
    assert.strictEqual(needsAck({ m: 0 }), true)
    assert.strictEqual(needsAck({}), true)
    assert.strictEqual(needsAck({ m: 1 }), false)
  })

  it('parses the multi-match ready event', () => {
    const event = matchEvent(READY_MESSAGE)
    assert.strictEqual(event.type, 'ready')
    assert.strictEqual(
      event.roomId,
      '15ebd6952c07e00121305146aa070e6d_1798721972638',
    )
    assert.strictEqual(event.chatRoomId, '17131525366')
    assert.strictEqual(event.creatorId, 1340594025)
    assert.strictEqual(event.roomType, 'MULTI_MATCH_SONG')
  })

  it('ignores messages of other topics', () => {
    assert.strictEqual(matchEvent({ topic: 'playlist_change' }), null)
  })

  it('keeps the ack ids unique', () => {
    const ids = ackIds([{ id: 'a' }, { id: 'a' }, { id: 'b' }, {}])
    assert.deepStrictEqual(ids, ['a', 'b'])
  })
})

describe('im service endpoints', () => {
  it('posts the scene as a JSON array string', () => {
    const call = capture(linkInfo, {})
    assert.strictEqual(call.uri, '/api/im/service/link/info')
    assert.strictEqual(call.data.imScene, LISTEN_SCENE)
    assert.strictEqual(call.options.crypto, 'api')
    assert.strictEqual(call.options.json, true)
    assert.strictEqual(call.options.domain, APP_CONF.domain)
  })

  it('passes the limit through', () => {
    const call = capture(pollingMsg, { limit: 20 })
    assert.strictEqual(call.uri, '/api/im/service/polling/msg')
    assert.strictEqual(call.data.limit, 20)
    assert.strictEqual(call.data.imScene, LISTEN_SCENE)
  })

  it('sends the ack ids as a JSON array string', () => {
    const call = capture(ackMsg, { msgIds: ['a', 'b'] })
    assert.strictEqual(call.uri, '/api/im/service/ack/msg')
    assert.strictEqual(call.data.msgIds, '["a","b"]')
  })
})

describe('multi-listen match polling', () => {
  it('polls, parses and acknowledges the match event', async () => {
    const calls = []
    const request = async (uri, data, options) => {
      calls.push({ uri, data, options })
      if (uri === '/api/im/service/polling/msg') {
        return {
          status: 200,
          body: {
            code: 200,
            data: {
              msgList: [READY_MESSAGE],
              pollingIntervalSeconds: 10,
              closePolling: false,
            },
          },
        }
      }
      return { status: 200, body: { code: 200, data: {} } }
    }

    const result = await matchPoll({ cookie: { MUSIC_U: 'x' } }, request)

    assert.strictEqual(result.status, 200)
    assert.strictEqual(result.body.data.events.length, 1)
    assert.strictEqual(result.body.data.events[0].type, 'ready')
    assert.strictEqual(
      result.body.data.events[0].roomId,
      '15ebd6952c07e00121305146aa070e6d_1798721972638',
    )
    assert.deepStrictEqual(result.body.data.acked, [READY_MESSAGE.id])
    assert.strictEqual(result.body.data.rounds, 1)

    const poll = calls.find(
      (call) => call.uri === '/api/im/service/polling/msg',
    )
    assert.strictEqual(poll.data.imScene, LISTEN_SCENE)
    assert.strictEqual(poll.data.limit, 100)

    const ack = calls.find((call) => call.uri === '/api/im/service/ack/msg')
    assert.strictEqual(ack.data.msgIds, JSON.stringify([READY_MESSAGE.id]))
  })

  it('can skip the acknowledgement', async () => {
    const calls = []
    const request = async (uri) => {
      calls.push({ uri })
      return {
        status: 200,
        body: { code: 200, data: { msgList: [READY_MESSAGE] } },
      }
    }

    const result = await matchPoll({ ack: 'false' }, request)
    assert.deepStrictEqual(result.body.data.acked, [])
    assert.strictEqual(
      calls.filter((call) => call.uri === '/api/im/service/ack/msg').length,
      0,
    )
  })
})
