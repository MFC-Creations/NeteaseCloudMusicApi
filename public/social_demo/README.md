# 社交表情 Demo（`public/social_demo/`）

一个**自包含**的社交表情管理 demo 页面：原生 ES Modules + 相对路径 import，**无构建、无 npm 依赖、无外部 CDN/字体/库**。把整个 `public/social_demo/` 目录复制到任意同源静态位置即可使用。

面向的问题：仓库里已经有 `social/emoji/*`、`comment/expression/list` 等路由，但没有页面可看——每个接口的返回形状、分页游标、大整数精度、`emojiImgUrl` 为 `null`、上传要走 multipart + NOS 等坑，光看代码容易一头雾水。这个页面把「浏览 → 收藏 → 删除 → 上传」以及「评论大表情 / 官方表情包」串起来，并在每个区块标注所调接口、在底部输出请求/响应日志。

---

## 页面能力

| 区块 | 能做什么 | 调用的接口 |
|---|---|---|
| 顶部 | 填 cookie（自动存 `localStorage[social_demo_cookie]`）、保存并检查登录态 | `GET /user/account` |
| 一、我的表情 / 一起听贴纸 | 切 `resourceType`（3 一起听 / 2 私信）、看分组、点分组加载第一页（50 项）、游标「加载更多」、收藏（非自定义组）、删除（`edit:true` 自定义组）、刷新 | `GET /social/emoji/groups`、`GET /social/emoji/groups/detail/page`、`GET /social/emoji/collect`、`GET /social/emoji/cancel` |
| 二、上传表情 | 选 png/jpeg/gif → 读 `naturalWidth/naturalHeight` → multipart 上传 → 成功自动刷新「自定义表情」（组 1）第一页 | `POST /social/emoji/upload` |
| 三、评论大表情（只读） | 3.1 切 `scene` 看评论表情分组与详情；3.2 加载 `bff/home/all` 做 `[表情名]` 字典（可搜索、可复制）；3.3 官方表情包按组展示、可展开全部 | `GET /social/emoji/bff/home/groups`、`GET /social/emoji/bff/home/detail`、`GET /social/emoji/bff/home/all`、`GET /comment/expression/list` |
| 底部 | 运行日志：时间 + 动作 + 结果（请求/响应/错误/操作），cookie 打码为 `***` | — |

写接口（`collect` / `cancel` / `upload`）**只在用户点击按钮时触发**；页面初始化只发只读 GET。

---

## 快速开始

```bash
# 仓库根目录
node app.js
# 或 pnpm start；默认 PORT=3000，可用 PORT=3299 等覆盖

# 浏览器打开
http://localhost:3000/social_demo/
```

Cookie 有两种来源：

1. **页面输入框**：填写后自动保存到 `localStorage[social_demo_cookie]`，之后所有请求自动带 `cookie=<值>` query（日志里打码为 `***`）。点「保存并检查登录」或「清空」会重新检查登录态。
2. **服务端 `NETEASE_COOKIE` 兜底**：页面 cookie 留空时请求不带 `cookie=`，由服务端用环境变量 `NETEASE_COOKIE` 兜底。本地联调可用：

```bash
NETEASE_COOKIE="MUSIC_U=<你的登录 Cookie>" PORT=3299 node app.js
# 打开 http://localhost:3299/social_demo/
```

> 注意：页面必须通过 HTTP 服务打开（不要 `file://` 直接双击，ES Module 和同源 `fetch` 都不支持）；接口路径是相对路径，所以页面要与本仓库服务同源（可直接放 `public/` 下）。
>
> 登录态判据：`GET /user/account` 的 `account.id` 是否非空。**未登录时该接口也可能返回 `code=200`**，不能用 `code` 判断。

---

## 目录结构

```
public/social_demo/
├── index.html          # 页面骨架、区块与接口示例文案、全部控件/容器
├── css/
│   └── style.css       # 系统字体 + CSS 变量；响应式（窄屏单列）；无外部资源
├── js/
│   ├── api.mjs         # 接口封装：timestamp、cookie、大整数安全解析、4xx/5xx 处理、日志钩子
│   ├── pic-id.mjs      # 纯 JS MD5 + picId → URL（XOR → MD5 → base64 → /_ +-）
│   └── app.mjs         # 状态与渲染：分组/分页/收藏/删除/上传/评论表情/字典/表情包/日志/toast
└── README.md           # 本文件
```

全部相对路径引用：`./css/style.css`、`./js/app.mjs`，`app.mjs` 里 `import './api.mjs'` / `'./pic-id.mjs'`。整目录复制即可用，无构建步骤。

---

## 页面控件与接口对应

| 控件 / 动作 | 实际请求 |
|---|---|
| 页面初始化 | `GET /user/account`、`GET /social/emoji/groups?resourceType=3` → 自动选中首个分组 → `GET /social/emoji/groups/detail/page?emojiGroupId=1&size=50`、`GET /social/emoji/bff/home/groups?scene=comment` → 自动选中首组 → `GET /social/emoji/bff/home/detail?groupId=925002&type=0&scene=comment`、`GET /comment/expression/list?updateTime=0` |
| 一、点分组 chip | `GET /social/emoji/groups/detail/page?emojiGroupId=<id>&cursor=&size=50` |
| 一、「加载更多」 | `GET /social/emoji/groups/detail/page?emojiGroupId=<id>&cursor=<上一页 page.cursor>&size=50`（仅 `page.more === true` 时显示；追加并按 `emojiId` 去重） |
| 一、「收藏到我的表情」（非自定义组） | `GET /social/emoji/collect?emojiId=<id>&emojiGroupId=<gid>` |
| 一、「删除」（`edit:true` 组，先 `confirm` 确认） | `GET /social/emoji/cancel?emojiIds=["<emojiId>"]` |
| 一、「刷新分组」 | `GET /social/emoji/groups?resourceType=<3\|2>`（保留当前分组并重拉第一页） |
| 一、「刷新当前分组」 | 当前分组的 `GET /social/emoji/groups/detail/page` 第一页 |
| 一、`resourceType` 下拉 | `GET /social/emoji/groups?resourceType=2` / `=3`，然后自动选中首组 |
| 二、选图 | 不发请求；`URL.createObjectURL` + `Image` 读 `naturalWidth/naturalHeight`，本地校验 png/jpeg/gif |
| 二、「上传到自定义表情」 | `POST /social/emoji/upload?cookie=…&timestamp=…`（multipart：`imgFile` + `width` + `height`）→ 成功后自动切到/刷新 `emojiGroupId=1` 的第一页 |
| 三、`scene` 下拉 | `GET /social/emoji/bff/home/groups?scene=comment` / `NOTE_COMMENT` / 空串（不传参，路由归一为 `comment`） |
| 三、点评论表情分组 chip | `GET /social/emoji/bff/home/detail?groupId=<id>&type=0&scene=<scene>` |
| 三、「刷新当前分组」 | 同上（当前 `groupId` / `scene`） |
| 三、3.2「加载 / 刷新表情字典」 | `GET /social/emoji/bff/home/all`（搜索、复制为纯前端） |
| 三、3.3「展开全部 / 收起」 | 不发请求；用已返回的 `picIds` 重新渲染 |
| 保存 cookie / 清空 | 写 `localStorage[social_demo_cookie]` + `GET /user/account` |
| 清空日志 | 纯前端 |

所有请求都会自动追加 `timestamp=Date.now()`（绕开 `server.js` 的 2 分钟响应缓存），并在手填 cookie 非空时追加 `cookie=<值>`。

---

## 接口契约与实测注意点

> 以下「实测」于本仓库 `feat/multi-listen-together` 分支本地启动 `PORT=3299`、使用设备 cookie 做只读请求得到；`collect` / `cancel` / `upload` 为写接口，本次验证阶段**未实际调用**（见文末「验证记录」），其形状按路由契约记录。
>
> 大整数说明：`emojiId` / `picId` / `tabIconId` 等经常超过 `Number.MAX_SAFE_INTEGER`。服务端 `preserveBigInt` 已把它们转成字符串；页面 `api.mjs` 还有一层「15 位以上裸整数转字符串」的解析兜底。**不要用 `Number()` 转这些 id，也不要用数字 `picId` 拼 URL。**

### 0. `GET /user/account`（登录态）

- 参数：无（可带 `cookie`、`timestamp`）。
- 返回（实测本仓库当前实现把 `account` / `profile` 放在**顶层**，没有包一层 `data`）：

```json
{
  "code": 200,
  "account": { "id": 10000001, "userName": "1_********858", "anonimousUser": false, "...": "..." },
  "profile": { "userId": 10000001, "nickname": "听众A", "...": "..." }
}
```

- **注意点**：
  - 仓库里其它 demo/文档可能写 `data.account.id`；本页同时兼容 `data.account` 与顶层 `account`（`data.account || body.account`），`profile` 同理。
  - 未登录时上游也可能返回 `code=200`，只是没有 `account.id`。判据是 **`account.id` 非空**，不是 `code`。
  - 匿名/游客：上游字段拼写是 `anonimousUser`（少一个 y），另有 `anonymousUser` 写法；本页两者都识别，匿名态显示「已登录（匿名/游客）」。

### 1. `GET /social/emoji/groups`

- 参数：`resourceType`（`3`=一起听房间，默认；`2`=私信）。
- 返回：`{code:200, data:{emojiGroups:[{id, name, tabIconId, tabIconIdStr, showIconId, groupType, edit, using}]}, message:""}`。
  - 兼容：`data` 也可能是数组（页面按 `data.emojiGroups || data` 取）。
- 实测（`resourceType=3`，`resourceType=2` 当前返回同一批 3 组）：

| id | name | groupType | edit | 说明 |
|---|---|---|---|---|
| 1 | 自定义表情 | 1 | `true` | 自己的自定义组：可删除、计入上限；`emojiCount` 有意义 |
| 4001 | 多多西西大表情 | 2 | `false` | 只读，可收藏 |
| 3001 | 一起听 | 2 | `false` | 只读，可收藏 |

- 注意点：`tabIconId` 是 18 位大整数字符串，另有 `tabIconIdStr`；`edit` 才是判断能否删除的依据，不要用 `groupType` 猜。

### 2. `GET /social/emoji/groups/detail/page`

- 参数：`emojiGroupId`、`cursor`（空串表示第一页）、`size`（**上限 50**；服务端还会 clamp 到 1..50）。
- 返回：

```json
{
  "code": 200,
  "data": {
    "emojis": [
      {
        "emojiId": 8989719,
        "emojiGroupId": 1,
        "emojiName": "",
        "emojiImgUrl": "http://p1.music.126.net/m9zrYAzPbeN32fs7EulF9g==/109951169239830280.gif",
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

- 实测：
  - 组 1 自定义表情：**210 项**，`size=50` 分页；第一页 `page={size:50,cursor:"1783488096163",more:true}`，第二页 `cursor=1781795481577`、`more:true`；`emojiCount={availableNum:210,totalLimitNum:500}`。
  - 组 3001 一起听：14 项，`page.more=false`，`cursor="2"`，`emojiCount={availableNum:0,totalLimitNum:0}`。
  - 组 4001 多多西西大表情：24 项，`page.more=false`，`cursor="0"`，`emojiCount={availableNum:0,totalLimitNum:0}`。
  - 组 1 全量 210 项分 5 页（每页 50）逐项核对：`emojiName` **210/210 均为空串**（页面显示 `(自定义)`，并另起一行显示 `emojiId`）；`emojiImgUrl` **210/210 均存在且为 `http://p1.music.126.net/...`**；`picIdStr` 全部存在；`format` 实测有 `gif`(65) / `png`(18) / `jpg`(109) / `jpeg`(13) / `webp`(5)（`webp` 也能正常取图）。
  - 页面把 `http://` 图片统一升级为 `https://`（避免 https 部署时混合内容）；仍按「`emojiImgUrl` → `picIdStr` → 字符串 `picId`」优先级取图。
- 注意点：
  - `cursor` 只有上一页 `page.more === true` 时才可用；`page.more=false` 后不要再请求。
  - 追加去重按 `emojiId` 做（页面用 `Set` 记录已加载 key；若整页重复会记录日志并继续允许加载）。
  - `emojiId` 小值可能是 number、大值可能是 string；统一 `String()` 比较。
  - `emojiCount` 对非自定义组是 `0 / 0`（不是错误，不占自定义上限）。

### 3. `GET /social/emoji/collect`（写）

- 参数：`emojiId`、`emojiGroupId`，**两个都传字符串**（路由会校验必须是数字字符串）。
- 返回（按路由契约）：`{code:200, data:{result:true, toast:"收藏成功"}}`。
- 页面行为：非自定义组（`edit !== true`）的卡片显示「收藏到我的表情」；成功后按钮变「已收藏」并记入本次会话 `Set`（避免重复点）；切到「自定义表情」分组会重新拉取第一页看到新表情。
- 注意点：
  - `code=200` 但 `data.result === false` 时页面按失败处理并展示 `toast`；若错误文案包含「已收藏 / 已存在 / 重复」则按已收藏处理。
  - 收藏后组 1 的 `emojiCount.availableNum` 会变化，需重新拉取组 1 详情（页面切组即重拉）。
  - 写接口建议带 cookie（页面有手填 cookie 或服务端 `NETEASE_COOKIE`）。

### 4. `GET /social/emoji/cancel`（写）

- 参数：`emojiIds`，**JSON 数组字符串**，如 `emojiIds=["12345"]`（也支持逗号分隔；路由内部 `toIdArray` 会把已经是 JSON 数组的字符串原样透传）。
- 返回（按路由契约）：`{code:200, data:{result:true, toast:"删除成功"}}`。
- 页面行为：仅 `edit:true` 的自定义组显示「删除」；点击先弹 `confirm`（带 `emojiId` 与将调用的接口），确认后才发请求；成功后本地移除卡片、`availableNum` 减 1、更新已加载计数；最后一项删除后显示空态。
- 注意点：
  - 只对自定义组（组 1）有意义；非自定义组没有删除按钮。
  - 删除是本地移除 + 计数递减，没有自动整页刷新；点「刷新当前分组」可强制与服务端对齐。
  - 如果删除后仍停留在当前页继续「加载更多」，服务端游标分页可能因数据变化出现少量重复项，页面会按 `emojiId` 去重。

### 5. `POST /social/emoji/upload`（写，multipart）

- 请求：`multipart/form-data`，文件字段名 **`imgFile`**；可选 `width`、`height` 字段；cookie 可通过 query `?cookie=...`（页面这样传）或 form 字段 `cookie`。
- 返回（按路由契约）：

```json
{
  "code": 200,
  "data": {
    "toast": "上传成功",
    "result": true,
    "emojiMap": [{ "emojiId": "123456789012345678", "picId": "109951174580578498" }]
  }
}
```

  `emojiId` / `picId` 等大整数是字符串。
- 背景：上游 `/api/social/emoji/upload` 本身**只收 `imgs`**（picId 列表），不接收文件。本仓库路由扩展了 `imgFile`：服务端先把图片传到 NOS 拿到 picId，再调上游加入自定义表情；也兼容 GET 传 `imgs='[{"picId":"...","format":"jpg","width":0,"height":0}]'`（跳过 NOS）。
- 页面流程（对应 `app.mjs`）：
  1. `<input type="file" accept="image/png,image/jpeg,image/gif">` 选图；
  2. 前端校验类型（png/jpeg/gif），用 `URL.createObjectURL` + `new Image()` 读 `naturalWidth / naturalHeight`；读不到尺寸则禁用上传并提示；
  3. `FormData` 追加 `imgFile`（原始 `File`）、`width`、`height`；**不手动设置 `Content-Type`**，让浏览器生成 multipart boundary；
  4. `POST /social/emoji/upload?cookie=…&timestamp=…`（请求超时放宽到 90 秒）；
  5. 成功：展示 `toast` / `result` / `emojiMap`，自动切到并刷新「自定义表情」（组 1）第一页，清空文件选择，保留返回结果；
  6. 失败：状态区显示可读原因（`网络请求失败` / `请求超时` / `HTTP 404：接口不存在…` / 上游 `code` + `msg` / `data.toast`），日志里记录完整 `code/msg`。
- 注意点：
  - **不需要用户填 `picId`**；表单里只有 `imgFile` + 宽高。
  - `fetch` 对 4xx/5xx **不会抛异常**，必须读响应体判断 `code`；页面 `api.mjs` 统一处理。
  - 若路由尚未实现（例如改动前只支持 GET `imgs` 的旧实现）或服务未重启，POST 可能返回 404/非 JSON；页面会显示「接口不存在（HTTP 404…）」而不是静默失败。
  - 上游对格式/大小/风控可能报错，页面原样展示 `msg` / `toast`，并写入日志。

### 6. `GET /social/emoji/bff/home/groups`

- 参数：`scene` = `comment`（评论）| `NOTE_COMMENT`（笔记评论）| 空串。
  - 空串时页面不传 `scene`；路由内部 `String(query.scene || 'comment')` 归一为 `comment`，实测与 `scene=comment` 结果一致。
- 返回：`{code:200, data:{emojiGroups:[{id, name, tabIconId, showIconId, titleIconId, groupType, edit, using, spanCount, uiStyle, type}]}}`。
- 实测：
  - `scene=comment` → **9 组**：`925002 小黄脸表情`、`-1 Emoji`、`916003 云朵表情`、`-2 多多西西`、`-3 音乐人表情`、`175001 黑胶VIP表情`、`177001 光遇`、`178001 歌名歌词`、`221001 蛋仔派对`。
  - `scene=NOTE_COMMENT` → **12 组**：在上面 9 组之外增加 `6527887 初音未来的碎碎念`、`6530887 提摩西小队`、`6521887 EveOneCat`。
  - 空串 → 9 组（同 `comment`）。
- 注意点：
  - `id` 可以是**负数**（`-1` / `-2` / `-3`），传给 `bff/home/detail` 时按字符串原样传即可。
  - `tabIconId` / `showIconId` 是大整数字符串；`titleIconId` 可能为 `0`；部分组没有 `tabIconId`（如 `-1`）。
  - 页面 chip 的 `title` 里附带 `spanCount / uiStyle / type` 便于对照。

### 7. `GET /social/emoji/bff/home/detail`

- 参数：`groupId`（用 `bff/home/groups` 返回的 `id`）、`type=0`、`scene`（同上，页面**总是显式传 `type=0`**）。
- 返回：`{code:200, data:{emojis:[{emojiId, emojiGroupId, emojiName, name, emojiImgUrl, picId, picIdStr, format, width, height, vip, vipMessage, vipUrl}]}}`。
  - 注意是 `data.emojis`，不是 `data` 数组。
- 实测：
  - `emojiImgUrl` **全部为 `null`**（`bff/home/*` 链路），必须用 `picIdStr` 拼 URL；`picIdStr` / `picId` 是精确字符串。
  - 各分组详情数量：`925002`→47、`916003`→34、`175001`→26、`177001`→10、`178001`→16、`221001`→16；`-1` / `-2` / `-3` 以及仅 `NOTE_COMMENT` 出现的三个组 → **0 项**（接口本身返回空数组，不是加载失败；页面显示空态提示）。
  - VIP 字段（实测 `bff/home/all` 全量 149 项，各分组详情同规律）：`vip` 取值为 `-1`（81 项）/ `100`（67 项）/ `null`（1 项）；**所有项都带 `vipMessage`**「此表情为黑胶VIP专享，开通VIP畅享」；`vip=100` 的组还有 `vipUrl`（`orpheus://rnpage?...`）。页面用 `VIP` 徽标（`title` 显示完整 `vipMessage` 与 `vip` 值），并在分组详情顶部动态统计 `x/y 项带 vipMessage；vip 取值 …`。
  - 例：`925002` 首项 `{emojiId:"109951173244080531", emojiGroupId:"925002", emojiName:"装可爱", name:"装可爱", emojiImgUrl:null, picId:"109951173244080531", picIdStr:"109951173244080531", format:"jpg", width:700, height:700, vip:-1, vipMessage:"此表情为黑胶VIP专享，开通VIP畅享", vipUrl:""}`。
- 注意点：`vip` 不是布尔值，别用 `vip === 1` 判断；`vipMessage` 才是稳定可展示的会员提示。`emojiImgUrl` 为 null 时若误用 `picId`（数字）会精度丢失导致 404。

### 8. `GET /social/emoji/bff/home/all`

- 参数：无（可带 cookie/timestamp）。
- 返回：`{code:200, data:{emojis:[...]}}`，**是 `data.emojis`（实测 149 项）**，不是 `data` 直接为数组。
- 字段：`{emojiId, emojiGroupId, emojiName, name, emojiImgUrl, picId, format, width, height, vip, vipMessage, vipUrl}`。
  - 实测：`emojiImgUrl` 为 `null`；`picId` 是精确字符串；与 `bff/home/detail` 不同，**没有 `picIdStr` 字段**；`emojiGroupId` 为 `null`。
  - 例：首项 `emojiId="109951173244080531"`、`emojiName="装可爱"`、`picId="109951173244080531"`、`format="jpg"`、`width=700, height=700`。
- 页面用途：3.2 的 `[表情名]` 文本表情字典。点「加载 / 刷新表情字典」后拉取；客户端按 `emojiName` 过滤（149 项全部渲染或按上限 300 项）；每项可复制 `[emojiName]`（如 `[装可爱]`），用于官方文本表情写法。
- 注意点：别把 `emojiName` 与 `name` 混为必填；页面按 `emojiName || name` 取。`picId` 只当字符串用（`emojiImageUrl` 在无 `picIdStr` 时使用字符串 `picId`）。

### 9. `GET /comment/expression/list`

- 参数：`updateTime=0`（可带 cookie/timestamp）。
- 返回：`{code:200, data:{expressions:[{id, name, artistId, tabIconId, showIconId, picIds, albumId, enable, activityInterestId, startUsingText}], updateTime}}`。
- 实测：
  - 8 组（`picIds` 数量）：`6529887 初音未来的碎碎念`(16)、`4011258 测试一起听表情`(8)、`116002 华晨宇`(8)、`2321505 房东的猫-酒馆`(8)、`115002 毛不易`(8)、`2320505 裘德-酒馆`(8)、`9001 王嘉尔`(8)、`8001 Lover`(8)。
  - `enable` **全部为 `false`**；**不要拿它过滤**（页面展示全部 8 组，并在区块说明里注明）。
  - `picIds` 是 picId 字符串数组，没有 `format` 字段；页面统一按 `jpg` 拼 URL（实测扩展名不影响取图内容）。
  - `startUsingText` 实测为「关注艺人并启用」；`updateTime` 是响应字段，请求参数固定 `updateTime=0`。
- 页面行为：每组展示 `name` + 前 8 张图；`picIds.length > 8` 时提供「展开全部（n 张）/ 收起（只显示前 8 张）」，展开不发请求。每组元信息显示 `id / artistId / picIds n 张 / enable / 已显示 n 张`。

---

## picId → 图片 URL 算法（`js/pic-id.mjs`）

网易云图片 CDN 的路径不是直接用 picId 拼的，必须：

1. 取固定 magic 串 `PIC_ID_MAGIC = '3go8&$8*3*3h0k(2)2'`；
2. 对 picId 字符串逐字节 XOR：`xored[i] = picId.charCodeAt(i) ^ magic.charCodeAt(i % magic.length)`；
3. 对 XOR 出的字节做 **MD5**（16 字节）——浏览器 `crypto.subtle` 不支持 MD5，所以 `pic-id.mjs` 内置纯 JS 实现（RFC 1321，常量表写死）；
4. 对 16 字节做 base64，再把 `/` 换成 `_`、`+` 换成 `-`（**保留 `=`**）；
5. 拼成 `https://p1.music.126.net/<hash>/<picIdStr>.<format>`。

```js
// 实测示例（本模块输出与上游 emojiImgUrl 逐字符一致）
picIdToUrl('109951169239830280', 'gif')
// => https://p1.music.126.net/m9zrYAzPbeN32fs7EulF9g==/109951169239830280.gif
// 上游 detail/page 直接给的是：
//    http://p1.music.126.net/m9zrYAzPbeN32fs7EulF9g==/109951169239830280.gif

picIdToUrl('109951174580578498', 'jpg')
// hash = rduT0ar8JBU2tuq_M-E_RA==
// => https://p1.music.126.net/rduT0ar8JBU2tuq_M-E_RA==/109951174580578498.jpg
```

注意点（都已体现在实现里）：

- **不要用数字 `picId` 拼 URL**：18 位大整数一旦被 `JSON.parse` 成 number 就被舍入。优先级：`emojiImgUrl` → `picIdStr` → **字符串形式的** `picId`（数字形式直接跳过）。
- `emojiImgUrl` 可能是 `http://`、`//` 或 `null`/空串：页面统一升级为 `https://`（https 部署避免混合内容）；`null`/空串回退 `picIdStr`。
- `format` 先 `toLowerCase()`；`jpeg` 保留；空/非法兜底 `jpg`。
- 实测 `p1` / `p2` / `p3.music.126.net` 等价，扩展名不影响取图内容；本页固定 `p1`，按上游 `format` 拼扩展名。
- 官方表情图片链路**不拼 `?param=`**；需要缩略图才加 `?param=100y100`（`100y-1` 表示不缩放）。`picIdToUrl(id, format, { thumbnail: '100y100' })` 支持，但页面**默认不加**。
- 本页图片 `referrerpolicy="no-referrer"`、`loading="lazy"`、`decoding="async"`；加载失败（onerror）显示「图片加载失败」占位，不阻塞其余内容。
- 自检：`md5Hex` 与 Node `crypto.createHash('md5')` 对比了空串、`abc`、`message digest`、字母表、80 位数字、中英文/emoji、200 组随机串与 `0..255` 字节序列，全部一致；另外把 `groups/detail/page` 实测返回的 `emojiImgUrl` 与算法输出逐字符对比：组 1 的 **210/210** 项 + 组 3001/4001 的 **38/38** 项，共 **248/248 完全一致**；`webp`（如 `.../109951168458398505.webp`）与升级后的 `https://` 图片实测均返回 200。

---

## 「增删改」完整流程

> 写接口需要有效登录 cookie（页面手填，或服务端 `NETEASE_COOKIE`）。建议先看页面顶部登录态是否为「已登录」。以下 `$BASE` 与 `$COOKIE` 按需替换。

### 收藏（把其它组表情加到自定义组）

页面路径：

1. 「一、我的表情」里切到非自定义组（如 `一起听 #3001` 或 `多多西西大表情 #4001`，`edit:false`）；
2. 卡片按钮是「收藏到我的表情」，`title` 显示将调用的接口；
3. 点击 → `GET /social/emoji/collect?emojiId=<emojiId>&emojiGroupId=<组 id>`；
4. 成功后按钮变「已收藏」，toast 显示 `data.toast`（如 `收藏成功`），日志记录「操作 收藏表情 / 操作 收藏成功 / 响应 … result=true toast=…」；
5. 点「自定义表情 #1」分组重新拉取组 1 第一页，即可看到新收藏的表情，`emojiCount.availableNum` 同步增加（点「刷新分组」会保留当前选中的分组，不会自动跳到组 1）。

curl：

```bash
curl -G "$BASE/social/emoji/collect" \
  --data-urlencode "emojiId=3009" \
  --data-urlencode "emojiGroupId=3001" \
  --data-urlencode "cookie=$COOKIE" \
  --data-urlencode "timestamp=$(date +%s)"
```

失败排查：`code=301/需要登录` → cookie 失效/未配置；`emojiId 必须是数字` / `emojiGroupId 必须是数字` → 参数传错（要把 id 当字符串传）；`code=200 + data.result=false` → 看 `data.toast`（可能已收藏或达到上限）；页面也会把错误文案写进状态/toast/日志。

### 删除（从自定义组移除）

页面路径：

1. 切到「自定义表情 #1」（`edit:true`，卡片按钮是「删除」）；
2. 点「删除」→ 浏览器原生 `confirm`（内容含 `emojiId` 与 `GET /social/emoji/cancel?emojiIds=["…"]`）；
3. 确认 → `GET /social/emoji/cancel?emojiIds=["<emojiId>"]`；
4. 成功：toast 显示 `data.toast`，卡片淡出移除，`availableNum` 减 1，「已加载 n 项」更新；日志记录「删除成功」；
5. 取消确认：只记「取消删除」，不发请求。

curl（注意 `emojiIds` 是 JSON 数组字符串，需 URL 编码）：

```bash
curl -G "$BASE/social/emoji/cancel" \
  --data-urlencode 'emojiIds=["3009"]' \
  --data-urlencode "cookie=$COOKIE" \
  --data-urlencode "timestamp=$(date +%s)"
```

失败排查：非自定义组没有删除按钮；若上游返回 `result=false` 会展示 `toast`；删除后若要确认服务端状态，点「刷新当前分组」。

### 上传（本地图片 → NOS → 上游自定义表情）

页面路径：

1. 「二、上传自定义表情」选 png/jpeg/gif；选图后显示预览、文件名、大小与读到的 `宽×高`；不支持的格式/损坏图片会禁用上传并提示原因；
2. 点「上传到自定义表情」→ `FormData`：`imgFile`（文件）、`width`、`height`；`POST /social/emoji/upload?cookie=…&timestamp=…`（不手设 `Content-Type`）；状态显示「上传中…（先传 NOS 拿 picId，再调上游加入自定义表情）」；
3. 成功：展示返回的 `toast / result / emojiMap`，自动切到并刷新「自定义表情」组第一页，清空文件选择（避免误重复上传）；
4. 失败：状态区、toast、日志都给出可读原因（网络错误 / 超时 / 404 路由未就绪 / 上游 `msg` / `result=false` 的 `toast`）。

curl（multipart 示例）：

```bash
curl -X POST "$BASE/social/emoji/upload?cookie=$COOKIE&timestamp=$(date +%s)" \
  -F "imgFile=@./emoji.png" \
  -F "width=300" \
  -F "height=300"
```

说明：上游 `/api/social/emoji/upload` 只收 `imgs`（picId 列表），**不接收文件**；本仓库路由扩展 `imgFile` 后由服务端完成「传 NOS 拿 picId → 调上游」两步。如只想跳过 NOS，也可用 GET 传 `imgs='[{"picId":"...","format":"jpg","width":0,"height":0}]'`（本页不使用该方式）。

失败排查：

| 现象（页面/日志） | 可能原因 |
|---|---|
| `接口不存在（HTTP 404…）` | 上传路由尚未实现/服务未重启（旧版只支持 `imgs`）；或静态服务路径不对 |
| `需要登录（code=301）` / `result=false` | cookie 失效/未填，且服务端未配置 `NETEASE_COOKIE` |
| `不支持的文件类型…` | 选了非 png/jpeg/gif；页面本地拦截，不发请求 |
| `读取图片尺寸失败…` | 图片损坏/不是有效图片；页面本地拦截 |
| `请求超时（90 秒无响应）` | 图片过大或 NOS/上游慢；可换小图重试 |
| 上游风控/格式错误 | 页面原样显示 `msg` / `toast`；以日志里的 `code` 与响应为准 |

---

## 实现细节（便于二次修改）

### `js/api.mjs`

- 所有请求经统一 `request()`：
  - 自动补 `timestamp=Date.now()`、非空 cookie 以 `cookie=` query 带上（空值参数跳过）；
  - 日志里 cookie 打码 `***`；请求/响应/错误日志都带耗时与摘要（`emojiGroups=n`、`emojis=n`、`page={…}`、`emojiCount=a/b`、`result/toast/emojiMap`）；
  - `AbortController` 超时：普通 20s，上传 90s；
  - 大整数安全解析（15 位以上裸整数 → 字符串）；
  - 非 JSON / HTTP 4xx/5xx / 业务 `code !== 200` 统一转 `ApiError`（带 `code` / `status` / `body`），文案优先取 `msg` / `message` / `data.toast`；
  - `collect` / `cancel` / `upload` 额外 `unwrapAction`：`data.result === false` 视为失败并取 `toast` 文案。
- `setLogHandler(fn)` 由 `app.mjs` 注入，把日志写进页面底部；`api.mjs` 不直接碰 DOM。
- 导出与接口一一对应：`userAccount`、`getEmojiGroups`、`getGroupDetailPage`、`collectEmoji`、`cancelEmoji`、`uploadEmoji`、`getBffHomeGroups`、`getBffHomeDetail`、`getBffHomeAll`、`getExpressionList`；cookie 相关：`loadCookieFromStorage` / `getCookie` / `setCookie` / `STORAGE_KEY`。

### `js/pic-id.mjs`

- 纯函数，无 DOM 依赖：`md5` / `md5Hex` / `md5Bytes` / `picIdHash` / `picIdToUrl` / `emojiImageUrl` / `normalizeFormat` / `normalizeImageUrl`；可在浏览器与 Node 22 直接用。

### `js/app.mjs`（状态与竞态）

- 三个状态对象 `mine` / `bff` / `upload` + `dict` / `expr`，各自维护 `seq` 序号：快速切组/切 scene 时旧响应到达会被丢弃，不会串数据。
- 「加载更多」只追加新项（新 DOM 卡片），不重绘已加载卡片；去重 key 为 `String(emojiId ?? picIdStr ?? picId)`。
- 上传过程中禁用文件选择与按钮；「上传成功」的判定基于 `code=200` 且 `result !== false`；刷新组 1 失败不会把上传误报为失败，只在日志/结果卡提示。
- 删除、上传成功刷新、收藏后均只做必要状态更新；删除前 `window.confirm`。
- 复制 `[表情名]` 优先 `navigator.clipboard.writeText`，失败回退临时 `textarea + execCommand('copy')`，再失败提示手动复制。
- 所有接口返回的文本均用 `textContent` / `createTextNode` 渲染，不拼 `innerHTML`。

### `css/style.css`

- 系统字体栈 + CSS 变量；无外链字体/图片/CDN。
- 断点：`≤760px` 顶部/表单/详情头/字典单列堆叠；`≤560px` 表情网格 2 列；`≤360px` 表情网格与表情包单列、卡片横向布局。页面各区块本身始终纵向单列。
- 支持 `prefers-reduced-motion`；`[hidden]{display:none!important}` 保证隐藏态可靠。

---

## 本地验证记录

以下为本页面开发时的自检（只读 + 不触发写接口；写接口留给端到端联调）：

1. **静态检查**：`node --check` 通过 `js/api.mjs`、`js/pic-id.mjs`、`js/app.mjs`。
2. **`pic-id.mjs` 单测**：MD5 与 Node `crypto` 逐项一致（见上文）；`groups/detail/page` 全量 248 项的上游 `emojiImgUrl` 与算法输出逐字符一致（210 + 38）；真实 picId `109951174580578498` 的 hash 与 `crypto` 结果一致。
3. **本地只读接口**（`NETEASE_COOKIE=… PORT=3299 node app.js`）：
   - `/user/account`（确认顶层 `account`/`profile` 形状）；
   - `/social/emoji/groups`（`resourceType=3/2`）；
   - `/social/emoji/groups/detail/page`（组 1 两页游标、3001、4001、`emojiCount`、`page`）；
   - `/social/emoji/bff/home/groups`（`comment` / `NOTE_COMMENT` / 空串）与全部 9 / 12 组 `bff/home/detail`（含空分组）；
   - `/social/emoji/bff/home/all`、`/comment/expression/list`。
4. **headless Chromium（CDP）交互验证，21 项全部 PASS**：
   - 初始只读渲染：3 组 / 50 项（组 1，`210 / 500`）/ 9 组评论表情 / 47 项小黄脸 / 8 组表情包 / 0 个可见错误；
   - 登录态判据（顶层 `account.id`）；
   - 删除按钮：`confirm` 取消 → 只记「取消删除」，**未触发** `cancel` 请求；
   - 加载更多：50 → 100 项、去重后唯一 key 100、`page.more=true` 显示下一页 cursor；
   - 切换「一起听 #3001」：14 项、仅「收藏到我的表情」按钮、`page.more=false`、`emojiCount: 0 / 0`；
   - `resourceType=2` 切换并切回 3（分组与详情重新拉取）；
   - `scene=NOTE_COMMENT`：12 组；「云朵表情 #916003」34 项；`picIdStr` 拼图；空分组 `-1` 优雅显示空态、无错误；
   - `bff/home/all`：被 CDP 拦截时显示可读网络错误 + 重试按钮；解除后重试成功 149 项；搜索「笑」匹配 10 项；
   - `comment/expression/list`：8 组，首组展开 8 → 16 张，图片实际加载；
   - 上传：选 32×24 PNG 读到尺寸并启用按钮/预览（**未点上传按钮**）；选 `.txt` 被本地拦截并给出可读原因；
   - cookie：输入自动写 `localStorage[social_demo_cookie]`；清空后回退服务端 cookie 并恢复登录态；
   - 图片加载：滚动后 `mine-grid` 50/50、`bff-grid` 34/34 图片 `naturalWidth > 0`；
   - 移动端 390px：无横向溢出（`scrollWidth=390`）、cookie 栏纵向、2 列网格；320px 实测单列（网格 1 列、卡片横向布局、`scrollWidth=320` 无溢出）；
   - 浏览器控制台：0 个 JS 异常/错误（favicon 用 `data:,` 避免 404）。
5. **上传 UI 专项（CDP `Fetch` 拦截 mock 响应，不触达真实写接口），10 项全部 PASS**：
   - 拦截到的 `POST /social/emoji/upload?...`：`multipart/form-data; boundary=…`，表单字段 `imgFile`（文件名 `upload-mock-32x24.png`）+ `width=32` + `height=24`，URL 带 `cookie` 与 `timestamp`；
   - 成功响应（`{code:200,data:{toast,result:true,emojiMap:[…]}}`）：展示 `emojiMap` 结果、自动切到并刷新「自定义表情」组（mock `detail/page` 返回 1 项，`emojiCount: 211 / 500`）、清空文件选择并禁用按钮；
   - 失败响应覆盖四种：HTTP 400 + JSON `msg`（显示 `…（code=400）`、恢复按钮、日志记录 code/msg）、HTTP 200 + `data.result=false`（按失败展示 `data.toast`）、HTTP 404 非 JSON HTML（提示「接口不存在（HTTP 404，上传路由可能尚未就绪）」）、非法文件类型（本地拦截，不发请求）；
   - 日志 cookie 打码：请求行显示 `POST /social/emoji/upload?cookie=***&timestamp=…`，日志与页面均不含明文 cookie；
   - 清空 cookie 后回退服务端 `NETEASE_COOKIE` 并恢复登录态；全程无 JS 异常。

**已知未验证项（留给端到端联调）**：

- `GET /social/emoji/collect`、`GET /social/emoji/cancel`、`POST /social/emoji/upload` 的**真实写请求**未在页面自检阶段调用（避免污染账号数据）。其中上传 UI 已用 CDP mock 响应验证了成功/失败/`result:false`/非 JSON 404 与刷新组 1 的完整链路；收藏/删除只验证到按钮渲染、`confirm` 取消不发请求与本地状态逻辑。实际联调时请各点一次并确认：收藏后组 1 出现、删除后组 1 移除、真实上传后组 1 出现且 `emojiMap` 正确。
- 上传路由由本仓库 `module/social_emoji_upload.js` 扩展提供；联调前请确认该路由已实现并重启服务（旧版仅支持 GET `imgs`）。本页面自检时启动的 `node app.js` 进程未加载后续修改，**未**用真实上传路由验证。
- 极端情况（如 210 项全部加载、连续快速删除、超大 GIF、剪贴板权限被拒）未逐一覆盖；代码有对应兜底与日志。
- 未在真实 https 域名下验证；页面把图片统一升级为 https，如遇 CDN 证书/防盗链问题会在卡片显示「图片加载失败」。

### 真实写接口端到端联调（2027-01-02，lead）

用 `NETEASE_COOKIE=… PORT=3250 node app.js` + headless Chromium（CDP）真实点了写接口，全部成功：

1. **收藏**：切「一起听 #3001」→ 首项 `emojiId=3009`（求UP）→ 点「收藏到我的表情」→ 日志 `GET /social/emoji/collect 131ms code=200 result=true toast=收藏成功`；
2. **删除**：切「自定义表情 #1」→ 找到 `id 3009` 卡片 → `confirm` 确认 → `GET /social/emoji/cancel 144ms code=200 result=true toast=删除成功`；
3. **真实上传**：选 32×24 PNG（1.4KB）→ 点上传 → `POST /social/emoji/upload 508ms code=200 result=true toast=成功上传1张表情 emojiMap=[{"emojiId":48356531,"picId":"109951174580656964"}]`；页面自动切到组 1 并刷新：首项变成新 `emojiId=48356531`、`emojiCount: 211 / 500`（原 210）；
4. **清理**：删除上传项（`cancel`）后组 1 回到 `210 / 500`，`3009` 与 `48356531` 均不在组 1；页面无可见错误、控制台 0 JS 错误。

> 说明：第 3 步证明了 `module/social_emoji_upload.js` 的 multipart `imgFile` → NOS → 上游 `social/emoji/upload` 整条链路可用；`docId = picId`，与 `picIdToUrl` 的 hash 一致（详见 `~/ncm_reverse/.../notes/emoji-upload-nos-2027-01-02.md`）。

---

## 已知注意点速查（踩坑清单）

- **`data.emojiGroups`**：`social/emoji/groups` 与 `bff/home/groups` 都是 `data.emojiGroups`（前者兼容 `data` 直接数组）；`bff/home/all`、`bff/home/detail`、`groups/detail/page` 是 `data.emojis`（**不是** `data` 数组）。
- **`picId` 精度**：一律用 `picIdStr` 或字符串 `picId` 拼 URL；不要用数字 `picId`，也不要 `Number()` 转大 id 再转回。
- **`format` 实测值**：`detail/page` 组 1 里出现过 `gif / png / jpg / jpeg / webp`；`normalizeFormat` 会小写并原样拼扩展名（空/非法兜底 `jpg`），扩展名不影响取图内容。
- **`emojiImgUrl` 可能为 null/空串/http**：`detail/page` 是 `http://` 直链，`bff/home/*` 实测全为 `null`；按 `emojiImgUrl → picIdStr → 字符串 picId` 兜底，并升级为 https。
- **`enable` 别当过滤条件**：`comment/expression/list` 的 `enable` 实测全部 `false`，页面展示全部 8 组。
- **`scene` 取值**：`comment`（9 组）/ `NOTE_COMMENT`（12 组）/ 空串（不传参，路由归一为 `comment`，9 组）。
- **`?param=`**：官方表情图片链路不拼；仅缩略图场景可加 `?param=100y100`（`100y-1` 不缩放）；本页不拼。
- **上传是先 NOS 后上游**：multipart 字段 `imgFile` + 宽高；响应 `emojiMap` 大整数为字符串；不要手填 picId。
- **`fetch` 对 4xx/5xx 不抛异常**：必须读 body 的 `code` / `msg`；`code=200` 时写操作仍可能 `data.result=false`。
- **登录态判据**：`/user/account` 的 `account.id` 非空，不是 `code`；且本仓库返回的 `account` 在顶层（页面兼容 `data.account`）。
- **空分组**：`bff/home/detail` 对 `-1/-2/-3` 及仅 `NOTE_COMMENT` 的组返回 `[]`，属于正常数据，不是错误。
- **游标分页**：`size ≤ 50`；`cursor` 取上一页 `page.cursor`；只有 `page.more === true` 才继续。
- **缓存**：页面所有请求带 `timestamp=Date.now()`；不要省略，否则可能读到 `server.js` 2 分钟缓存。
- **粘贴到其它位置**：如果不想让页面自动带 cookie，可把输入框清空，由服务端 `NETEASE_COOKIE` 兜底（页面不会读取/展示服务端 cookie 明文）。
- **安全**：`localStorage` 会持久保存手填 cookie，公共机器用完请点「清空」；页面日志里的 cookie 已打码。

---

## 约束与范围

- 本 demo 只包含 `public/social_demo/` 下的文件；不改动 `module/`、`docs/`、`package.json`、其它 demo。
- 不安装依赖、不新增 npm 包、不引入外部 CDN/字体/库。
- 目录自包含：`public/social_demo/` 整目录复制走即可用（接口路径为同源相对路径，需部署在同源网关/本仓库服务下）。
