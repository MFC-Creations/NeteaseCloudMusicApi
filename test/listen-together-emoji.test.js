const assert = require('assert')

let emoji
let emojiText
let picId

try {
  emoji = require('../public/listen_together_multi/js/emoji.mjs')
  emojiText = require('../public/listen_together_multi/js/emoji-text.mjs')
  picId = require('../public/listen_together_multi/js/pic-id.mjs')
} catch (error) {
  const dynamicImport = new Function('specifier', 'return import(specifier)')
  before(async () => {
    emoji = await dynamicImport('../public/listen_together_multi/js/emoji.mjs')
    emojiText = await dynamicImport(
      '../public/listen_together_multi/js/emoji-text.mjs',
    )
    picId = await dynamicImport('../public/listen_together_multi/js/pic-id.mjs')
  })
}

describe('picId → URL（官方 ImageUrlUtils 等价算法）', () => {
  it('computes MD5 correctly', () => {
    assert.strictEqual(picId.md5('abc'), '900150983cd24fb0d6963f7d28e17f72')
    assert.strictEqual(picId.md5(''), 'd41d8cd98f00b204e9800998ecf8427e')
  })

  it('matches known official emojiImgUrl (9/9 实测值之一)', () => {
    assert.strictEqual(
      picId.picIdToUrl('109951169239830280', 'gif'),
      'https://p1.music.126.net/m9zrYAzPbeN32fs7EulF9g==/109951169239830280.gif',
    )
    assert.strictEqual(
      picId.picIdToUrl('109951166368227986', 'gif'),
      'https://p1.music.126.net/lxA285-v8jSvcJxD1YDjsg==/109951166368227986.gif',
    )
    // 官方硬编码 URL（jadx `il0/v.java` 里出现的 .../MgrERz_.../109951169154658797.jpg）
    assert.strictEqual(
      picId.picIdToUrl('109951169154658797', 'jpg'),
      'https://p1.music.126.net/MgrERz_auwIi5Km64TxwjQ==/109951169154658797.jpg',
    )
  })

  it('keeps the format, falls back to jpg, and only adds param when size > 0', () => {
    assert.strictEqual(
      picId.picIdToUrl('109951169154658797', 'png'),
      'https://p1.music.126.net/MgrERz_auwIi5Km64TxwjQ==/109951169154658797.png',
    )
    assert.strictEqual(
      picId.picIdToUrl('109951169154658797', 'unknown'),
      'https://p1.music.126.net/MgrERz_auwIi5Km64TxwjQ==/109951169154658797.jpg',
    )
    assert.ok(
      picId
        .picIdToUrl('109951169154658797', 'jpg', 100)
        .endsWith('?param=100y100'),
    )
    assert.ok(!picId.picIdToUrl('109951169154658797', 'jpg').includes('param='))
  })

  it('rejects non-numeric ids', () => {
    assert.strictEqual(picId.picIdToUrl('', 'jpg'), '')
    assert.strictEqual(picId.picIdToUrl('abc', 'jpg'), '')
  })
})

describe('表情归一化与发送体', () => {
  const sticker = {
    emojiId: 3006,
    emojiGroupId: 3001,
    emojiName: '击掌',
    picIdStr: '109951166368227986',
    format: 'gif',
    width: 300,
    height: 300,
  }

  it('derives the URL from picIdStr when emojiImgUrl is missing', () => {
    const item = emoji.normalizeEmoji(sticker)
    assert.strictEqual(
      item.emojiImgUrl,
      'https://p1.music.126.net/lxA285-v8jSvcJxD1YDjsg==/109951166368227986.gif',
    )
    assert.strictEqual(item.emojiGroupId, '3001')
    assert.strictEqual(item.picId, '109951166368227986')
  })

  it('refuses to build a URL from a numeric picId (already rounded)', () => {
    const item = emoji.normalizeEmoji({
      emojiName: '装可爱',
      picId: 109951173244080530,
      format: 'jpg',
    })
    assert.strictEqual(item, null)
  })

  it('prefers emojiImgUrl over picId conversion', () => {
    const item = emoji.normalizeEmoji({
      emojiName: '自定义',
      emojiImgUrl: 'http://p1.music.126.net/x/1.gif',
      picIdStr: '109951169239830280',
      format: 'gif',
    })
    assert.strictEqual(item.emojiImgUrl, 'http://p1.music.126.net/x/1.gif')
  })

  it('builds the 8-field clientExt.emoji and [emojiName] text for a sticker', () => {
    const payload = emoji.toSendEmoji(sticker)
    assert.strictEqual(payload.text, '[击掌]')
    assert.deepStrictEqual(payload.emoji, {
      name: '击掌',
      emojiId: 3006,
      picId: '109951166368227986',
      width: 300,
      height: 300,
      emojiGroupId: '3001',
      format: 'gif',
      emojiImgUrl:
        'https://p1.music.126.net/lxA285-v8jSvcJxD1YDjsg==/109951166368227986.gif',
      emojiName: '击掌',
    })
  })

  it('uses the fallback text for custom emoji (group 1 / empty emojiName)', () => {
    const payload = emoji.toSendEmoji({
      emojiId: 10075538,
      emojiGroupId: 1,
      emojiName: '',
      picIdStr: '109951169419221000',
      format: 'gif',
      width: 600,
      height: 600,
    })
    assert.strictEqual(payload.text, emoji.EMOJI_FALLBACK_TEXT)
    assert.strictEqual(payload.emoji.emojiGroupId, '1')
    assert.strictEqual(payload.emoji.picId, '109951169419221000')
  })

  it('keeps 18-digit emojiId as a string (no precision loss)', () => {
    const payload = emoji.toSendEmoji({
      emojiId: '109951173244080531',
      emojiGroupId: 3001,
      emojiName: '测试',
      picIdStr: '109951173244080531',
      format: 'jpg',
    })
    assert.strictEqual(payload.emoji.emojiId, '109951173244080531')
  })
})

describe('[表情名] 行内渲染', () => {
  const map = emoji.buildEmojiMap([
    { emojiName: '大笑', picIdStr: '109951163626288227', format: 'jpg' },
    { emojiName: '大笑', picIdStr: '109951163626288999', format: 'jpg' },
  ])
  const escape = (value) =>
    String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')

  it('replaces known [名称] tokens with inline images and escapes the rest', () => {
    const html = emoji.formatEmojiText('你好<&>[大笑]世界', map, escape)
    assert.ok(html.includes('<img class="emoji-inline"'))
    assert.ok(html.includes('alt="[大笑]"'))
    assert.ok(html.includes('你好&lt;&amp;'))
    assert.ok(html.includes('世界'))
  })

  it('leaves unknown tokens and plain text untouched (escaped)', () => {
    assert.strictEqual(
      emoji.formatEmojiText('没有[表情]', map, escape),
      '没有[表情]',
    )
    assert.strictEqual(emoji.formatEmojiText('<b>', map, escape), '&lt;b&gt;')
  })

  it('returns escaped text when the map is empty', () => {
    assert.strictEqual(
      emoji.formatEmojiText('[大笑] <x>', new Map(), escape),
      '[大笑] &lt;x&gt;',
    )
  })
})

describe('静态文字表情表', () => {
  it('has 60 小黄脸 + 23 多多西西 and renders to CDN urls', () => {
    assert.strictEqual(emojiText.EMOJI_EMOJI_IDS.length, 60)
    assert.strictEqual(emojiText.DOUDUO_EMOJI_IDS.length, 23)
    const names = emojiText.EMOJI_EMOJI_IDS.map((item) => item.name)
    assert.ok(names.includes('大笑'))
    assert.ok(
      emojiText.DOUDUO_EMOJI_IDS.some((item) => item.name.includes('多多')),
    )
    const item = emoji.normalizeEmoji({
      emojiName: '大笑',
      picIdStr: emojiText.EMOJI_EMOJI_IDS[0].id,
      format: 'jpg',
    })
    assert.ok(item.emojiImgUrl.includes('109951163626288227'))
  })
})
