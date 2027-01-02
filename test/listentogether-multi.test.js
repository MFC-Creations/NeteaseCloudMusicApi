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
const chatSend = require('../module/listentogether_multi_chat_send')
const socialGroups = require('../module/social_emoji_groups')
const socialDetail = require('../module/social_emoji_groups_detail_page')
const socialCollect = require('../module/social_emoji_collect')
const socialCancel = require('../module/social_emoji_cancel')
const socialUpload = require('../module/social_emoji_upload')
const homeAll = require('../module/social_emoji_bff_home_all')
const homeGroups = require('../module/social_emoji_bff_home_groups')
const homeDetail = require('../module/social_emoji_bff_home_detail')
const commentExpression = require('../module/comment_expression_list')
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

describe('chat send · 表情消息', () => {
  it('parses a JSON-string emoji into clientExt.emoji', () => {
    const emoji = {
      name: '击掌',
      emojiId: 3006,
      picId: '109951166368227986',
      width: 300,
      height: 300,
      emojiGroupId: '3001',
      format: 'gif',
      emojiImgUrl: 'http://p1.music.126.net/x.gif',
      emojiName: '击掌',
    }
    const call = capture(chatSend, {
      roomId: 'r_1',
      chatRoomId: '17132000001',
      text: '[击掌]',
      emoji: JSON.stringify(emoji),
      ignoreUserIds: JSON.stringify(['12625392267']),
    })
    assert.strictEqual(call.uri, '/api/middle/im/chatroom/send')
    assert.strictEqual(call.data.chatroomId, '17132000001')
    assert.strictEqual(call.data.msgType, 0)
    const clientExt = JSON.parse(call.data.clientExt)
    assert.deepStrictEqual(clientExt.emoji, emoji)
    assert.deepStrictEqual(clientExt.ignoreUserIds, ['12625392267'])
    assert.strictEqual(clientExt.bizType, 'listenTogether')
    assert.strictEqual(clientExt.ltType, 'MULTI_MATCH_SONG')
    assert.deepStrictEqual(JSON.parse(call.data.msgBody), {
      msg: '[击掌]',
      msgType: 0,
    })
  })

  it('accepts an emoji object directly (library call) and keeps msgType=0', () => {
    const call = capture(chatSend, {
      roomId: 'r_1',
      chatroomId: '17132000001',
      text: '普通文本',
      emoji: { emojiName: '求UP', picId: '109951167690335323' },
    })
    const clientExt = JSON.parse(call.data.clientExt)
    assert.strictEqual(clientExt.emoji.emojiName, '求UP')
    assert.strictEqual(JSON.parse(call.data.msgBody).msgType, 0)
  })

  it('omits emoji for plain text messages', () => {
    const call = capture(chatSend, {
      roomId: 'r_1',
      chatRoomId: '17132000001',
      text: '晚上好',
    })
    const clientExt = JSON.parse(call.data.clientExt)
    assert.strictEqual('emoji' in clientExt, false)
    assert.strictEqual('ignoreUserIds' in clientExt, false)
    assert.deepStrictEqual(JSON.parse(call.data.msgBody), {
      msg: '晚上好',
      msgType: 0,
    })
  })

  it('rejects malformed emoji JSON instead of sending "[object Object]"', () => {
    const call = capture(chatSend, {
      roomId: 'r_1',
      chatRoomId: '17132000001',
      text: 'x',
      emoji: '{bad json',
    })
    assert.strictEqual(call.status, 400)
    assert.strictEqual(call.body.code, 400)
  })
})

describe('listen-together emoticon/get · scenes 默认值', () => {
  it('defaults to ["FRIEND","MATCH_SONG"] (official default)', () => {
    const call = capture(emoticonGet, {})
    assert.strictEqual(call.uri, '/api/listen/together/emoticon/get')
    assert.strictEqual(call.data.scenes, '["FRIEND","MATCH_SONG"]')
  })
})

describe('social emoji endpoints', () => {
  it('builds the groups request (resourceType=3)', () => {
    const call = capture(socialGroups, { resourceType: 3 })
    assert.strictEqual(call.uri, '/api/social/emoji/groups')
    assert.deepStrictEqual(call.data, { resourceType: 3 })
    assert.strictEqual(call.options.preserveBigInt, true)
  })

  it('builds the cursor-paginated group detail request', () => {
    const call = capture(socialDetail, {
      emojiGroupId: 1,
      cursor: '1783488096163',
      size: 50,
    })
    assert.strictEqual(call.uri, '/api/social/emoji/groups/detail/page')
    assert.deepStrictEqual(call.data, {
      emojiGroupId: '1',
      cursor: '1783488096163',
      size: 50,
    })
    assert.strictEqual(call.options.preserveBigInt, true)
  })

  it('clamps the page size to 50 and validates the group id', () => {
    const big = capture(socialDetail, { emojiGroupId: '1', size: 999 })
    assert.strictEqual(big.data.size, 50)
    const bad = capture(socialDetail, { emojiGroupId: 'abc' })
    assert.strictEqual(bad.status, 400)
    assert.strictEqual(bad.body.code, 400)
  })

  it('collects with string ids and cancels with a JSON id array', () => {
    const collect = capture(socialCollect, {
      emojiId: '3009',
      emojiGroupId: '3001',
    })
    assert.strictEqual(collect.uri, '/api/social/emoji/collect')
    assert.deepStrictEqual(collect.data, {
      emojiId: '3009',
      emojiGroupId: '3001',
    })

    const cancel = capture(socialCancel, { emojiIds: '["3009","3010"]' })
    assert.strictEqual(cancel.uri, '/api/social/emoji/cancel')
    assert.deepStrictEqual(cancel.data, { emojiIds: '["3009","3010"]' })
  })

  it('rejects non-numeric collect ids', () => {
    const call = capture(socialCollect, { emojiId: 'abc', emojiGroupId: '1' })
    assert.strictEqual(call.status, 400)
  })

  it('passes imgs through to social/emoji/upload with preserveBigInt', async () => {
    let call
    const result = await socialUpload(
      {
        imgs: '[{"picId":"109951174580578498","format":"png","width":0,"height":0}]',
      },
      (uri, data, options) => {
        call = { uri, data, options }
        return { body: { code: 200, data: {} } }
      },
    )
    assert.strictEqual(call.uri, '/api/social/emoji/upload')
    assert.strictEqual(
      call.data.imgs,
      '[{"picId":"109951174580578498","format":"png","width":0,"height":0}]',
    )
    assert.strictEqual(call.options.preserveBigInt, true)
    assert.strictEqual(result.body.code, 200)
  })

  it('rejects upload without imgFile or imgs, and malformed imgs', async () => {
    const missing = await socialUpload({}, () => {
      throw new Error('should not request')
    })
    assert.strictEqual(missing.status, 400)
    assert.strictEqual(missing.body.code, 400)

    const malformed = await socialUpload({ imgs: 'not-json' }, () => {
      throw new Error('should not request')
    })
    assert.strictEqual(malformed.status, 400)
  })

  it('builds the read-only bff / comment expression requests', () => {
    const all = capture(homeAll, {})
    assert.strictEqual(all.uri, '/api/social/emoji/bff/home/all')
    assert.strictEqual(all.options.preserveBigInt, true)

    const groups = capture(homeGroups, { scene: 'NOTE_COMMENT' })
    assert.strictEqual(groups.uri, '/api/social/emoji/bff/home/groups')
    assert.deepStrictEqual(groups.data, {
      needShowNewExpression: true,
      scene: 'NOTE_COMMENT',
    })

    const detail = capture(homeDetail, {
      groupId: 925002,
      type: 0,
      scene: 'comment',
    })
    assert.strictEqual(detail.uri, '/api/social/emoji/bff/home/detail')
    assert.deepStrictEqual(detail.data, {
      groupId: '925002',
      type: 0,
      scene: 'comment',
    })

    const expression = capture(commentExpression, { updateTime: 0 })
    assert.strictEqual(expression.uri, '/api/comment/expression/list')
    assert.deepStrictEqual(expression.data, { updateTime: '0' })
    assert.strictEqual(expression.options.preserveBigInt, true)
  })
})
