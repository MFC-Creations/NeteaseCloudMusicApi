const assert = require('assert')

let im
try {
  im = require('../public/listen_together_multi/js/im.mjs')
} catch (error) {
  const dynamicImport = new Function('specifier', 'return import(specifier)')
  before(async () => {
    im = await dynamicImport('../public/listen_together_multi/js/im.mjs')
  })
}

const CHATWL = ['chatwl01.yunxinfw.com:443', 'chatwl02.yunxinfw.com:443']

describe('NIM 聊天室地址解析（LBS）', () => {
  afterEach(() => {
    if (im && im.resetChatroomAddressCache) im.resetChatroomAddressCache()
  })

  it('token 返回的 link* 地址不能当聊天室地址', () => {
    // 实测 chatroom/token 的 addr 是 NIM link 服务器（link*.yunxinfw.com），
    // 把它交给 chatroomAddresses 会让 SDK 去 link 服务器握手并被 CORS 拦截。
    const linkAddrs = [
      'link2-23-bgp.yunxinfw.com:443',
      'link2-25-bgp.yunxinfw.com:443',
      'link2-21.yunxinw.com:9092',
    ]
    assert.deepStrictEqual(im.normalizeAddresses(linkAddrs), CHATWL)
    assert.deepStrictEqual(im.normalizeAddresses(linkAddrs.join(',')), CHATWL)
    assert.deepStrictEqual(
      im.normalizeAddresses('link2-21.yunxinw.com:9092'),
      CHATWL,
    )
  })

  it('保留有效的 chatwl*、去重并过滤非法值', () => {
    assert.deepStrictEqual(
      im.normalizeAddresses([
        'chatwl02.yunxinfw.com:443',
        'chatwl01.yunxinfw.com:443',
        'chatwl02.yunxinfw.com:443',
        'not-an-address',
        '',
      ]),
      ['chatwl02.yunxinfw.com:443', 'chatwl01.yunxinfw.com:443'],
    )
    assert.deepStrictEqual(im.normalizeAddresses(undefined), CHATWL)
    assert.deepStrictEqual(im.normalizeAddresses([]), CHATWL)
    // 不再绑定死 yunxinfw.com：LBS 下发其他 chatwl 域名也能用，但 weblink/link 一律不要
    assert.deepStrictEqual(
      im.filterChatroomAddresses([
        'weblink03.yunxinfw.com:443',
        'chatwl01.other.example:443',
      ]),
      ['chatwl01.other.example:443'],
    )
  })

  it('extractChatroomAddressesFromLbs：从 common.link 里筛出 chatwl* 并去重', () => {
    // 真实响应节选（https://lbs.netease.im/lbs/webconf.jsp/，2027-01-02 实测）
    const payload = {
      common: {
        link: [
          'weblink03.yunxinfw.com:443',
          'weblink04.yunxinfw.com:443',
          'weblink-bgp.netease.im:443',
          'chatwl02.yunxinfw.com:443',
          'chatwl01.yunxinfw.com:443',
          'chatwl02.yunxinfw.com:443',
          'weblink-bgp.netease.im:443',
        ],
        'link.default': ['weblink.netease.im:443'],
      },
    }
    assert.deepStrictEqual(im.extractChatroomAddressesFromLbs(payload), [
      'chatwl02.yunxinfw.com:443',
      'chatwl01.yunxinfw.com:443',
    ])
    assert.deepStrictEqual(im.extractChatroomAddressesFromLbs({}), [])
    assert.deepStrictEqual(im.extractChatroomAddressesFromLbs(null), [])
  })

  it('上游明确给 chatwl* 时不再请求 LBS', async () => {
    let fetched = 0
    const sources = []
    const addrs = await im.resolveChatroomAddresses(
      ['chatwl09.yunxinfw.com:443'],
      {
        fetchImpl: async () => {
          fetched += 1
          throw new Error('should not fetch')
        },
        forceLbs: true,
        onSource: (source) => sources.push(source),
      },
    )
    assert.deepStrictEqual(addrs, ['chatwl09.yunxinfw.com:443'])
    assert.strictEqual(fetched, 0)
    assert.deepStrictEqual(sources, ['explicit'])
  })

  it('token 只给 link* 地址时从 LBS 动态获取 chatwl*，之后走缓存', async () => {
    const calls = []
    const fetchImpl = async (url) => {
      calls.push(url)
      return {
        ok: true,
        json: async () => ({
          common: {
            link: [
              'weblink-bgp.netease.im:443',
              'chatwl02.yunxinfw.com:443',
              'chatwl01.yunxinfw.com:443',
            ],
          },
        }),
      }
    }
    const addrs = await im.resolveChatroomAddresses(
      ['link2-23-bgp.yunxinfw.com:443'],
      { fetchImpl },
    )
    assert.deepStrictEqual(addrs, [
      'chatwl02.yunxinfw.com:443',
      'chatwl01.yunxinfw.com:443',
    ])
    assert.strictEqual(calls.length, 1)
    assert.strictEqual(calls[0], im.CHATROOM_LBS_URLS[0])

    // 第二轮走内存缓存，不再打 LBS
    const sources = []
    await im.resolveChatroomAddresses(['link2-23-bgp.yunxinfw.com:443'], {
      fetchImpl: async () => {
        throw new Error('should use cache')
      },
      onSource: (source) => sources.push(source),
    })
    assert.deepStrictEqual(sources, ['cache'])
  })

  it('LBS 首个地址失败会试备用，全部失败才退回兜底', async () => {
    const calls = []
    const addrs = await im.resolveChatroomAddresses([], {
      fetchImpl: async (url) => {
        calls.push(url)
        if (calls.length === 1) return { ok: false, json: async () => ({}) }
        return {
          ok: true,
          json: async () => ({
            common: {
              link: ['weblink01.yunxinfw.com:443', 'chatwl07.yunxinfw.com:443'],
            },
          }),
        }
      },
      forceLbs: true,
    })
    assert.deepStrictEqual(addrs, ['chatwl07.yunxinfw.com:443'])
    assert.deepStrictEqual(calls, im.CHATROOM_LBS_URLS.slice(0, 2))

    im.resetChatroomAddressCache()
    const sources = []
    const fallback = await im.resolveChatroomAddresses([], {
      fetchImpl: async () => {
        throw new Error('network down')
      },
      forceLbs: true,
      onSource: (source) => sources.push(source),
    })
    assert.deepStrictEqual(fallback, im.DEFAULT_CHATROOM_ADDRS)
    assert.deepStrictEqual(sources, ['fallback'])
  })

  it('LBS 失败后的 60s 内直接走兜底，不重复等超时', async () => {
    await im.resolveChatroomAddresses([], {
      fetchImpl: async () => {
        throw new Error('network down')
      },
      forceLbs: true,
    })
    let fetched = 0
    const sources = []
    const second = await im.resolveChatroomAddresses([], {
      fetchImpl: async () => {
        fetched += 1
        throw new Error('should not fetch')
      },
      onSource: (source) => sources.push(source),
    })
    assert.deepStrictEqual(second, im.DEFAULT_CHATROOM_ADDRS)
    assert.strictEqual(fetched, 0)
    assert.deepStrictEqual(sources, ['backoff'])
  })
})
