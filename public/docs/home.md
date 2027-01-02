# NeteaseCloudMusicApi

由 [MFC-Creations](https://github.com/MFC-Creations/NeteaseCloudMusicApi) 维护的网易云音乐 Node.js API，默认分支为 `main`。

## 灵感来自

[disoul/electron-cloud-music](https://github.com/disoul/electron-cloud-music)

[darknessomi/musicbox](https://github.com/darknessomi/musicbox)

[sqaiyan/netmusic-node](https://github.com/sqaiyan/netmusic-node)

[UnblockNeteaseMusic](https://github.com/UnblockNeteaseMusic/server)

## 工作原理

跨站请求伪造 (CSRF), 伪造请求头 , 调用官方 API

## 安装

```shell
$ git clone https://github.com/MFC-Creations/NeteaseCloudMusicApi.git
$ cd NeteaseCloudMusicApi
$ pnpm i
```

## 运行

```shell
$ node app.js
```

服务器启动默认端口为 3000, 若不想使用 3000 端口 , 可使用以下命令 : Mac/Linux

```shell
$ PORT=4000 node app.js
```

windows 下使用 git-bash 或者 cmder 等终端执行以下命令 :

```shell
$ set PORT=4000 && node app.js
```

服务器启动默认 host 为 localhost,如果需要更改, 可使用以下命令 : Mac/Linux

```shell
$ HOST=127.0.0.1 node app.js
```

windows 下使用 git-bash 或者 cmder 等终端执行以下命令 :

```shell
$ set HOST=127.0.0.1 && node app.js
```

### npx 方式运行

以下命令运行上游已发布的兼容 npm 包，会自动安装依赖和运行。使用当前仓库代码请按上面的源码安装方式操作；仓库迁移不会转移 npm 包的发布权限。

```
npx @mf-creations/neteasecloudmusicapi@版本号
```

或者运行

```
npx @mf-creations/neteasecloudmusicapi@latest

```

此命令每次执行都会使用最新版

## Vercel 部署

v4.0.8 加入了 Vercel 配置文件,可以直接在 Vercel 下部署了,不需要自己的服务器(访问 Vercel 部署的接口,需要额外加一个 realIP 参数,如 `/song/url?id=1969519579&realIP=116.25.146.177`)

v4.29.9 加入了生成随机中国 IP 功能, 在请求时加上 `randomCNIP=true` 即可使用随机中国 IP, 如 `/song/url?id=1969519579&randomCNIP=true`

不能正常访问的,绑定下国内备案过的域名,之后即可正常访问

### 操作方法

1. [fork](https://github.com/MFC-Creations/NeteaseCloudMusicApi/fork) 此项目
2. 在 Vercel 官网点击 `New Project`
3. 点击 `Import Git Repository` 并选择你 fork 的此项目并点击`import`
4. 点击 `PERSONAL ACCOUNT` 的 `select`
5. 直接点`Continue`
6. `PROJECT NAME`自己填,`FRAMEWORK PRESET` 选 `Other` 然后直接点 `Deploy` 接着等部署完成即可


## 可以使用代理

在 query 参数中加上 proxy=your-proxy 即可让这一次的请求使用 proxy

```javascript
// 例子
const url = `http://localhost:3000/song/url?id=33894312&proxy=http://121.196.226.246:84`
fetch(url).then(function () {
  // do what you want
})

// 结果
// {"data":[{"id":33894312,"url":"http://m10.music.126.net/20180104125640/930a968b3fb04908b733506b3833e60b/ymusic/0fd6/4f65/43ed/a8772889f38dfcb91c04da915b301617.mp3","br":320000,"size":10691439,"md5":"a8772889f38dfcb91c04da915b301617","code":200,"expi":1200,"type":"mp3","gain":-2.0E-4,"fee":0,"uf":null,"payed":0,"flag":0,"canExtend":false}],"code": 200}
```

v3.3.0 后支持使用 PAC 代理,如 `?proxy=http://192.168.0.1/proxy.pac`

## 可以在 Node.js 调用

v3.31.0 后支持 Node.js 调用,导入的方法为`module`内的文件名,返回内容包含`status`和`body`,`status`为状态码,`body`为请求返回内容,参考`module_example` 文件夹下的 `test.js`

以下示例使用上游兼容 npm 包；使用克隆的当前仓库时，可通过 `require('./main')` 引入。

```js
const {
  login_cellphone,
  user_cloud,
} = require('@mf-creations/neteasecloudmusicapi')
async function main() {
  try {
    const result = await login_cellphone({
      phone: '手机号',
      password: '密码',
    })
    console.log(result)
    const result2 = await user_cloud({
      cookie: result.body.cookie, // 凭证
    })
    console.log(result2.body)
  } catch (error) {
    console.log(error)
  }
}
main()
```

## 支持 TypeScript

```ts
// test.ts
import { banner } from '@mf-creations/neteasecloudmusicapi'
banner({ type: 0 }).then((res) => {
  console.log(res)
})
```

## Docker 容器运行

从当前仓库源码构建并运行镜像：

```shell
git clone https://github.com/MFC-Creations/NeteaseCloudMusicApi.git
cd NeteaseCloudMusicApi
docker build . -t netease-cloud-music-api
docker run -d -p 3000:3000 --name ncm-api netease-cloud-music-api
```

本仓库发布镜像后可使用 `ghcr.io/mfc-creations/neteasecloudmusicapi:latest`，发布前请使用源码构建。接口请求的代理通过 `proxy` 参数指定。

## 调试工具

- 大部分请求参数或返回内容可在 `/api_decrypt.html` 里解析
- 请求参数模式下, 解密结果可直接带到 `/api.html` 继续调试
- 需要返回值加密时, 可传 `e_r=1`, `weapi` 和 `eapi` 都支持
- 目前支持算法 有 `weapi`, `eapi`, `linuxapi`, `xeapi` 和 `neapi` (xeapi 是一种不加密的特殊算法, 主要用于调试加密前的原始请求参数; neapi 走独立的压缩加密通道, 配置由 `/register/neapikey` 自动获取与刷新)


## 接口文档

### 调用前须知

AI 生成的图,仅供娱乐()

![ai generated](./aigen.png)

!> 本项目不提供线上 demo, 只提供在线文档服务, 请不要轻易信任使用他人提供的公开服务，以免发生安全问题,泄露自己的账号和密码

!> 为使用方便,降低门槛, 文档示例接口直接使用了 GET 请求,本项目同时支持 GET/POST 请按实际需求使用 (POST 请求 url 必须添加时间戳,使每次请求 url 不一样,不然请求会被缓存)

!> 由于接口做了缓存处理 ( 缓存 2 分钟,不缓存数据极容易引起网易服务器高频 ip 错误 , 可在 app.js 设置 , 可能会导致登录后获取不到 cookie), **相同的 url** 会在两分钟内只向网易服务器发一次请求 , 如果遇到不需要缓
存结果的接口 , 可在请求 url 后面加一个时间戳参数使 url 不同 , 例子 :
`/simi/playlist?id=347230&timestamp=1503019930000` (之所以加入缓存机制是因为项目早期没有缓存机制，很多 issues 都是报 IP 高频，请按自己需求改造缓存中间件(app.js)，源码不复杂)

!> 不要频繁调登录接口,不然可能会被风控,登录状态还存在就不要重复调登录接口

!> 如果是跨域请求 , 请在所有请求带上 `xhrFields: { withCredentials: true }` (axios 为 `withCredentials: true`, Fetch API 为 `fetch(url, { credentials: 'include' })`), 或直接手动传入 cookie (参见 `登录`), 否则
可能会因为没带上 cookie 导致 301, 具体例子可看 `public/test.html`, 访问`http://localhost:3000/test.html`(默认端口的话) 例子使用 jQuery 和 axios

!> 301 错误基本都是没登录就调用了需要登录的接口,如果登录了还是提示 301, 基本都是缓存把数据缓存起来了,解决方法是加时间戳或者等待 2 分钟或者重启服务重新登录后再调用接口,可自行改造缓存方法

!> 部分接口如登录接口不能调用太频繁 , 否则可能会触发 503 错误或者 ip 高频错误 ,若需频繁调用 , 需要准备 IP 代理池 (更新:已加入缓存机制,但仍需注意).

!> 本项目仅供学习使用,请尊重版权，请勿利用此项目从事商业行为或进行破坏版权行为

!> 文档可能会有缓存 , 如果文档版本和 github 上的版本不一致,请清除缓存再查看

!> 由于网易限制,此项目在国外服务器或部分国内云服务上使用会受到限制,如 `460 cheating异常`,如需解决 , 可使用`realIP`参数,传进国内 IP 解决,如:`?realIP=116.25.146.177`
即可解决

!> 接上, v4.29.9 加入了生成随机中国 IP 功能, 在请求时加上 `randomCNIP=true` 即可使用随机中国 IP, 如 `/song/url?id=1969519579&randomCNIP=true`

!> 图片加上 `?param=宽y高` 可控制图片尺寸，如 `http://p4.music.126.net/JzNK4a5PjjPIXAgVlqEc5Q==/109951164154280311.jpg?param=200y200`, `http://p4.music.126.net/JzNK4a5PjjPIXAgVlqEc5Q==/109951164154280311.jpg?param=50y50`

!> 分页接口返回字段里有`more`,more 为 true 则为有下一页

!> 如果不需要接口 headers 携带 cookies 信息,可以加上 noCookie 参数,如`?noCookie=true`

!> 接口支持手动传入 ua 参数,修改 user-agent,如 `?ua=Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36 Edg/123.0.0.0`

### 登录

说明 : 登录有三个接口,建议使用`encodeURIComponent`对密码编码或者使用`POST`请求,避免某些特殊字符无法解析,如`#`(`#`在 url 中会被识别为 hash,而不是 query)

不要频繁调登录接口,不然可能会被风控,登录状态还存在就不要重复调登录接口

!> ~~因网易增加了网易云盾验证,密码登录暂时不要使用,尽量使用短信验证码登录和二维码登录,否则调用某些接口会触发需要验证的错误~~

!> 二开作者注: 在`v4.29.18`版本中修复了短信登录的问题, 现在可以正常使用了

#### 1. 手机登录

**必选参数 :**
`phone`: 手机号码

`password`: 密码

**可选参数 :**
`countrycode`: 国家码，用于国外手机号登录，例如美国传入：`1`

`md5_password`: md5 加密后的密码,传入后 `password` 参数将失效

`captcha`: 验证码,使用 `/captcha/sent` 或 `/captcha/sent/v1`接口传入手机号获取验证码,调用此接口传入验证码,可使用验证码登录,传入后 `password` 参数将失效

`sca`: 网易易盾滑块验证token, 获取方式未知

**接口地址 :** `/login/cellphone`

**调用例子 :** `/login/cellphone?phone=xxx&password=yyy` `/login/cellphone?phone=xxx&md5_password=yyy` `/login/cellphone?phone=xxx&captcha=1234`

#### 2. 邮箱登录

**必选参数 :**

`email`: 163 网易邮箱

`password`: 密码

**可选参数 :**

`md5_password`: md5 加密后的密码,传入后 `password` 将失效

**接口地址 :** `/login`

**调用例子 :** `/login?email=xxx@163.com&password=yyy`

完成登录后 , 会在浏览器保存一个 Cookies 用作登录凭证 , 大部分 API 都需要用到这个
Cookies,非跨域情况请求会自动带上 Cookies,跨域情况参考`调用前须知`

v3.30.0 后支持手动传入 cookie,登录接口返回内容新增 `cookie` 字段,保存到本地后,get 请求带上`?cookie=xxx` (先使用 `encodeURIComponent()` 编码 cookie 值) 或者 post 请求 body 带上 `cookie` 即可,如:`/user/cloud?cookie=xxx` 或者

```
{
    ...,
    cookie:"xxx"
}
```

另外的 cookie 说明:
可以直接从浏览器中获取 cookie 值, 只需要其中 key 为`MUSIC_U`的数据即可
请求

```
GET https://example.com/search?keywords=HELLO&cookie=MUSIC_U%3Dxxxx
POST https://example.com/search?keywords=HELLO
body {
  ...,
  "cookie": "MUSIC_U=xxxx"
}
```

#### 3. 二维码登录

说明: 二维码登录涉及到 3 个接口,调用务必带上时间戳,防止缓存

##### 1. 二维码 key 生成接口

说明: 调用此接口可生成一个 key

**接口地址 :** `/login/qr/key`

##### 2. 二维码生成接口

说明: 调用此接口传入上一个接口生成的 key 可生成二维码图片的 base64 和二维码信息,可使用 base64 展示图片,或者使用二维码信息内容自行使用第三方二维码生成库渲染二维码

必选参数: `key`,由第一个接口生成

可选参数: `qrimg` 传入后会额外返回二维码图片 base64 编码

**接口地址 :** `/login/qr/create`

**调用例子 :** `/login/qr/create?key=xxx`

##### 3. 二维码检测扫码状态接口

说明: 轮询此接口可获取二维码扫码状态,800 为二维码过期,801 为等待扫码,802 为待确认,803 为授权登录成功(803 状态码下会返回 cookies),如扫码后返回 502,则需加上 noCookie 参数,如`&noCookie=true`

必选参数: `key`,由第一个接口生成

**接口地址 :** `/login/qr/check`

**调用例子 :** `/login/qr/check?key=xxx`

调用可参考项目文件例子

`/public/qrlogin.html` (访问地址:http://localhost:3000/qrlogin.html)

`/public/qrlogin-nocookie.html` (访问地址:http://localhost:3000/qrlogin-nocookie.html)

#### 3. 游客登录

说明 : 直接调用此接口, 可获取游客 cookie,如果遇到其他接口未登录状态报 400 状态码需要验证的错误,可使用此接口获取游客 cookie 避免报错

**接口地址 :** `/register/anonimous`

#### 注意

调用登录接口的速度比调用其他接口慢 , 因为登录过程调用了加密算法

### 刷新登录

说明 : 调用此接口 , 可刷新登录状态,返回内容包含新的 cookie(不支持刷新二维码登录的 cookie)

**调用例子 :** `/login/refresh`

### 发送验证码

说明 : 调用此接口 ,传入手机号码, 可发送验证码

**必选参数 :** `phone`: 手机号码

**可选参数 :**
`ctcode`: 国家区号,默认 86 即中国

**接口地址 :** `/captcha/sent`

**调用例子 :** `/captcha/sent?phone=13xxx`

### 新版发送验证码

说明 : 调用此接口 ,传入手机号码, 可发送验证码

**必选参数 :** `phone`: 手机号码

**可选参数 :**
`ctcode`: 国家区号,默认 86 即中国

**接口地址 :** `/captcha/sent/v1`

**调用例子 :** `/captcha/sent/v1?phone=13xxx`

### 验证验证码

说明 : 调用此接口 ,传入手机号码和验证码, 可校验验证码是否正确

**必选参数 :** `phone`: 手机号码

`captcha`: 验证码

**可选参数 :**

`ctcode`: 国家区号,默认 86 即中国

**接口地址 :** `/captcha/verify`

**调用例子 :** `/captcha/verify?phone=13xxx&captcha=1597`

### 注册(修改密码)

说明 : 调用此接口 ,传入手机号码和验证码,密码,昵称, 可注册网易云音乐账号(同时可修改密码)

**必选参数 :**

`captcha`: 验证码

`phone` : 手机号码

`password`: 密码

`nickname`: 昵称

**可选参数 :**

`countrycode`: 国家码，用于国外手机号，例如美国传入：`1` ,默认 86 即中国

**接口地址 :** `/register/cellphone`

**调用例子 :** `/register/cellphone?phone=13xxx&password=xxxxx&captcha=1234&nickname=binary1345`

### 检测手机号码是否已注册

说明 : 调用此接口 ,可检测手机号码是否已注册
**必选参数 :**
`phone` : 手机号码

**可选参数 :**
`countrycode`: 国家码，用于国外手机号，例如美国传入：`1` ,默认 86 即中国

**接口地址 :** `/cellphone/existence/check`

**调用例子 :** `/cellphone/existence/check?phone=13xxx`

### 初始化昵称

说明 : 刚注册的账号(需登录),调用此接口 ,可初始化昵称
**必选参数 :**
`nickname` : 昵称

**接口地址 :** `/activate/init/profile`

**调用例子 :** `/activate/init/profile?nickname=testUser2019`

### 重复昵称检测

说明 : 调用此接口 ,可检测昵称是否重复,并提供备用昵称
**必选参数 :**
`nickname` : 昵称

**接口地址 :** `/nickname/check`

**调用例子 :** `/nickname/check?nickname=binaryify`

### 更换绑定手机

说明 : 调用此接口 ,可更换绑定手机(流程:先发送验证码到原手机号码,再发送验证码到新手机号码然后再调用此接口)

**必选参数 :**
`oldcaptcha`: 原手机验证码

`captcha`: 新手机验证码

`phone` : 手机号码

`ctcode` : 国家区号,默认 86 即中国

**接口地址 :** `/rebind`

**调用例子 :** `/rebind?phone=xxx&oldcaptcha=1234&captcha=5678`

### 退出登录

说明 : 调用此接口 , 可退出登录

**调用例子 :** `/logout`

### 登录状态

说明 : 调用此接口,可获取登录状态

**接口地址 :** `/login/status`

### 获取用户详情

说明 : 登录后调用此接口 , 传入用户 id, 可以获取用户详情

**必选参数 :** `uid` : 用户 id

**接口地址 :** `/user/detail`

**调用例子 :** `/user/detail?uid=32953014`

### 获取账号信息

说明 : 登录后调用此接口 ,可获取用户账号信息

**接口地址 :** `/user/account`

**调用例子 :** `/user/account`

### 获取用户信息 , 歌单，收藏，mv, dj 数量

说明 : 登录后调用此接口 , 可以获取用户信息

**接口地址 :** `/user/subcount`

**调用例子 :** `/user/subcount`

### 获取用户等级信息

说明 : 登录后调用此接口 , 可以获取用户等级信息,包含当前登录天数,听歌次数,下一等级需要的登录天数和听歌次数,当前等级进度,对应 https://music.163.com/#/user/level

**接口地址 :** `/user/level`

**调用例子 :** `/user/level`

### 获取用户绑定信息

说明 : 登录后调用此接口 , 可以获取用户绑定信息

**必选参数 :** `uid` : 用户 id

**接口地址 :** `/user/binding`

**调用例子 :** `/user/binding?uid=32953014`

### 用户绑定手机

说明 : 登录后调用此接口 , 可以更换绑定手机

**必选参数 :**

`phone` : 手机号码

`oldcaptcha`: 原手机号码的验证码

`captcha`:新手机号码的验证码

**可选参数 :**

`countrycode`: 国家地区代码,默认 86

**接口地址 :** `/user/replacephone`

**调用例子 :** `/user/replacephone?phone=xxx&captcha=1234&oldcaptcha=2345`

### 更新用户信息

说明 : 登录后调用此接口 , 传入相关信息,可以更新用户信息

**必选参数 :**

```
gender: 性别 0:保密 1:男性 2:女性

birthday: 出生日期,时间戳 unix timestamp

nickname: 用户昵称

province: 省份id

city: 城市id

signature：用户签名
```

**接口地址 :** `/user/update`

**调用例子 :** `/user/update?gender=0&signature=测试签名&city=440300&nickname=binary&birthday=1525918298004&province=440000`

### 更新头像

说明 : 登录后调用此接口,使用`'Content-Type': 'multipart/form-data'`上传图片 formData(name 为'imgFile'),可更新头像(参考: https://github.com/MFC-Creations/NeteaseCloudMusicApi/blob/main/public/avatar_update.html ),支持命令行调用,参考 module_example 目录下`avatar_upload.js`

**可选参数 :**

`imgSize` : 图片尺寸,默认为 300

`imgX` : 水平裁剪偏移,方形图片可不传,默认为 0
`imgY` : 垂直裁剪偏移,方形图片可不传,默认为 0

**接口地址 :** `/avatar/upload`

**调用例子 :** `/avatar/upload?imgSize=200`

### 私信和通知接口

说明 : 登录后调用此接口,可获取私信和通知数量信息

**接口地址 :** `/pl/count`

**调用例子 :** `/pl/count`

### 国家编码列表

说明 : 调用此接口,可获取国家编码列表

**接口地址 :** `/countries/code/list`

### 获取用户歌单

说明 : 登录后调用此接口 , 传入用户 id, 可以获取用户歌单

**必选参数 :** `uid` : 用户 id

**可选参数 :**

`limit` : 返回数量 , 默认为 30

`offset` : 偏移数量，用于分页 , 如 :( 页数 -1)\*30, 其中 30 为 limit 的值 , 默认为 0

**接口地址 :** `/user/playlist`

**调用例子 :** `/user/playlist?uid=32953014`

### 更新歌单

说明 : 登录后调用此接口,可以更新用户歌单

**必选参数 :**

```
id:歌单id

name:歌单名字

desc:歌单描述

tags:歌单tag ,多个用 `;` 隔开,只能用官方规定标签
```

**接口地址 :** `/playlist/update`

**调用例子 :** `/playlist/update?id=24381616&name=新歌单&desc=描述&tags=欧美`

### 更新歌单描述

说明 : 登录后调用此接口,可以单独更新用户歌单描述

**必选参数 :**

```
id:歌单id

desc:歌单描述

```

**接口地址 :** `/playlist/desc/update`

**调用例子 :** `/playlist/desc/update?id=24381616&desc=描述`

### 更新歌单名

说明 : 登录后调用此接口,可以单独更新用户歌单名

**必选参数 :**

```
id: 歌单id

name: 歌单名

```

**接口地址 :** `/playlist/name/update`

**调用例子 :** `/playlist/name/update?id=24381616&name=歌单名`

### 更新歌单标签

说明 : 登录后调用此接口,可以单独更新用户歌单标签

**必选参数 :**

```
id: 歌单id

tags: 歌单标签

```

**接口地址 :** `/playlist/tags/update`

**调用例子 :** `/playlist/tags/update?id=24381616&tags=学习`

### 歌单封面上传

说明 : 登录后调用此接口,使用`'Content-Type': 'multipart/form-data'`上传图片 formData(name 为'imgFile'),可更新歌单封面(参考:https://github.com/MFC-Creations/NeteaseCloudMusicApi/blob/main/public/playlist_cover_update.html)

**必选参数 :**
`id`: 歌单 id 3143833470

**可选参数 :**

`imgSize` : 图片尺寸,默认为 300

`imgX` : 水平裁剪偏移,方形图片可不传,默认为 0
`imgY` : 垂直裁剪偏移,方形图片可不传,默认为 0

**接口地址 :** `/playlist/cover/update`

**调用例子 :** `/playlist/cover/update?id=3143833470&imgSize=200`

### 调整歌单顺序

说明 : 登录后调用此接口,可以根据歌单 id 顺序调整歌单顺序

**必选参数 :**

`ids`: 歌单 id 列表

**接口地址 :** `/playlist/order/update`

**调用例子 :** `/playlist/order/update?ids=[111,222]`

### 调整歌曲顺序

说明 : 登录后调用此接口,可以根据歌曲 id 顺序调整歌曲顺序

**必选参数 :**
`pid`: 歌单 id

`ids`: 歌曲 id 列表

**接口地址 :** `/song/order/update`

**调用例子 :** `/song/order/update?pid=2039116066&ids=[5268328,1219871]`

### 获取用户历史评论

说明 : 登录后调用此接口 , 传入用户 id, 可以获取用户历史评论

**必选参数 :** `uid` : 用户 id

**可选参数 :**

`limit` : 返回数量 , 默认为 10

`time`: 上一条数据的 time,第一页不需要传,默认为 0

**接口地址 :** `/user/comment/history`

**调用例子 :** `/user/comment/history?uid=32953014` `/user/comment/history?uid=32953014&limit=1&time=1616217577564` (需要换成自己的用户 id)

### 获取用户电台

说明 : 登录后调用此接口 , 传入用户 id, 可以获取用户电台

**必选参数 :** `uid` : 用户 id

**接口地址 :** `/user/dj`

**调用例子 :** `/user/dj?uid=32953014`

### 获取用户关注列表

说明 : 登录后调用此接口 , 传入用户 id, 可以获取用户关注列表

**必选参数 :** `uid` : 用户 id

**可选参数 :**

`limit` : 返回数量 , 默认为 30

`offset` : 偏移数量，用于分页 ,如 :( 页数 -1)\*30, 其中 30 为 limit 的值 , 默认为 0

**接口地址 :** `/user/follows`

**调用例子 :** `/user/follows?uid=32953014`

### 获取用户粉丝列表

说明 : 登录后调用此接口 , 传入用户 id, 可以获取用户粉丝列表

**必选参数 :** `uid` : 用户 id

**可选参数 :**
`limit` : 返回数量 , 默认为 20

`offset` : 偏移数量，用于分页 ,如 :( 页数 -1)\*30, 其中 30 为 limit 的值 , 默认为 0

**接口地址 :** `/user/followeds`

**调用例子 :** `/user/followeds?uid=32953014` `/user/followeds?uid=416608258&limit=1` `/user/followeds?uid=416608258&limit=1&offset=1`

### 获取用户动态

说明 : 登录后调用此接口 , 传入用户 id, 可以获取用户动态

**必选参数 :** `uid` : 用户 id

**可选参数 :** `limit` : 返回数量 , 默认为 30

`lasttime` : 返回数据的 `lasttime` ,默认-1,传入上一次返回结果的 lasttime,将会返回下一页的数据

接口会传入官方客户端使用的 `fromRN=true`，登录用户读取自己的动态时可获得网易云允许本人查看的非公开动态。返回的 `size` 是网易云账户侧统计值，不保证等于分页后实际可获取的动态数量。

**接口地址 :** `/user/event`

**调用例子 :** `/user/event?uid=32953014` `/user/event?uid=32953014&limit=1&lasttime=1558011138743`

返回结果的`type`参数对应:

```
18 分享单曲
19 分享专辑
17、28 分享电台节目
22 转发
39 发布视频
35、13 分享歌单
24 分享专栏文章
41、21 分享视频
```

### 获取当前登录用户的全部可枚举动态

说明 : 登录后调用此接口，会组合 `/user/account` 与 `/user/event` 的原子能力：先从 Cookie 取得当前用户 id，再自动跟随 `lasttime` 游标读取至 `more=false`。接口返回网易云允许当前用户本人查看的公开及非公开动态，不能读取其他用户的私密动态。

本接口不接受 `limit` 或 `lasttime`，一次请求会完成全部上游分页。账号动态较多时，请预留足够的请求时间。

数量字段说明：

- `size`：网易云返回的账户统计数量，可能包含已删除、被屏蔽、资源失效或旧类型且不再下发的记录。
- `retrievedCount`：本次实际取得的唯一动态数量，始终等于 `events.length`。
- `unavailableCount`：`size - retrievedCount` 的正差值；缺失记录没有返回 id，无法继续读取或修改。
- `sizeMismatch`：`size` 与 `retrievedCount` 是否不一致。若上游未返回 `size`，相关字段为 `null`。
- `pageCount`：本次实际请求的上游分页数量。

每条动态的 `privacySetting` 表示当前可见权限：`0` 为所有人，`1` 为我关注的人，`2` 为仅自己，`6` 为互相关注的人。

**接口地址 :** `/user/event/all`

**调用例子 :** `/user/event/all`

### 修改动态可见权限

说明 : 登录后调用此接口，可以修改当前账号本人发布的单条动态的可见权限。此接口只负责一次原子修改；上游没有批量修改接口。如需批量操作，可先调用 `/user/event/all` 并按 `privacySetting` 筛选，再由调用方逐条调用本接口，同时自行处理限速、失败重试和部分成功。

**必选参数 :** `evId` : 动态 id

`privacy` : 目标可见权限。`0` 为所有人，`1` 为我关注的人，`2` 为仅自己，`6` 为互相关注的人

**接口地址 :** `/event/privacy`

**调用例子 :** `/event/privacy?evId=6712917601&privacy=0`

### 转发用户动态

说明 : 登录后调用此接口 ,可以转发用户动态

**必选参数 :** `uid` : 用户 id

`evId` : 动态 id

`forwards` : 转发的评论

**接口地址 :** `/event/forward`

**调用例子 :** `/event/forward?evId=6712917601&uid=32953014&forwards=测试内容`

### 删除用户动态

说明 : 登录后调用此接口 ,可以删除用户动态

**必选参数 :** `evId` : 动态 id

**接口地址 :** `/event/del`

**调用例子 :** `/event/del?evId=6712917601`

### 分享文本、歌曲、歌单、mv、电台、电台节目到动态

说明 : 登录后调用此接口 ,可以分享文本、歌曲、歌单、mv、电台、电台节目,专辑到动态

**必选参数 :** `id` : 资源 id （歌曲，歌单，mv，电台，电台节目对应 id）

**可选参数 :** `type`: 资源类型，默认歌曲 song，可传 `song`,`playlist`,`mv`,`djradio`,`djprogram`, `album`

`msg`: 内容，140 字限制，支持 emoji，@用户名（`/user/follows`接口获取的用户名，用户名后和内容应该有空格），图片暂不支持

**接口地址 :** `/share/resource`

**调用例子 :** `/share/resource?id=1297494209&msg=测试` `/share/resource?type=djradio&id=336355127` `/share/resource?type=djprogram&id=2061034798` `/share/resource?type=djprogram&id=2061034798&msg=测试@binaryify 测试` `/share/resource?type=noresource&msg=测试`

### 获取动态评论

说明 : 登录后调用此接口 , 可以获取动态下评论

**必选参数 :** `threadId` : 动态 id，可通过 `/event`，`/user/event` 接口获取

**接口地址 :** `/comment/event`

**调用例子 :** `/comment/event?threadId=A_EV_2_6559519868_32953014`

### 关注/取消关注用户

说明 : 登录后调用此接口 , 传入用户 id, 和操作 t,可关注/取消关注用户

**必选参数 :**

`id` : 用户 id

`t` : `1`为关注,其他为取消关注

**接口地址 :** `/follow`

**调用例子 :** `/follow?id=32953014&t=1`

### 获取用户播放记录

说明 : 登录后调用此接口 , 传入用户 id, 可获取用户播放记录

**必选参数 :** `uid` : 用户 id

**可选参数 :** `type` : type=1 时只返回 weekData, type=0 时返回 allData

**接口地址 :** `/user/record`

**调用例子 :** `/user/record?uid=32953014&type=1`

### 获取热门话题

说明 : 调用此接口 , 可获取热门话题

**可选参数 :** `limit`: 取出评论数量 , 默认为 20

`offset`: 偏移数量 , 用于分页 , 如 :( 评论页数 -1)\*20, 其中 20 为 limit 的值

**接口地址 :** `/hot/topic`

**调用例子 :** `/hot/topic?limit=30&offset=30`

### 获取话题详情

说明 : 调用此接口 , 可获取话题详情

**接口地址 :** `/topic/detail`

**调用例子 :** `/topic/detail?actid=111551188`

### 获取话题详情热门动态

说明 : 调用此接口 , 可获取话题详情热门动态

**接口地址 :** `/topic/detail/event/hot`

**调用例子 :** `/topic/detail/event/hot?actid=111551188`

### 云村热评(官方下架,暂不能用)

说明 : 登录后调用此接口 , 可获取云村热评。**官方已下架，本仓库没有对应实现**，留档参考。

**原接口地址 :** `/comment/hotwall/list`

### 心动模式/智能播放

说明 : 登录后调用此接口 , 可获取心动模式/智能播放列表
**必选参数 :** `id` : 歌曲 id

`pid` : 歌单 id

**可选参数 :**
`sid` : 要开始播放的歌曲的 id

**接口地址 :** `/playmode/intelligence/list`

**调用例子 :** `/playmode/intelligence/list?id=33894312&pid=24381616` , `/playmode/intelligence/list?id=33894312&pid=24381616&sid=36871368`

### 获取动态列表

说明 : 调用此接口 , 可获取各种动态 , 对应网页版网易云，朋友界面里的各种动态消息
，如分享的视频，音乐，照片等！

**必选参数 :**
`pagesize` : 每页数据,默认 20

`lasttime` : 返回数据的 `lasttime` ,默认-1,传入上一次返回结果的 lasttime,将会返回下一页的数据

**接口地址 :** `/event`

**调用例子 :** `/event?pagesize=30&lasttime=1556740526369`

### 歌手分类列表

说明 : 调用此接口,可获取歌手分类列表

**可选参数 :**

`limit` : 返回数量 , 默认为 30

`offset` : 偏移数量，用于分页 , 如
: 如 :( 页数 -1)\*30, 其中 30 为 limit 的值 , 默认为 0
`initial`: 按首字母索引查找参数,如 `/artist/list?type=1&area=96&initial=b` 返回内容将以 name 字段开头为 b 或者拼音开头为 b 为顺序排列, 热门传-1,#传 0

`type` 取值:

```
-1:全部
1:男歌手
2:女歌手
3:乐队
```

`area` 取值:

```
-1:全部
7华语
96欧美
8:日本
16韩国
0:其他
```

**接口地址 :** `/artist/list`

**调用例子 :** `/artist/list?type=1&area=96&initial=b` `/artist/list?type=2&area=2&initial=b`

### 收藏/取消收藏歌手

说明 : 调用此接口,可收藏歌手

**必选参数 :**

`id` : 歌手 id

`t`:操作,1 为收藏,其他为取消收藏

**接口地址 :** `/artist/sub`

**调用例子 :** `/artist/sub?id=6452&t=1`

### 歌手热门 50 首歌曲

说明 : 调用此接口,可获取歌手热门 50 首歌曲

**必选参数 :**

`id` : 歌手 id

**接口地址 :** `/artist/top/song`

**调用例子 :** `/artist/top/song?id=6452`

### 歌手全部歌曲

说明 : 调用此接口,可获取歌手全部歌曲
**必选参数 :**

`id` : 歌手 id

**可选参数 :**

`order` : `hot` ,`time` 按照热门或者时间排序

`limit`: 取出歌单数量 , 默认为 50

`offset`: 偏移数量 , 用于分页 , 如 :( 评论页数 -1)\*50, 其中 50 为 limit 的值

**接口地址 :** `/artist/songs`

**调用例子 :** `/artist/songs?id=6452`

### 收藏的歌手列表

说明 : 调用此接口,可获取收藏的歌手列表

**可选参数 :**

`limit`: 取出歌单数量 , 默认为 25

`offset`: 偏移数量 , 用于分页 , 如 :( 评论页数 -1)\*25, 其中 25 为 limit 的值

**接口地址 :** `/artist/sublist`

**调用例子 :** `/artist/sublist`

### 收藏的专栏

说明 : 调用此接口,可获取收藏的专栏

**可选参数 :**

`limit`: 取出歌单数量 , 默认为 50

`offset`: 偏移数量 , 用于分页 , 如 :( 评论页数 -1)\*50, 其中 50 为 limit 的值

**接口地址 :** `/topic/sublist`

**调用例子 :** `/topic/sublist?limit=2&offset=1`

### 收藏视频

说明 : 调用此接口,可收藏视频

**必选参数 :**

`id` : 视频 id

`t` : 1 为收藏,其他为取消收藏

**接口地址 :** `/video/sub`

**调用例子 :** `/video/sub`

### 收藏/取消收藏 MV

说明 : 调用此接口,可收藏/取消收藏 MV

**必选参数 :**

`mvid` : MV id

`t` : 1 为收藏,其他为取消收藏

**接口地址 :** `/mv/sub`

**调用例子 :** `/mv/sub`

### 收藏的 MV 列表

说明 : 调用此接口,可获取收藏的 MV 列表

**接口地址 :** `/mv/sublist`

**调用例子 :** `/mv/sublist`

### 歌单分类

说明 : 调用此接口,可获取歌单分类,包含 category 信息

**接口地址 :** `/playlist/catlist`

**调用例子 :** `/playlist/catlist`

### 热门歌单分类

说明 : 调用此接口,可获取歌单分类,包含 category 信息

**接口地址 :** `/playlist/hot`

**调用例子 :** `/playlist/hot`

### 歌单 ( 网友精选碟 )

说明 : 调用此接口 , 可获取网友精选碟歌单

**可选参数 :** `order`: 可选值为 'new' 和 'hot', 分别对应最新和最热 , 默认为
'hot'

`cat`: tag, 比如 " 华语 "、" 古风 " 、" 欧美 "、" 流行 ", 默认为
"全部",可从歌单分类接口获取(/playlist/catlist)

`limit`: 取出歌单数量 , 默认为 50

`offset`: 偏移数量 , 用于分页 , 如 :( 评论页数 -1)\*50, 其中 50 为 limit 的值

**接口地址 :** `/top/playlist`

**调用例子 :** `/top/playlist?limit=10&order=new`

### 精品歌单标签列表

说明 : 调用此接口 , 可获取精品歌单标签列表

**接口地址 :** `/playlist/highquality/tags`

**调用例子 :** `/playlist/highquality/tags`

### 获取精品歌单

说明 : 调用此接口 , 可获取精品歌单

**可选参数 :** `cat`: tag, 比如 " 华语 "、" 古风 " 、" 欧美 "、" 流行 ", 默认为
"全部",可从精品歌单标签列表接口获取(`/playlist/highquality/tags`)

`limit`: 取出歌单数量 , 默认为 50

`before`: 分页参数,取上一页最后一个歌单的 `updateTime` 获取下一页数据

**接口地址 :** `/top/playlist/highquality`

**调用例子 :** `/top/playlist/highquality?before=1503639064232&limit=3`

### 相关歌单

说明: 请替换为[相关歌单推荐](#相关歌单推荐)接口; 本接口通过 html 抓取内容, 现已无法抓取歌单

~~说明 : 调用此接口,传入歌单 id 可获取相关歌单(对应页面 [https://music.163.com/#/playlist?id=1](https://music.163.com/#/playlist?id=1))~~

~~**必选参数 :** `id` : 歌单 id~~

~~**接口地址 :** `/related/playlist`~~

~~**调用例子 :** `/related/playlist?id=1`~~

### 获取歌单详情

说明 : 歌单能看到歌单名字, 但看不到具体歌单内容 , 调用此接口 , 传入歌单 id, 可
以获取对应歌单内的所有的音乐(未登录状态只能获取不完整的歌单,登录后是完整的)，但是返回的 trackIds 是完整的，tracks 则是不完整的，可拿全部 trackIds 请求一次 `song/detail` 接口获取所有歌曲的详情 ([https://github.com/Binaryify/NeteaseCloudMusicApi/issues/452](https://github.com/Binaryify/NeteaseCloudMusicApi/issues/452))

**必选参数 :** `id` : 歌单 id

**可选参数 :** `s` : 歌单最近的 s 个收藏者,默认为 8

**接口地址 :** `/playlist/detail`

**调用例子 :** `/playlist/detail?id=24381616`

### 获取歌单所有歌曲

说明 : 由于网易云接口限制，歌单详情只会提供 10 首歌，通过调用此接口，传入对应的歌单`id`，即可获得对应的所有歌曲

**必选参数 :** `id` : 歌单 id

**可选参数 :** `limit` : 限制获取歌曲的数量，默认值为当前歌单的歌曲数量

**可选参数 :** `offset` : 默认值为 0

**接口地址 :** `/playlist/track/all`

**调用例子 :** `/playlist/track/all?id=24381616&limit=10&offset=1`

> 注：关于`offset`，你可以这样理解，假设你当前的歌单有 200 首歌
>
> 你传入 limit=50&offset=0 等价于 limit=50，你会得到第 1-50 首歌曲

> 你传入 limit=50&offset=50，你会得到第 51-100 首歌曲

> 如果你设置 limit=50&offset=100，你就会得到第 101-150 首歌曲

### 歌单详情动态

说明 : 调用后可获取歌单详情动态部分,如评论数,是否收藏,播放数

**必选参数 :** `id` : 歌单 id

**接口地址 :** `/playlist/detail/dynamic`

**调用例子 :** `/playlist/detail/dynamic?id=24381616`

### 歌单更新播放量

说明 : 调用后可更新歌单播放量

**必选参数 :** `id` : 歌单 id

**接口地址 :** `/playlist/update/playcount`

**调用例子 :** `/playlist/update/playcount?id=24381616`

### 获取音乐 url

说明 : 使用歌单详情接口后 , 能得到的音乐的 id, 但不能得到的音乐 url, 调用此接口, 传入的音乐 id( 可多个 , 用逗号隔开 ), 可以获取对应的音乐的 url,未登录状态或者非会员返回试听片段(返回字段包含被截取的正常歌曲的开始时间和结束时间)

遇到 403 错误时，请在 head 标签内加入 `<meta name="referrer" content="no-referrer">`

**必选参数 :** `id` : 音乐 id

**可选参数 :** `br`: 码率,默认设置了 999000 即最大码率,如果要 320k 则可设置为 320000,其他类推

**接口地址 :** `/song/url`

**调用例子 :** `/song/url?id=1969519579` `/song/url?id=1969519579,33894312`

### 获取音乐 url - 新版

说明 : 使用注意事项同上

**必选参数 :** `id` : 音乐 id
`level`: 播放音质等级, 分为 `standard` => `标准`,`higher` => `较高`, `exhigh`=>`极高`,
`lossless`=>`无损`, `hires`=>`Hi-Res`, `jyeffect` => `高清臻音`, `dolby` => `杜比全景声`, `vivid` => `臻音全景声`, `jymaster` => `超清母带`, `sky` => `沉浸环绕声`
`unblock`: 是否使用使用歌曲解锁, 分为`true`和`false`

**可选参数 :** `immerseType`: 沉浸声环绕声类型, 分为`c512` => `新版c51类型`, `ste2` => `新版环绕立体声类型`, `aac2` => `新版aac类型`, `c51` => `c51类型`, `ste` => `环绕立体声类型`, `aac` => `aac类型`, 仅在 `level=sky` 时生效, 默认为 `c51`

**接口地址 :** `/song/url/v1`

**调用例子 :** `/song/url/v1?id=1969519579&level=exhigh` `/song/url/v1?id=1969519579,33894312&level=lossless` `/song/url/v1?id=1969519579&level=sky&immerseType=ste` `/song/url/v1?id=1969519579&level=vivid`

说明：`杜比全景声`音质需要设备支持，不同的设备可能会返回不同码率的 url。cookie 需要传入`os=pc`保证返回正常码率的 url。

### 302到音乐 url - 新版

说明 : 只允许传入单个`id`，会使用302重定向请求到目标url

**必选参数 :** `id` : 音乐 id
`level`: 播放音质等级, 分为 `standard` => `标准`,`higher` => `较高`, `exhigh`=>`极高`,
`lossless`=>`无损`, `hires`=>`Hi-Res`, `jyeffect` => `高清臻音`, `dolby` => `杜比全景声`, `vivid` => `臻音全景声`, `jymaster` => `超清母带`, `sky` => `沉浸环绕声`
`unblock`: 是否使用使用歌曲解锁, 分为`true`和`false`

**接口地址 :** `/song/url/v1/302`

**调用例子 :** `/song/url/v1/302?id=1969519579&level=exhigh`

说明：`杜比全景声`音质需要设备支持，不同的设备可能会返回不同码率的 url。cookie 需要传入`os=pc`保证返回正常码率的 url。

### 音乐是否可用

说明: 调用此接口,传入歌曲 id, 可获取音乐是否可用,返回 `{ success: true, message: 'ok' }` 或者 `{ success: false, message: '亲爱的,暂无版权' }`

**必选参数 :** `id` : 歌曲 id

**可选参数** : `br`: 码率,默认设置了 999000 即最大码率,如果要 320k 则可设置为 320000,其他类推

**接口地址 :** `/check/music`

**调用例子 :** `/check/music?id=1969519579`

### 直接获取灰色歌曲链接

说明 : 技术部分来自于 [UnblockNeteaseMusic](https://github.com/unblockneteasemusic/server) 的支持

**必选参数 :** `id` : 音乐 id

**可选参数 :** `source`: 选择要解灰的音源, 不支持多音源

**接口地址 :** `/song/url/match`

**调用例子 :** `/song/url/match?id=1969519579` `/song/url/match?id=1969519579`

### 搜索

说明 : 调用此接口 , 传入搜索关键词可以搜索该音乐 / 专辑 / 歌手 / 歌单 / 用户 ,
关键词可以多个 , 以空格隔开 , 如 " 周杰伦 搁浅 "( 不需要登录 ), 可通过 `/song/url` 接口传入歌曲 id 获取具体的播放链接

**必选参数 :** `keywords` : 关键词

**可选参数 :** `limit` : 返回数量 , 默认为 30 `offset` : 偏移数量，用于分页 , 如
: 如 :( 页数 -1)\*30, 其中 30 为 limit 的值 , 默认为 0

`type`: 搜索类型；默认为 1 即单曲 , 取值意义 : 1: 单曲, 10: 专辑, 100: 歌手, 1000:
歌单, 1002: 用户, 1004: MV, 1006: 歌词, 1009: 电台, 1014: 视频, 1018:综合, 2000:声音(搜索声音返回字段格式会不一样)

**接口地址 :** `/search` 或者 `/cloudsearch`(更全)

**调用例子 :** `/search?keywords=海阔天空` `/cloudsearch?keywords=海阔天空`

### 默认搜索关键词

说明 : 调用此接口 , 可获取默认搜索关键词

**接口地址 :** `/search/default`

### 热搜列表(简略)

说明 : 调用此接口,可获取热门搜索列表

**接口地址 :** `/search/hot`

**调用例子 :** `/search/hot`

### 热搜列表(详细)

说明 : 调用此接口,可获取热门搜索列表

**接口地址 :** `/search/hot/detail`

**调用例子 :** `/search/hot/detail`

### 搜索建议

说明 : 调用此接口 , 传入搜索关键词可获得搜索建议 , 搜索结果同时包含单曲 , 歌手 , 歌单信息

**必选参数 :** `keywords` : 关键词

**可选参数 :** `type` : 如果传 'mobile' 则返回移动端数据

**接口地址 :** `/search/suggest`

**调用例子 :** `/search/suggest?keywords=海阔天空` `/search/suggest?keywords=海阔天空&type=mobile`

### 搜索多重匹配

说明 : 调用此接口 , 传入搜索关键词可获得搜索结果

**必选参数 :** `keywords` : 关键词

**接口地址 :** `/search/multimatch`

**调用例子 :** `/search/multimatch?keywords=海阔天空`

### 新建歌单

说明 : 调用此接口 , 传入歌单名字可新建歌单

**必选参数 :** `name` : 歌单名

**可选参数 :**

`privacy` : 是否设置为隐私歌单，默认否，传'10'则设置成隐私歌单

`type` : 歌单类型,默认'NORMAL',传 'VIDEO'则为视频歌单,传 'SHARED'则为共享歌单

**接口地址 :** `/playlist/create`

**调用例子 :** `/playlist/create?name=测试歌单`,`/playlist/create?name=test&type=VIDEO`

### 删除歌单

说明 : 调用此接口 , 传入歌单 id 可删除歌单

**必选参数 :** `id` : 歌单 id,可多个,用逗号隔开

**接口地址 :** `/playlist/delete`

**调用例子 :** `/playlist/delete?id=2947311456` , `/playlist/delete?id=5013464397,5013427772`

### 收藏/取消收藏歌单

说明 : 调用此接口 , 传入类型和歌单 id 可收藏歌单或者取消收藏歌单

**必选参数 :**

`t` : 类型,1:收藏,2:取消收藏

`id` : 歌单 id

**接口地址 :** `/playlist/subscribe`

**调用例子 :** `/playlist/subscribe?t=1&id=106697785` `/playlist/subscribe?t=2&id=106697785`

### 歌单收藏者

说明 : 调用此接口 , 传入歌单 id 可获取歌单的所有收藏者
**必选参数 :**

`id` : 歌单 id

**可选参数 :** `limit`: 取出评论数量 , 默认为 20

`offset`: 偏移数量 , 用于分页 , 如 :( 评论页数 -1)\*20, 其中 20 为 limit 的值

**接口地址 :** `/playlist/subscribers`

**调用例子 :** `/playlist/subscribers?id=544215255&limit=30`

### 对歌单添加或删除歌曲

说明 : 调用此接口 , 可以添加歌曲到歌单或者从歌单删除某首歌曲 ( 需要登录 )

!> 警告: 在`v4.29.7`版本后, 在网易云登陆后请求要带上`timestamp`字段, 否则会导致请求不合法

**必选参数 :**

`op`: 从歌单增加单曲为 add, 删除为 del

`pid`: 歌单 id
`tracks`: 歌曲 id,可多个,用逗号隔开

**接口地址 :** `/playlist/tracks`

**调用例子 :** `/playlist/tracks?op=add&pid=24381616&tracks=347231` ( 对应把歌曲添加到 ' 我 ' 的歌单 , 测试的时候请把这里的 pid 换成你自己的, id 和 tracks 不对可能会报 502 错误)

### 收藏视频到视频歌单

说明 : 调用此接口 , 可收藏视频到视频歌单 ( 需要登录 )

**必选参数 :**

`pid` : 歌单 id

`ids` : 视频 id,支持多个,用`,`隔开

**接口地址 :** `/playlist/track/add`

**调用例子 :** `/playlist/track/add?pid=5271999357&ids=186041`

### 删除视频歌单里的视频

说明 : 调用此接口 , 可删除视频歌单里的视频 ( 需要登录 )
**必选参数 :**

`pid` : 歌单 id

`ids` : 视频 id,支持多个,用`,`隔开

**接口地址 :** `/playlist/track/delete`

**调用例子 :** `/playlist/track/delete?pid=5271999357&ids=186041`

### 最近播放的视频

说明 : 调用此接口 , 可获取最近播放的视频 ( 需要登录 )

**接口地址 :** `/playlist/video/recent`

**调用例子 :** `/playlist/video/recent`

### 获取歌词

说明 : 调用此接口 , 传入音乐 id 可获得对应音乐的歌词 ( 不需要登录 )

**必选参数 :** `id`: 音乐 id

**接口地址 :** `/lyric`

**调用例子 :** `/lyric?id=33894312`

### 获取逐字歌词

说明 : 此接口的 `yrc` 字段即为逐字歌词 (可能有歌曲不包含逐字歌词)

**必选参数 :** `id`: 音乐 id

**接口地址 :** `/lyric/new`

> **⚠️ 注意 `lrc.lyric` 的格式**：在 `/lyric/new`（上游 `/api/song/lyric/v1`）里，`lrc.lyric` **不一定**是传统 `[mm:ss.xxx]` LRC 文本——实测很多歌曲返回的是与 `yrc.lyric` 类似的**换行分隔逐行 JSON**（`{"t":毫秒,"c":[{"tx":"..."}]}`，首行 `t` 可能为 `-1`）。客户端解析时请先判断行首是不是 `{`（按逐行 JSON 解析），解析失败再退回 LRC 时间标签正则；若想要纯 LRC 文本可调 `/lyric`（上游 `/api/song/lyric`）。本仓库 demo 的 `lyrics.mjs` 已兼容两种格式。
>
> 另外 `/lyric/new` 请求参数里 `lv`/`tv` 为 `0` 时部分歌曲歌词仍会带逐字 JSON；不要假设 `lrc.lyric` 直接能过 LRC 正则。

**调用例子 :** `/lyric/new?id=1824020871`

相关讨论可见: [Issue](https://github.com/Binaryify/NeteaseCloudMusicApi/issues/1667)

**歌词格式解析 :**

当逐字歌词适用时，`yrc`的`lyric`字段包括形式如下的内容

- （可能存在）JSON 歌曲元数据


```
{"t":0,"c":[{"tx":"作曲: "},{"tx":"柳重言","li":"http://p1.music.126.net/Icj0IcaOjH2ZZpyAM-QGoQ==/6665239487822533.jpg","or":"orpheus://nm/artist/home?id=228547&type=artist"}]}
{"t":5403,"c":[{"tx":"编曲: "},{"tx":"Alex San","li":"http://p1.music.126.net/pSbvYkrzZ1RFKqoh-fA9AQ==/109951166352922615.jpg","or":"orpheus://nm/artist/home?id=28984845&type=artist"}]}
{"t":10806,"c":[{"tx":"制作人: "},{"tx":"王菲","li":"http://p1.music.126.net/1KQVD6XWbs5IAV0xOj1ZIA==/18764265441342019.jpg","or":"orpheus://nm/artist/home?id=9621&type=artist"},{"tx":"/"},{"tx":"梁荣骏","li":"http://p1.music.126.net/QrD8drwrRcegfKLPoiiG2Q==/109951166288436155.jpg","or":"orpheus://nm/artist/home?id=189294&type=artist"}]}
```

该字段不一定出现；可能出现的数据意义有：

- `t` : 数据显示开始时间戳 (毫秒)
- `c` : 元数据 list
- `tx`: 文字段
- `li`: 艺术家、歌手头像图 url
- `or`：云音乐 app 内路径；例中作用即打开艺术家主页

* 逐字歌词


```
[16210,3460](16210,670,0)还(16880,410,0)没...
 ~~~~1 ~~~2  ~~~~3 ~~4 5 ~6 (...)
```

由标号解释:

1. 歌词行显示开始时间戳 (毫秒)
2. 歌词行显示总时长(毫秒)
3. 逐字显示开始时间戳 (毫秒)
4. 逐字显示时长 (毫秒)
5. 未知
6. 文字

`yrc`的`version`字段貌似与`lyric`字段格式无关

### 新歌速递

说明 : 调用此接口 , 可获取新歌速递

**必选参数 :**

`type`: 地区类型 id,对应以下:

```
全部:0

华语:7

欧美:96

日本:8

韩国:16
```

**接口地址 :** `/top/song`

**调用例子 :** `/top/song?type=96`

### 首页-发现

说明 : 调用此接口 , 可获取 APP 首页信息

**接口地址 :** `/homepage/block/page`

**可选参数 :** `refresh`: 是否刷新数据,默认为 false

`cursor`: 上一条数据返回的 cursor

### 首页-发现-圆形图标入口列表

说明 : 调用此接口 , 可获取 APP 首页圆形图标入口列表

**接口地址 :** `/homepage/dragon/ball`

### 歌曲评论

说明 : 调用此接口 , 传入音乐 id 和 limit 参数 , 可获得该音乐的所有评论 ( 不需要登录 )

**必选参数 :** `id`: 音乐 id

**可选参数 :** `limit`: 取出评论数量 , 默认为 20

`offset`: 偏移数量 , 用于分页 , 如 :( 评论页数 -1)\*20, 其中 20 为 limit 的值

`before`: 分页参数,取上一页最后一项的 `time` 获取下一页数据(获取超过 5000 条评论的时候需要用到)

**接口地址 :** `/comment/music`

**调用例子 :** `/comment/music?id=186016&limit=1` 对应晴天评论

### 楼层评论

说明 : 调用此接口 , 传入资源 parentCommentId 和资源类型 type 和资源 id 参数, 可获得该资源的歌曲楼层评论

**必选参数 :**
`parentCommentId`: 楼层评论 id

`id` : 资源 id

`type`: 数字 , 资源类型 , 对应歌曲 , mv, 专辑 , 歌单 , 电台, 视频对应以下类型

```
0: 歌曲

1: mv

2: 歌单

3: 专辑

4: 电台节目

5: 视频

6: 动态

7: 电台
```

**可选参数 :** `limit`: 取出评论数量 , 默认为 20

`time`: 分页参数,取上一页最后一项的 `time` 获取下一页数据

**接口地址 :** `/comment/floor`

**调用例子 :** `/comment/floor?parentCommentId=1438569889&id=29764564&type=0`

### 专辑评论

说明 : 调用此接口 , 传入音乐 id 和 limit 参数 , 可获得该专辑的所有评论 ( 不需要
登录 )

**必选参数 :** `id`: 专辑 id

**可选参数 :** `limit`: 取出评论数量 , 默认为 20

`offset`: 偏移数量 , 用于分页 , 如 :( 评论页数 -1)\*20, 其中 20 为 limit 的值

`before`: 分页参数,取上一页最后一项的 `time` 获取下一页数据(获取超过 5000 条评论的时候需要用到)

**接口地址 :** `/comment/album`

**调用例子 :** `/comment/album?id=32311`

### 歌单评论

说明 : 调用此接口 , 传入音乐 id 和 limit 参数 , 可获得该歌单的所有评论 ( 不需要
登录 )

**必选参数 :** `id`: 歌单 id

**可选参数 :** `limit`: 取出评论数量 , 默认为 20

`offset`: 偏移数量 , 用于分页 , 如 :( 评论页数 -1)\*20, 其中 20 为 limit 的值

`before`: 分页参数,取上一页最后一项的 `time` 获取下一页数据(获取超过 5000 条评论的时候需要用到)

**接口地址 :** `/comment/playlist`

**调用例子 :** `/comment/playlist?id=705123491`

### mv 评论

说明 : 调用此接口 , 传入音乐 id 和 limit 参数 , 可获得该 mv 的所有评论 ( 不需要
登录 )

**必选参数 :** `id`: mv id

**可选参数 :** `limit`: 取出评论数量 , 默认为 20

`offset`: 偏移数量 , 用于分页 , 如 :( 评论页数 -1)\*20, 其中 20 为 limit 的值

`before`: 分页参数,取上一页最后一项的 `time` 获取下一页数据(获取超过 5000 条评论的时候需要用到)

**接口地址 :** `/comment/mv`

**调用例子 :** `/comment/mv?id=5436712`

### 电台节目评论

说明 : 调用此接口 , 传入音乐 id 和 limit 参数 , 可获得该 电台节目 的所有评论 (
不需要登录 )

**必选参数 :** `id`: 电台节目的 id

**可选参数 :** `limit`: 取出评论数量 , 默认为 20

`offset`: 偏移数量 , 用于分页 , 如 :( 评论页数 -1)\*20, 其中 20 为 limit 的值

`before`: 分页参数,取上一页最后一项的 `time` 获取下一页数据(获取超过 5000 条评论的时候需要用到)

**接口地址 :** `/comment/dj`

**调用例子 :** `/comment/dj?id=794062371`

### 视频评论

说明 : 调用此接口 , 传入音乐 id 和 limit 参数 , 可获得该 视频 的所有评论 (
不需要登录 )

**必选参数 :** `id`: 视频的 id

**可选参数 :** `limit`: 取出评论数量 , 默认为 20

`offset`: 偏移数量 , 用于分页 , 如 :( 评论页数 -1)\*20, 其中 20 为 limit 的值

`before`: 分页参数,取上一页最后一项的 `time` 获取下一页数据(获取超过 5000 条评论的时候需要用到)

**接口地址 :** `/comment/video`

**调用例子 :** `/comment/video?id=89ADDE33C0AAE8EC14B99F6750DB954D`

### 评论统计数据

说明 : 调用此接口 , 传入资源类型和资源 id 列表 , 可批量获取对应资源的评论统计数据 ( 不需要登录 )

**必选参数 :**

`type`: 数字 , 资源类型 , 对应以下类型

```
0: 歌曲

1: mv

2: 歌单

3: 专辑

4: 电台节目

5: 视频

6: 动态

7: 电台
```

`ids`: 资源 id 列表 , 多个 id 用逗号分隔 , 如 `186016,347230`

**接口地址 :** `/comment/info/list`

**调用例子 :** `/comment/info/list?type=0&ids=186016,347230`

### 热门评论

说明 : 调用此接口 , 传入 type, 资源 id 可获得对应资源热门评论 ( 不需要登录 )

**必选参数 :**

`id` : 资源 id

`type`: 数字 , 资源类型 , 对应歌曲 , mv, 专辑 , 歌单 , 电台, 视频对应以下类型

```
0: 歌曲

1: mv

2: 歌单

3: 专辑

4: 电台节目

5: 视频

6: 动态

7: 电台
```

**可选参数 :** `limit`: 取出评论数量 , 默认为 20

`offset`: 偏移数量 , 用于分页 , 如 :( 评论页数 -1)\*20, 其中 20 为 limit 的值

`before`: 分页参数,取上一页最后一项的 `time` 获取下一页数据(获取超过 5000 条评论的时候需要用到)

**接口地址 :** `/comment/hot`

**调用例子 :** `/comment/hot?id=186016&type=0`

### 新版评论接口

说明 : 调用此接口 , 传入资源类型和资源 id,以及排序方式,可获取对应资源的评论

**必选参数 :**
`id` : 资源 id, 如歌曲 id,mv id

`type`: 数字 , 资源类型 , 对应歌曲 , mv, 专辑 , 歌单 , 电台, 视频对应以下类型

```
0: 歌曲

1: mv

2: 歌单

3: 专辑

4: 电台节目

5: 视频

6: 动态

7: 电台
```

**可选参数 :**
`pageNo`:分页参数,第 N 页,默认为 1

`pageSize`:分页参数,每页多少条数据,默认 20

`sortType`: 排序方式, 1:按推荐排序, 2:按热度排序, 3:按时间排序

`cursor`: 当`sortType`为 3 时且页数不是第一页时需传入,值为上一条数据的 time

**接口地址 :** `/comment/new`

**调用例子 :** `/comment/new?type=0&id=1407551413&sortType=3`, `/comment/new?type=0&id=1407551413&sortType=3&cursor=1602072870260&pageSize=20&pageNo=2`

### 给评论点赞

说明 : 调用此接口 , 传入 type, 资源 id, 和评论 id cid 和 是否点赞参数 t 即可给对
应评论点赞 ( 需要登录 )

**必选参数 :** `id` : 资源 id, 如歌曲 id,mv id

`cid` : 评论 id

`t` : 是否点赞 , 1 为点赞 ,0 为取消点赞

`type`: 数字 , 资源类型 , 对应歌曲 , mv, 专辑 , 歌单 , 电台, 视频对应以下类型

```
0: 歌曲

1: mv

2: 歌单

3: 专辑

4: 电台节目

5: 视频

6: 动态

7: 电台
```

**接口地址 :** `/comment/like`

**调用例子 :** `/comment/like?id=29178366&cid=12840183&t=1&type=0` 对应给 [https://music.163.com/#/song?id=29178366](https://music.163.com/#/song?id=29178366) 最热门的评论点赞

注意： 动态点赞不需要传入 id 参数，需要传入动态的 `threadId` 参数,如：`/comment/like?type=6&cid=1419532712&threadId=A_EV_2_6559519868_32953014&t=0`， `threadId` 可通过 `/event`，`/user/event` 接口获取

### 抱一抱评论

说明 : 调用此接口,可抱一抱评论

**必选参数 :**

`uid`: 用户 id

`cid`: 评论 id

`sid`: 资源 id

**接口地址 :** `/hug/comment`

**调用例子 :** `/hug/comment?uid=285516405&cid=1167145843&sid=863481066`

### 评论抱一抱列表

说明 : 调用此接口,可获取评论抱一抱列表

**必选参数 :**

`uid`: 用户 id

`cid`: 评论 id

`sid`: 资源 id

**可选参数 :**

`page`: 页数

`cursor`: 上一页返回的 cursor,默认-1,第一页不需要传

`idCursor`: 上一页返回的 idCursor,默认-1,第一页不需要传

`pageSize` : 每页页数,默认 100

**接口地址 :** `/comment/hug/list`

**调用例子 :** `/comment/hug/list?uid=285516405&cid=1167145843&sid=863481066&pageSize=2&page=1`

### 发送/删除评论

说明 : 调用此接口,可发送评论或者删除评论

**接口地址 :** `/comment`

1. 发送评论

   **必选参数**

   `t`:1 发送, 2 回复

   `type`: 数字,资源类型,对应歌曲,mv,专辑,歌单,电台,视频对应以下类型

   ```
   0: 歌曲

   1: mv

   2: 歌单

   3: 专辑

   4: 电台

   5: 视频

   6: 动态
   ```

   `id`:对应资源 id

   `content` :要发送的内容

   `commentId` :回复的评论 id (回复评论时必填)

   **调用例子** : `/comment?t=1&type=1&id=5436712&content=test` (往广岛之恋 mv 发送评论: test)

   注意：如给动态发送评论，则不需要传 id，需要传动态的 `threadId`,如：`/comment?t=1&type=6&threadId=A_EV_2_6559519868_32953014&content=test`

2. 删除评论

   **必选参数**

   `t`:0 删除

   `type`: 数字,资源类型,对应歌曲,mv,专辑,歌单,电台,视频对应以下类型

   ```
   0: 歌曲

   1: mv

   2: 歌单

   3: 专辑

   4: 电台节目

   5: 视频

   6: 动态

   7: 电台

   ```

   `id`:对应资源 id
   `content` :内容 id,可通过 `/comment/mv` 等接口获取

   **调用例子** : `/comment?t=0&type=1&id=5436712&commentId=1535550516319` (在广岛之恋 mv 删除评论)

   注意：如给动态删除评论，则不需要传 id，需要传动态的 `threadId`,如：`/comment?t=0&type=6&threadId=A_EV_2_6559519868_32953014&commentId=1419516382`

### banner

说明 : 调用此接口 , 可获取 banner( 轮播图 ) 数据

**可选参数 :**

`type`:资源类型,对应以下类型,默认为 0 即 PC

```
0: pc

1: android

2: iphone

3: ipad
```

**接口地址 :** `/banner`

**调用例子 :** `/banner`, `/banner?type=2`

### 资源点赞( MV,电台,视频)

说明 : 调用此接口 , 可对 MV,电台,视频点赞

**必选参数 :**

`type`:资源类型,对应以下类型

```
0: 歌曲

1: mv

2: 歌单

3: 专辑

4: 电台节目

5: 视频

6: 动态

7: 电台
```

`t`: 操作,1 为点赞,其他为取消点赞

`id`: 资源 id

**接口地址 :** `/resource/like`

**调用例子 :** `/resource/like?t=1&type=1&id=5436712`

注意：如给动态点赞，不需要传入 id，需要传入 `threadId`,可通过 `event`,`/user/event` 接口获取，如：
`/resource/like?t=1&type=6&threadId=A_EV_2_6559519868_32953014`

### 获取点赞过的视频

说明 : 调用此接口, 可获取获取点赞过的视频

**接口地址 :** `/playlist/mylike`

**调用例子 :** `/playlist/mylike`

### 获取歌曲详情

说明 : 调用此接口 , 传入音乐 id(支持多个 id, 用 `,` 隔开), 可获得歌曲详情(dt 为歌曲时长)

**必选参数 :** `ids`: 音乐 id, 如 `ids=347230`

**接口地址 :** `/song/detail`

**调用例子 :** `/song/detail?ids=347230`,`/song/detail?ids=347230,347231`

返回字段说明(感谢 [@tuxzz](https://github.com/Binaryify/NeteaseCloudMusicApi/issues/1121#issuecomment-774438040) 整理):

```
name: String, 歌曲标题
id: u64, 歌曲ID
pst: 0，功能未知
t: enum,
  0: 一般类型
  1: 通过云盘上传的音乐，网易云不存在公开对应
    如果没有权限将不可用，除了歌曲长度以外大部分信息都为null。
    可以通过 `/api/v1/playlist/manipulate/tracks` 接口添加到播放列表。
    如果添加到“我喜欢的音乐”，则仅自己可见，除了长度以外各种信息均为未知，且无法播放。
    如果添加到一般播放列表，虽然返回code 200，但是并没有效果。
    网页端打开会看到404画面。
    属于这种歌曲的例子: https://music.163.com/song/1345937107
  2: 通过云盘上传的音乐，网易云存在公开对应
    如果没有权限则只能看到信息，但无法直接获取到文件。
    可以通过 `/api/v1/playlist/manipulate/tracks` 接口添加到播放列表。
    如果添加到“我喜欢的音乐”，则仅自己可见，且无法播放。
    如果添加到一般播放列表，则自己会看到显示“云盘文件”，且云盘会多出其对应的网易云公开歌曲。其他人看到的是其对应的网易云公开歌曲。
    网页端打开会看到404画面。
    属于这种歌曲的例子: https://music.163.com/song/435005015
ar: Vec<Artist>, 歌手列表
alia: Vec<String>,
  别名列表，第一个别名会被显示作副标题
  例子: https://music.163.com/song/536623501
pop: 小数，常取[0.0, 100.0]中离散的几个数值, 表示歌曲热度
st: 0: 功能未知
rt: Option<String>, None、空白字串、或者类似`600902000007902089`的字符串，功能未知
fee: enum,
  0: 免费或无版权
  1: VIP 歌曲
  4: 购买专辑
  8: 非会员可免费播放低音质，会员可播放高音质及下载
  fee 为 1 或 8 的歌曲均可单独购买 2 元单曲
v: u64, 常为[1, ?]任意数字, 代表歌曲当前信息版本
version: u64, 常为[1, ?]任意数字, 代表歌曲当前信息版本
crbt: Option<String>, None或字符串表示的十六进制，功能未知
cf: Option<String>, 空白字串或者None，功能未知
al: Album, 专辑，如果是DJ节目(dj_type != 0)或者无专辑信息(single == 1)，则专辑id为0
dt: u64, 歌曲时长
hr: Option<Quality>, Hi-Res质量文件信息
sq: Option<Quality>, 无损质量文件信息
h: Option<Quality>, 高质量文件信息
m: Option<Quality>, 中质量文件信息
l: Option<Quality>, 低质量文件信息
a: Option<未知>, 常为None, 功能未知
cd: Option<String>, None或如"04", "1/2", "3", "null"的字符串，表示歌曲属于专辑中第几张CD，对应音频文件的Tag
no: u32, 表示歌曲属于CD中第几曲，0表示没有这个字段，对应音频文件的Tag
rtUrl: Option<String(?)>, 常为None, 功能未知
rtUrls: Vec<String(?)>, 常为空列表, 功能未知
djId: u64,
  0: 不是DJ节目
  其他：是DJ节目，表示DJ ID
copyright: u32, 0, 1, 2: 功能未知
s_id: u64, 对于t == 2的歌曲，表示匹配到的公开版本歌曲ID
mark: u64, 一些歌曲属性，用按位与操作获取对应位置的值
  8192 立体声?(不是很确定)
  131072 纯音乐
  262144 支持 杜比全景声(Dolby Atmos)
  1048576 脏标 🅴
  17179869184 支持 Hi-Res
  其他未知，理论上有从1到2^63共64种不同的信息
  专辑信息的mark字段也同理
  例子:id 1859245776 和 1859306637 为同一首歌，前者 mark & 1048576 == 1048576,后者 mark & 1048576 == 0，因此前者是脏版。

originCoverType: enum
  0: 未知
  1: 原曲
  2: 翻唱
originSongSimpleData: Option<SongSimpleData>, 对于翻唱曲，可选提供原曲简单格式的信息
single: enum,
  0: 有专辑信息或者是DJ节目
  1: 未知专辑
noCopyrightRcmd: Option<NoCopyrightRcmd>, 不能判断出歌曲有无版权
mv: u64, 非零表示有MV ID
rtype: 常为0，功能未知
rurl: Option<String(?)>, 常为None，功能未知
mst: u32, 偶尔为0, 常为9，功能未知
cp: u64, 功能未知
publishTime: i64, 毫秒为单位的Unix时间戳
pc: 云盘歌曲信息，如果不存在该字段，则为非云盘歌曲
privilege:权限相关信息
  cs:bool,是否为云盘歌曲
  st:小于0时为灰色歌曲, 使用上传云盘的方法解灰后 st == 0
  toast:bool,是否「由于版权保护，您所在的地区暂时无法使用。」
  flLevel:免费用户的该歌曲播放音质
  plLevel:当前用户的该歌曲最高试听音质
  dlLevel:当前用户的该歌曲最高下载音质
  maxBrLevel；歌曲最高音质
```

### 获取专辑内容

说明 : 调用此接口 , 传入专辑 id, 可获得专辑内容

**必选参数 :** `id`: 专辑 id

**接口地址 :** `/album`

**调用例子 :** `/album?id=32311`

### 专辑动态信息

说明 : 调用此接口 , 传入专辑 id, 可获得专辑动态信息,如是否收藏,收藏数,评论数,分享数

**必选参数 :** `id`: 专辑 id

**接口地址 :** `/album/detail/dynamic`

**调用例子 :** `/album/detail/dynamic?id=32311`

### 收藏/取消收藏专辑

说明 : 调用此接口,可收藏/取消收藏专辑

**必选参数 :**

`id` : 专辑 id

`t` : 1 为收藏,其他为取消收藏

**接口地址 :** `/album/sub`

**调用例子 :** `/album/sub?t=1` `/album/sub?t=0`

### 获取已收藏专辑列表

说明 : 调用此接口 , 可获得已收藏专辑列表

**可选参数 :**
`limit`: 取出数量 , 默认为 25

`offset`: 偏移数量 , 用于分页 , 如 :( 页数 -1)\*25, 其中 25 为 limit 的值 , 默认
为 0

**接口地址 :** `/album/sublist`

**调用例子 :** `/album/sublist` ( 周杰伦 )

### 获取歌手单曲

说明 : 调用此接口 , 传入歌手 id, 可获得歌手部分信息和热门歌曲

**必选参数 :** `id`: 歌手 id, 可由搜索接口获得

**接口地址 :** `/artists`

**调用例子 :** `/artists?id=6452`

### 获取歌手 mv

说明 : 调用此接口 , 传入歌手 id, 可获得歌手 mv 信息 , 具体 mv 播放地址可调
用`/mv/url`传入此接口获得的 mvid 来拿到 , 如 :
`/artist/mv?id=6452`,`/mv/url?id=5461064`

**必选参数 :** `id`: 歌手 id, 可由搜索接口获得

**接口地址 :** `/artist/mv`

**调用例子 :** `/artist/mv?id=6452`

### 获取歌手专辑

说明 : 调用此接口 , 传入歌手 id, 可获得歌手专辑内容

**必选参数 :** `id`: 歌手 id

**可选参数 :** `limit`: 取出数量 , 默认为 30

`offset`: 偏移数量 , 用于分页 , 如 :( 页数 -1)\*30, 其中 30 为 limit 的值 , 默认
为 0

**接口地址 :** `/artist/album`

**调用例子 :** `/artist/album?id=6452&limit=5` ( 周杰伦 )

### 获取歌手描述

说明 : 调用此接口 , 传入歌手 id, 可获得歌手描述

**必选参数 :** `id`: 歌手 id

**接口地址 :** `/artist/desc`

**调用例子 :** `/artist/desc?id=6452` ( 周杰伦 )

### 获取歌手详情

说明 : 调用此接口 , 传入歌手 id, 可获得获取歌手详情

**必选参数 :** `id`: 歌手 id

**接口地址 :** `/artist/detail`

**调用例子 :** `/artist/detail?id=11972054` (Billie Eilish)

### 获取相似歌手

说明 : 调用此接口 , 传入歌手 id, 可获得相似歌手

**必选参数 :** `id`: 歌手 id

**接口地址 :** `/simi/artist`

**调用例子 :** `/simi/artist?id=6452` ( 对应和周杰伦相似歌手 )

### 获取相似歌单

说明 : 调用此接口 , 传入歌曲 id, 可获得相似歌单

**必选参数 :** `id`: 歌曲 id

**接口地址 :** `/simi/playlist`

**调用例子 :** `/simi/playlist?id=347230` ( 对应 ' 光辉岁月 ' 相似歌单 )

### 相似 mv

说明 : 调用此接口 , 传入 `mvid` 可获取相似 mv

**必选参数 :** `mvid`: mv id

**接口地址 :** `/simi/mv`

**调用例子 :** `/simi/mv?mvid=5436712`

### 获取相似音乐

说明 : 调用此接口 , 传入歌曲 id, 可获得相似歌曲

**必选参数 :** `id`: 歌曲 id

**接口地址 :** `/simi/song`

**调用例子 :** `/simi/song?id=347230` ( 对应 ' 光辉岁月 ' 相似歌曲 )

### 获取最近 5 个听了这首歌的用户

说明 : 调用此接口 , 传入歌曲 id, 最近 5 个听了这首歌的用户

**必选参数 :** `id`: 歌曲 id

**接口地址 :** `/simi/user`

**调用例子 :** `/simi/user?id=347230` ( 对应 ' 光辉岁月 ' 相似歌曲 )

### 获取每日推荐歌单

说明 : 调用此接口 , 可获得每日推荐歌单 ( 需要登录 )

**接口地址 :** `/recommend/resource`

**调用例子 :** `/recommend/resource`

### 获取每日推荐歌曲

说明 : 调用此接口 , 可获得每日推荐歌曲 ( 需要登录 )

**可选参数 :** `afresh`: 是否刷新日推 , 默认为 false

**接口地址 :** `/recommend/songs`

**调用例子 :** `/recommend/songs`

### 获取每日推荐歌曲 - v1

说明 : 调用此接口 , 可获得每日推荐歌曲 ( 需要登录 )

**可选参数 :** `ispush`: 是否刷新日推 , 默认为 false

**接口地址 :** `/recommend/songs/v1`

**调用例子 :** `/recommend/songs/v1`

### 获取不感兴趣歌曲列表

说明 : 登录后调用此接口 , 可获取用户标记为不感兴趣的歌曲、歌手与播客 id 列表

**接口地址 :** `/dislike/list`

**调用例子 :** `/dislike/list`

返回数据 :

```json
{
  "code": 200,
  "data": {
    "songIdList": ["431791474"],
    "artistIdList": [],
    "podcastIds": [],
    "checkPoint": 1794300200342
  },
  "message": ""
}
```

### 每日推荐歌曲-不感兴趣

说明 : 日推歌曲标记为不感兴趣( 同时会返回一个新推荐歌曲, 需要登录 )

**必选参数 :** `id`: 歌曲 id

**接口地址 :** `/recommend/songs/dislike`

**调用例子 :** `/recommend/songs/dislike?id=168091`

返回数据 :

```json
{
  "data":{
    "name":"破碎太阳之心",
    "id":2009592201,
    "position":0,
    "alias":[],
    ...
  },
  "code":200
}
```

### 获取历史日推可用日期列表

说明 : 调用此接口 , 可获得历史日推可用日期列表

**接口地址 :** `/history/recommend/songs`

**调用例子 :** `/history/recommend/songs`

### 获取历史日推详情数据

说明 : 调用此接口 ,传入当日日期, 可获得当日历史日推数据

**必选参数 :** `date`: 日期,通过历史日推可用日期列表接口获取,不能任意日期

**接口地址 :** `/history/recommend/songs/detail`

**调用例子 :** `/history/recommend/songs/detail?date=2020-06-21`

### 私人 FM

说明 : 私人 FM( 需要登录 )

**接口地址 :** `/radio/fm/personal`

**调用例子 :** `/radio/fm/personal`

### 私人 FM - 喜欢/不喜欢

说明: 调用此接口, 对私人 FM 当前歌曲标记喜欢/不喜欢

**必选参数 :** `id`: 歌曲 id

**可选参数 :** `like`: 布尔值, 默认 true

`source`: 来源, 默认 `userfm`

`alg`: 算法, 默认 `itembased`

`time`: 时长, 默认 `3`

**接口地址 :** `/radio/like/v1`

**调用例子 :** `/radio/like/v1?id=347230`

### 签到

说明 : 调用此接口 , 传入签到类型 ( 可不传 , 默认安卓端签到 ), 可签到 ( 需要登录
), 其中安卓端签到可获得 3 点经验 , web/PC 端签到可获得 2 点经验

**可选参数 :** `type`: 签到类型 , 默认 0, 其中 0 为安卓端签到 ,1 为 web/PC 签到

**接口地址 :** `/daily_signin`

**调用例子 :** `/daily_signin`

### 乐签信息

说明 : 调用此接口, 可获取乐签信息

**接口地址 :** `/sign/happy/info`

### 喜欢音乐

说明 : 调用此接口 , 传入音乐 id, 可喜欢该音乐

**必选参数 :** `id`: 歌曲 id

**可选参数 :** `like`: 布尔值 , 默认为 true 即喜欢 , 若传 false, 则取消喜欢

**接口地址 :** `/like`

**调用例子 :** `/like?id=347230`

喜欢成功则返回数据的 code 为 200, 其余为失败

### 喜欢音乐列表

说明 : 调用此接口 , 传入用户 id, 可获取已喜欢音乐 id 列表(id 数组)

**必选参数 :** `uid`: 用户 id

**接口地址 :** `/likelist`

**调用例子 :** `/likelist?uid=32953014`

### 垃圾桶

说明 : 调用此接口 , 传入音乐 id, 可把该音乐从私人 FM 中移除至垃圾桶

**必选参数 :** `id`: 歌曲 id

**接口地址 :** `/radio/fm/trash`

**调用例子 :** `/radio/fm/trash?id=347230`

### 新碟上架

说明 : 调用此接口 , 可获取新碟上架列表 , 如需具体音乐信息需要调用获取专辑列表接
口 `/album` , 然后传入 id, 如 `/album?id=32311`

**可选参数 :**

`area`: ALL:全部,ZH:华语,EA:欧美,KR:韩国,JP:日本

`type` : new:全部 hot:热门,默认为 new

`year` : 年,默认本年

`month` : 月,默认本月

**接口地址 :** `/top/album`

**调用例子 :** `/top/album?offset=0&limit=30&year=2019&month=6`

### 全部新碟

说明 : 登录后调用此接口 ,可获取全部新碟

**可选参数 :**

`limit` : 返回数量 , 默认为 30

`offset` : 偏移数量，用于分页 , 如 :( 页数 -1)\*30, 其中 30 为 limit 的值 , 默认为 0

`area` : ALL:全部,ZH:华语,EA:欧美,KR:韩国,JP:日本

**接口地址 :** `/album/new`

**调用例子 :** `/album/new?area=KR&limit=10`

### 最新专辑

说明 : 调用此接口 ，获取云音乐首页新碟上架数据

**接口地址 :** `/album/newest`

**调用例子 :** `/album/newest`

### 听歌打卡

说明 : 调用此接口 , 传入音乐 id, 来源 id，歌曲时间 time，更新听歌排行数据

**必选参数 :** `id`: 歌曲 id, `sourceid`: 歌单或专辑 id

**可选参数 :** `time`: 歌曲播放时间,单位为秒

**接口地址 :** `/scrobble`

**调用例子 :** `/scrobble?id=518066366&sourceid=36780169&time=291`

#### 听歌打卡 V2 (NCBL 加密版)

说明 : 调用此接口，使用桌面客户端 NCBL 加密日志格式上报听歌记录

**必选参数 :** `id`: 歌曲 id, `time`: 播放时长(秒)

**可选参数 :** `sourceid`: 来源列表 id, `source`: 来源名称(默认 list), `name`: 歌曲名, `artist`: 艺术家, `bitrate`: 码率(默认 320), `level`: 音质等级(默认 exhigh), `total`: 歌曲总时长(秒)

**接口地址 :** `/scrobble/v1`

**调用例子 :** `/scrobble/v1?id=518066366&sourceid=36780169&time=291`

### 提交歌曲播放状态

说明 : 调用此接口可提交歌曲播放状态，支持会话追踪和播放模式记录，未传入 `sessionId` 时后端会自动生成

**必选参数 :** `id`: 歌曲 id

**可选参数 :** `sessionId`: 播放会话 ID（12 位大写字母和数字），不传则自动生成, `progress`: 播放进度（秒），默认 0, `playMode`: 播放模式，默认 `list_loop`, `type`: 资源类型，默认 `song`

**接口地址 :** `/relay/play/state/submit`

**调用例子 :** `/relay/play/state/submit?id=518066366&progress=30`

### 热门歌手

说明 : 调用此接口 , 可获取热门歌手数据

**可选参数 :** `limit`: 取出数量 , 默认为 50

`offset`: 偏移数量 , 用于分页 , 如 :( 页数 -1)\*50, 其中 50 为 limit 的值 , 默认
为 0

**接口地址 :** `/top/artists`

**调用例子 :** `/top/artists?offset=0&limit=30`

### 全部 mv

说明 : 调用此接口 , 可获取全部 mv

**可选参数 :**
`area`: 地区,可选值为全部,内地,港台,欧美,日本,韩国,不填则为全部
`type`: 类型,可选值为全部,官方版,原生,现场版,网易出品,不填则为全部

`order`: 排序,可选值为上升最快,最热,最新,不填则为上升最快

`limit`: 取出数量 , 默认为 30

`offset`: 偏移数量 , 用于分页 , 如 :( 页数 -1)\*50, 其中 50 为 limit 的值 , 默认
为 0

**接口地址 :** `/mv/all`

**调用例子 :** `/mv/all?area=港台`

### 最新 mv

说明 : 调用此接口 , 可获取最新 mv

**可选参数 :** `area`: 地区,可选值为全部,内地,港台,欧美,日本,韩国,不填则为全部

**可选参数 :** `limit`: 取出数量 , 默认为 30

**接口地址 :** `/mv/first`

**调用例子 :** `/mv/first?limit=10`

### 网易出品 mv

说明 : 调用此接口 , 可获取网易出品 mv

**可选参数 :** `limit`: 取出数量 , 默认为 30

`offset`: 偏移数量 , 用于分页 , 如 :( 页数 -1)\*30, 其中 30 为 limit 的值 , 默认
为 0

**接口地址 :** `/mv/exclusive/rcmd`

**调用例子 :** `/mv/exclusive/rcmd?limit=10`

### 推荐 mv

说明 : 调用此接口 , 可获取推荐 mv

**接口地址 :** `/personalized/mv`

**调用例子 :** `/personalized/mv`

### 推荐歌单

说明 : 调用此接口 , 可获取推荐歌单

**可选参数 :** `limit`: 取出数量 , 默认为 30 (不支持 offset)

**接口地址 :** `/personalized`

**调用例子 :** `/personalized?limit=1`

### 推荐新音乐

说明 : 调用此接口 , 可获取推荐新音乐

**可选参数 :** `limit`: 取出数量 , 默认为 10 (不支持 offset)

**接口地址 :** `/personalized/newsong`

**调用例子 :** `/personalized/newsong`

### 推荐电台

说明 : 调用此接口 , 可获取推荐电台

**接口地址 :** `/personalized/djprogram`

**调用例子 :** `/personalized/djprogram`

### 推荐节目

说明 : 调用此接口 , 可获取推荐电台

**接口地址 :** `/program/recommend`

**可选参数 :**
`limit`: 取出数量 , 默认为 10

`offset`: 偏移数量 , 用于分页 , 如 :( 页数 -1)\*10, 其中 10 为 limit 的值 , 默认
为 0

**调用例子 :** `/program/recommend?limit=5`

### 独家放送(入口列表)

说明 : 调用此接口 , 可获取独家放送

**接口地址 :** `/personalized/privatecontent`

**调用例子 :** `/personalized/privatecontent`

### 独家放送列表

说明 : 调用此接口 , 可获取独家放送列表

**可选参数 :**

`limit` : 返回数量 , 默认为 60

`offset` : 偏移数量，用于分页 , 如 :( 页数 -1)\*60, 其中 60 为 limit 的值 , 默认为 0

**接口地址 :** `/personalized/privatecontent/list`

**调用例子 :** `/personalized/privatecontent/list?limit=1&offset=2`

### mv 排行

说明 : 调用此接口 , 可获取 mv 排行

**可选参数 :** `limit`: 取出数量 , 默认为 30

`area`: 地区,可选值为内地,港台,欧美,日本,韩国,不填则为全部

`offset`: 偏移数量 , 用于分页 , 如 :( 页数 -1)\*30, 其中 30 为 limit 的值 , 默认
为 0

**接口地址 :** `/top/mv`

**调用例子 :** `/top/mv?limit=10`

### 获取 mv 数据

说明 : 调用此接口 , 传入 mvid ( 在搜索音乐的时候传 type=1004 获得 ) , 可获取对应
MV 数据 , 数据包含 mv 名字 , 歌手 , 发布时间 , mv 视频地址等数据 , 其中 mv 视频
网易做了防盗链处理 , 可能不能直接播放 , 需要播放的话需要调用 ' mv 地址' 接口

**必选参数 :** `mvid`: mv 的 id

**接口地址 :** `/mv/detail`

**调用例子 :** `/mv/detail?mvid=5436712`

### 获取 mv 点赞转发评论数数据

说明 : 调用此接口 , 传入 mvid ( 在搜索音乐的时候传 type=1004 获得 ) , 可获取对应
MV 点赞转发评论数数据

**必选参数 :** `mvid`: mv 的 id

**接口地址 :** `/mv/detail/info`

**调用例子 :** `/mv/detail/info?mvid=5436712`

### mv 地址

说明 : 调用此接口 , 传入 mv id,可获取 mv 播放地址

**必选参数 :** `id`: mv id

**可选参数 :** `r`: 分辨率,默认 1080,可从 `/mv/detail` 接口获取分辨率列表

**接口地址 :** `/mv/url`

**调用例子 :**

`/mv/url?id=5436712` `/mv/url?id=10896407&r=1080`

### 获取视频标签列表

说明 : 调用此接口 , 可获取视频标签列表

**接口地址 :** `/video/group/list`

**调用例子 :** `/video/group/list`

### 获取视频分类列表

说明 : 调用此接口 , 可获取视频分类列表

**接口地址 :** `/video/category/list`

**调用例子 :** `/video/category/list`

### 获取视频标签/分类下的视频

说明 : 调用此接口 , 传入标签/分类`id`,可获取到相关的视频,分页参数只能传入 offset

**必选参数 :** `id`: videoGroup 的 id

**可选参数 :** `offset`: 默认 0

**接口地址 :** `/video/group`

**调用例子 :** `/video/group?id=9104`

### 获取全部视频列表

说明 : 调用此接口,可获取视频分类列表,分页参数只能传入 offset

**可选参数 :** `offset`: 默认 0

**接口地址 :** `/video/timeline/all`

**调用例子 :** `/video/timeline/all`

### 获取推荐视频

说明 : 调用此接口, 可获取推荐视频,分页参数只能传入 offset

**可选参数 :** `offset`: 默认 0

**接口地址 :** `/video/timeline/recommend`

**调用例子 :** `/video/timeline/recommend?offset=10`

### 相关视频

说明 : 调用此接口 , 可获取相关视频

**必选参数 :** `id`: 视频 的 id

**接口地址 :** `/related/allvideo`

**调用例子 :** `/related/allvideo?id=89ADDE33C0AAE8EC14B99F6750DB954D`

### 视频详情

说明 : 调用此接口 , 可获取视频详情

**必选参数 :** `id`: 视频 的 id

**接口地址 :** `/video/detail`

**调用例子 :** `/video/detail?id=89ADDE33C0AAE8EC14B99F6750DB954D`

### 获取视频点赞转发评论数数据

说明 : 调用此接口 , 传入 vid ( 视频 id ) , 可获取对应视频点赞转发评论数数据
**必选参数 :** `vid`: 视频 id

**接口地址 :** `/video/detail/info`

**调用例子 :** `/video/detail/info?vid=89ADDE33C0AAE8EC14B99F6750DB954D`

### 获取视频播放地址

说明 : 调用此接口 , 传入视频 id,可获取视频播放地址

**必选参数 :** `id`: 视频 的 id

**接口地址 :** `/video/url`

**调用例子 :** `/video/url?id=89ADDE33C0AAE8EC14B99F6750DB954D`

### 所有榜单

说明 : 调用此接口,可获取所有榜单
**接口地址 :** `/toplist`

**调用例子 :** `/toplist`

### 排行榜详情

说明: 请使用[歌单详情](#获取歌单详情)接口,传入排行榜 id 获取排行榜详情数据(排行榜也是歌单的一种)

~~说明 : 调用此接口 , 传入榜单 id, 可获取不同排行榜数据(v3.34.0 之后不再支持 idx 参数)~~

~~**必选参数 :** `id`: 榜单 id,通过所有榜单接口获取~~

~~**接口地址 :** `/top/list`~~

~~**调用例子 :** `/top/list?id=2809577409`~~

### 所有榜单内容摘要

说明 : 调用此接口,可获取所有榜单内容摘要

**接口地址 :** `/toplist/detail`

**调用例子 :** `/toplist/detail`

### 歌手榜

说明 : 调用此接口 , 可获取排行榜中的歌手榜

**可选参数 :**

```
type : 地区
1: 华语
2: 欧美
3: 韩国
4: 日本
```

**接口地址 :** `/toplist/artist`

**调用例子 :** `/toplist/artist`

### 云盘

说明 : 登录后调用此接口 , 可获取云盘数据 , 获取的数据没有对应 url, 需要再调用一
次 `/song/url` 获取 url

**可选参数 :**

`limit` : 返回数量 , 默认为 30

`offset` : 偏移数量，用于分页 , 如 :( 页数 -1)\*200, 其中 200 为 limit 的值 , 默认为 0

**接口地址 :** `/user/cloud`

**调用例子 :** `/user/cloud`

### 云盘数据详情

说明 : 登录后调用此接口 , 传入云盘歌曲 id，可获取云盘数据详情

**必选参数 :** `id`: 歌曲 id,可多个,用逗号隔开

**接口地址 :** `/user/cloud/detail`

**调用例子 :** `/user/cloud/detail?id=5374627`

### 云盘歌曲删除

说明 : 登录后调用此接口 , 可删除云盘歌曲

**必选参数 :** `id`: 歌曲 id,可多个,用逗号隔开

**接口地址 :** `/user/cloud/del`

**调用例子 :** `/user/cloud/del`

### 云盘上传

说明 : 登录后调用此接口,使用`'Content-Type': 'multipart/form-data'`上传 mp3 formData(name 为'songFile'),可上传歌曲到云盘

参考: https://github.com/MFC-Creations/NeteaseCloudMusicApi/blob/main/public/cloud.html

访问地址: http://localhost:3000/cloud.html

支持命令行调用,参考 module_example 目录下`song_upload.js`

**接口地址 :** `/cloud`

**调用例子 :** `/cloud`

#### 上传模式说明

云盘上传支持两种模式:

**1. 后端代理模式 (默认)**

文件通过服务器转发到云存储,调用简单,但受服务器限制:

- Vercel Serverless Functions 限制请求体大小为 4.5MB
- 自建服务器需配置足够大的请求体限制

**2. 客户端直传模式 (推荐用于 Vercel)**

文件直接从客户端上传到云存储服务器,绕过服务器限制:

- 支持大文件上传
- 适合 Vercel、Netlify 等有请求体限制的平台
- 需要前端配合实现


#### 客户端直传相关接口

**获取上传凭证**

**接口地址 :** `/cloud/upload/token`

**必选参数 :**

- `cookie`: 网易云音乐 Cookie (在请求体中传递)
- `md5`: 文件 MD5 值
- `fileSize`: 文件大小(字节)
- `filename`: 文件名

**返回数据 :**

```json
{
  "code": 200,
  "data": {
    "needUpload": true,
    "songId": "...",
    "uploadToken": "...",
    "uploadUrl": "...",
    "resourceId": "..."
  }
}
```

**完成上传导入**

**接口地址 :** `/cloud/upload/complete`

**必选参数 :**

- `cookie`: 网易云音乐 Cookie (在请求体中传递)
- `songId`: 歌曲 ID
- `resourceId`: 资源 ID
- `md5`: 文件 MD5
- `filename`: 文件名

**可选参数 :**

- `song`: 歌曲名
- `artist`: 艺术家
- `album`: 专辑名


#### 客户端直传流程

1. 客户端计算文件 MD5
2. 调用 `/cloud/upload/token` 获取上传凭证
3. 如果 `needUpload` 为 true,直接 PUT 文件到 `uploadUrl`
4. 调用 `/cloud/upload/complete` 完成导入


### 云盘歌曲信息匹配纠正

说明 : 登录后调用此接口,可对云盘歌曲信息匹配纠正,如需取消匹配,asid 需要传 0

**必选参数 :**
`uid`: 用户 id

`sid`: 云盘的歌曲 id

`asid`: 要匹配的歌曲 id

**接口地址 :** `/cloud/match`

**调用例子 :** `/cloud/match?uid=32953014&sid=aaa&asid=bbb` `/cloud/match?uid=32953014&sid=bbb&asid=0`

### 获取云盘歌词

说明: 调用此接口, 获取云盘歌曲的歌词，歌词来自此文件的音乐元数据`LYRICS`标签。

**可选参数 :**

`uid`: 用户 id

`sid`: 云盘的歌曲 id

**接口地址:** `/cloud/lyric/get`

**调用例子:** `/cloud/lyric/get?uid=1&sid=aaa`

### 电台 banner

说明 : 调用此接口,可获取电台 banner

**接口地址 :** `/dj/banner`

**调用例子 :** `/dj/banner`

### 电台个性推荐

说明 : 调用此接口,可获取电台个性推荐列表
**可选参数 :**

`limit` : 返回数量,默认为 6,总条数最多 6 条

**接口地址 :** `/dj/personalize/recommend`

**调用例子 :** `/dj/personalize/recommend?limit=5`

### 电台订阅者列表

说明 : 调用此接口,可获取电台订阅者列表
**必选参数 :** `id`: 电台 id

**可选参数 :**
`time` : 分页参数,默认-1,传入上一次返回结果的 time,将会返回下一页的数据

`limit` : 返回数量,默认为 20

**接口地址 :** `/dj/subscriber`

**调用例子 :** `/dj/subscriber?id=335425050` , `/dj/subscriber?id=335425050&time=1602761825390`

### 用户电台

说明 : 调用此接口, 传入用户 id 可获取用户创建的电台

**必选参数 :** `uid`: 用户 id

**接口地址 :** `/user/audio`

**调用例子 :** `/user/audio?uid=32953014`

### 热门电台

说明 : 调用此接口,可获取热门电台

**可选参数 :**

`limit` : 返回数量 , 默认为 30

`offset` : 偏移数量，用于分页 , 如 :( 页数 -1)\*30, 其中 30 为 limit 的值 , 默认为 0
**接口地址 :** `/dj/hot`

**调用例子 :** `/dj/hot`

### 电台 - 节目榜

说明 : 登录后调用此接口 , 可获得电台节目榜

**可选参数 :**

`limit` : 返回数量 , 默认为 100

`offset` : 偏移数量，用于分页 , 如 :( 页数 -1)\*100, 其中 100 为 limit 的值 , 默认为 0

**接口地址 :** `/dj/program/toplist`

**调用例子 :** `/dj/program/toplist?limit=1`

### 电台 - 付费精品

说明 : 调用此接口,可获取付费精品电台

**可选参数 :**

`limit` : 返回数量 , 默认为 100 (不支持 offset)

**接口地址 :** `/dj/toplist/pay`

**调用例子 :** `/dj/toplist/pay?limit=30`

### 电台 - 24 小时节目榜

说明 : 调用此接口,可获取 24 小时节目榜

**可选参数 :**

`limit` : 返回数量 , 默认为 100 (不支持 offset)

**接口地址 :** `/dj/program/toplist/hours`

**调用例子 :** `/dj/program/toplist/hours?limit=1`

### 电台 - 24 小时主播榜

说明 : 调用此接口,可获取 24 小时主播榜

**可选参数 :**

`limit` : 返回数量 , 默认为 100 (不支持 offset)

**接口地址 :** `/dj/toplist/hours`

**调用例子 :** `/dj/toplist/hours?limit=30`

### 电台 - 主播新人榜

说明 : 调用此接口,可获取主播新人榜

**可选参数 :**

`limit` : 返回数量 , 默认为 100 (不支持 offset)

**接口地址 :** `/dj/toplist/newcomer`

**调用例子 :** `/dj/toplist/newcomer?limit=30`

### 电台 - 最热主播榜

说明 : 调用此接口,可获取最热主播榜

**可选参数 :**

`limit` : 返回数量 , 默认为 100 (不支持 offset)

**接口地址 :** `/dj/toplist/popular`

**调用例子 :** `/dj/toplist/popular?limit=30`

### 电台 - 新晋电台榜/热门电台榜

说明 : 登录后调用此接口 , 可获得新晋电台榜/热门电台榜

**可选参数 :**

`limit` : 返回数量 , 默认为 100

`offset` : 偏移数量，用于分页 , 如 :( 页数 -1)\*100, 其中 100 为 limit 的值 , 默认为 0

`type`: 榜单类型, `new` 为新晋电台榜,`hot`为热门电台榜

**接口地址 :** `/dj/toplist`

**调用例子 :** `/dj/toplist?type=hot` `/dj/toplist?type=new&limit=1`

### 电台 - 类别热门电台

**可选参数 :**

`limit` : 返回数量 , 默认为 30

`offset` : 偏移数量，用于分页 , 如 :( 页数 -1)\*30, 其中 30 为 limit 的值 , 默认为 0

`cateId`: 类别 id,可通过 `/dj/category/recommend` 接口获取

**接口地址 :** `/dj/radio/hot`

**调用例子 :** `/dj/radio/hot?cateId=2001`(创作|翻唱) `/dj/radio/hot?cateId=10002` (3D|电子)

### 电台 - 推荐

说明 : 登录后调用此接口 , 可获得推荐电台

**接口地址 :** `/dj/recommend`

**调用例子 :** `/dj/recommend`

### 电台 - 分类

说明 : 登录后调用此接口 , 可获得电台类型

**接口地址 :** `/dj/catelist`

**调用例子 :** `/dj/catelist`

### 电台 - 分类列表(新版)

说明 : 调用此接口 , 可获得新版客户端的播客分类树 , 返回一级分类及其下全部子分类 , 无需登录

**接口地址 :** `/dj/category/list`

**调用例子 :** `/dj/category/list`

### 电台 - 分类推荐

说明 : 登录后调用此接口 , 传入分类,可获得对应类型电台列表

**必选参数 :** `type`: 电台类型 , 数字 , 可通过`/dj/catelist`获取 , 对应关系为
id 对应 此接口的 type, name 对应类型

**接口地址 :** `/dj/recommend/type`

**调用例子 :** `/dj/recommend/type?type=1`(明星做主播) `/dj/recommend/type?type=2001` (创作|翻唱)

### 电台 - 订阅

说明 : 登录后调用此接口 , 传入`rid`, 可订阅 dj,dj 的 `rid` 可通过搜索指定
type='1009' 获取其 id, 如`/search?keywords= 代码时间 &type=1009`

**必选参数 :** `rid`: 电台 的 id

**接口地址 :** `/dj/sub`

**调用例子 :** `/dj/sub?rid=336355127&t=1` ( 对应关注 ' 代码时间 ')
`/dj/sub?rid=336355127&t=0` ( 对应取消关注 ' 代码时间 ')

### 电台的订阅列表

说明 : 登录后调用此接口 , 可获取订阅的电台列表

**接口地址 :** `/dj/sublist`

**调用例子 :** `/dj/sublist`

### 电台 - 付费精选

说明 : 可以获取付费精选的电台列表 , 传入 `limit` 和 `offset` 可以进行分页

**可选参数 :**

`limit` : 返回数量 , 默认为 30

`offset` : 偏移数量，用于分页 , 如 :( 页数 -1)\*30, 其中 30 为 limit 的值 , 默认为 0

**接口地址 :** `/dj/paygift`

**调用例子 :** `/dj/paygift?limit=10&offset=20`

### 电台 - 非热门类型

说明 : 登录后调用此接口, 可获得电台非热门类型

**接口地址 :** `/dj/category/excludehot`

**调用例子 :** `/dj/category/excludehot`

### 电台 - 推荐类型

说明 : 登录后调用此接口, 可获得电台推荐类型

**接口地址 :** `/dj/category/recommend`

**调用例子 :** `/dj/category/recommend`

### 电台 - 今日优选

说明 : 登录后调用此接口, 可获得电台今日优选

**接口地址 :** `/dj/today/perfered`

**调用例子 :** `/dj/today/perfered`

### 电台 - 详情

说明 : 登录后调用此接口 , 传入`rid`, 可获得对应电台的详情介绍

**必选参数 :** `rid`: 电台 的 id

**接口地址 :** `/dj/detail`

**调用例子 :** `/dj/detail?rid=336355127` ( 对应 ' 代码时间 ' 的详情介绍 )

### 电台 - 节目

说明 : 登录后调用此接口 , 传入`rid`, 可查看对应电台的电台节目以及对应的 id, 需要
注意的是这个接口返回的 mp3Url 已经无效 , 都为 null, 但是通过调用 `/song/url` 这
个接口 , 传入节目 mainTrackId 仍然能获取到节目音频 , 如 `/song/url?id=478446370` 获取代
码时间的一个节目的音频

**必选参数 :** `rid`: 电台 的 id

**可选参数 :**

`limit` : 返回数量 , 默认为 30

`offset` : 偏移数量，用于分页 , 如 :( 页数 -1)\*30, 其中 30 为 limit 的值 , 默认为 0

`asc` : 排序方式,默认为 `false` (新 => 老 ) 设置 `true` 可改为 老 => 新

**接口地址 :** `/dj/program`

**调用例子 :** `/dj/program?rid=336355127&limit=40` ( 对应 ' 代码时间 ' 的节目列表 )

### 电台 - 节目详情

说明 : 调用此接口传入电台节目 id,可获得电台节目详情

**必选参数 :** `id`: 电台节目 的 id

**接口地址 :** `/dj/program/detail`

**调用例子 :** `/dj/program/detail?id=1367665101`

### 通知 - 私信

说明 : 登录后调用此接口 ,可获取私信

**可选参数 :**

`limit` : 返回数量 , 默认为 30

`offset` : 偏移数量，用于分页 , 如 :( 页数 -1)\*30, 其中 30 为 limit 的值 , 默认为 0

**接口地址 :** `/msg/private`

**调用例子 :** `/msg/private?limit=3`

### 发送私信

说明 : 登录后调用此接口 , 传入用户 id 和要发送的信息, 可以发送私信,返回内容为历史私信,包含带歌单的私信信息(注:不能发送私信给自己)

**必选参数 :**

`user_ids` : 用户 id,多个需用逗号隔开

`msg` : 要发送的信息

**接口地址 :** `/send/text`

**调用例子 :** `/send/text?user_ids=32953014&msg=test`,`/send/text?user_ids=32953014,475625142&msg=test`

### 发送私信(带歌曲)

说明 : 登录后调用此接口 , 传入用户 id 和要发送的信息,音乐 id, 可以发送音乐私信,返回内容为历史私信

**必选参数 :**

`user_ids` : 用户 id,多个需用逗号隔开

`id` : 要发送音乐的 id

`msg` : 要发送的信息

**接口地址 :** `/send/song`

**调用例子 :** `/send/song?user_ids=1&id=351318&msg=测试`

### 发送私信(带专辑)

说明 : 登录后调用此接口 , 传入用户 id 和要发送的信息,专辑 id, 可以发送专辑私信,返回内容为消息 id

**必选参数 :**

`user_ids` : 用户 id,多个需用逗号隔开

`id` : 要发送专辑的 id

`msg` : 要发送的信息

**接口地址 :** `/send/album`

**调用例子 :** `/send/album?user_ids=1&id=351318&msg=测试`

### 发送私信(带歌单)

说明 : 登录后调用此接口 , 传入用户 id 和要发送的信息和歌单 id, 可以发送带歌单的私信(注:不能发送重复的歌单)

**必选参数 :**

`user_ids` : 用户 id,多个需用逗号隔开

`msg` : 要发送的信息

**接口地址 :** `/send/playlist`

**调用例子 :** `/send/playlist?msg=test&user_ids=475625142&playlist=705123491`,`/send/playlist?msg=test2&user_ids=475625142,32953014&playlist=705123493`

### 最近联系人

说明 : 登录后调用此接口 ,可获取最接近联系人

**接口地址 :** `/msg/recentcontact`

**调用例子 :** `/msg/recentcontact`

### 私信内容

说明 : 登录后调用此接口 , 可获取私信内容

**必选参数 :**
`uid` : 用户 id

**可选参数 :**
`limit` : 返回数量 , 默认为 30

`before` : 分页参数,取上一页最后一项的 `time` 获取下一页数据

**接口地址 :**
`/msg/private/history`

**调用例子 :**
`/msg/private/history?uid=9003` (云音乐小秘书)

### 通知 - 评论

说明 : 登录后调用此接口 ,可获取评论

**必选参数 :** `uid`: 用户 的 id，只能和登录账号的 id 一致

**可选参数 :**

`limit` : 返回数量 , 默认为 30

`before` : 分页参数,取上一页最后一个歌单的 `updateTime` 获取下一页数据

**接口地址 :** `/msg/comments`

**调用例子 :** `/msg/comments?uid=32953014`

### 通知 - @我

说明 : 登录后调用此接口 ,可获取@我数据

**可选参数 :**

`limit` : 返回数量 , 默认为 30

`offset` : 偏移数量，用于分页 , 如 :( 页数 -1)\*30, 其中 30 为 limit 的值 , 默认为 0

**接口地址 :** `/msg/forwards`

**调用例子 :** `/msg/forwards?limit=3`

### 通知 - 通知

说明 : 登录后调用此接口 ,可获取通知

**可选参数 :**

`limit` : 返回数量 , 默认为 30

`lasttime` : 返回数据的 `time` ,默认-1,传入上一次返回结果的 time,将会返回下一页的数据

**接口地址 :** `/msg/notices`

**调用例子 :** `/msg/notices?limit=3`

### 设置

说明 : 登录后调用此接口 ,可获取用户设置

**接口地址 :** `/setting`

**调用例子 :** `/setting`

### 数字专辑-新碟上架

说明 : 调用此接口 ,可获取数字专辑-新碟上架

**可选参数 :**

`limit` : 返回数量 , 默认为 30

`offset` : 偏移数量，用于分页 , 如 :( 页数 -1)\*30, 其中 30 为 limit 的值 , 默认为 0
**接口地址 :** `/album/list`

**调用例子 :** `/album/list?limit=10`

### 数字专辑&数字单曲-榜单

说明 : 调用此接口 ,可获取数字专辑&数字单曲-榜单

**可选参数 :**

`limit` : 返回数量 , 默认为 30

`offset` : 偏移数量，用于分页 , 如 :( 页数 -1)\*30, 其中 30 为 limit 的值 , 默认为 0

`albumType` : 为数字专辑,1 为数字单曲

`type` : daily:日榜,week:周榜,year:年榜,total:总榜

**接口地址 :** `/album/songsaleboard`

**调用例子 :** `/album/songsaleboard?type=year&year=2020&albumType=0`

### 数字专辑-语种风格馆

说明 : 调用此接口 ,可获取语种风格馆数字专辑列表

**可选参数 :**

`limit` : 返回数量 , 默认为 30

`offset` : 偏移数量，用于分页 , 如 :( 页数 -1)\*30, 其中 30 为 limit 的值 , 默认为 0

`area` 地区 Z_H:华语,E_A:欧美,KR:韩国,JP:日本

**接口地址 :** `/album/list/style`

**调用例子 :** `/album/list/style?area=Z_H&offset=2`

### 数字专辑详情

说明 : 调用此接口 ,传入数字专辑 id 可获取数字专辑详情(和歌单详情有差异)

**接口地址 :** `/album/detail`

**调用例子 :** `/album/detail?id=84547195`

### 我的数字专辑

说明 : 登录后调用此接口 ,可获取我的数字专辑

**接口地址 :** `/digitalAlbum/purchased`

**调用例子 :** `/digitalAlbum/purchased?limit=10`

### 购买数字专辑

说明 : 登录后调用此接口 ,可获取购买数字专辑的地址,把地址生成二维码后,可扫描购买专辑

**必选参数 :**

`id` : 专辑的 id

`payment` : 支付方式， 0 为支付宝 3 为微信

`quantity` : 购买的数量

**接口地址 :** `/digitalAlbum/ordering`

**调用例子 :** `/digitalAlbum/ordering?id=86286082&payment=3&quantity=1`

### 音乐日历

说明 : 登录后调用此接口,传入开始和结束时间,可获取音乐日历

**接口地址 :** `/calendar`

**调用例子 :** `/calendar?startTime=1606752000000&endTime=1609430399999`

### 云贝

说明 : 登录后调用此接口可获取云贝签到信息(连续签到天数,第二天全部可获得的云贝)

**接口地址 :** `/yunbei`

**调用例子 :** `/yunbei`

### 云贝今日签到信息

说明 : 登录后调用此接口可获取云贝今日签到信息(今日签到获取的云贝数)

**接口地址 :** `/yunbei/today`

**调用例子 :** `/yunbei/today`

### 云贝签到

说明 : 登录后调用此接口可进行云贝签到

**接口地址 :** `/yunbei/sign`

**调用例子 :** `/yunbei/sign`

### 云贝账户信息

说明 :登录后调用此接口可获取云贝账户信息(账户云贝数)

**接口地址 :** `/yunbei/info`

**调用例子 :** `/yunbei/info`

### 云贝所有任务

说明 :登录后调用此接口可获取云贝所有任务

**接口地址 :** `/yunbei/tasks`

**调用例子 :** `/yunbei/tasks`

### 云贝 todo 任务

说明 :登录后调用此接口可获取云贝 todo 任务

**接口地址 :** `/yunbei/tasks/todo`

**调用例子 :** `/yunbei/tasks/todo`

### 云贝完成任务

**必选参数 :**

`userTaskId` : 任务 id

**可选参数 :**

`depositCode`: 任务 depositCode

**接口地址 :** `/yunbei/task/finish`

**调用例子 :** `/yunbei/task/finish?userTaskId=5146243240&depositCode=0`

### 云贝广告任务 - 今日任务状态

说明 :登录后调用此接口可查询云贝广告任务（"听歌/看视频得云贝"）今日状态。逆向自云贝任务中心 H5 页面（st.music.163.com/yunbei-listen）。返回 `times`（今日已完成次数）、`amount`（今日累计云贝）、`singleAmount`（单次可得云贝）。单日上限 10 次。

**接口地址 :** `/yunbei/task/list/v1`

**调用例子 :** `/yunbei/task/list/v1`

### 云贝广告任务 - 获取推荐歌曲

说明 :登录后调用此接口可获取云贝广告任务的推荐歌曲列表。返回数组项含 `songId`、`songName`、`artistName`、`albumUrl`、`songChorusStartTime`、`likeFlag`、`alg`（均为 `alg_payrec_yunBei_*`）。

**可选参数 :** `offset`: 偏移数量，默认为 0

`limit`: 取出数量，默认为 10（客户端每次固定取 10 首）

**接口地址 :** `/yunbei/task/recommend/song`

**调用例子 :** `/yunbei/task/recommend/song` `/yunbei/task/recommend/song?offset=0&limit=10`

### 云贝广告任务 - 完成任务领取云贝

说明 :登录后调用此接口可完成任务并领取云贝。实测仅需传 `yunbeiAmount`（单次云贝数，客户端从 `list` 接口的 `singleAmount` 取值，当前为 150）即可成功领取，无需真实听歌/看视频。单日上限 10 次 × 150 = 1500 云贝/天，超限返回 `code:400 "单日完成任务数已达上限"`。建议领取前先调用 `/yunbei/task/list/v1` 查询今日剩余次数。

**可选参数 :** `yunbeiAmount`: 单次云贝数，默认为 150

**接口地址 :** `/yunbei/task/finish/v1`

**调用例子 :** `/yunbei/task/finish/v1?yunbeiAmount=150`

### 云贝收入

说明 :登录后调用此接口可获取云贝收入

**可选参数 :** `limit`: 取出评论数量 , 默认为 10

`offset`: 偏移数量 , 用于分页 , 如 :( 评论页数 -1)\*10, 其中 10 为 limit 的值

**接口地址 :** `/yunbei/receipt`

**调用例子 :** `/yunbei/receipt?limit=1`

### 云贝支出

说明 :登录后调用此接口可获取云贝支出

**可选参数 :** `limit`: 取出评论数量 , 默认为 10

`offset`: 偏移数量 , 用于分页 , 如 :( 评论页数 -1)\*10, 其中 10 为 limit 的值
**接口地址 :** `/yunbei/expense`

**调用例子 :** `/yunbei/expense?limit=1`

### 关注歌手新歌

说明 :登录后调用此接口可获取关注歌手新歌

**可选参数 :** `limit`: 取出评论数量 , 默认为 20

`before`: 上一页数据返回的 publishTime 的数据

**接口地址 :** `/artist/new/song`

**调用例子 :** `/artist/new/song?limit=1` `/artist/new/song?limit=1&before=1602777625000`

### 关注歌手最近新歌 - 播放全部

说明 : 登录后调用此接口可获取所有关注歌手最近的 50 首新歌

**接口地址 :** `/artist/new/song/playall`

**调用例子 :** `/artist/new/song/playall`

### 关注歌手新作品（歌曲/MV）

说明 : 登录后调用此接口可分页获取关注歌手的新歌曲和 MV

**可选参数 :** `limit`: 返回数量，默认为 10

`startTimestamp`: 时间游标，首次请求默认为当前时间，后续请求传入上一页返回的时间游标

`before`: `startTimestamp` 的别名

`sourceType`: 作品来源类型，已确认 `1` 表示新歌，其他取值待确认，默认为 `1`

`firstRequest`: 是否首次请求，默认为 `true`，翻页时传 `false`

**接口地址 :** `/artist/new/song/mv/list/v2`

**调用例子 :** `/artist/new/song/mv/list/v2` `/artist/new/song/mv/list/v2?startTimestamp=1783680576099&sourceType=1&limit=10&firstRequest=false`

### 关注歌手新 MV

说明 :登录后调用此接口可获取关注歌手新 MV

**可选参数 :** `limit`: 取出评论数量 , 默认为 20

`before`: 上一页数据返回的 publishTime 的数据

**接口地址 :** `/artist/new/mv`

**调用例子 :** `/artist/new/mv?limit=1` `/artist/new/mv?limit=1&before=1602777625000`

### 一起听相关

一起听相关参见此 Issue: [#1676](https://github.com/Binaryify/NeteaseCloudMusicApi/issues/1676)

主机模式:

代码可参考: https://github.com/MFC-Creations/NeteaseCloudMusicApi/blob/main/public/listen_together_host.html

访问地址: http://localhost:3000/listen_together_host.html

从机模式: 待整理

多人一起听 demo（房间模型调试台）:

代码: `public/listen_together_multi/`

访问地址: http://localhost:3000/listen_together_multi/

> 这版还不是成品界面，是「房间对象模型」的调试台：把快照、心跳、队列、成员、聊天和云信 IM 消息 apply 进同一个房间对象，把字段来源与完整性摊开看。设计说明见 `public/listen_together_multi/README.md`。

社交表情 demo（`social/emoji/*` 分组 / 收藏 / 删除 / 上传 / 评论大表情浏览）:

代码: `public/social_demo/`

访问地址: http://localhost:3000/social_demo/

> 对应接口说明见下文「多人一起听相关」的 §12.7。上传走本仓库扩展的 multipart `imgFile`（服务端先传 NOS 拿 picId 再调上游 `social/emoji/upload`）。

### 多人一起听相关

> **Cookie 读取**：本组接口都需要登录态。Cookie 按「请求头 → `cookie` 参数 → 环境变量 `NETEASE_COOKIE`」的顺序取，请求头里的 Cookie 优先级最低。也就是说浏览器把整串 Cookie 放在请求头即可（HttpOnly 的 `MUSIC_U` 也能带上），命令行调用则用 `?cookie=MUSIC_U=xxx; os=android`。

> **⚠️ 两套接口（普通房 / 特殊房）**
> 多人一起听接口分为**普通房**和**特殊房**两套逻辑。`/listentogether/multi/match/status/get` 响应里的 `multiRoomPermission.specialOperate` 给出当前房间属于哪一套：
> - `specialOperate === false` → 推歌 / 操作歌曲 / 拉取聊天记录 / 拉取全量队列统一走 `/listentogether/multi/match/*` 系列接口。**公房和私房都属于这一类。**
> - `specialOperate === true`（官方活动房 / 带特殊权限的房间）→ 上述请求需切换到 `/listentogether/multi/special/*` 系列接口。
>
> 两套接口的入参和返回结构完全一致，仅限流策略和路由不同。
>
> **注意**：`specialOperate` 是服务端下发的当前值，可能随房间状态变化，不要当成常量缓存。

> **⏱ 时序头**：响应里带 `X-LT-Sent-At` / `X-LT-Recv-At`（上游往返的发出/收到时刻，毫秒 epoch）。
> 服务端的 `playedTime` 是在这个往返**途中**采到的，客户端要按
> `playedTime + (now - sentAt) - (recvAt - sentAt) / 2` 换算成「服务端此刻应该播到」，
> 直接用 `playedTime` 会慢半个 RTT。

> **⚠️ 防缓存**
> 本组接口全部返回动态数据。本仓库对 200 响应有 **2 分钟的服务端缓存**（按 URL 命中），所以所有请求 URL 必须追加 `?timestamp=<当前毫秒时间戳>`，否则 `status/get` 等接口会拿到旧数据，出现"接口调了但状态不刷新"的现象。浏览器侧再补一层 `Cache-Control: no-cache` 更稳。
> 例外：`/im/service/*` 和 `/listentogether/multi/match/poll` 这类有状态的接口已经排除在缓存之外。
> 匹配事件的轮询接口 `/listentogether/multi/match/poll` 同理，别被 2 分钟缓存卡住。

> **⚠️ 桌面端 cookie 伪装**
> 电脑端访问某些接口可能被服务端识别为非移动端而拒绝。`cookie` 参数会覆盖请求头里的同名条目，所以**只传需要覆盖的伪装字段**即可，`MUSIC_U` 留在请求头里不动：
>
> ```text
> GET /listentogether/multi/match/status/get?cookie=os%3Dandroid%3B%20appver%3D9.1.65%3B%20osver%3D14%3B%20channel%3Dxiaomi
> ```
>
> 这样 `MUSIC_U` 即使是 HttpOnly 也能正常使用；用 Cookie-Editor 导入时只需要把 Cookie 的 Domain 改成当前站点，不需要取消 HttpOnly 勾选。

> **房间内消息另有一条通道**：匹配通知（进入匹配池 → 匹配成功）走上面的轮询接口；进房后的**播放状态、成员变化、聊天**走云信 NIM 聊天室，协议整理见 [IM 协议](im-protocol.md)，凭据用 `/listentogether/multi/chatroom/token` 拿。

#### 房间类型字段（实测取值）

`status/get` 响应里描述房间的字段在 `data.multiLtRoomSnapshot.multiRoomInfoDTO`，同名的 `roomBizType` 也会出现在 `roomPlaySongInfo` 里，两处一致。

实测采样（`/listentogether/multi/room/create` 自建 + `/listentogether/multi/match` 匹配进来各若干次）：

| 房间来源 | `roomBizType` | `roomType` | `specialOperate` |
|---|---|---|---|
| 自建好友**私**房（`room/create` `type=1`） | `1` | `MULTI_MATCH_SONG` | `false` |
| 自建好友**公**房（`room/create` `type=2`） | `2` | `MULTI_MATCH_SONG` | `false` |
| 通过匹配进入的房 | `2` 或 `3` | `MULTI_MATCH_SONG` | `false` |

**结论：**

- **`roomType` 区分不了「匹配房 / 好友私房 / 好友公房」**。这三者实测取值都是 `MULTI_MATCH_SONG`，「按 `roomType` 判断是不是匹配房」是错的。
- **`roomType` 能用来认 FLT（关注一起听）房**：取值 `FOLLOW_LISTEN` 的是 FLT 房，其余是普通多人房。不过 FLT 房在客户端是随机触发的活动房（疑似由 nim mini 下发），只有部分流行艺人才有，点歌也只能由房主单独发起、成员数受限，因此本仓库暂未适配 FLT 房的完整流程。
- **`roomBizType` 才是公私字段**：`1` = 私密（只能被邀请的人进），`2` = 公开，`3` 实测出现在匹配房。但 `roomBizType = 2` 时好友公房和匹配房**取值相同**，光看字段区分不了，得结合上下文（这个房是不是通过 `/listentogether/multi/match` 进的）。
- **特殊房看 `data.multiRoomPermission.specialOperate`**：`true` 表示官方活动房 / 带特殊权限的房间，此时推歌、切歌、拉聊天记录要走 `/listentogether/multi/special/*`；否则走 `/listentogether/multi/match/*`。两套接口的入参与返回结构一致，只是路由不同。这个值是服务端下发的，可能随房间状态变化，不是常量。
- 匹配房还有个旁证：`multiRoomInfoDTO.alg` 在匹配房里是一大坨匹配算法 JSON（含 `matched_rooms`、`user_id_list` 等），在好友房里是空字符串 `""`。


#### 加歌冷却（`nextAddSongDuration`）

`nextAddSongDuration` 是服务端算好的**当前剩余加歌冷却秒数**，位置在响应的 `data.nextAddSongDuration`（在 `data` 下，不在顶层，也不在 `multiLtRoomSnapshot` 下），`status/get` 和 `heartbeat` 都会带。

| 值 | 含义 |
|---|---|
| `0` | 当前可以加歌 |
| `> 0` | 冷却中，值是剩余秒数（如 `38`） |

加歌成功后服务端会重置该值；加歌失败不会启动冷却。这个值由服务端给出，本地不必自己推算。


#### 1. 多人一起听 - 创建房间

说明 : 登录后调用此接口，可以创建一个多人一起听房间。

**必选参数 :**
`type` : 房间类型
  - `1` : 私房（好友房，只能通过邀请加入，不进入匹配池）→ `roomBizType = 1`
  - `2` : 公房（允许陌生人加入）→ `roomBizType = 2`
`songId` : 初始歌曲 id

**接口地址 :** `/listentogether/multi/room/create`

**成功返回关键字段 :**

```
data.multiLtRoomSnapshot.multiRoomInfoDTO: {
  roomId, creatorId, chatRoomId, firstUserId,
  roomType,     // MULTI_MATCH_SONG / FOLLOW_LISTEN / 好友房类型
  roomBizType   // 1=私密，2=公开（不能单独区分好友房/匹配房）
}
data.nextAddSongDuration: 0   // 单位秒；创建成功时为 0（可加歌）
```

拿到 `roomId` / `chatRoomId` / `roomBizType` 后即可进入房间。房间类型字段的实测取值见「房间类型字段」一节。

> **当前账号已在房间时**，接口仍返回 `code: 200`，但 `data.success = false`、`data.failedType = "MULTI_ACK_ALREADY_IN_ROOM"`，并带 `data.existRoomId`、`data.existRoomType`、`data.multiRoomBizType`；此时 `multiLtRoomSnapshot` 为 `null`——这不是「缺少房间快照」，而是旧房间还开着（`existRoomId` 指向它）。

#### 2. 多人一起听 - 进入匹配池（公房）

说明 : 登录后调用此接口，进入匹配池。**只调用本接口无法完成匹配**：匹配成功事件通过 musicLink 长连接下发，**必须同时监听**（推荐直连 musicLink WebSocket，或轮询本仓库已做桥接的 `/listentogether/multi/match/poll`，见 2.1），拿到候选 `roomId` 后再调用 `/listentogether/multi/match/ack` 确认加入。收到 `ready` 后若不 ack，会话约 30 秒后过期（`/listentogether/multi/match/status/get` 会转空）。

**进池返回与错误处理（实测）**：

- 成功：`code=200, data.success=true, maxWaitTimeMills=30000`。
- `data.success=false, data.failedType="MULTI_MATCH_ALREADY_IN_MATCH"`：**已经在匹配池中**，不要当致命错误中断，继续监听候选即可。
- `data.success=false, data.failedType="MULTI_MATCH_ALREADY_IN_ROOM"`：账号已在房间中（看 `existedRoomId`），需先退出当前房间再匹配。
- **HTTP 493 `{code:493, message:"该歌曲无法多人一起听"}`**：**歌曲级匹配限制**，与加歌权限 `canRcmd` 不是一回事（有些歌能加进房间却不能进匹配池，例如《晴天》186016 实测进池返回 493；偶发也会返回 `code=301 系统错误`）。前端应常驻展示原因并允许换歌重试，不要一闪而过。

**必选参数 :** `songId` : 初始歌曲 id

**接口地址 :** `/listentogether/multi/match`

**说明 :** 匹配房的 `roomType` 与好友公房一样是 `"MULTI_MATCH_SONG"`，`roomBizType` 也可能同为 `2`（公房）或 `3`（匹配房）——**不能单靠 `roomType`/`roomBizType` 区分匹配房与公房**，应以是否来自匹配池为准。

#### 2.1 多人一起听 - 匹配事件（musicLink 长连接 / 轮询桥接）

说明 : **2027-01-03 实测**：上游已关闭匹配 HTTP 轮询（`link/info` 返回 `openPolling:false`、`polling/msg` 返回 `closePolling:true` 且空 `msgList`），匹配通知改走官方自建的 **musicLink WebSocket**：`wss://msg.music.163.com/notify?token=...`（地址在 `/im/service/link/info` 的 `data.linkAddress` 里）。URL 里的 `token` 已完成鉴权，**Node 22+ 全局 `WebSocket` 与浏览器 `new WebSocket(url)` 不带 Cookie 头即可直连**，帧外层与旧 `msgList` 元素一致，可直接用本仓库的 `util/musiclink.js` 解析。

为了兼容已有调用方，本仓库同时提供两种用法：
1. **浏览器 / 前端直连（推荐，实时推）**：先调 `/im/service/link/info` 拿 `linkAddress[0]` 直接 `new WebSocket`；参考实现见 demo `public/listen_together_multi/js/match-ws.mjs`。
2. **沿用 HTTP 接口（已自动桥接）**：调下面这个 `/listentogether/multi/match/poll`——它先照旧试 HTTP 轮询，遇到 `closePolling:true` 会自动改连 musicLink WebSocket 监听返回，调用方完全不用改代码。

**接口地址 :** `GET /listentogether/multi/match/poll`

**可选参数 :**

- `wait` : 服务端继续轮询的秒数（最大 60，默认 `0` = 只拉一次）
- `limit` : 单次拉取的消息条数（默认 100）
- `ack` : 是否自动确认消息（默认 `true`）
- `raw` : 是否在 `data.list` 里附带原始消息（默认 `false`）
- `imScene` : 场景，JSON 数组字符串，默认 `["listen_together"]`
- `channel` : 传 `musiclink` 强制走 musicLink WebSocket（跳过 HTTP 轮询试探）
- `musicLink` : 默认 `true`（`closePolling:true` 时自动桥接 musicLink）；传 `false` 关闭桥接，退回立即返回空列表

> 桥接说明：当触发 musicLink 桥接时，服务端会在 `wait` 秒预算内保持 WS（`wait` 未传时默认监听 8s），收到首批事件后再留 800ms 收齐同批即返回并关闭连接。返回 `data.channel` 标明本次通道（`'polling'` 或 `'musicLink'`），WS 连接不带 Cookie 头、不消耗 HTTP ack 队列。

**成功返回 :**

```json
{
  "code": 200,
  "data": {
    "events": [
      {
        "type": "ready",
        "roomId": "15ebd6952c07e00121305146aa070e6d_1798721972638",
        "chatRoomId": "17131525366",
        "creatorId": 1340594025,
        "firstUserId": 1340594025,
        "roomType": "MULTI_MATCH_SONG",
        "matchedReason": null,
        "subType": "STRANGER_MULTI_MATCH_WAIT_ACK",
        "id": "3f2c9a7e5b1d4c8e9a0b7c6d5e4f3a2b",
        "ts": 1798733522692
      }
    ],
    "messages": 1,
    "acked": ["3f2c9a7e5b1d4c8e9a0b7c6d5e4f3a2b"],
    "rounds": 1,
    "closePolling": true,
    "channel": "musicLink",
    "pollingIntervalSeconds": 10
  }
}
```

**事件类型 :**

| `type` | 含义 | 后续动作 |
| --- | --- | --- |
| `ready` | 匹配成功，等你确认 | 调 `/listentogether/multi/match/ack`（`roomId` + `inviterUid = creatorId`）加入房间 |
| `failed` | 匹配失败 | 提示用户，`failedType` 是失败原因 |

**处理 :**

1. 调 `/listentogether/multi/match?songId=<id>` 进入匹配池；
2. 轮询 `/listentogether/multi/match/poll`（或用 `wait=<秒>` 让服务端代等一轮）；
3. 拿到 `ready` 事件后立即调 `/listentogether/multi/match/ack`，参数 `roomId`、`inviterUid=<creatorId>`、`agree=true`；
4. 30 秒内没匹配上就调 `/listentogether/multi/match/cancel` 退出匹配池。

> 匹配通知不确认的话，约 30 秒后会话自动过期（`status/get` 转空）。

#### 2.1.1 轮询通道（IM 服务原始接口）

上面那个接口是封装版，底下是网易云小程序的 IM 服务接口，需要自己处理消息时可以直接用：

| 接口 | 请求体 | 说明 |
| --- | --- | --- |
| `POST /im/service/link/info` | `{"imScene":"[\"listen_together\"]"}` | 取长连接地址与参数：`linkAddress`（musicLink wss 地址数组）、`openPolling`（现实测 `false`）、`openMusicLink`（`true`）、`closeYunXinLink`（`true`） |
| `POST /im/service/polling/msg` | `{"imScene":"[\"listen_together\"]","limit":100}` | 取消息，响应 `data.msgList[]` |
| `POST /im/service/ack/msg` | `{"msgIds":"[\"id1\"]"}` | 确认消息 |
| `POST /im/service/offline/msg/query` | `{"bizType":[...],"distanceSeconds":3600,"limit":100}` | 离线消息（按 bizType + 时间窗查，不是 imScene） |

**几个必须注意的点 :**

- `imScene` 和 `msgIds` 都是 **JSON 数组字符串**，不是数组；
- 消息的 `data` 字段是 **JSON 字符串**，要再 `JSON.parse` 一次才是 `serverExt`；
- `m` 是位掩码，`m & 1 === 0`（或 `m` 缺省）表示**这条消息需要确认**；
- 上游没有游标，没确认的消息会重复投递，**必须按 `id` 去重**；
- **`closePolling: true`（2027-01-03 起）表示 HTTP 轮询通道已被上游关闭**（即使你在匹配池中也会返回 true），请改走 musicLink WS 或使用本仓库已桥接的 `/match/poll`；
- 这批接口走 `music.163.com` 明文 HTTP + `application/json` 请求体，不在易盾反作弊清单里，不要加 `checkToken`；
- **匹配通知**走上面这条匹配事件通道（现以 musicLink WS 为主），**房间内的播放状态、成员变化、聊天不走这里**（那些在云信 NIM 聊天室 `chatwl*`，凭据用 `/listentogether/multi/chatroom/token` 拿）。

**错误码 :**

| code | 含义 |
| --- | --- |
| `301` | 系统错误，通常是 `MUSIC_U` 与设备 cookie / UA 指纹不匹配 |
| `493` | 该歌曲无法多人一起听，换歌重试 |
| `488` | 一起听已失效（心跳 / 状态接口） |

#### 2.2 旁观：不加入房间也能读到什么

实测：**除了 `status/get`，其余读取接口都不校验你是不是房间成员**——只要登录态有效，
拿 roomId / chatRoomId 就能读到房间的公开状态，不用 `match/ack` 进房。

| 接口 | 不入房 | 拿到什么 |
|---|---|---|
| `/listentogether/multi/landing/info` | ✅ | 分享落地页预览：`roomStatus`、`inviter`、`others[]`（其他成员展示列表）、`roomCreator`、`songData`（在播歌曲）。注意本仓库路由**没有 `/get`**（`/landing/info/get` 是上游 path，按文件名生成的路由是 `/landing/info`） |
| `/listentogether/multi/match/room/user/list` | ✅ | 成员名单 `multiLtRoomUserDTOList` + `totalUserNum` |
| `/listentogether/multi/match/room/user/info` | ✅ | 成员详情 `multiLtRoomUserDTO` + `songInfoVo` |
| `/listentogether/multi/match/wait/song/list` | ✅ | 全量待播队列（可翻页） |
| `/listentogether/multi/match/msg/history` | ✅ | 聊天历史（可翻页） |
| `/listentogether/multi/match/played/song/list` | ✅ | 已播列表 |
| `/listentogether/mutual/follows/get/v2` | ✅ | 邀请面板候选（实测固定 50 条且混有非互关推荐，非纯互关列表）。注意本仓库路由**没有 `/multi/`**（模块名 `listentogether_mutual_follows_get_v2.js`） |
| `/listentogether/multi/chatroom/token` | ✅ | **云信 IM 凭据**（`accId` + `token`）→ 能连上聊天室收实时帧 |
| `/listentogether/multi/chatroom/addr` | ✅ | 聊天室地址 |
| `/listentogether/multi/chatroom/history` | ✅ 但空 | 原始 IM 历史拿不到（实测 `data: {}`），历史要走 `msg/history` |
| `/listentogether/multi/match/status/get` | ❌ | 只返回**自己**的房间状态（不在房 → 空快照） |

所以「只读旁观」是可行的：用 `landing/info` 看房况、用 `room/user/list` / `wait/song/list` /
`msg/history` 拉静态数据、用 `chatroom/token` + 云信 SDK 连上聊天室收实时帧。
代价是：`status/get` 那份「权威快照」拿不到（它绑定自己的房间），播放状态只能从
`wait/song/list`、`room/user/info` 和 IM 的 30000 帧拼。

> 前提都是**有效登录态**（自己的账号），不是匿名可读；`chatroom/token` 还会校验出口 IP，
> 内网/代理出口可能返回 `yunxinCode: 414, clientip invalid`。

#### 3. 多人一起听 - 取消匹配

说明 : 退出匹配池。**仅取消"等待匹配"状态**，不会退出已加入的房间（已在房间需走 `/listentogether/multi/match/exit`）。

**接口地址 :** `/listentogether/multi/match/cancel`

#### 4. 多人一起听 - 匹配确认（加入房间）

说明 : 登录后调用此接口，可以接受或拒绝邀请，加入多人一起听房间。

- 受邀加入：直接用邀请方提供的 `roomId` + `inviterUid` 调用。
- 匹配成功：从轮询接口 `/listentogether/multi/match/poll` 的 `ready` 事件取 `roomId`，`inviterUid` 传事件里的 `creatorId`（官方客户端传 0）。

**接口地址 :** `/listentogether/multi/match/ack`

**成功返回 :** 与 `status/get` 结构相同。房型从 `data.multiLtRoomSnapshot.multiRoomInfoDTO.roomType` 判断（`MULTI_MATCH_SONG` = 匹配房），公/私密看 `roomBizType`；`data.nextAddSongDuration` 是当前剩余冷却。

#### 5. 多人一起听 - 获取匹配 / 房间状态

说明 : 调用此接口，可以获取当前多人一起听的匹配或房间状态。是整个流程中**最重要**的兜底接口。

**接口地址 :** `/listentogether/multi/match/status/get`

**响应结构（关键字段）：**

```js
{
  code: 200,
  data: {
    multiLtRoomSnapshot: {
      multiRoomInfoDTO: {
        roomId, chatRoomId, creatorId, firstUserId,
        roomType: "MULTI_MATCH_SONG",  // ★ 匹配房判断字段
        roomBizType: 2,               // 1=私密，2=公开（匹配房也可能为 2）
        roomClosed: false
      },
      roomTagList: ['标签1', '标签2'],
      multiLtRoomUserAgg: {
        onlineNums, onlineUserInfos: [{ uid, nickname, avatar }],
        text, nextText, nextSongRcmd
      },
      roomPlaySongInfo: {
        version,                       // 状态版本号，单调递增
        playingSongZanCnt,             // 当前歌曲累计赞数
        playedTime,                    // 已播放毫秒
        songDuration,                  // 当前歌曲总时长毫秒
        playSong: { songId, songBizId, songRcmdUid },
        nextSongs: [{ songId, songBizId, songRcmdUid }], // 仅前 4 首预览
        roomBizType                    // 与 multiRoomInfoDTO.roomBizType 一致
      }
    },
    nextAddSongDuration: 0,            // ★ 单位秒；服务端算好的剩余冷却，0=可加歌
    multiRoomPermission: { addSong, switchSong, topSong, specialOperate }
  }
}
```

**字段语义（易踩坑）：**

| 字段 | 语义与用法 |
|---|---|
| `data.multiLtRoomSnapshot.multiRoomInfoDTO.roomType` | 实测好友私房 / 好友公房 / 匹配房**都是** `MULTI_MATCH_SONG`，**不能**用它区分房间类型。 |
| `data.multiLtRoomSnapshot.multiRoomInfoDTO.roomBizType` | **公/私密字段**：`1` = 私密，`2` = 公开，`3` 实测出现在匹配房。`2` 时好友公房与匹配房取值相同，需靠上下文区分。 |
| `data.nextAddSongDuration` | 服务端算好的剩余加歌冷却秒数，`0` = 可加歌。 |
| `multiRoomPermission.specialOperate` | 是否为特殊房；`true` 时改走 `/multi/special/*` 系列。 |
| `roomPlaySongInfo.version` | 房间状态版本号，单调递增，房间发生变动（切歌 / 加歌 / 顶歌）时变化，可用来判断房间是否有更新。 |
| `playingSongZanCnt` | 当前歌曲累计赞数，由服务端维护。 |
| `playSong.songBizId` | 数字类型；转发给 `song/operate` 时保持数字，本地比对时转成 String 可避免精度问题。 |

#### 6. 多人一起听 - 心跳

说明 : 调用此接口，保持房间活跃状态。响应里同时带播放信息与加歌冷却，不需要为了进度再拉 `status/get`。

**接口地址 :** `/listentogether/multi/match/heartbeat`

**响应：**
- `data.nextAddSongDuration`（秒）：服务端算好的剩余冷却。
- `data.roomPlaySongInfo`：结构同 `status/get`。
- `data.roomInfoDTO`：含 `roomClosed` 字段，为 `true` 表示房间已关闭。
- `data.heartbeatRequestSentAt` / `data.heartbeatResponseReceivedAt`：本次心跳由 API 服务端发出上游请求、收到上游响应的毫秒时间戳，可用来估算 `playedTime` 的采样时刻。


#### 7. 多人一起听 - 退出房间

**接口地址 :** `/listentogether/multi/match/exit`

**说明 :** 只退出已加入的房间，不影响匹配池状态（匹配池用 `/listentogether/multi/match/cancel`）。

#### 8. 多人一起听 - 操作歌曲（添加 / 顶歌 / 点赞 / 切歌 / 红心 / 删除）

**接口地址 :**
- 普通房（公房 + 私房，`specialOperate === false`）：`/listentogether/multi/match/song/operate`
- 特殊房（`specialOperate === true`）：`/listentogether/multi/special/song/operate`

**必选参数 :**
`operate` : 操作类型
  - `1` : 添加（`songId` 传要加的歌，`bizId` 传空或 `0`）
  - `2` : 顶歌（`songId`/`bizId` 取待播队列目标行）
  - `3` : 一起听点赞（作用于**服务端当前播放曲**，只影响房间 `zanCnt`，不写个人喜欢列表）
  - `4` : **切歌**（切掉服务端当前播放的歌、改播队列下一首；`songId`/`bizId` 必须传**服务端当前曲** `status/get` 的 `roomPlaySongInfo.playSong` 的值，不是队列里某一行、也不是本地已提前切到的歌）
  - `5` : 红心广播（只发房间 IM 广播 `operate=5`，作用于服务端当前曲，不单独写个人喜欢列表；官方红心按钮是「先 `/song/like` 再发 `operate=5`」）
  - `7` : 删除（`songId`/`bizId` 取队列行；官方 UI 只对 `selfRcmd === true` 即自己推荐的歌显示删除）

**关于「添加」（`operate=1`）的冷却：**

1. `nextAddSongDuration` 为 `0` 表示当前可以加歌，`> 0` 表示还在冷却。
2. 加歌成功：服务端重置 `nextAddSongDuration`（例如公房从 `0` 变成 `60`）。
3. 加歌失败（`result: false` / 接口异常）：服务端不启动冷却，`nextAddSongDuration` 保持 `0`。
4. 冷却期间每次心跳 / status 拿到的剩余秒数会递减（如 60 → 55 → 50 → …），归零后可以再加。

**关于「红心」（喜欢）的双重语义：**
- `operate=5`：仅向房间发送 `interactType=5` 的 IM 广播（通知大家你红心了）。
- **真正加入个人喜欢歌单**：单独调用 `/song/like?id=<songId>&like=true`（上游 `/api/song/like`）。
  旧的 `/like/v1` 已经移除；仓库里保留的 `/like` 走的是 `/api/radio/like`，不是歌曲红心，别用混了。
- **查询已喜欢列表**：调用 `/likelist?uid=<uid>`（上游 `/api/song/like/get`）。
- **查询是否已喜欢**：调用 `/song/like/check?ids=<songId>`。

**成功与失败判定**：业务失败时仍可能返回 HTTP 200，需检查 **`data.result === false`**，失败原因在 **`data.failedMsg`**（不是顶层 `msg`）。切歌成功的实测返回文案示例为「有足够多的人不想听，切歌成功！」。操作成功后响应体通常附带 `roomSongInfo`（含新播放歌曲和最新 `version`）。

#### 9. 多人一起听 - 获取聊天历史

**接口地址 :**
- 普通房（公房 + 私房，`specialOperate === false`）：`/listentogether/multi/match/msg/history`
- 特殊房（`specialOperate === true`）：`/listentogether/multi/special/msg/history`

**请求参数（本仓库模块吃平铺参数，内部自己拼 `page`）：** `roomId`、`direction`（默认 0，更早一页）、`size`（默认 20）、`cursor`（上一页返回的 `page.cursor`）。**注意**：这个模块**不收** `page` JSON 字符串参数（传了会被忽略回默认 `size=20`），这与 `/wait/song/list` 吃 `page` JSON 字符串正好相反，别搞混。

**返回关键字段：**
- `data.records[]`、`data.page{ size, cursor, more }`（`more=true` 时用 `cursor` 拉更早一页）、`data.pinnedMessage`（置顶消息，单独展示在聊天顶部）。
- **消息主键在 `serverExt.msgId`**：记录的顶层 `msgId` / `messageId` 实测**恒为 `null`**，普通聊天的消息号在 `serverExt.msgId`（与 IM 实时帧 `custom.serverExt.msgId` 同源同值）。做「历史 + IM」合并去重时**优先用 `serverExt.msgId`**（不要用 IM 的随机 `idClient` 去比）；没有主键的系统提示（部分切歌/邀请提示 `serverExt` 为 `null`/`{}`）再退回「同 `sendUid` + 同正文 + 约 3 秒时间窗内」兜底判重。
- `onlyCanSeeUserIds` 是上游给的定向可见标记（非空时官方/客户端可按需过滤）；`interactType=2` 顶歌、`interactType=5` 红心。

> **文案怎么选**：`imChatRoomMsgBody` 分主态/客态两份文案——`text` 是公共客态文案，`mainStateText` 是发送人主态文案。原生客户端只比较 `mainStateUids[0]`：等于当前 uid 就展示 `mainStateText`，否则展示 `text`。两条文案都是拼好的中文叙述句，**不是占位符**；带 `%s` 占位符的是 `multiLtRoomUserAgg.text/nextText`（房间文案），与此无关。
>
> **表情消息**：正文可能只是降级文案「（升级App到最新版本即可查看该消息）」，真实图片在 `emoji`（或 `clientExt.emoji`）里——优先用 `emoji.emojiImgUrl` 展示，不要靠 `emojiName` 是否为空来判断。表情对象实测 8 个字段：`emojiName, emojiId, emojiGroupId, emojiImgUrl, width, height, format, picId`（`picId` 可能是 18 位数字，注意精度）。
>
> **不要因为 `msgRichText` 为空就丢弃互动消息**：实测 42 条历史里 `msgRichText` 全为 `null`，`msgType=1/2` 的消息靠 `interactType` + `text/mainStateText` 渲染。
>
> **`msgType` / `interactType` 枚举**：`msgType` 0=NORMAL（文本/大表情/语音）、1=INTERACT（互动）、2=RCMDSONG（推荐歌曲，也包含 `interactType=0` 的「来了，带来歌曲」入场）、3=GENERAL；`interactType` 0=入场/无、1=推荐加歌、2=顶歌、3=点赞、4=切歌、5=红心、8=「来啦！@ 邀请人」。

#### 10. 多人一起听 - 发送聊天消息

**接口地址 :** `/listentogether/multi/chat/send`

> 聊天消息是异步落库的：发送接口返回成功后立刻拉历史，该消息可能还没到，需要重试拉取。

**请求字段 :**

- `roomId` / `chatRoomId` : 房间 id / 聊天室 id
- `text` : 文本内容；表情消息传 `[emojiName]` 或降级文案
- `emoji` : 仅贴纸消息需要。可传对象，也可传 JSON 字符串（浏览器 GET 只能传字符串，本仓库会 `JSON.parse` 回对象）；**结构见下**，`picId` 用字符串避免大整数丢精度：
  `{ name, emojiId, picId, width, height, emojiGroupId, format, emojiImgUrl, emojiName }`
- `msgType` : 消息类型，默认 `0`（文本/贴纸都是 0；贴纸**不是** 1）
- `ignoreUserIds` : 可选，JSON 数组字符串或数组；官方多人房发消息会带 `[当前用户 uid]`，避免自己收到回推
- `ltType` : 可选，默认 `MULTI_MATCH_SONG`

**贴纸正文规则**（官方 `MessageSendServiceImpl`）：

- 普通贴纸：`text = "[emojiName]"`（取接口的 `emojiName`，不是 `name`）；
- 自定义表情（`emojiGroupId === "1"`）或 `emojiName` 为空：`text = "（升级App到最新版本即可查看该消息）"`（服务端落库的文案 `App`/`APP` 大小写有版本差异，展示时按 `emoji` 是否存在判断更稳）；
- 文字表情（小黄脸/多多西西）**不是**「正文 `[名]` + `clientExt.emoji`」：点选只把 `[名称]` 插进输入框，发送走普通文本，不带 `emoji`。

**组装后的 `clientExt` / `msgBody`（对象视图，实际是 JSON 字符串）**：

```json
// clientExt
{
  "bizType": "listenTogether",
  "ltType": "MULTI_MATCH_SONG",
  "roomId": "<roomId>",
  "emoji": {
    "name": "击掌",
    "emojiId": 3006,
    "picId": "109951166368227986",
    "width": 300,
    "height": 300,
    "emojiGroupId": "3001",
    "format": "gif",
    "emojiImgUrl": "http://p1.music.126.net/...gif",
    "emojiName": "击掌"
  },
  "ignoreUserIds": ["<currentUserId>"]
}
// msgBody
{ "msg": "[击掌]", "msgType": 0 }
```

> 多人房（`MULTI_MATCH_SONG`）的贴纸分组来自 `/social/emoji/groups?resourceType=3` + `/social/emoji/groups/detail/page`；双人房（`FRIEND` / `MATCH_SONG`）的场景表情走 `/listentogether/emoticon/report`，不走这里。特殊房（`specialOperate=true`）按官方口径可改走 `/middle/im/chatroom/special/send`（参数体相同）。
>
> `emojiImgUrl` 建议转 HTTPS，避免 HTTPS 页面混合内容。

#### 11. 多人一起听 - 获取全量待播队列

说明 : `heartbeat` / `status/get` 返回的 `nextSongs` 只是前 4 首预览。如果需要展示完整的待播列表，必须调用此接口。

**接口地址 :**
`/listentogether/multi/match/wait/song/list`

**请求参数 :**
- `roomId` : 房间 id
- `page` : JSON 字符串格式的分页参数。例如 `{"size": 100}`。翻页时传入 `cursor`，如 `{"size": 100, "cursor": "20"}`。

**返回结构（关键部分）：**

```json
{
  "code": 200,
  "data": {
    "songLists": [
      {
        "songInfo": {
          "resourceId": 3458284119, // 歌曲 id
          "bizId": 1335789985,      // 队列中该歌曲的唯一标识
          "title": "the bird",
          "artistName": ["irukanotane"],
          "coverUrl": "http://...",
          "upCnt": 0,               // 顶歌数
          "uped": false
        },
        "rcmdUid": 1340594025,      // 点歌人 uid (0 为系统)
        "nickname": "Rayxv-V",      // 点歌人昵称
        "liked": false,             // 当前用户是否红心过
        "playing": null
      }
    ],
    "page": { "more": false, "cursor": "20" }
  }
}
```

> 返回的 `songLists` 里**包含当前正在播放的歌曲**，要得到纯待播列表需自行过滤掉 `bizId` 等于 `playSong.songBizId` 的项。

#### 12. 多人一起听 - 获取聊天室 IM 凭据

说明 : 普通 IM 模式进聊天室时，官方客户端用这组账号/token 登录网易云信。返回的 `accId`、`token` 可直接用于 NIM Chatroom SDK。

**接口地址 :** `/listentogether/multi/chatroom/token`

**必选参数 :** `roomId` : **chatRoomId**，即 `multiRoomInfoDTO.chatRoomId`，纯数字；不是一起听房间 ID（带下划线的那个）。

**可选参数 :** `bizName` : 默认 `music_listenTogether`；`appType` : 默认 `6`。

**返回 :** `data.accId`、`data.token`、`data.addr`（**NIM link 服务器地址数组**，实测形如 `["link15-bgp.yunxinfw.com:443","link12.yunxinfw.com:443",...]`）。

> **⚠️ 不要把 `data.addr` 直接传给 `chatroomAddresses`**：`addr` 是 NIM **link 服务器**（`link*`），不是聊天室入口；SDK 对它做 `socket.io` 握手会被浏览器 CORS 拦截。聊天室入口是 **`chatwl*`**，从 NIM LBS 动态解析：
>
> ```text
> GET https://lbs.netease.im/lbs/webconf.jsp/
> → 取响应顶层 common.link 中匹配 chatwl* 的项（weblink* / link* 排除）
> ```
>
> 该接口实测返回 200 并回显 `Origin`（`Access-Control-Allow-Origin`），浏览器可直接跨域请求。备用地址：`https://lbs-sdk.netease.im/lbs/webconf.jsp`、`https://lbs-sg.yunxinfw.com/lbs/webconf.jsp`；全部失败再回退 `chatwl01.yunxinfw.com:443` / `chatwl02.yunxinfw.com:443`。
> 本仓库 demo（`public/listen_together_multi/js/im.mjs`）已内置 `resolveChatroomAddresses`（显式 `chatwl*` → LBS → 兜底）。完整说明见 [一起听 IM 协议](im-protocol.md?id=listen-together)。

> IM 消息外壳、30000/30005/30008 字段、聊天/互动消息和关注一起听类型的完整解析，见 [一起听 IM 协议](im-protocol.md?id=listen-together)。

> **⚠️ 凭据安全**：`token` 是账号级 IM 凭据，只应交给可信客户端，不要写入公开日志或返回给第三方。

> **⚠️ 出口 IP**：该接口会校验来源 IP。API 服务若在 Docker/内网或部分代理后，可能返回 `yunxinCode: 414, clientip invalid`；请让 api-enhanced 使用公网出口，或在本机直连环境调用。

进聊天室后，`LTMultiUserChangeMsg` 会出现在 `serverExt.type = 30005`：

```json
{
  "serverExt": {
    "type": 30005,
    "bizType": 3,
    "content": {
      "onlineNums": 4,
      "onlineUserInfos": [{ "uid": 12625392267, "nickname": "...", "avatar": "..." }],
      "version": 164,
      "serverSeq": 1795099211984,
      "currentSongBizId": 1346657213,
      "nextSongBizId": 1346817735
    }
  }
}
```

该消息约每 30 秒周期性推送一次，成员进出时也会额外触发。

#### 12.1 多人一起听 - 房间成员推荐详情

说明 : 读取某个成员在房间里的推荐统计和歌曲列表。官方 `rn-tt-user` 页面就是调用这个接口渲染「共推荐了 N 首歌 · 已获得 N 个赞 / 已播歌曲 / 待播歌曲」。

**接口地址 :** `/listentogether/multi/match/room/user/info`

**请求方式 :** `GET`

**必选参数 :**
- `roomId` : 一起听房间 ID
- `userId` : 要查看的成员 uid

**可选参数 :**
- `page` : JSON 字符串，例如 `{"size":30,"cursor":""}`；也可以直接传 `size`、`cursor`
- 不传时默认 `{"size":30,"cursor":""}`

> **分页大小实测**：`size` 可以明显放大，不需要按官方默认的 30 一页一页拿。
>
> | `size` | 结果 |
> | --- | --- |
> | 30 | 一页 30 条，7859 条要 262 页 |
> | 1000 | 一页 1000 条，7859 条共 8 页，脚本校验无重复 `bizId` |
> | 2000 / 5000 | 同样可用，响应更大、首屏更慢 |
> | 7937 / 7999 | 一次请求直接返回 7859 条，`more=false` |
> | 8000 | 返回空 `songLists`，不要用 |
>
> 实测成员 `rcmdSongCount=7937`，实际可返回 7859 条（78 条差异来自服务端过滤/删除等）。`size` 可以明显放大，`size=1000` 就够用；要一次拿全可用 `size=7937` 或 `7999`，但要接受约 3.5 MB 响应。

**返回关键字段 :**

```js
{
  data: {
    multiLtRoomUserDTO: {
      userId: 12625392267,
      nickname: '...',
      avatarUrl: '...',
      rcmdSongCount: 2,   // 共推荐了多少首
      likeCount: 5,       // 已获得多少个赞
      follow: false,
      leave: false
    },
    songInfoVo: {
      songLists: [{
        status: 2,        // 0=待播，1/2=已播
        playing: false,
        songInfo: {
          resourceId, bizId, title, artistName, coverUrl,
          upCnt, zanCnt, uped
        }
      }],
      page: { size: 30, cursor: '30', more: false }
    }
  }
}
```

> `rcmdSongCount` / `likeCount` 是服务端统计好的值。

#### 12.2 多人一起听 - 房间成员列表

说明 : 成员推荐页的成员目录。返回房间内每个成员的推荐统计、关注状态和是否离开。

**接口地址 :** `/listentogether/multi/match/room/user/list`

**必选参数 :** `roomId` : 一起听房间 ID

**返回关键字段 :**

```js
{
  data: {
    totalUserNum: 7,
    multiLtRoomUserDTOList: [{
      userId, nickname, avatarUrl,
      rcmdSongCount, likeCount,
      follow, leave
    }]
  }
}
```

#### 12.3 多人一起听 - 选歌面板推荐歌曲

说明 : 官方选歌面板会把服务端推荐的歌曲标记并置顶。推荐算法在服务端，接口直接下发推荐结果。

**接口地址 :** `/listentogether/multi/playlist/song/rcmd`

**请求方式 :** `GET`

**必选参数 :**
- `playlistId` : 选歌面板当前歌单 ID
- `roomId` : 一起听房间 ID

**返回 :** `data` **直接是数组（裸数组，不是 `data.songs`）**；每项包含 `songData` / `rcmdTag` / `alg` / `score`：

```js
[
  {
    songData: {
      id, name, alias: [...],
      artists: [{ name, id, ... }],          // 注意是 artists，不是 v3 的 ar
      album: { name, id, picUrl, ... },      // 注意是 album，不是 v3 的 al
      ...
    },
    rcmdTag: '大家可能喜欢',                  // 实测值，服务端下发的推荐标签
    alg: 'alg-music-rec-SMU-tag_song',
    score: 0
  }
]
```

> - 官方 RN 会把推荐按 `songId` 置顶并打「荐」标。置顶后**后续歌单页**（如 `/playlist/track/all` 用 `limit/offset` 拉的曲目）仍可能包含已被置顶推荐的歌曲（实测 10 首置顶中有 2 首出现在第 2 页），客户端续拉时必须按已置顶 `songId` 过滤去重。
> - 推荐接口一次返回、**本身不分页**；`roomId` 需为真实存在的房间 id（传编造的 roomId 会返回 `code=200` 但 `data=[]`）。

#### 12.3.1 选歌面板的歌源接口（搜索 / 歌单 / 喜欢 / 权限）

推荐接口 `/playlist/song/rcmd` 只给推荐的那一小撮歌；完整的选歌面板通常配合这些通用接口（本仓库都已内置）：

| 接口 | 参数 | 说明 |
|---|---|---|
| `/cloudsearch` | `keywords`、`type=1`、`limit`、`offset` | **搜歌推荐用它**：返回 `result.songs[]` 为 v3 形状（`ar`/`al`），带 `al.picUrl` |
| `/user/playlist` | `uid`、`limit`、`offset` | 用户歌单（返回**顶层 `playlist`** 数组 + `more`）。「我喜欢的音乐」按 **`specialType === 5`** 识别（它可能不在第一页，需翻页找，别直接拿 `playlist[0]`）；「创建的歌单」排除 `specialType === 5` |
| `/playlist/track/all` | `id`、`limit`、`offset` | 歌单曲目分页，返回**顶层 `songs`**（v3 `ar`/`al` 形状） |
| `/listentogether/multi/song/privilege/check` | `ids`（JSON 数组字符串，如 `["123"]`） | 加歌前查权限：`data.songPirviledgeMap[id].canRcmd !== true` 表示不可推荐（缺失/false 都应置灰禁用） |

> **别用旧 `/search` 做面板搜歌**：旧 `/search` 返回的 `songs[]` 是老扁平形状（`album`/`artists`），且实测 `album` 里只有 `picId`、**没有 `picUrl`**，直接取 `picUrl` 封面会全空白。`/cloudsearch` 直接给 `al.picUrl`。

#### 12.4 多人一起听 - 房间辅助接口

以下接口均来自官方 `rn-lt-chat-list` / `rn-colisteners` / `rn-ai-listen-together-user` / `rn-tt-search`，用于聊天表情、隐私、房间标签、正在听用户和 AI 角色。

| 接口 | 主要参数 | 说明 |
| --- | --- | --- |
| `/listentogether/emoticon/get` | `scenes`：JSON 数组字符串，默认 `["FRIEND","MATCH_SONG"]` | 双人房场景表情；返回 `data.result[]`（`{scene, emoticons:[{type,icon,video,enable}]}`）。多人房贴纸不在这里，见 12.7 |
| `/listentogether/emoticon/report` | `roomId`、`emoticonType` | **发送**双人房场景表情（`emoticonType` 取 `emoticon/get` 的 `type`，如 `kiss`/`hi`/`give_pls`），不是举报 |
| `/listentogether/listening/privacy/get` | 无 | 获取一起听隐私开关；实测返回 `visibleStatus`、`inviteEnabled`、`entranceStatus`、`streakSwitch` |
| `/listentogether/listening/privacy/update` | `privacyKey`、`value` | 更新隐私开关 |
| `/listentogether/multi/match/chatPinnedMessage/operate` | 置顶消息操作字段 | 房间置顶消息 |
| `/listentogether/multi/room/tag` | 房间标签字段 | 房间标签 |
| `/listentogether/song/listening/users` | `songId`，可选翻页 | 正在听这首歌的用户；返回 `users`、`nextPage`、`hasMore` 等 |
| `/listentogether/virtual/characters/list` | 无 | AI 一起听虚拟角色列表 |
| `/listentogether/ask/for/vip` | `roomId`、`type` | 双人房 `give_pls` 表情的 VIP 分支 |
| `/listentogether/multi/song/privilege/check` | `ids`：JSON 数组字符串 | 检查歌曲能否被推荐；内部请求路径是官方拼写 `/api/lisetn/together/...` |

调用例子：

```text
/listentogether/emoticon/get?scenes=%5B%22FRIEND%22%2C%22MATCH_SONG%22%5D
/listentogether/listening/privacy/get
/listentogether/song/listening/users?songId=1901371647
/listentogether/multi/song/privilege/check?ids=%5B%221901371647%22%5D
```

#### 12.5 关注一起听 - 房间与成员

这些接口属于「关注一起听」，不是多人匹配房，但官方同一套 RN 组件会调用。

| 接口 | 主要参数 | 说明 |
| --- | --- | --- |
| `/follow/listen/status/get` | 无 | 关注一起听状态、房间信息、置顶用户等 |
| `/follow/listen/room/latest/info` | `roomId` | 房间最新信息 |
| `/follow/listen/room/user/top/list` | `roomId` | 成员/贡献榜 |
| `/follow/listen/room/user/info` | `roomId`、`userId` | 成员详情 |
| `/follow/listen/room/kick` | `roomId`、`userId` | 移出成员 |
| `/follow/listen/room/pinnedMessage/get` | `roomId` | 置顶消息 |
| `/follow/listen/room/song/zan` | 房间/歌曲字段 | 点赞房间歌曲 |
| `/follow/listen/room/rcmd/list` | `page`、`playingSongId`、`songSource`、`sessionId` | 房间推荐流；`page` 是 JSON 字符串 |

调用例子：

```text
/follow/listen/status/get
/follow/listen/room/latest/info?roomId=<roomId>
/follow/listen/room/user/info?roomId=<roomId>&userId=<uid>
```

#### 12.6 特殊房 IM 发送

| 接口 | 主要参数 | 说明 |
| --- | --- | --- |
| `/middle/im/chatroom/special/send` | 与 `middle/im/chatroom/send` 相同 | 特殊房/活动房发送聊天消息 |

```text
/middle/im/chatroom/special/send
```

#### 12.7 社交表情（聊天面板 / 增删改 / 上传）

多人房（`MULTI_MATCH_SONG`）聊天面板的贴纸来自这组接口；`/listentogether/emoticon/get` 是双人房（`FRIEND` / `MATCH_SONG`）的场景表情，不要混用。

| 接口 | 主要参数 | 说明 |
| --- | --- | --- |
| `/social/emoji/groups` | `resourceType`（3=一起听房间，2=私信） | 贴纸分组；返回 `data.emojiGroups[]` |
| `/social/emoji/groups/detail/page` | `emojiGroupId`、`cursor`、`size`（≤50） | 分组内贴纸（游标分页）；返回 `data.emojis[]` / `emojiCount` / `page` |
| `/social/emoji/collect` | `emojiId`、`emojiGroupId`（都传字符串） | 收藏到自己的自定义表情组 |
| `/social/emoji/cancel` | `emojiIds`（JSON 数组字符串） | 取消收藏 / 删除自定义表情 |
| `/social/emoji/upload` | `imgFile`（multipart 文件）或 `imgs`（JSON 数组字符串） | 上传自定义表情；见下方「上传」 |
| `/social/emoji/bff/home/all` | 无 | 全部评论大表情；返回 `data.emojis[]`（实测 149 项） |
| `/social/emoji/bff/home/groups` | `scene`（`comment` / 空串 / `NOTE_COMMENT`） | 评论大表情分组；返回 `data.emojiGroups[]` |
| `/social/emoji/bff/home/detail` | `groupId`、`type`、`scene` | 分组详情；返回 `data.emojis[]` |
| `/comment/expression/list` | `updateTime` | 评论表情分组；返回 `data.expressions[]`（每组带 `picIds`） |

实测分组（`resourceType=3`）：`1 自定义表情`（`edit:true`）、`4001 多多西西大表情`、`3001 一起听`。`groups/detail/page` 的 `cursor` 取上一页 `page.cursor`，`page.more === true` 才继续。

**分组详情返回**（`/social/emoji/groups/detail/page`）：

```json
{
  "code": 200,
  "data": {
    "emojis": [
      {
        "emojiId": 8989719,
        "emojiGroupId": 1,
        "emojiName": "",
        "emojiImgUrl": "http://p1.music.126.net/.../109951169239830280.gif",
        "picId": "109951169239830280",
        "picIdStr": "109951169239830280",
        "format": "gif",
        "width": 112,
        "height": 112
      }
    ],
    "emojiCount": { "availableNum": 210, "totalLimitNum": 500 },
    "page": { "size": 50, "cursor": "1783488096163", "more": true }
  }
}
```

- `emojiImgUrl` 在 `groups/detail/page` 非空；`bff/home/all` 与 `bff/home/detail` 的 `emojiImgUrl` 实测为 `null`，要用 `picIdStr` / `picId` 自行换算。
- `bff/home/groups` 的 `scene` 实测：`comment` 与空串都返回 9 组，`NOTE_COMMENT` 返回 12 组（多 3 个艺人表情组）。
- `comment/expression/list` 的 `enable` 实测全为 `false`，不要拿它过滤。

**picId → 图片 URL**（官方原生 `ImageUrlUtils.b(long)` 的等价算法）：

```js
// magic XOR → MD5 → base64（'/' 换 '_'，'+' 换 '-'）→ <hash>/<id>.<ext>
const magic = '3go8&$8*3*3h0k(2)2'
// xored[i] = id[i] ^ magic[i % magic.length]
// url = https://p1.music.126.net/<base64(md5(xored))>/<picIdStr>.<format>
```

- **大整数精度**：`picId` 是 18 位，超过 `Number.MAX_SAFE_INTEGER`，直接 `JSON.parse` 会舍入成相邻的 id（那可能是另一张真实存在的图，不报错，更隐蔽）。本仓库对相关接口默认 `preserveBigInt: true`，15 位以上整数会以字符串返回；自己写客户端时请用 `picIdStr` / `emojiImgUrl`，不要用数字 `picId` 拼 URL。`bff/home/all` 只有 `picId`（本仓库已按字符串透传）。
- `format` 实测有 `jpg` / `png` / `gif` / `jpeg`：先 `toLowerCase()`，兜底 `jpg`；CDN 上扩展名不影响内容。
- 官方表情图链路**不拼** `?param=`；要缩略图用 `?param=100y100`（`?param=100y-1` 实测不缩放）。
- 官方客户端走原生桥 `getImageUrlByDocId`（不自己算）；浏览器 / Node 客户端没有原生桥，才需要按上面的式子换算。

**上传自定义表情**（`/social/emoji/upload`）：

- 上游 `/api/social/emoji/upload` **只收 `imgs`**（JSON 数组字符串，每项 `{ picId, width, height, format }`），图片二进制不经过它：官方客户端先把图片传到网易云图片服务（NOS）拿 `picId`，再调这个接口入库。
- 因此本仓库同时支持两种调用：
  1. `POST /social/emoji/upload?cookie=...`，`multipart/form-data`，文件字段名 `imgFile`（png/jpeg/gif），可选 `width` / `height`；服务端先走 NOS 图片上传（`/api/nos/token/alloc` + `nosup-hz1.127.net`）拿到 `picId`，再自动调上游。返回上游结果 `data.emojiMap[]`（含新 `emojiId` / `picId`）。
  2. `GET /social/emoji/upload?imgs=[...]`：已有 `picId` 时直接透传（与上游一致）。
- 上传成功后新表情进入 `emojiGroupId=1`（自定义表情）；用 `groups/detail/page?emojiGroupId=1` 能看到它，`cancel` 可删除（元素是 `emojiId`，不是 `picId`）。

**收藏 / 取消收藏**：

```text
/social/emoji/collect?emojiId=<emojiId>&emojiGroupId=<emojiGroupId>
/social/emoji/cancel?emojiIds=%5B%22<emojiId>%22%5D
```

**Demo**：

- `/listen_together_multi/`：聊天里渲染 `record.emoji` 贴纸与 `[表情名]` 行内小图；表情面板可点选文字表情（插入 `[名称]`）或贴纸（直接发送 `chat/send`）。
- `/social_demo/`：贴纸分组浏览、分页、收藏/删除、上传、评论大表情浏览（只读）。


#### 13. 多人一起听 - 获取聊天室地址

说明 : 返回 NIM 服务器地址列表；**实测返回的也是 `link*`（部分端口 `9092`），不是 `chatwl*` 聊天室入口**，不能当 `chatroomAddresses` 直接用（聊天室入口请走上面的 NIM LBS 解析）。

**接口地址 :** `/listentogether/multi/chatroom/addr`

**必选参数 :** `roomId` : chatRoomId

**可选参数 :** `bizTag` : 默认 `music_listenTogether`；`appType` : 默认 `6`。

#### 14. 多人一起听 - 查询聊天室原始消息

说明 : 直接查询云信聊天室消息，和 `/listentogether/multi/match/msg/history` 的文本业务历史不同。

**接口地址 :** `/listentogether/multi/chatroom/history`

**必选参数 :** `roomId` : chatRoomId

**可选参数 :**
- `timeStamp` : 毫秒时间戳，默认当前时间
- `limit` : 1~100，默认 30
- `reverse` : `false` 时正序，默认倒序
- `queryMsgTypeList` : JSON 数组字符串，默认 `["text"]`
- `uniqueBizId` : 一起听房间 ID，可留空


#### 15. 多人一起听 - 分享落地页 / 邀请预览

说明 : 打开多人一起听分享链接时，先取房间状态、邀请人、其他成员和当前歌曲，用于"是否加入"预览页。

**接口地址 :** `/listentogether/multi/landing/info`

**必选参数 :** `roomId` : 一起听房间 ID

**可选参数 :** `inviterUid` : 分享链接里的邀请人 uid

**返回关键字段 :**

```js
{
  data: {
    roomStatus: "AVAILABLE", // 房间是否还能加入
    inviter: { uid, nickname, avatar },
    others: [{ uid, nickname, avatar }], // 房间里已有的人
    artistRoomInfo: null,
    songData: { id, name, artists, album, duration }, // 当前歌曲
    expire: 255982 // 秒
  }
}
```

#### 16. 多人一起听 - 已播放歌曲列表

说明 : 获取房间已经播放过的歌曲历史，和 `wait/song/list`（待播队列）不同。

**接口地址 :** `/listentogether/multi/match/played/song/list`

**必选参数 :** `roomId` : 一起听房间 ID

**可选参数 :**
- `sort` : `1` = 按赞数降序（默认），`2` = 按 `playEnd` 时间倒序（实测可用）
- `size` : 默认 `20`
- `cursor` : 上一页返回的 `page.cursor`
- 也可以直接传 `page` : JSON 字符串，如 `{"size":20,"cursor":"0_1795145783000"}`

**返回关键字段 :**

```js
{
  data: {
    roomTagList: ['电子', '流行'],
    songLists: [{
      songInfo: { resourceId, bizId, title, artistName, coverUrl, upCnt, zanCnt, uped },
      rcmdUid, userSubjectId, nickname, rcmdType,
      status, uped, liked, playing, playEnd, addTime, selfRcmd
    }],
    version: 367,
    page: { size: 20, cursor: '0_1795145783000', more: false }
  }
}
```

#### 16.1 已播列表的排序

该接口 `sort=1`（默认）按 `zanCnt` 排序，`sort=2` 按 `playEnd` 时间倒序。按时间顺序看最近唱过的歌用 `sort=2`；翻页用返回的 `page.cursor`，`page.more` 为 `true` 时还有下一页。


#### 17. 多人一起听 - 已播放歌曲详情

说明 : 用 `songBizId` 查单首歌在房间里的播放状态、点赞/顶歌状态和推荐人。

**接口地址 :** `/listentogether/multi/played/song/info`

**必选参数 :** `roomId`、`songBizId`

**返回关键字段 :**

```js
{
  data: {
    songInfo: { resourceId, bizId, title, artistName, coverUrl, upCnt, zanCnt, uped },
    rcmdUid, userSubjectId, nickname, rcmdType,
    status, uped, liked, playing, playEnd, addTime, selfRcmd
  }
}
```

#### 18. 多人一起听 - 邀请面板（互关 / 推荐 / 群聊）

说明 : **不是歌曲推荐**，而是"邀请谁一起听"的候选列表。返回互关/推荐用户、群聊、AI 机器人、直播间推荐等，带 `inRoom` / `online` 等状态标记。

**接口地址 :** `/listentogether/mutual/follows/get/v2`

**必选参数 :** `roomId` : 一起听房间 ID

**可选参数 :** `songId` : 当前歌曲 id，部分推荐会参考它

**实测注意（2027-01-02）**：

1. **固定返回 50 条，`limit` / `offset` 参数无效**（传 `limit=5` 与 `limit=100&offset=100` 返回的 50 人顺序完全一致）。
2. **`mutualFollowLists` 不是纯互关列表**：里面混有推荐用户/最近互动用户，实测其中 `userInfo.mutual === true` 的比例可以很低（某次 50 条中为 0 条），别直接拿它当「我的互关好友」展示；`userInfo` 下还有 `online`、`inRoom`、`recommendReasons` 等状态字段。
3. 想要**全量真实互关**：分别分页拉 `/user/follows?uid=<uid>&limit=50&offset=…`（返回**顶层 `follow`** 数组，不是 `data.follow`）与 `/user/followeds?uid=<uid>&limit=50&offset=…`（返回**顶层 `followeds`** 数组），按 `userId` 求交集；原候选接口已有的项可合并保留 `online/inRoom` 标签。

**返回关键字段 :**

```js
{
  data: {
    mutualFollowLists: [{
      userInfo: { userId, nickname, avatarUrl, ... },
      relationType, snsType, snsNickname, // 互关/社交关系
      online, inRoom, listenStatus, lastListen, lastTime,
      recommendReasons: ['...'], description, tags,
      customNickname, type, name, orpheus, // AI 机器人字段
      streak: { currentDays, historyMaxDays, status }
    }], // 固定 50 个候选（见下方实测说明）
    multiGroupLists: [{
      groupId, groupMemberNum,
      groupMembers: [{ uid, nickname, avatar }],
      artistRoomInfo: null
    }],
    aiRobots: [],
    liveRoomRcmdLists: null,
    followListenDTO: null,      // 关注一起听入口
    fansListenEntryVo: null,    // 粉丝一起听入口
    incentiveInfo: null,        // 邀请奖励
    displayABGroups: { ... },
    cancelLockIdentity: false,
    matchButtonText: '隐身开始'
  }
}
```

> `inRoom=true` 的用户已经在房间里，邀请前应排除。`relationType`/`snsType` 可用于显示"互关/微信/QQ"等关系标签。

#### 19. 多人一起听 - 邀请 / 开始消息

**邀请 :** `/listentogether/multi/invite`

参数 : `roomId`、`groupIds`（数组或 JSON 字符串，可留空）、`inviteUids`（数组、JSON 数组字符串或逗号分隔；模块也兼容参数名 `invitedUids`）。

返回 : `data.result` 为布尔值，失败时看 `data.failedMsg || data.failedMessage`。

**投递行为（实测）**：
- 邀请通过**私信卡片**发给对方（「我们一起听歌吧！…加入多人一起听」），不是房间聊天消息。
- **非互关用户也能收到**（关注了未回关的陌生人即可），且**可重复投递**，不受陌生人私信「24 小时仅 1 条文本消息」的限制（那条限制只针对文本）。
- **但 `data.result: true` 只代表接口受理、不代表对方一定收到**：传空 `inviteUids` 或不存在的 uid，接口同样返回 `{code:200, data:{result:true}}`。是否送达要以私信侧为准；UI 对非互关手动添加的邀请建议弹二次确认防误骚扰。

**开始消息 :** `/listentogether/multi/start/msg`

参数 : `roomId`。返回 `data` 为布尔值，表示是否成功发出"开始一起听"消息。

#### 20. 多人一起听 - 房间听歌记录（分享页 / 年度报告）

说明 : 读取一个多人一起听房间的听歌报告，包括房间总人数、总听歌时长、热门推荐歌曲和一起听过的人。官方分享页 `mp.music.163.com/.../result.html?roomId=...&userSubjectId=...`(heartbeat响应里面找) 就是调用这个接口渲染报告。

**接口地址 :** `/listentogether/multi/record`

**请求方式 :** `POST`

**必选参数 :**

- `roomId` : 一起听房间 ID（分享链接里的 `roomId`）
- `userSubjectId` : 首次调用必须。可从 heartbeat 响应的 `roomInfoDTO.roomEndOrpheus` URL 查询参数里取，或取 `roomPlaySongInfo.playSong.songRelationId`（通常同值）；用于报告页展示当前查看者的数据。

**返回关键字段 :**

```js
{
  data: {
    totalRcmdSongCount: 2,      // 推荐歌曲数
    totalLikeCount: 0,          // 总点赞数
    totalCollectCount: 0,       // 总收藏数
    totalUserCount: 7,          // 一起听人数
    totalSongCount: 0,          // 总歌曲数
    sendZanCount: 0,
    totalRedCount: 0,
    listenTime: 60000,          // 总听歌时长，毫秒
    user: { userId, nickname, avatarUrl, ... }, // 当前查看者
    popSongSource: 'ROOM',      // ROOM=房间推荐，OWNER=房主推荐
    popSongDTOList: [{
      songId, songName, artistNames, picUrl,
      likeCnt, listenUserCnt, playCount, zan, redCnt
    }],
    listenUserList: [{ userId, nickname, avatarUrl, ... }]
  }
}
```

> 这是只读报告接口，不参与实时队列/播放控制。`popSongDTOList` 是报告页的“最受欢迎歌曲 TOP”，不是 `/listentogether/multi/match/wait/song/list` 的待播队列。

### batch 批量请求接口

说明 : 登录后调用此接口 ,传入接口和对应原始参数(原始参数非文档里写的参数,需参考源码),可批量请求接口

**接口地址 :** `/batch`

**调用例子 :** 使用 GET 方式:`/batch?/api/v2/banner/get={"clientType":"pc"}` 使用 POST 方式传入参数:`{ "/api/v2/banner/get": {"clientType":"pc"} }`

### 云贝推歌

说明 : 登录后调用此接口 , 传入歌曲 id, 可以进行云贝推歌

**必选参数 :** `id` : 歌曲 id

**可选参数 :** `reason` : 推歌理由

`yunbeiNum`: 云贝数量,默认 10

**接口地址 :** `/yunbei/rcmd/song`

**调用例子 :** `/yunbei/rcmd/song?id=65528` `/yunbei/rcmd/song?id=65528&reason=人间好声音推荐给你听`

### 云贝推歌历史记录

说明 : 登录后调用此接口 , 可以获得云贝推歌历史记录

**可选参数 :** `size` : 返回数量 , 默认为 20

`cursor` : 返回数据的 cursor, 默认为 '' , 传入上一次返回结果的 cursor,将会返回下一页的数据

**接口地址 :** `/yunbei/rcmd/song/history`

**调用例子 :** `/yunbei/rcmd/song/history?size=10`

### 已购单曲

说明 :登录后调用此接口可获取已购买的单曲

**可选参数 :** `limit`: 取出评论数量 , 默认为 20

`offset`: 偏移数量 , 用于分页 , 如 :( 评论页数 -1)\*10, 其中 10 为 limit 的值

**接口地址 :** `/song/purchased`

**调用例子 :** `/song/purchased?limit=10`

### 我收藏的播客(按时间分页)

说明 : 登录后调用此接口 , 可获取当前用户收藏的播客(Mlog)动态列表

**可选参数 :** `time`: 分页游标 , 默认为 -1 表示从最新一条开始 , 下一页传上次响应中的 `data.time`

`limit`: 取出条数 , 默认为 30

`type`: 动态类型 , 默认为 3

**接口地址 :** `/mlog/mycollect`

**调用例子 :** `/mlog/mycollect` `/mlog/mycollect?limit=10`

### 获取 mlog 播放地址

说明 : 调用此接口 , 传入 mlog id, 可获取 mlog 播放地址

**必选参数 :** `id` : mlog id

**可选参数 :** `res`: 分辨率 , 默认为 1080

**接口地址 :** `/mlog/url`

**调用例子 :** `/mlog/url?id=a1qOVPTWKS1ZrK8`

### 将 mlog id 转为视频 id

说明 : 调用此接口 , 传入 mlog id, 可获取 video id，然后通过`video/url` 获取播放地址

**必选参数 :** `id` : mlog id

**接口地址 :** `/mlog/to/video`

**调用例子 :** `/mlog/to/video?id=a1qOVPTWKS1ZrK8`

### vip 成长值

说明 : 登录后调用此接口 , 可获取当前会员成长值

**接口地址 :** `/vip/growthpoint`

**调用例子 :** `/vip/growthpoint`

### vip 成长值获取记录

说明 :登录后调用此接口可获取会员成长值领取记录

**可选参数 :** `limit`: 取出评论数量 , 默认为 20

`offset`: 偏移数量 , 用于分页 , 如 :( 评论页数 -1)\*10, 其中 10 为 limit 的值

**接口地址 :** `/vip/growthpoint/details`

**调用例子 :** `/vip/growthpoint/details?limit=10`

### vip 任务

说明 : 登录后调用此接口 , 可获取会员任务

**接口地址 :** `/vip/tasks`

**调用例子 :** `/vip/tasks`

### 领取 vip 成长值

说明 : 登录后调用此接口 , 可获取已完成的会员任务的成长值奖励

**必选参数 :** `ids` : 通过`/vip/tasks`获取到的`unGetIds`

**接口地址 :** `/vip/growthpoint/get`

**调用例子 :** `/vip/growthpoint/get?ids=7043206830_7` `/vip/growthpoint/get?ids=8613118351_1,8607552957_1`

### 一键领取所有 vip 成长值

说明 : 登录后调用此接口 , 一键领取所有已完成的会员任务成长值奖励

**接口地址 :** `/vip/growthpoint/getall`

**调用例子 :** `/vip/growthpoint/getall`

### 歌手粉丝

说明 : 调用此接口 , 传入歌手 id, 可获取歌手粉丝
**必选参数 :** `id` : 歌手 id

**接口地址 :** `/artist/fans`

**调用例子 :** `/artist/fans?id=2116&limit=10&offset=0`

### 歌手粉丝数量

说明 : 调用此接口 , 传入歌手 id, 可获取歌手粉丝数量

**必选参数 :** `id` : 歌手 id

**可选参数 :** `limit`: 取出粉丝数量 , 默认为 20

`offset`: 偏移数量 , 用于分页 , 如 :( 评论页数 -1)\*10, 其中 10 为 limit 的值

**接口地址 :** `/artist/follow/count`

**调用例子 :** `/artist/follow/count?id=2116`

### 数字专辑详情

说明 : 调用此接口 , 传入专辑 id, 可获取数字专辑信息

**必选参数 :** `id` : 专辑 id

**接口地址 :** `/digitalAlbum/detail`

**调用例子 :** `/digitalAlbum/detail?id=120605500`

### 数字专辑销量

说明 : 调用此接口 , 传入专辑 id, 可获取数字专辑销量

**必选参数 :** `ids` : 专辑 id, 支持多个,用`,`隔开

**接口地址 :** `/digitalAlbum/sales`

**调用例子 :** `/digitalAlbum/sales?ids=120605500` `/digitalAlbum/sales?ids=120605500,125080528`

### 音乐人数据概况

说明 : 音乐人登录后调用此接口 , 可获取统计数据概况

**接口地址 :** `/musician/data/overview`

**调用例子 :** `/musician/data/overview`

### 音乐人播放趋势

说明 : 音乐人登录后调用此接口 , 可获取歌曲播放趋势

**必选参数 :** `startTime` : 开始时间

`endTime` : 结束时间

**接口地址 :** `/musician/play/trend`

**调用例子 :** `/musician/play/trend?startTime=2021-05-24&endTime=2021-05-30`

### 音乐人任务

说明 : 音乐人登录后调用此接口 , 可获取音乐人任务。返回的数据中`status`字段为任务状态，0 表示任务未开始，10 表示任务正在进行中，20 表示任务完成，但未领取云豆，100 表示任务完成，并且已经领取了相应的云豆(貌似只能获取到做过的任务了)

**接口地址 :** `/musician/tasks`

**调用例子 :** `/musician/tasks`

### 音乐人任务(新)

说明 : 音乐人登录后调用此接口 , 可获取音乐人任务。返回的数据中`status`字段为任务状态，0 表示任务未开始，10 表示任务正在进行中，20 表示任务完成，但未领取云豆，100 表示任务完成，并且已经领取了相应的云豆

**接口地址 :** `/musician/tasks/new`

**调用例子 :** `/musician/tasks/new`

### 音乐人黑胶会员任务

说明 : 音乐人登录后调用此接口 , 可获取音乐人黑胶会员任务。返回的数据中`missionStatus`字段为任务状态，100 表示任务完成。

**接口地址 :** `/musician/vip/tasks`

**调用例子 :** `/musician/vip/tasks`

### 账号云豆数

说明 : 音乐人登录后调用此接口 , 可获取账号云豆数

**接口地址 :** `/musician/cloudbean`

**调用例子 :** `/musician/cloudbean`

### 领取云豆

说明 : 音乐人登录后调用此接口 , 可领取已完成的音乐人任务的云豆奖励

**必选参数 :** `id` : 任务 id，通过`/musician/tasks`获取到的`userMissionId`即为任务 id

`period` : 通过`/musician/tasks`获取

**接口地址 :** `/musician/cloudbean/obtain`

**调用例子 :** `/musician/cloudbean/obtain?id=7036416928&period=1`

### 获取 VIP 信息

说明: 登录后调用此接口，可获取当前 VIP 信息。

**可选参数 :** `uid` : 用户 id

**接口地址 :** `/vip/info`

**调用例子 :** `/vip/info`, `/vip/info?uid=32953014`

### 获取 VIP 信息(app 端)

说明: 登录后调用此接口，可获取当前 VIP 信息。

**可选参数 :** `uid` : 用户 id

**接口地址 :** `/vip/info/v2`

**调用例子 :** `/vip/info/v2`, `/vip/info/v2?uid=32953014`

### 音乐人签到

说明: 音乐人登录后调用此接口，可以完成“登录音乐人中心”任务，然后通过`/musician/cloudbean/obtain`接口可以领取相应的云豆。

**接口地址 :** `/musician/sign`

**调用例子 :** `/musician/sign`

### 歌曲相关视频

说明： 可以调用此接口获取歌曲相关视频 (区别于 MV)， 有些歌曲没有 MV 但是有用户上传的与此歌曲相关的 Mlog。 此功能仅在 网易云音乐 APP 上存在。

请注意：此接口偶尔会在相关视频后返回不相关视频，请合理使用。

**必选参数 :** `songid` : 歌曲 ID

**可选参数 :** `mvid` : 如果定义，此 mvid 对应的 MV 将会作为第一个返回。
`limit` : 取出的 Mlog 数量, 不包含第一个 mvid

**接口地址 :** `/mlog/music/rcmd`

### 公开隐私歌单

说明: 可以调用此接口将当前用户的隐私歌单公开。

**必选参数 :** `id` : 歌单 ID

**接口地址 :** `/playlist/privacy`

### 获取客户端歌曲下载 url

说明 : 使用 `/song/url` 接口获取的是歌曲试听 url, 但存在部分歌曲在非 VIP 账号上可以下载无损音质而不能试听无损音质, 使用此接口可使非 VIP 账号获取这些歌曲的无损音频

**必选参数 :** `id` : 音乐 id (仅支持单首歌曲)

**可选参数 :** `br` : 码率, 默认设置了 999000 即最大码率, 如果要 320k 则可设置为 320000, 其他类推

**接口地址 :** `/song/download/url`

### 获取歌手视频

说明 : 调用此接口 , 传入歌手 id, 可获得歌手视频

**必选参数 :** `id` : 歌手 id

**可选参数 :** `size` : 返回数量 , 默认为 10

`cursor` : 返回数据的 cursor, 默认为 0 , 传入上一次返回结果的 cursor,将会返回下一页的数据

`order` : 排序方法, 0 表示按时间排序, 1 表示按热度排序, 默认为 0

**接口地址 :** `/artist/video`

**调用例子 :** `/artist/video?id=2116`

### 最近播放-歌曲

说明 : 调用此接口 , 可获得最近播放-歌曲

**可选参数 :** `limit` : 返回数量 , 默认为 100

**接口地址 :** `/record/recent/song`

**调用例子 :** `/record/recent/song?limit=1`

### 最近播放-视频

说明 : 调用此接口 , 可获得最近播放-视频

**可选参数 :** `limit` : 返回数量 , 默认为 100

**接口地址 :** `/record/recent/video`

**调用例子 :** `/record/recent/video?limit=1`

### 最近播放-声音

说明 : 调用此接口 , 可获得最近播放-声音

**可选参数 :** `limit` : 返回数量 , 默认为 100

**接口地址 :** `/record/recent/voice`

**调用例子 :** `/record/recent/voice?limit=1`

### 最近播放-歌单

说明 : 调用此接口 , 可获得最近播放-歌单

**可选参数 :** `limit` : 返回数量 , 默认为 100

**接口地址 :** `/record/recent/playlist`

**调用例子 :** `/record/recent/playlist?limit=1`

### 最近播放-专辑

说明 : 调用此接口 , 可获得最近播放-专辑

**可选参数 :** `limit` : 返回数量 , 默认为 100

**接口地址 :** `/record/recent/album`

**调用例子 :** `/record/recent/album?limit=1`

### 最近播放-播客

说明 : 调用此接口 , 可获得最近播放-播客

**可选参数 :** `limit` : 返回数量 , 默认为 100

**接口地址 :** `/record/recent/dj`

**调用例子 :** `/record/recent/dj?limit=1`

### 签到进度

说明 : 调用此接口 , 可获得签到进度

**可选参数 :** `moduleId` : 模块 id，默认为 '1207signin-1207signin'

**接口地址 :** `/signin/progress`

**调用例子 :** `/signin/progress?moduleId=1207signin-1207signin`

### 内部版本接口

说明 : 调用此接口 , 可获得内部版本号(从 package.json 读取)

**接口地址 :** `/inner/version`

**调用例子 :** `/inner/version`

### 黑胶时光机

说明 : 调用此接口 , 可获得黑胶时光机数据

**可选参数 :** `startTime` : 开始时间
`endTime` : 结束时间
`limit` : 返回数量 , 默认为 60

**接口地址 :** `/vip/timemachine`

**调用例子 :** `/vip/timemachine` `/vip/timemachine?startTime=1638288000000&endTime=1640966399999&limit=10`（2021 年 12 月） `/vip/timemachine?startTime=1609430400&endTime=1640966399999&limit=60`(2021 年)

### 音乐百科 - 简要信息

说明: 调用此接口可以获取歌曲的音乐百科简要信息

由于此接口返回内容过于复杂, 请按需取用

**接口地址:** `/song/wiki/summary`

**必选参数:** `id`: 歌曲 ID

**调用例子:** `/song/wiki/summary?id=1958384591`

### 音乐百科

说明: 调用此接口可以获取歌曲的音乐百科信息

**接口地址:** `/song/wiki/info`

**必选参数:** `id`: 歌曲 ID

**调用例子:** `/song/wiki/info?id=1958384591`

### 乐谱列表

说明: 调用此接口可以获取歌曲的乐谱列表

**接口地址:** `/sheet/list`

**必选参数:** `id`: 歌曲 ID

**调用例子:** `/sheet/list?id=1815684465`

### 乐谱内容

说明: 登录后调用此接口获取乐谱的内容

**接口地址:** `/sheet/preview`

**必选参数:** `id`: **乐谱** ID

**调用例子:** `/sheet/preview?id=143190`

### 曲风列表

说明: 调用此接口获取曲风列表及其对应的 `tagId`

**接口地址:** `/style/list`

**调用例子:** `/style/list`

### 曲风偏好

说明: 登录后调用此接口获取我的曲风偏好

**接口地址:** `/style/preference`

**调用例子:** `/style/preference`

### 曲风详情

说明: 调用此接口可以获取该曲风的描述信息

**接口地址:** `/style/detail`

**必选参数:** `tagId`: 曲风 ID

**调用例子:** `/style/detail?tagId=1000`

### 曲风-歌曲

说明: 调用此接口可以获取该曲风对应的歌曲

**接口地址:** `/style/song`

**必选参数:** `tagId`: 曲风 ID

**可选参数 :** `size` : 返回数量 , 默认为 20

`cursor` : 返回数据的 cursor, 默认为 0 , 传入上一次返回结果的 cursor,将会返回下一页的数据

`sort`: 排序方式，0: 按热度排序，1: 按时间排序

**调用例子:** `/style/song?tagId=1000` `/style/song?tagId=1010&sort=1`

### 曲风-专辑

说明: 调用此接口可以获取该曲风对应的专辑

**接口地址:** `/style/album`

**必选参数:** `tagId`: 曲风 ID

**可选参数 :** `size` : 返回数量 , 默认为 20

`cursor` : 返回数据的 cursor, 默认为 0 , 传入上一次返回结果的 cursor,将会返回下一页的数据

`sort`: 排序方式，0: 按热度排序，1: 按时间排序

**调用例子:** `/style/album?tagId=1000` `/style/album?tagId=1010&sort=1`

### 曲风-歌单

说明: 调用此接口可以获取该曲风对应的歌单

**接口地址:** `/style/playlist`

**必选参数:** `tagId`: 曲风 ID

**可选参数 :** `size` : 返回数量 , 默认为 20

`cursor` : 返回数据的 cursor, 默认为 0 , 传入上一次返回结果的 cursor,将会返回下一页的数据

**调用例子:** `/style/playlist?tagId=1000`

### 曲风-歌手

说明: 调用此接口可以获取该曲风对应的歌手

**接口地址:** `/style/artist`

**必选参数:** `tagId`: 曲风 ID

**可选参数 :** `size` : 返回数量 , 默认为 20

`cursor` : 返回数据的 cursor, 默认为 0 , 传入上一次返回结果的 cursor,将会返回下一页的数据

**调用例子:** `/style/artist?tagId=1000`

### 云村星评馆 - 简要评论

说明: 调用此接口可以获取首页推荐的星评馆评论信息

**接口地址:** `/starpick/comments/summary`

### 私人 DJ

说明: 调用此接口可以获取私人 DJ 的推荐内容 (包括 DJ 声音和推荐歌曲)

**接口地址:** `/aidj/content/rcmd`

**可选参数：** `longitude` `latitude` : 当前的经纬度

### 回忆坐标

说明: 可以获取当前歌曲的回忆坐标信息 (见手机 APP 百科页的回忆坐标功能)

**接口地址:** `/music/first/listen/info`

**必选参数：** `id` : 歌曲 ID

### 播客列表

说明: 可以获取播客列表

**接口地址:** `/voicelist/search`

**必选参数：**

`keyword`: 搜索关键词

**可选参数：**

`limit`: 取出歌单数量, 默认为 10

`offset`: 偏移数量 , 用于分页 , 默认为 30

### 播客声音列表

说明: 可以获取播客里的声音

**接口地址:** `/voicelist/list`

**必选参数：**
`voiceListId`: 播客 id

返回结果的`displayStatus`参数对应:

```
AUDITING 审核中
ONLY_SELF_SEE 仅自己可见
ONLINE 已发布
```

**可选参数：**
`limit`: 取出歌单数量 , 默认为 200

`offset`: 偏移数量 , 用于分页 , 如 :( 评论页数 -1)\*200, 其中 200 为 limit 的值

### 播客声音搜索

说明: 可以搜索播客里的声音

**接口地址:** `/voicelist/list/search`

**可选参数**

- 状态（非必填）：
  - `displayStatus: null`（默认）：返回所有状态的声音
  - `displayStatus: "ONLINE"`：已发布的声音
  - `displayStatus: "AUDITING"`：审核中的声音
  - `displayStatus: "ONLY_SELF_SEE"`：尽自己可见的声音
  - `displayStatus: "SCHEDULE_PUBLISH"`：定时发布的声音
  - `displayStatus: "TRANSCODE_FAILED"`：上传失败的声音
  - `displayStatus: "PUBLISHING"`：发布中的声音
  - `displayStatus: "FAILED"`：发布失败的声音

- `limit: 20`：每次返回的声音数量（最多 200 个）

- 搜索关键词：
  - `name: null`：返回所有的声音
  - `name: [关键词]`：返回包含指定关键词的声音文件

- `offset: 0`：偏移量，用于分页，默认为 0，表示从第一个声音开始获取

- 博客：
  - `radioId: null`：返回所有电台的声音
  - `radioId: [播客id]`：返回特定播客的声音

- 是否公开：
  - `type: null`：返回所有类型的声音
  - `type: "PUBLIC"`：返回公开的声音
  - `type: "PRIVATE"`：返回隐私的声音

- 是否付费：
  - `voiceFeeType: null`（默认）：返回所有类型的声音
  - `voiceFeeType: -1`：返回所有类型的声音
  - `voiceFeeType: 0`：返回免费的声音
  - `voiceFeeType: 1`：返回收费的声音


### 播客声音详情

说明: 获取播客里的声音详情

**接口地址:** `/voice/detail`

**必选参数：**
`id`: 播客声音 id(voiceId)

返回结果的`displayStatus`参数对应:

```
同上
```

### 播客声音排序

说明: 调整声音在列表中的顺序, 每个声音都有固定的序号, 例如将 4 的声音移动到 1 后, 原来的 1、2、3 增加为 2、3、4, 其他不变

**接口地址:** `/voicelist/trans`

**必选参数：**
`limit`: 取出歌单数量 , 默认为 200

`offset`: 偏移数量 , 用于分页 , 如 :( 评论页数 -1)\*200, 其中 200 为 limit 的值

`position`: 位置, 最小为 1, 最大为歌曲数量, 超过最大则为移动到最底, 小于 1 报错

`programId`: 播客声音 id, 即 voiceId

`radioId`: 电台 id, 即 voiceListId

### 播客列表详情

说明: 可以获取播客封面、分类、名称、简介等

**接口地址:** `/voicelist/detail`

**必选参数：**

`id`: 播客 id，即 voiceListId

### 播客删除

说明: 可以删除播客

**接口地址:** `/voice/delete`

**必选参数：**

`ids`: 播客 id，即 voiceListId,多个以逗号隔开

### 播客上传声音

说明: 登录后调用此接口,使用`'Content-Type': 'multipart/form-data'`上传声音文件 formData(name 为`songFile`),可通过 formData(name 为`imgFile`)同时上传声音封面。例子在 `/public/voice_upload.html` 访问地址: <a href="/voice_upload.html" target="_blank">/voice_upload.html</a>

**接口地址:** `/voice/upload`

**必选参数：**

`songFile`: 声音文件

`voiceListId`: 播客 id

`categoryId`: 分类 id

`secondCategoryId`: 次级分类 id

`description`: 声音介绍

**可选参数：**

`imgFile`: 声音封面图片文件,上传后会自动生成图片 id。与`coverImgId`同时传入时,优先使用`imgFile`

`coverImgId`: 已上传的声音封面图片 id,未传入`imgFile`时使用该值

`songName`: 声音名称

`privacy`: 设为隐私声音,播客如果是隐私播客,则必须设为 1

`publishTime`: 默认立即发布,定时发布的话需传入时间戳

`autoPublish`: 是否发布动态,是则传入 1

`autoPublishText`: 动态文案

`orderNo`: 排序,默认为 1

`composedSongs`: 包含歌曲(歌曲 id),多个用逗号隔开

### 电台排行榜获取

说明: 调用此接口可以获取电台排行榜

**接口地址:** `/djRadio/top`

**可选参数：**
`djRadioId` : 电台 id

`sortIndex`: 排序 1:播放数 2:点赞数 3：评论数 4：分享数 5：收藏数 默认 1

`dataGapDays`: 天数 7:一周 30:一个月 90:三个月 默认 7

`dataType`: 未知,默认 3

### 获取声音歌词

说明: 调用此接口可以获取声音歌词

**接口地址:** `/voice/lyric`

**必选参数：**
`id`: 声音 id

### 验证接口-二维码生成

说明: 进行某些操作,如关注用户,可能会触发验证,可调用这个接口生成二维码,使用 app 扫码后可解除验证

**接口地址:** `/verify/getQr`

**必选参数：**

`vid`: 触发验证后,接口返回的 verifyId

`type`:触发验证后,接口返回的 verifyType

`token`:触发验证后,接口返回的 verifyToken

`evid`:触发验证后,接口返回的 params 的 event_id

`sign`:触发验证后,接口返回的 params 的 sign

### 验证接口-二维码检测

说明: 使用此接口,传入`/verify/getQr`接口返回的`qr`字符串,可检测二维码扫描状态

**接口地址:** `/verify/qrcodestatus`

**必选参数：**

`qr`: `/verify/getQr`接口返回的`qr`字符串

返回结果说明:

qrCodeStatus:0,detailReason:0 二维码生成成功

qrCodeStatus:0,detailReason:303 账号不一致

qrCodeStatus:10,detailReason:0 二维码已扫描,并且手机号相同

qrCodeStatus:20,detailReason:0 验证成功 qrCodeStatus:21,detailReason:0 二维码已失效

### 听歌识曲

说明: 使用此接口,上传音频文件或者麦克风采集声音可识别对应歌曲信息,具体调用例子参考 `/audio_match_demo/index.html` (项目文件: `public/audio_match_demo/index.html`)

**接口地址:** `/audio/match`

**必选参数：**

`duration`: 音频时长,单位秒

`audioFP`: 音频指纹,参考项目调用例子获取

### 根据 nickname 获取 userid

说明: 使用此接口,传入用户昵称,可获取对应的用户 id,支持批量获取,多个昵称用`分号(;)`隔开

**必选参数：**

`nicknames`: 用户昵称,多个用分号(;)隔开

**接口地址:** `/get/userids`

**调用例子:** `/get/userids?nicknames=binaryify` `/get/userids?nicknames=binaryify;binaryify2`

### 专辑简要百科信息

说明: 登录后调用此接口,使用此接口,传入专辑 id,可获取对应的专辑简要百科信息

**必选参数：**

`id`: 专辑 id

**接口地址:** `/ugc/album/get`

**调用例子:** `/ugc/album/get?id=168223858`

### 歌曲简要百科信息

说明: 登录后调用此接口,使用此接口,传入歌曲 id,可获取对应的歌曲简要百科信息

**必选参数：**

`id`: 歌曲 id

**接口地址:** `/ugc/song/get`

**调用例子:** `/ugc/song/get?id=2058263032`

### 歌手简要百科信息

说明: 登录后调用此接口,使用此接口,传入歌手 id,可获取对应的歌手简要百科信息

**必选参数：**

`id`: 歌手 id

**接口地址:** `/ugc/artist/get`

**调用例子:** `/ugc/artist/get?id=15396`

### mv 简要百科信息

说明: 登录后调用此接口,使用此接口,传入 mv id,可获取对应的 mv 简要百科信息

**必选参数：**

`id`: mv id

**接口地址:** `/ugc/mv/get`

**调用例子:** `/ugc/mv/get?id=14572641`

### 搜索歌手

说明: 登录后调用此接口,使用此接口,传入歌手名关键字或者歌手 id,可获取搜索到的歌手信息

**必选参数：**

`keyword`: 关键字或歌手 id

**可选参数：**

`limit`: 取出条目数量 , 默认为 40

**接口地址:** `/ugc/artist/search`

**调用例子:** `/ugc/artist/search?keyword=sasakure`

### 用户贡献内容

说明: 登录后调用此接口,使用此接口,可获取当前登录用户贡献内容

**必选参数：**

`type`: 内容种类
分为以下几种类型:
曲库纠错 歌手:1 专辑:2 歌曲:3 MV:4 歌词:5 翻译:6
曲库补充 专辑:101 MV:103

**可选参数：**
`limit`: 取出条目数量 , 默认为 10

`offset`: 偏移数量

`auditStatus`: 审核状态
待审核:0 未采纳:-5 审核中:1 部分审核通过:4 审核通过:5

`order`: 排序,默认为降序 降序:desc 顺序:asc

**接口地址:** `/ugc/detail`

**调用例子:** `/ugc/detail`

### 用户贡献条目、积分、云贝数量

说明: 登录后调用此接口,使用此接口,可获取当前登录用户贡献条目、积分、云贝数量

**接口地址:** `/ugc/user/devote`

**调用例子:** `/ugc/user/devote`

### 年度听歌报告

说明：登录后可获取当前用户的年度听歌报告，目前支持 2017-2026 年。不同年份的报告字段可能不同。

**必选参数：**

`year`: 报告年份

**接口地址:** `/summary/annual`

**调用例子:** `/summary/annual?year=2026`

### 本地歌曲文件匹配网易云歌曲信息

说明: 调用此接口可以为本地歌曲文件搜索匹配歌曲 ID、专辑封面等信息

**必选参数：**

`title`: 文件的标题信息，是文件属性里的标题属性，并非文件名

`album`: 文件的专辑信息

`artist`: 文件的艺术家信息

`duration`: 文件的时长，单位为秒

`md5`: 文件的 md5

**接口地址:** `/search/match`

**调用例子:** `/search/match?title=富士山下&album=&artist=陈奕迅&duration=259.21&md5=bd708d006912a09d827f02e754cf8e56`

### 歌曲音质详情

说明: 调用此接口获取歌曲各个音质的文件信息，与 `获取歌曲详情` 接口相比，多出`高清臻音`、`杜比全景声`、`臻音全景声`、`超清母带`、`沉浸环绕声`等音质的信息

**必选参数：**

`id`: 歌曲 id

**接口地址:** `/song/music/detail`

**调用例子:** `/song/music/detail?id=2082700997`

返回字段说明 :

```
"br": 比特率Bit Rate,
"size": 文件大小,
"vd": Volume Delta,
"sr": 采样率Sample Rate
```

### 歌曲红心数量

说明: 调用此接口获取歌曲的红心用户数量

**必选参数：**

`id`: 歌曲 id

**接口地址:** `/song/red/count`

**调用例子:** `/song/red/count?id=186016`

### 私人 FM 模式选择

说明: 调用此接口返回私人 FM 内容, 并可以选择模式

**必选参数：**

`mode`: 模式 (`DEFAULT`: 默认模式,`FAMILIAR`: 熟悉模式,`EXPLORE`: 探索模式,`SCENE_RCMD`: 场景模式, 需要传入`submode`参数,`PUZZLE_MODE_RCMD`: 拼图模式)

**可选参数：**

`submode`: 当 mode 为 SCENE_RCMD 时传入 ( `EXERCISE`: 运动, `FOCUS`: 专注, `NIGHT_EMO`: 伤感, `SLEEP_HELP`: 助眠, `RELAX`: 放松, `CHEERFUL`: 欢快, `LYRICAL`: 抒情, `CURE`: 治愈, `SWEET`: 情歌, `RHYTHM_BLUES`: R&B, `RAINY`: 雨天, `GAMES`: 游戏, `RAP`: 说唱, `K_POP`: K-Pop, `ORIGINAL_MUSICIAL`: 宝藏原创, `ELECTRONIC`: 电音, `COMMUTE`: 出行, `TAKE_SHOWER`: 洗澡, `COFFEE_SHOP`: 咖啡馆, `ROCK`: 摇滚, `INSPIRATIONAL`: 励志, `CHINESE`: 华语, `ENGLISH`: 欧美, `YUEYU`: 粤语, `MANYAO`: 慢摇DJ, `JINGDIAN`: 经典, `LIGHT`: 轻音乐, `GUOFENG`: 国风, `FOLK`: 民谣, `ACG`: 二次元, `GUDIAN`: 古典, `JAZZ`: 爵士, `JAPANESE`: 日语, `GLOBAL`: 全球, `FRANCH`: 法语, `BLUE`: 蓝调, `DANCE`: 舞蹈, `LATIN`: 拉丁, `PUNK`: 放克, `COUNTRY`: 乡村乐, `MUSICAL`: 音乐剧, `YINGSHI`: 影视)

**接口地址:** `/radio/fm/personal/mode`

### 获取专辑歌曲的音质

说明 : 调用后可获取专辑歌曲的音质

**必选参数 :** `id` : 专辑 id

**接口地址 :** `/album/privilege`

**调用例子 :** `/album/privilege?id=168223858`

### 歌手详情动态

说明 : 调用后可获取歌手详情动态部分,如是否关注,视频数

**必选参数 :** `id` : 歌手 id

**接口地址 :** `/artist/detail/dynamic`

**调用例子 :** `/artist/detail/dynamic?id=15396`

### 最近听歌列表

说明 : 调用后可获取最近听歌列表

**接口地址 :** `/recent/listen/list`

### 云盘导入歌曲

说明: 登录后调用此接口,使用此接口,可云盘导入歌曲而无需上传文件

以下情况可导入成功

1.文件已经有用户上传至云盘

2.文件是网易云音乐自己的音源

**必选参数：**

`song`: 歌名/文件名

`fileType`: 文件后缀

`fileSize`: 文件大小

`bitrate`: 文件比特率

`md5`: 文件 MD5

**可选参数：**

`id`: 歌曲 ID,情况 2 时必须正确填写

`artist`: 歌手 默认为未知

`album`: 专辑 默认为未知

**接口地址:** `/cloud/import`

**调用例子:** `/cloud/import?song=最伟大的作品&artist=周杰伦&album=最伟大的作品&fileType=flac&fileSize=50412168&bitrate=1652&md5=d02b8ab79d91c01167ba31e349fe5275`

为保证成功,请使用 `获取音乐url` 接口获取各文件属性

其中比特率`bitrate`要进行以下转换

```
bitrate = Math.floor(br / 1000)
```

导入后的文件名后缀均为 `.mp3` 。但用 `获取音乐url` 获取到的文件格式仍然是正确的。

### 获取客户端歌曲下载链接 - 新版

说明 : 使用 `/song/url/v1` 接口获取的是歌曲试听 url, 非 VIP 账号最高只能获取 `极高` 音质，但免费类型的歌曲(`fee == 0`)使用本接口可最高获取`Hi-Res`音质的 url。

**必选参数 :** `id` : 音乐 id
`level`: 播放音质等级, 分为 `standard` => `标准`,`higher` => `较高`, `exhigh`=>`极高`,
`lossless`=>`无损`, `hires`=>`Hi-Res`, `jyeffect` => `高清臻音`, `dolby` => `杜比全景声`, `vivid` => `臻音全景声`, `jymaster` => `超清母带`, `sky` => `沉浸环绕声`

**接口地址 :** `/song/download/url/v1`

**调用例子 :** `/song/download/url/v1?id=2155423468&level=hires`

### 当前账号关注的用户/歌手

说明 : 调用此接口, 可获得当前账号关注的用户/歌手

**可选参数 :** `size` : 返回数量 , 默认为 30

`cursor` : 返回数据的 cursor, 默认为 0 , 传入上一次返回结果的 cursor,将会返回下一页的数据

`scene` : 场景, 0 表示所有关注, 1 表示关注的歌手, 2 表示关注的用户, 默认为 0

**接口地址 :** `/user/follow/mixed`

**调用例子 :** `/user/follow/mixed?scene=1`

### 会员下载歌曲记录

说明 : 调用此接口, 可获得当前账号会员下载歌曲记录

**可选参数 :**

`limit` : 返回数量 , 默认为 20

`offset` : 偏移数量，用于分页 ,如 :( 页数 -1)\*30, 其中 30 为 limit 的值 , 默认为 0

**接口地址 :** `/song/downlist`

**调用例子 :** `/song/downlist`

### 会员本月下载歌曲记录

说明 : 调用此接口, 可获得当前账号会员本月下载歌曲记录

**可选参数 :**

`limit` : 返回数量 , 默认为 20

`offset` : 偏移数量，用于分页 ,如 :( 页数 -1)\*30, 其中 30 为 limit 的值 , 默认为 0

**接口地址 :** `/song/monthdownlist`

**调用例子 :** `/song/monthdownlist`

### 已购买单曲

说明 : 调用此接口, 可获得当前账号已购买单曲

**可选参数 :**

`limit` : 返回数量 , 默认为 20

`offset` : 偏移数量，用于分页 ,如 :( 页数 -1)\*30, 其中 30 为 limit 的值 , 默认为 0

**接口地址 :** `/song/singledownlist`

**调用例子 :** `/song/singledownlist`

### 歌曲是否喜爱

说明 : 登录后调用此接口, 传入歌曲 id, 可判断歌曲是否被喜爱;

若传入一个包含多个歌曲 ID 的数组, 则接口将返回一个由这些 ID 中被标记为喜爱的歌曲组成的数组

**必选参数 :**

`ids`: 歌曲 id 列表

**接口地址 :** `/song/like/check`

**调用例子 :** `/song/like/check?ids=[2058263032,1497529942]`

### 用户是否互相关注

说明 : 登录后调用此接口, 传入用户 id, 可判断用户是否互相关注

**必选参数 :**

`uid`: 用户 id

**接口地址 :** `/user/mutualfollow/get`

**调用例子 :** `/user/mutualfollow/get?uid=32953014`

### 歌曲动态封面

说明 : 登录后调用此接口, 传入歌曲 id, 获取歌曲动态封面

**必选参数 :**

`id`: 歌曲 id

**接口地址 :** `/song/dynamic/cover`

**调用例子 :** `/song/dynamic/cover?id=2101179024`

### 用户徽章

说明 : 调用此接口, 传入用户 id, 获取用户徽章

**必选参数 :**

`uid`: 用户 id

**接口地址 :** `/user/medal`

**调用例子 :** `/user/medal?uid=32953014`

### 用户状态

说明 : 登录后调用此接口, 传入用户 id, 获取用户状态

**必选参数 :**

`uid`: 用户 id

**接口地址 :** `/user/social/status`

**调用例子 :** `/user/social/status?uid=32953014`

### 用户状态 - 支持设置的状态

说明 : 登录后调用此接口, 获取支持设置的状态

**接口地址 :** `/user/social/status/support`

### 用户状态 - 相同状态的用户

说明 : 登录后调用此接口, 获取相同状态的用户

**接口地址 :** `/user/social/status/rcmd`

### 用户状态 - 编辑

说明 : 登录后调用此接口, 编辑当前用户状态， 所需参数可在接口`/user/social/status/support`获取

**接口地址 :** `/user/social/status/edit`

### 听歌足迹 - 年度听歌足迹

说明 : 登录后调用此接口, 获取年度听歌足迹

**接口地址 :** `/listen/data/year/report`

### 听歌足迹 - 今日收听

说明 : 登录后调用此接口, 获取今日收听

**接口地址 :** `/listen/data/today/song`

### 听歌足迹 - 歌曲播放排行

说明 : 登录后调用此接口, 获取歌曲播放排行, 返回每首歌的播放次数 (playCount); 默认返回前 20 名 (Top20), 不足则返回全部

**必选参数 :**

`type`: 维度类型 周 week 月 month

**可选参数 :**

`endTime` : 周: 每周周六 0 点的时间戳 月: 每月最后一天 0 点的时间戳
不填就是本周/月的

**接口地址 :** `/listen/data/song/play/rank`

**调用例子 :** `/listen/data/song/play/rank?type=month`

### 听歌足迹 - 总收听时长

说明 : 登录后调用此接口, 获取总收听时长; 相关接口可能需要 vip 权限

**接口地址 :** `/listen/data/total`

### 听歌足迹 - 本周/本月收听时长

说明 : 登录后调用此接口, 获取本周/本月收听时长

**必选参数 :**

`type`: 维度类型 周 week 月 month; 今年没结束，不支持今年的数据

**接口地址 :** `/listen/data/realtime/report`

**调用例子 :** `/listen/data/realtime/report?type=month`

### 听歌足迹 - 周/月/年收听报告

说明 : 登录后调用此接口, 获取周/月/年收听报告

**必选参数 :**

`type`: 维度类型 周 week 月 month 年 year

**可选参数 :**

`endTime` : 周: 每周周六 0 点的时间戳 月: 每月最后一天 0 点的时间戳 年: 每年最后一天 0 点的时间戳
不填就是本周/月的, 今年没结束，则没有今年的数据

**接口地址 :** `/listen/data/report`

**调用例子 :** `/listen/data/report?type=month`

### 歌单导入 - 元数据/文字/链接导入

说明 : 登录后调用此接口, 支持通过元数据/文字/链接三种方式生成歌单; 三种方式不可同时调用

**接口地址 :** `/playlist/import/name/task/create`

**可选参数 :**

`importStarPlaylist` : 是否导入`我喜欢的音乐`, 此项为 true 则不生成新的歌单
`playlistName` : 生成的歌单名, 仅文字导入和链接导入支持, 默认为`'导入音乐 '.concat(new Date().toLocaleString())`

**元数据导入 :**

`local`: json 类型的字符串, 如：

```javascript
let local = encodeURIComponent(
  JSON.stringify([
    {
      name: 'アイニーブルー', // 歌曲名称
      artist: 'ZLMS', // 艺术家名称
      album: 'アイニーブルー', // 专辑名称
    },
    {
      name: 'ファンタズマ',
      artist: 'sasakure.UK',
      album: '未来イヴ',
    },
  ]),
)
```

**调用例子 :** `/playlist/import/name/task/create?local=${local}`

**文字导入 :**

`text`: 导入的文字, 如：

```javascript
let text = encodeURIComponent(`アイニーブルー ZLMS
ファンタズマ sasakure.UK`)
```

**调用例子 :** `/playlist/import/name/task/create?text=${text}`

**链接导入 :**

`link`: 存有歌单链接的数组类型的字符串, 如：

```javascript
let link = encodeURIComponent(
  JSON.stringify([
    'https://i.y.qq.com/n2/m/share/details/taoge.html?id=7716341988&hosteuin=',
    'https://i.y.qq.com/n2/m/share/details/taoge.html?id=8010042041&hosteuin=',
  ]),
)
```

歌单链接来源:

1. 将歌单分享到微信/微博/QQ 后复制链接
2. 直接复制歌单/个人主页链接
3. 直接复制文章链接

**调用例子 :** `/playlist/import/name/task/create?link=${link}`

### 歌单导入 - 任务状态

说明: 调用此接口, 传入导入歌单任务 id, 获取任务状态

**必选参数：**

`id`: 任务 id

**接口地址:** `/playlist/import/task/status`

**调用例子:** `/playlist/import/task/status?id=123834369`

### 副歌时间

说明: 调用此接口, 传入歌曲 id, 获取副歌时间

**必选参数：**

`id`: 歌曲 id

**接口地址:** `/song/chorus`

**调用例子:** `/song/chorus?id=2058263032`

### 相关歌单推荐

说明: 调用此接口, 传入歌单 id, 获取相关歌单推荐

**必选参数：**

`id`: 歌单 id

**接口地址:** `/playlist/detail/rcmd/get`

**调用例子:** `/playlist/detail/rcmd/get?id=8039587836`

### 歌词摘录 - 歌词摘录信息

说明: 登录后调用此接口, 传入歌曲 id, 获取歌词摘录信息

**必选参数：**

`id`: 歌曲 id

**接口地址:** `/song/lyrics/mark`

**调用例子:** `/song/lyrics/mark?id=2058263032`

### 歌词摘录 - 我的歌词本

说明: 登录后调用此接口, 获取我的歌词本

**可选参数 :**

`limit` : 返回数量 , 默认为 20

`offset` : 偏移数量，用于分页 ,如 :( 页数 -1)\*30, 其中 30 为 limit 的值 , 默认为 0

**接口地址:** `/song/lyrics/mark/user/page`

**调用例子:** `/song/lyrics/mark/user/page`

### 歌词摘录 - 添加/修改摘录歌词

说明: 登录后调用此接口, 传入歌曲 id, 可以添加/修改摘录歌词

**必选参数：**

`id`: 歌曲 id

`data`: 存储歌词摘录信息的对象数组的字符串，如:

```javascript
let data = encodeURIComponent(
  JSON.stringify([
    {
      translateType: 1,
      startTimeStamp: 800,
      translateLyricsText: '让我逃走吧、声音已经枯萎',
      originalLyricsText: '逃がし てくれって声を枯らした',
    },
  ]),
)
```

若需要修改摘录信息, 则需要填入参数`markId`, 修改对应的摘录信息

**接口地址:** `/song/lyrics/mark/add`

### 歌词摘录 - 删除摘录歌词

说明: 登录后调用此接口, 传入摘录歌词 id, 删除摘录歌词

**必选参数：**

`id`: 摘录歌词 id

**接口地址:** `/song/lyrics/mark/del`

**调用例子:** `/song/lyrics/mark?id=2083850`

### 广播电台 - 分类/地区信息

说明: 调用此接口, 获取广播电台 - 分类/地区信息

**接口地址:** `/broadcast/category/region/get`

**调用例子:** `/broadcast/category/region/get`

### 广播电台 - 我的收藏

说明: 调用此接口, 获取广播电台 - 我的收藏

**可选参数 :**

`limit` : 返回数量 , 默认为 99999

**接口地址:** `/broadcast/channel/collect/list`

**调用例子:** `/broadcast/channel/collect/list`

### 广播电台 - 电台信息

说明: 调用此接口, 传入电台 id, 获取广播电台 - 电台信息

**必选参数：**

`id`: 电台 id

**接口地址:** `/broadcast/channel/currentinfo`

**调用例子:** `/broadcast/channel/currentinfo?id=5`

### 广播电台 - 全部电台

说明: 调用此接口, 获取广播电台 - 全部电台

**可选参数 :**

`categoryId` : 类别 id, 默认为 0，可从“广播电台 - 分类/地区信息”接口获取

`regionId` : 地区 id, 默认为 0，可从“广播电台 - 分类/地区信息”接口获取

**接口地址:** `/broadcast/channel/list`

**调用例子:** `/broadcast/channel/list`

### 黑胶乐签打卡

说明: 登录后调用此接口, 进行黑胶乐签打卡

**接口地址:** `/vip/sign`

**调用例子:** `/vip/sign`

### 黑胶乐签未来打卡信息

说明: 登录后调用此接口, 获取黑胶乐签打卡信息

**接口地址:** `/vip/sign/info`

**调用例子:** `/vip/sign/info`

### 广播电台 - 收藏/取消收藏电台

说明: 登录后调用此接口, 传入电台 id, 可收藏或取消收藏广播电台

**必选参数：**

`id`: 电台 id

`t`: 操作类型, `1` 为收藏, 其余值为取消收藏

**接口地址:** `/broadcast/sub`

**调用例子:** `/broadcast/sub?id=5&t=1`

### 用户的创建歌单列表

说明 : 调用此接口, 传入用户id, 获取用户的创建歌单列表

**必选参数 :**

`uid`: 用户 id

**可选参数 :**

`limit` : 返回数量 , 默认为 100

`offset` : 偏移数量，用于分页 ,如 :( 页数 -1)\*30, 其中 30 为 limit 的值 , 默认为 0

**接口地址 :** `/user/playlist/create`

**调用例子 :** `/user/playlist/create?uid=32953014`

### 用户的收藏歌单列表

说明 : 调用此接口, 传入用户id, 获取用户的收藏歌单列表

**必选参数 :**

`uid`: 用户 id

**可选参数 :**

`limit` : 返回数量 , 默认为 100

`offset` : 偏移数量，用于分页 ,如 :( 页数 -1)\*30, 其中 30 为 limit 的值 , 默认为 0

**接口地址 :** `/user/playlist/collect`

**调用例子 :** `/user/playlist/collect?uid=32953014`

### 搜索联想词（App 移动端版）

说明 : 调用此接口 , 传入搜索关键词可获得 App 搜索框下拉的联想结果：第 0 条为直hit歌曲卡（含完整歌曲数据 simpleSongData）, 其后为联想词列表（首条带"热搜"标签, 另有"原唱"标签卡）, 每条带 highLightInfo 高亮分段。与 v9.6.13 客户端截图逐字段对齐。

**必选参数 :**

`keyword` : 搜索关键词（注意: 参数名必须是 keyword, 传 keywords/s 会返回 HTTP 400 空体）

**接口地址 :** `/search/suggest/mobile`

**调用例子 :** `/search/suggest/mobile?keyword=如果呢`

### 新版单曲搜索（分页）

说明 : 调用此接口 , 使用 v9.6.13 客户端新版单曲搜索接口 , 返回 resources 数组（含歌曲信息、 royaltyInfo、 高亮词 hlWords）与 hasMore 分页标记

**必选参数 :**

`keyword` : 搜索关键词

**可选参数 :**

`limit` : 返回数量, 默认 30
`offset` : 偏移量
`scene` : 场景, 默认 normal

**接口地址 :** `/search/song/list/page`

**调用例子 :** `/search/song/list/page?keyword=如果呢&limit=30`

### 按歌词搜索

说明 : 调用此接口 , 传入歌词片段可搜索包含该歌词的歌曲, 返回 resources 数组（含 lyric 匹配行、 highlightText 高亮文本、 歌曲详情）

**必选参数 :**

`keyword` : 歌词片段

**可选参数 :**

`limit` : 返回数量, 默认 30
`offset` : 偏移量

**接口地址 :** `/search/lyric`

**调用例子 :** `/search/lyric?keyword=天青色等烟雨`

### 动态搜索

说明 : 调用此接口 , 传入关键词可搜索用户发布的动态

**必选参数 :**

`keyword` : 关键词

**可选参数 :**

`limit` : 返回数量, 默认 30
`offset` : 偏移量

**接口地址 :** `/event/search`

**调用例子 :** `/event/search?keyword=周杰伦`

### 评论默认文案

说明 : 调用此接口 , 传入评论区 threadId 可获取该评论区输入框的默认提示文案数组

**必选参数 :**

`threadId` : 评论区 ID（如 `A_EV_2_6559519868_32953014`）

**接口地址 :** `/comment/default/text`

**调用例子 :** `/comment/default/text?threadId=A_EV_2_6559519868_32953014`

### 热评墙广场信息

说明 : 调用此接口 , 可获取今天热评墙广场的配置信息

**接口地址 :** `/comment/hotwall/square/info`

**调用例子 :** `/comment/hotwall/square/info`

### 首页轮播（v3）

说明 : 调用此接口 , 获取 v3 版首页轮播图（v9.6.13 客户端使用版本）

**可选参数 :**

`clientType` : 客户端类型, 默认 android

**接口地址 :** `/banner/v3`

**调用例子 :** `/banner/v3?clientType=android`

### 搜索建议 - PC端

说明 : 调用此接口, 传入搜索关键词, 获取搜索建议

**必选参数 :**

`keyword`: 搜索关键词

**接口地址 :** `/search/suggest/pc`

**调用例子 :** `/search/suggest/pc?keyword=海阔天空`

### 喜欢歌曲 - 新版

说明 : 登录后调用此接口, 传入歌曲 id 用户id和喜欢状态, 可喜欢/取消喜欢歌曲

**必选参数 :**

`id`: 歌曲 id

**可选参数 :**

`uid`: 用户 id, 不传时服务端从 cookie 推导

`like`: 喜欢状态, true 表示喜欢, false 表示取消喜欢, 默认 true

**接口地址 :** `/song/like`

**调用例子 :** `/song/like?id=2058263032&uid=32953014&like=true`

### 我创建的播客声音

说明 : 登录后调用此接口, 获取我创建的博客声音

**可选参数 :**

`limit` : 返回数量 , 默认为 20

**接口地址 :** `/voicelist/my/created`

**调用例子 :** `/voicelist/my/created`

### DIFM电台 - 分类

说明: 调用此接口, 获取DIFM电台分类

**必选参数 :**

`sources`: 来源列表, 0: 最嗨电音 1: 古典电台 2: 爵士电台

**接口地址:** `/dj/difm/all/style/channel`

**调用例子:** `/dj/difm/all/style/channel?sources=[0]`

### DIFM电台 - 收藏列表

说明: 调用此接口, 获取DIFM电台收藏列表

**必选参数 :**

`sources`: 来源列表, 0: 最嗨电音 1: 古典电台 2: 爵士电台

**接口地址:** `/dj/difm/subscribe/channels/get`

**调用例子:** `/dj/difm/subscribe/channels/get?sources=[0]`

### DIFM电台 - 收藏频道

说明: 调用此接口, 可收藏DIFM频道

**必选参数 :**

`id`: 频道id

**接口地址:** `/dj/difm/channel/subscribe`

**调用例子:** `/dj/difm/channel/subscribe?id=1`

### DIFM电台 - 取消收藏频道

说明: 调用此接口, 可取消收藏DIFM频道

**必选参数 :**

`id`: 频道id

**接口地址:** `/dj/difm/channel/unsubscribe`

**调用例子:** `/dj/difm/channel/unsubscribe?id=1`

### DIFM电台 - 播放列表

说明: 调用此接口, 获取DIFM播放列表

**必选参数 :**

`source`: 来源, 0: 最嗨电音 1: 古典电台 2: 爵士电台

`channelId`: 频道id

**可选参数 :**

`limit`: 返回数量, 默认为 5

**接口地址:** `/dj/difm/playing/tracks/list`

**调用例子:** `/dj/difm/playing/tracks/list?source=0&channelId=1012`

### 助眠解压 - 特定时间场景下的推荐资源

说明: 调用此接口, 获取特定时间场景下的推荐资源

**接口地址:** `/sati/timescene/resources/get`

**调用例子:** `/sati/timescene/resources/get`

### 助眠解压 - 标签列表

说明: 调用此接口, 获取标签列表

**接口地址:** `/sati/tag/list`

**调用例子:** `/sati/tag/list`

### 助眠解压 - 获取标签下资源列表

说明: 调用此接口, 获取标签下资源列表; 接口返回的`trackId`可以用于请求`/song/url/v1`接口，用于获取声音的下载地址

**必选参数 :**

`tag`: 标签, 由标签列表接口得到

**接口地址:** `/sati/resource/list`

**调用例子:** `/sati/resource/list?tag=naturalMusic`

### 助眠解压 - 查看同类推荐

说明: 调用此接口, 查看同类推荐

**必选参数 :**

`id`: id, `/sati/tag/list`接口返回的`trackId`

**接口地址:** `/sati/resource/list/more`

**调用例子:** `/sati/resource/list/more?id=167003`

### 助眠解压 - 收藏列表

说明: 调用此接口, 获取收藏列表

**接口地址:** `/sati/resource/sub/list`

**调用例子:** `/sati/resource/sub/list`

### 助眠解压 - 收藏

说明: 调用此接口, 收藏声音

**必选参数 :**

`id`: id, `/sati/tag/list`接口返回的`trackId`

**可选参数 :**

`cancel`: 是否取消收藏, 默认不取消

**接口地址:** `/sati/resource/sub`

**调用例子:** `/sati/resource/sub?id=167003`

### 跑步漫游

说明: 调用此接口，获取跑步漫游的歌曲信息

**必选参数：**

`bpm`: 步频

**接口地址:** `/radio/sport/get`

**调用例子:** `/radio/sport/get?bpm=50`

### 歌曲创作者信息

说明 : 调用此接口, 传入音乐 id 可获得对应音乐的创作者信息

**必选参数 :** `id`: 音乐 id

**接口地址 :** `/song/creators`

**调用例子 :** `/song/creators?id=33894312`

### 灰色歌曲的其他版本推荐

说明 : 调用此接口, 传入灰色歌曲 id, 获取该歌曲的其他可播放版本推荐

**必选参数 :**

`songid`: 歌曲 id, 可使用 `id` 代替

**接口地址 :** `/song/copyright/rcmd`

**调用例子 :** `/song/copyright/rcmd?songid=27946878`

### 举报评论

说明 : 登录后调用此接口, 传入歌曲 id 和评论 id, 举报评论

**必选参数 :**

`id`: 歌曲 id

`cid`: 评论 id

`reason`: 举报理由

**接口地址 :** `/comment/report`

*_调用例子 :_ `/comment/report?id=2058263032&cid=123456789&reason=人身攻击`

### 多级行政区划数据

说明 : 调用此接口,可获取多级行政区划数据

**可选参数 :** `bizCode`: 业务类型,默认空字符串。传入 `chart` 时获取支持城市榜的城市列表,传空时获取所有城市列表

**接口地址 :** `/lbs/city/code`

**调用例子 :** `/lbs/city/code`

### 指定维度音乐排行榜详情

说明 : 调用此接口,可获取城市榜、城市风格榜等指定维度音乐排行榜详情

**必选参数 :**

`chartCode`: 榜单编码,如 `CITY_SONG_CHART`、`CITY_STYLE_SONG_CHART`

`targetId`: 目标 id,城市榜如 `110000`,城市风格榜如 北京华语流行榜 `110000_1020`。城市风格榜格式通常为 `城市 id_曲风 id`,其中曲风 id 可通过[曲风列表](#曲风列表)接口 `/style/list` 获取。城市榜的城市列表可通过[多级行政区划数据](#多级行政区划数据)接口传入 `bizCode=chart` 获取；城市风格榜的城市列表可通过该接口传空 `bizCode` 获取

`targetType`: 目标类型,如 `CITY`、`CITY_STYLE`

**接口地址 :** `/chart/detail`

**调用例子 :** `/chart/detail?chartCode=CITY_SONG_CHART&targetId=110000&targetType=CITY`

### 指定维度音乐排行榜列表

说明 : 调用此接口,可获取城市榜、城市风格榜等指定维度音乐排行榜歌曲列表

**必选参数 :**

`chartCode`: 榜单编码,如 `CITY_SONG_CHART`、`CITY_STYLE_SONG_CHART`

`targetId`: 目标 id,城市榜如 `110000`,城市风格榜如 北京华语流行榜 `110000_1020`。城市风格榜格式通常为 `城市 id_曲风 id`,其中曲风 id 可通过[曲风列表](#曲风列表)接口 `/style/list` 获取。城市榜的城市列表可通过[多级行政区划数据](#多级行政区划数据)接口传入 `bizCode=chart` 获取；城市风格榜的城市列表可通过该接口传空 `bizCode` 获取

`targetType`: 目标类型,如 `CITY`、`CITY_STYLE`

**接口地址 :** `/chart/song/detail`

**调用例子 :** `/chart/song/detail?chartCode=CITY_STYLE_SONG_CHART&targetId=110000_1020&targetType=CITY_STYLE`

### 会员任务 - 新版

说明 : 登录后调用此接口, 获取会员任务

**可选参数** `id`: 用户 id, 传入后可获取指定用户的会员任务, 不传入则获取当前登录用户的会员任务

**接口地址 :** `/vip/tasks/v1`

**调用例子 :** `/vip/tasks/v1` `/vip/tasks/v1?id=32953014`

### 黑胶乐签详情

说明 : 登录后调用此接口, 传入时间戳, 获取黑胶乐签详情

**必选参数 :** `timestamp`: 时间戳, 单位毫秒, 如 `1704067200000` 表示 2024 年 12 月 31 日 0 点 (不传入会出现随机的乐签详情)

**接口地址 :** `/vip/sign/detail`

**调用例子 :** `/vip/sign/detail`

### 黑胶乐签历史

说明 : 登录后调用此接口, 获取黑胶乐签历史

**接口地址 :** `/vip/sign/history`

**调用例子 :** `/vip/sign/history`

### 直接获取云盘歌曲下载链接

说明 : 调用此接口, 传入云盘歌曲 id, 可直接获取云盘歌曲下载链接

**必选参数 :** `id`: 云盘歌曲 id

**接口地址 :** `/song/cloud/download`

**调用例子 :** `/song/cloud/download?id=123456789`'

### 获取广告

说明 : 调用此接口, 可获取广告

**接口地址 :** `/ad/get`

**调用例子 :** `/ad/get`

### 看广告领取权益（免费听歌时长 / 云贝等）

说明 : 登录后调用此接口, 领取广告权益。权益类型由广告平台下发的配置决定, 不仅限于 30 分钟免费听歌时长, 还包括"看视频获得最高 2000 云贝"等拉新分段权益(`rightsGainMethod=6`)。除下方常用参数外, 权益类型/时长/扩展权益等其余字段会自动从广告下发配置补齐, 无需手动传入。

!> 警告: 通过调取接口出现的任何问题由调用者自行承担

**可选参数 :**

`reqUid` : 广告请求 ID, 通过 `/ad/get` 获取, 未传时自动获取

`uid` : 当前登录用户 ID, 不传时服务端从 Cookie 识别

`rightsGainMethod` : 权益领取方式, `1`: 曝光, `2`: 曝光+点击(默认), `3`: 曝光+下载, `4`: 点击+停留, `5`: 曝光或点击停留, `6`: 拉新曝光/下载分段权益(看视频得云贝)

`type_ids` : 广告位类型, 默认 `["400002_0"]`

`creativeType` : 广告创意类型, 激励视频场景为 `36`, 默认 `36`

**接口地址 :** `/ad/listening/rights/gain`

**调用例子 :** `/ad/listening/rights/gain`

### 获取免费听时长状态

说明 : 登录后调用此接口, 获取免费听剩余时长

**接口地址 :** `/ad/listening/rights`

**调用例子 :** `/ad/listening/rights`

### 云小编 - 获取用户详情

说明: 登录后调用此接口, 获取云小编用户详情

**接口地址:** `/rep/ugc/user/get`

**调用例子:** `/rep/ugc/user/get`

### 云小编 - 每日签到

说明: 登录后调用此接口, 进行云小编签到, 领取 5 积分, 签到后 `/rep/ugc/user/get` 返回 `data.signed = 1`

**接口地址:** `/rep/ugc/user/sign`

**调用例子:** `/rep/ugc/user/sign`

### 云小编 - 查询会员任务状态

说明: 登录后调用此接口, 查询云小编会员任务状态, 当 `data.status = 20` 时, 可调用 `/rep/ugc/user/collect-vip` 领取会员

**接口地址:** `/rep/ugc/user/vip`

**调用例子:** `/rep/ugc/user/vip`

### 云小编 - 活动信息

说明: 登录后调用此接口, 查询云小编会员活动信息

**接口地址:** `/rep/ugc/activity/get`

**调用例子:** `/rep/ugc/activity/get`

### 云小编 - 获取任务

> 注意: 调用前请先使用官方客户端完成云小编“情绪标签审核”入站考试

**可选参数:**

`type`: 任务类型, 1: 歌曲曲风审核, 2: 歌曲语种审核, 3: 歌曲原唱审核, 4: 情绪标签审核, 默认 `4`

**接口地址:** `/thinktank/audit/resource/detail`

**调用例子:** `/thinktank/audit/resource/detail?type=4`

### 云小编 - 提交任务

> 注意: 投票结果会在后台审核, 一致 +3 积分, 不一致 -2 积分

**可选参数:**

`type`: 任务类型, 1: 歌曲曲风审核, 2: 歌曲语种审核, 3: 歌曲原唱审核, 4: 情绪标签审核, 默认 `4`

**必选参数:**

`taskId`: 任务 ID, 调用 `/thinktank/audit/resource/detail` 获取 `data.taskId`

`judgement`: 审核结果, 1: 同意, 2: 否决, 3: 跳过 (不算次数)

**接口地址:** `/thinktank/audit/resource/update`

**调用例子:** `/thinktank/audit/resource/update?type=4&taskId=123456&judgement=1`

### 云小编 - 领取任务积分

说明: 完成任务后调用此接口, 领取云小编任务积分

**可选参数:**

`activityId`: 活动 ID, 调用 `/rep/ugc/activity/get` 获取, 默认 `5001`

**接口地址:** `/rep/ugc/activity/collect`

**调用例子:** `/rep/ugc/activity/collect?activityId=5001`

### 云小编 - 领取一日会员

说明: 达成领取条件 (`/rep/ugc/user/vip`) 后调用此接口, 领取一日会员

**可选参数:**

`activityId`: 活动 ID, 调用 `/rep/ugc/activity/get` 获取, 默认 `5001`

**接口地址:** `/rep/ugc/user/collect-vip`

**调用例子:** `/rep/ugc/user/collect-vip?activityId=5001`

### 云小编 - 剩余抽奖次数

说明: 登录后调用此接口, 获取今日云小编抽奖剩余次数

**可选参数:**

`activityId`: 活动 ID, 默认 `6501202`

**接口地址:** `/middle/play/lottery/remain/chance`

**调用例子:** `/middle/play/lottery/remain/chance?activityId=6501202`

### 云小编 - 每日抽奖

说明: 登录后调用此接口, 消耗 200 积分进行抽奖, 每日最多抽 3 次

> 注意: 抽奖失败也消耗每日次数, 请先调用 `/rep/ugc/user/get` 查询可用积分

**可选参数:**

`activityId`: 活动 ID, 默认 `6501202`

`drawCount`: 未知, 默认 `1`

`anticheat`: 易盾 token 来源, 可选 `none`/`web`/`android`/`random`/`fixed`, 默认 `android`

`checkToken`: 当 `anticheat=fixed` 时必填的 token

**接口地址:** `/middle/play/do/lottery`

**调用例子:** `/middle/play/do/lottery?activityId=6501202&drawCount=1`

### 发送/删除评论

说明 : 调用此接口,可发送评论或者删除评论

1. 发送评论

   **必选参数**

   `type`: 数字,资源类型,对应歌曲,mv,专辑,歌单,电台,视频对应以下类型

   ```
   0: 歌曲

   1: mv

   2: 歌单

   3: 专辑

   4: 电台

   5: 视频

   6: 动态
   ```

   `id`: 对应资源 id

   `content`: 要发送的内容

   **调用例子** : `/comment/add?type=1&id=5436712&content=test` (往广岛之恋 mv 发送评论: test)

2. 回复评论

   **必选参数**

   `type`: 数字,资源类型,对应歌曲,mv,专辑,歌单,电台,视频对应以下类型

   ```
   0: 歌曲

   1: mv

   2: 歌单

   3: 专辑

   4: 电台

   5: 视频

   6: 动态
   ```

   `id`: 对应资源 id

   `cid`: 评论 id

   `content`: 要发送的内容

   **调用例子** : `/comment/add?type=1&id=5436712&cid=1535550516319&content=test` (往广岛之恋 mv 回复test评论: test)

3. 删除评论

   **必选参数**

   `type`: 数字,资源类型,对应歌曲,mv,专辑,歌单,电台,视频对应以下类型

   ```
   0: 歌曲

   1: mv

   2: 歌单

   3: 专辑

   4: 电台节目

   5: 视频

   6: 动态

   7: 电台

   ```

   `id`: 对应资源 id

   `cid`: 评论 id

   **调用例子** : `/comment?type=1&id=5436712&cid=1535550516319` (在广岛之恋 mv 删除评论)

### 获取在线设备列表

说明: 登录后调用此接口, 获取在线设备列表

**接口地址:** `/device/list`

**调用例子:** `/device/list`

### 发送安全验证码

说明: 登录后调用此接口, 传入手机号, 可发送安全验证码

**必选参数 :** `phone`: 手机号

**接口地址 :** `/captcha/safe/sent`

**调用例子 :** `/captcha/safe/sent?phone=13XXXXXXXXX`

### 强制下线设备

说明: 登录后调用此接口, 传入设备 id, 可强制下线设备的登录会话

**必选参数 :** `key`: 设备的 `deviceKey`, 可通过 `/device/list` 获取

`captcha`: 安全验证码, 可通过 `/captcha/safe/sent` 获取

**接口地址 :** `/device/kickoff`

**调用例子 :** `/device/kickoff?key=00ALDFGEXXXXXXXXXXXXXXXXX&captcha=1234`

### 上报设备中心设备名称

说明: 登录后调用此接口, 传入 `deviceName`, 可修改当前设备在网易云登录设备管理列表里显示的名称

**必选参数 :** `deviceName`: 期望展示的设备名称

`name`: `deviceName` 的兼容别名, 二选一即可

**接口地址 :** `/deviceinfo/center/upload`

**调用例子 :** `/deviceinfo/center/upload?deviceName=XXXXX`

### 插播相似歌曲

说明: 调用此接口, 传入歌曲 id, 可获取插播相似歌曲

**必选参数 :** `id`: 歌曲 id

**接口地址 :** `/song/simi/get`

**调用例子 :** `/song/simi/get?id=39227633`

### 获取用户乐迷团列表

说明 : 登录后调用此接口 , 可获取当前登录用户已加入的全部歌手乐迷团列表

**接口地址 :** `/fans/group/user/groups`

**调用例子 :** `/fans/group/user/groups`

### 获取乐迷团详情

说明 : 调用此接口 , 可获取乐迷团详情

**必选参数 :** `groupId` : 乐迷团 ID

**可选参数 :** `scene` : 场景标识

**接口地址 :** `/fans/group/detail`

**调用例子 :** `/fans/group/detail?groupId=1872529203038486609`

### 获取用户在乐迷团的详情

说明 : 登录后调用此接口 , 可获取当前用户在指定乐迷团的详细成员信息及铭牌等级

**必选参数 :** `groupId` : 乐迷团 ID

**接口地址 :** `/fans/group/user/group/detail`

**调用例子 :** `/fans/group/user/group/detail?groupId=1755777360858267711`

### 获取乐迷团推荐笔记

说明 : 调用此接口 , 可获取指定乐迷团的推荐笔记

**必选参数 :** `fansGroupId` : 乐迷团 ID

**可选参数 :** `cursor` : 游标 , 默认为 0

`size` : 返回数量 , 默认为 10

**接口地址 :** `/fans/group/feed/recommend`

**调用例子 :** `/fans/group/feed/recommend?fansGroupId=1872529203038486609&size=10&cursor=0`

### 每日指定风格歌曲推荐

说明 : 调用此接口 , 可获取每日指定风格歌曲推荐

**接口地址 :** `/recommend/category/songs`

**调用例子 :** `/recommend/category/songs`

### 获取每日指定风格歌曲推荐的风格列表

说明 : 调用此接口 , 可获取每日指定风格歌曲推荐的风格列表

**接口地址 :** `/recommend/category/configs`

**调用例子 :** `/recommend/category/configs`

### 设置每日指定风格歌曲推荐的风格

说明 : 调用此接口 , 可设置每日指定风格歌曲推荐的风格

**必选参数 :**

`tags`: 风格标签, 可通过 `/recommend/category/configs` 获取

`category`: 风格标签的父ID, 可通过 `/recommend/category/configs` 获取

!> 只能设置当前CategoryId下的tags, 不能设置其他CategoryId下的tags, 否则会报错

**接口地址 :** `/recommend/category/set`

**调用例子 :** `/recommend/category/set?tags=10004,10015&category=1000`

### 热搜列表风格ID获取

说明 : 调用此接口, 可获取热搜列表风格ID

**接口地址 :** `/search/hot/ids`

**调用例子 :** `/search/hot/ids`

### 获取热搜列表风格ID对应的热搜内容

说明 : 调用此接口, 可获取热搜列表风格ID对应的热搜内容

**必选参数 :** `id`: 热搜列表风格ID, 可通过 `/search/hot/ids` 获取

```
已知ID列表:

默认: 不填

ACG榜: HOT_SEARCH_STYLE_ACG#@#

古风榜: HOT_SEARCH_STYLE_TRADITION#@#

说唱榜: HOT_SEARCH_STYLE_RAP#@#

民谣榜: HOT_SEARCH_STYLE_FOLKSONG#@#

摇滚榜: HOT_SEARCH_STYLE_ROCK#@#

```

**接口地址 :** `/search/hot/detail`

**调用例子 :** `/search/hot/detail?id=HOT_SEARCH_STYLE_ACG#@#`

### 易盾反作弊相关（anticheat）

需要易盾 checkToken 的写接口会按 `anticheat` 参数选择 token 来源。非 `none` 时，服务会把 token 同时写入请求 body 的 `checkToken` 字段和请求头 `X-antiCheatToken`；`anticheat=none` 时两者都不出现。

**可选值:**

`none`: 不注入 token，仅建议作为显式 opt-out；写接口默认保留 `android` token，避免账号风控收紧后失效

`web`: Web 渠道 r=1 token。现场注册 WM_DID（`d`）后本地生成，`d` 在进程内缓存 20 小时；会自动剥离 App 设备 cookie。web 在 xeapi 上按接口而异：`comment_add`/`comment_reply` 实测 250，`ad_get`/`share_resource` 等可过

`android`: Android 渠道 r=5 token。现场注册 `dt` 后本地生成，`dt` 在进程内缓存 20 小时（注册失败时进入 60 秒冷却并回退为离线 `d=""` + `t` 签名）；eapi/weapi/xeapi 通用

`random`: 稳定的 64 位 hex 占位串，只适合只校验非空的接口

`fixed`: 强制使用 `checkToken` 参数指定的 token

**调用例子:** `/comment/add?...&anticheat=android`

**token 生成端点:**

说明: 现场注册并返回当前渠道的 token，不需要登录 cookie

**接口地址:** `/register/checktoken/web`

**调用例子:** `/register/checktoken/web`

返回 `{code, r:1, d, checkToken}`。

**接口地址:** `/register/checktoken/android`

**调用例子:** `/register/checktoken/android`

返回 `{code, r:5, dt, checkToken}`。

两个端点都支持 `?refresh=true` 强制重新注册。

## 离线访问此文档

此文档同时也是 Progressive Web Apps(PWA), 加入了 serviceWorker, 可离线访问

## 关于此文档

此文档由 [docsify](https://github.com/QingWei-Li/docsify/) 生成 docsify 是一个动态生成文档网站的工具。不同于 GitBook、Hexo 的地方是它不会生成将 .md 转成 .html 文件，所有转换工作都是在运行时进行。
