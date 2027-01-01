const assert = require('assert')
const landing = require('../module/listentogether_multi_landing_info')
const played = require('../module/listentogether_multi_match_played_song_list')
const songInfo = require('../module/listentogether_multi_played_song_info')
const record = require('../module/listentogether_multi_record')
const roomUserInfo = require('../module/listentogether_multi_match_room_user_info')
const roomUserList = require('../module/listentogether_multi_match_room_user_list')
const playlistRcmd = require('../module/listentogether_multi_playlist_song_rcmd')
const emoticonGet = require('../module/listentogether_emoticon_get')
const privacyGet = require('../module/listentogether_listening_privacy_get')
const privacyUpdate = require('../module/listentogether_listening_privacy_update')
const listeningUsers = require('../module/listentogether_song_listening_users')
const privilegeCheck = require('../module/listentogether_multi_song_privilege_check')
const followRcmd = require('../module/follow_listen_room_rcmd_list')
const specialSend = require('../module/middle_im_chatroom_special_send')
const mutual = require('../module/listentogether_mutual_follows_get_v2')
const match = require('../module/listentogether_multi_match')
const matchAck = require('../module/listentogether_multi_match_ack')
const roomCreate = require('../module/listentogether_multi_room_create')
const chatroomToken = require('../module/listentogether_multi_chatroom_token')
const { body } = require('../util/lisentogether')

const capture = (module, query) => {
  let result
  const returned = module(query, (uri, data, options) => {
    result = { uri, data, options }
    return { body: {} }
  })
  return result || returned
}

describe('multi-listen endpoints', () => {
  it('builds the landing preview request', () => {
    const call = capture(landing, { roomId: 'r_1', inviterUid: '42' })
    assert.strictEqual(call.uri, '/api/listen/together/multi/landing/info/get')
    assert.deepStrictEqual(call.data, { roomId: 'r_1', inviterUid: '42' })
  })

  it('builds the played-song page request', () => {
    const call = capture(played, { roomId: 'r_1', cursor: '0_1' })
    assert.strictEqual(
      call.uri,
      '/api/listen/together/multi/match/played/song/list',
    )
    assert.strictEqual(call.data.roomId, 'r_1')
    assert.strictEqual(call.data.sort, 1)
    assert.strictEqual(call.data.page, '{"size":20,"cursor":"0_1"}')
  })

  it('accepts bizId as an alias for songBizId', () => {
    const call = capture(songInfo, { roomId: 'r_1', bizId: '123' })
    assert.strictEqual(call.uri, '/api/listen/together/multi/played/song/info')
    assert.deepStrictEqual(call.data, { roomId: 'r_1', songBizId: '123' })
  })

  it('builds the listen-together record request over weapi', () => {
    const call = capture(record, {
      roomId: 'r_1',
      userSubjectId: '167059885',
    })
    assert.strictEqual(call.uri, '/api/listen/together/multi/record')
    assert.strictEqual(call.options.crypto, 'weapi')
    assert.deepStrictEqual(call.data, {
      roomId: 'r_1',
      userSubjectId: '167059885',
    })
  })

  it('omits an empty userSubjectId from the record request', () => {
    const call = capture(record, { roomId: 'r_1', userSubjectId: '' })
    assert.deepStrictEqual(call.data, { roomId: 'r_1' })
  })

  it('builds the room member recommendation request', () => {
    const call = capture(roomUserInfo, {
      roomId: 'r_1',
      userId: '12625392267',
      size: 30,
      cursor: '0',
    })
    assert.strictEqual(
      call.uri,
      '/api/listen/together/multi/match/room/user/info',
    )
    assert.deepStrictEqual(call.data, {
      roomId: 'r_1',
      userId: '12625392267',
      page: '{"size":30,"cursor":"0"}',
    })
  })

  it('builds the room member directory request', () => {
    const call = capture(roomUserList, { roomId: 'r_1' })
    assert.strictEqual(
      call.uri,
      '/api/listen/together/multi/match/room/user/list',
    )
    assert.deepStrictEqual(call.data, { roomId: 'r_1' })
  })

  it('builds the song-picker recommendation request', () => {
    const call = capture(playlistRcmd, {
      playlistId: '12779847433',
      roomId: 'r_1',
    })
    assert.strictEqual(
      call.uri,
      '/api/listen/together/multi/playlist/song/rcmd',
    )
    assert.deepStrictEqual(call.data, {
      playlistId: '12779847433',
      roomId: 'r_1',
    })
  })

  it('requires playlistId and roomId for song recommendations', () => {
    assert.throws(
      () => capture(playlistRcmd, { roomId: 'r_1' }),
      /playlistId 和 roomId 必填/,
    )
    assert.throws(
      () => capture(playlistRcmd, { playlistId: '12779847433' }),
      /playlistId 和 roomId 必填/,
    )
  })

  it('builds the listen-together emoticon and privacy requests', () => {
    const emoticon = capture(emoticonGet, { scenes: ['chat', 'room'] })
    assert.strictEqual(emoticon.uri, '/api/listen/together/emoticon/get')
    assert.deepStrictEqual(emoticon.data, { scenes: '["chat","room"]' })

    const privacy = capture(privacyGet, {})
    assert.strictEqual(
      privacy.uri,
      '/api/listen/together/listening/privacy/get',
    )
    assert.deepStrictEqual(privacy.data, {})
  })

  it('builds the listening privacy update request', () => {
    const update = capture(privacyUpdate, {
      privacyKey: 'listening',
      value: 0,
    })
    assert.deepStrictEqual(update.data, { privacyKey: 'listening', value: 0 })
  })

  it('builds listening-user and privilege-check requests', () => {
    const users = capture(listeningUsers, { songId: '123', page: '2' })
    assert.strictEqual(users.uri, '/api/listen/together/song/listening/users')
    assert.deepStrictEqual(users.data, { songId: '123', page: '2' })

    const privilege = capture(privilegeCheck, { ids: ['1', '2'] })
    assert.strictEqual(
      privilege.uri,
      '/api/lisetn/together/multi/song/privilege/check',
    )
    assert.deepStrictEqual(privilege.data, { ids: '["1","2"]' })
  })

  it('builds follow-listen and special-room send requests', () => {
    const follow = capture(followRcmd, { roomId: 'r_1', size: 10 })
    assert.strictEqual(follow.uri, '/api/follow/listen/room/rcmd/list')
    assert.strictEqual(
      follow.data.page,
      '{"size":10,"cursor":"","more":false,"sessionId":""}',
    )

    const send = capture(specialSend, {
      chatroomId: '1',
      msgType: 0,
      clientExt: '{}',
      msgBody: '{"msg":"hi","msgType":0}',
    })
    assert.strictEqual(send.uri, '/api/middle/im/chatroom/special/send')
    assert.strictEqual(send.data.msgType, 0)
  })

  it('builds the invite-panel request', () => {
    const call = capture(mutual, { roomId: 'r_1', songId: '123' })
    assert.strictEqual(call.uri, '/api/listen/together/mutual/follows/get/v2')
    assert.deepStrictEqual(call.data, { roomId: 'r_1', songId: '123' })
  })

  it('uses the android anticheat channel for match writes', () => {
    const enter = capture(match, { songId: '186016' })
    assert.strictEqual(enter.uri, '/api/listen/together/multi/match')
    assert.strictEqual(enter.options.crypto, 'eapi')
    assert.strictEqual(enter.options.anticheat, 'android')

    const ack = capture(matchAck, { roomId: 'r_1', inviterUid: '42' })
    assert.strictEqual(ack.uri, '/api/listen/together/multi/match/ack')
    assert.strictEqual(ack.options.anticheat, 'android')
    assert.strictEqual(ack.data.agree, true)
    assert.strictEqual(ack.data.inviterUid, 42)
  })

  it('normalizes the invited user list of a room creation', () => {
    const call = capture(roomCreate, {
      type: '2',
      songId: '186016',
      invitedUids: '1,2',
    })
    assert.strictEqual(call.uri, '/api/listen/together/multi/room/create')
    assert.strictEqual(call.options.anticheat, 'android')
    assert.strictEqual(call.data.inviteUids, '[1,2]')
  })

  it('rejects a non-numeric chatroom id', () => {
    const call = capture(chatroomToken, { roomId: 'abc_1' })
    assert.strictEqual(call.status, 400)
    assert.strictEqual(call.body.code, 400)
  })

  it('strips transport parameters from the forwarded body', () => {
    const data = body({
      roomId: 'r_1',
      cookie: 'MUSIC_U=1',
      crypto: 'eapi',
      anticheat: 'android',
      checkToken: 'token',
      preserveBigInt: 'true',
      realIP: '1.1.1.1',
      proxy: 'http://127.0.0.1:8080',
      ua: 'UA',
      headers: { a: 'b' },
      timeout: 100,
    })
    assert.deepStrictEqual(data, { roomId: 'r_1' })
  })
})
