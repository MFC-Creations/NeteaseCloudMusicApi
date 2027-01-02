/**
 * 社交表情 Demo 页面逻辑（原生 ESM，无构建、无外部依赖）。
 *
 * 三个区块：
 *   1. 我的表情 / 一起听贴纸：groups → detail/page（游标分页）→ collect / cancel
 *   2. 上传表情：选图读 naturalWidth/Height → multipart POST /social/emoji/upload → 刷新组 1
 *   3. 评论大表情（只读）：bff/home/groups + bff/home/detail、bff/home/all 字典、comment/expression/list
 *
 * 设计约定：
 * - 所有接口调用都走 api.mjs（相对路径、自动 timestamp、cookie 走 query）；
 * - 页面自己只做「状态 → DOM」渲染，不直接 fetch；
 * - 写操作（收藏/删除/上传）只在用户点击按钮时触发，初始化只发只读 GET；
 * - 每个区块都展示所调接口示例；底部日志记录 时间 + 动作 + 结果（请求里的 cookie 打码）。
 */

import {
  MAX_PAGE_SIZE,
  STORAGE_KEY,
  cancelEmoji,
  collectEmoji,
  getBffHomeAll,
  getBffHomeDetail,
  getBffHomeGroups,
  getEmojiGroups,
  getExpressionList,
  getGroupDetailPage,
  getCookie,
  loadCookieFromStorage,
  setCookie,
  setLogHandler,
  uploadEmoji,
  userAccount,
} from './api.mjs'
import { emojiImageUrl, picIdToUrl } from './pic-id.mjs'

// ── 常量 ─────────────────────────────────────────────────────

const MINE_PAGE_SIZE = MAX_PAGE_SIZE
const EXPR_PREVIEW_COUNT = 8
const LOG_LIMIT = 400
const DICT_MAX_RENDER = 300

const SUPPORTED_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif'])
const SUPPORTED_EXT_RE = /\.(png|jpe?g|gif)$/i

const LOG_LEVEL_LABELS = {
  request: '请求',
  response: '响应',
  error: '错误',
  action: '操作',
}

// ── 状态 ─────────────────────────────────────────────────────

const mine = {
  resourceType: 3,
  groups: [],
  groupsLoading: false,
  groupsError: '',
  groupId: null,
  group: null,
  emojis: [],
  seen: new Set(),
  cursor: '',
  more: false,
  emojiCount: null,
  loading: false,
  loadingMore: false,
  error: '',
  seq: 0,
}

const bff = {
  scene: 'comment',
  groups: [],
  groupsLoading: false,
  groupsError: '',
  groupId: null,
  group: null,
  emojis: [],
  loading: false,
  error: '',
  seq: 0,
}

const upload = {
  file: null,
  objectUrl: '',
  width: 0,
  height: 0,
  dimsReady: false,
  uploading: false,
  error: '',
}

const dict = {
  loaded: false,
  loading: false,
  emojis: [],
  error: '',
  query: '',
}

const expr = {
  loaded: false,
  loading: false,
  groups: [],
  updateTime: null,
  expanded: new Set(),
  error: '',
}

/** 本次会话里已收藏成功的表情 key（避免重复点击；刷新页面后重置）。 */
const collectedKeys = new Set()

// ── 小工具 ───────────────────────────────────────────────────

const $id = (id) => document.getElementById(id)

/** 创建元素：支持 class / text / attrs / dataset / on / 其它属性，子节点自动转文本节点。 */
function el(tag, options = {}, ...children) {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(options || {})) {
    if (value === undefined || value === null || value === false) continue
    if (key === 'class') node.className = value
    else if (key === 'text') node.textContent = value
    else if (key === 'dataset') Object.assign(node.dataset, value)
    else if (key === 'on') {
      for (const [event, handler] of Object.entries(value)) {
        if (typeof handler === 'function') node.addEventListener(event, handler)
      }
    } else if (key === 'attrs') {
      for (const [attr, attrValue] of Object.entries(value)) {
        if (attrValue === undefined || attrValue === null || attrValue === false) continue
        node.setAttribute(attr, attrValue === true ? '' : String(attrValue))
      }
    } else {
      node.setAttribute(key, value === true ? '' : String(value))
    }
  }
  appendChildren(node, children)
  return node
}

function appendChildren(node, children) {
  for (const child of children) {
    if (child === undefined || child === null || child === false) continue
    if (Array.isArray(child)) {
      appendChildren(node, child)
      continue
    }
    if (child instanceof Node) node.append(child)
    else node.append(document.createTextNode(String(child)))
  }
}

function setChildren(node, ...children) {
  node.replaceChildren()
  appendChildren(node, children)
  return node
}

function formatClock(date = new Date()) {
  const pad = (value, length = 2) => String(value).padStart(length, '0')
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`
}

function formatBytes(bytes) {
  const n = Number(bytes)
  if (!Number.isFinite(n) || n < 0) return '?'
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / (1024 * 1024)).toFixed(2)} MB`
}

/** 统一错误文案：业务 code 不是 200 时补上 code 方便排查。 */
function errText(error) {
  if (!error) return '未知错误'
  const base = error.message || String(error)
  const code = error.code
  if (code !== undefined && code !== null && String(code) !== '200' && !base.includes(`code=${code}`)) {
    return `${base}（code=${code}）`
  }
  return base
}

function emojiKey(item) {
  if (!item || typeof item !== 'object') return ''
  const raw = item.emojiId ?? item.picIdStr ?? item.picId ?? ''
  return raw === undefined || raw === null ? '' : String(raw).trim()
}

function emojiMeta(item) {
  const fmt = item && item.format ? String(item.format).toLowerCase() : ''
  const width = Number(item && item.width)
  const height = Number(item && item.height)
  const dims = Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0 ? `${width}×${height}` : ''
  return [fmt, dims].filter(Boolean).join(' · ') || '—'
}

// ── 日志 ─────────────────────────────────────────────────────

function appendLog(level, text) {
  const list = $id('log-list')
  const count = $id('log-count')
  if (!list) return
  const row = el(
    'div',
    { class: `log-row log-row-${level}` },
    el('span', { class: 'log-time', text: formatClock() }),
    el('span', { class: `log-tag log-tag-${level}`, text: LOG_LEVEL_LABELS[level] || level }),
    el('span', { class: 'log-text', text: String(text ?? '') }),
  )
  list.append(row)
  while (list.children.length > LOG_LIMIT) list.firstElementChild.remove()
  list.scrollTop = list.scrollHeight
  if (count) count.textContent = `共 ${list.children.length} 条`
}

function logAction(text) {
  appendLog('action', text)
}

// ── Toast ────────────────────────────────────────────────────

function showToast(message, kind = 'info', ttl = 4200) {
  const container = $id('toast-container')
  if (!container) return
  const node = el('div', { class: `toast toast-${kind}`, attrs: { role: 'status' } }, String(message))
  container.append(node)
  const remove = () => {
    node.classList.add('toast-out')
    setTimeout(() => node.remove(), 260)
  }
  setTimeout(remove, ttl)
}

// ── 图片缩略图（统一处理空 URL / 加载失败 / 新窗口看原图）──────

function makeThumb(url, alt, { className = 'emoji-thumb' } = {}) {
  const wrap = el('div', { class: className })
  if (!url) {
    wrap.append(el('div', { class: 'img-fallback', attrs: { role: 'img', 'aria-label': alt || '无图片' } }, '无图'))
    return wrap
  }
  const img = el('img', {
    attrs: {
      src: url,
      alt: alt || '表情图片',
      loading: 'lazy',
      decoding: 'async',
      referrerpolicy: 'no-referrer',
    },
  })
  img.addEventListener('error', () => {
    img.replaceWith(el('div', { class: 'img-fallback', attrs: { role: 'img', 'aria-label': `${alt || '图片'}加载失败` } }, '图片加载失败'))
  })
  const link = el(
    'a',
    {
      class: 'thumb-link',
      attrs: {
        href: url,
        target: '_blank',
        rel: 'noopener noreferrer',
        title: `新窗口查看原图${alt ? `：${alt}` : ''}`,
      },
    },
    img,
  )
  wrap.append(link)
  return wrap
}

// ── 通用 UI 片断 ─────────────────────────────────────────────

function makePlaceholder(content, { error = false, onRetry, retryText = '重试' } = {}) {
  const box = el('div', { class: `placeholder${error ? ' placeholder-error' : ''}` }, content)
  if (typeof onRetry === 'function') {
    box.append(el('button', { class: 'btn btn-sm', attrs: { type: 'button' }, on: { click: onRetry } }, retryText))
  }
  return box
}

function setChipsMessage(container, message, { error = false, onRetry } = {}) {
  const box = el('div', { class: `chips-message${error ? ' chips-message-error' : ''}` }, message)
  if (typeof onRetry === 'function') {
    box.append(el('button', { class: 'btn btn-sm', attrs: { type: 'button' }, on: { click: onRetry } }, '重试'))
  }
  setChildren(container, box)
}

/**
 * 渲染分组按钮（chip）。分组字段来自上游，`edit:true` 表示自定义组（可删除）。
 */
function renderChips(container, groups, { activeId, onSelect, titleFn }) {
  container.replaceChildren()
  for (const group of groups) {
    const active = activeId !== null && activeId !== undefined && String(group.id) === String(activeId)
    const name = String(group.name || group.id || '未命名分组')
    const chip = el(
      'button',
      {
        class: `chip${active ? ' chip-active' : ''}`,
        attrs: {
          type: 'button',
          'aria-pressed': active ? 'true' : 'false',
          title: typeof titleFn === 'function' ? titleFn(group) : `分组 id=${group.id}`,
        },
        dataset: { groupId: String(group.id) },
      },
      el('span', { class: 'chip-name', text: name }),
      el('span', { class: 'chip-id', text: `#${group.id}` }),
    )
    if (group.edit === true) {
      chip.append(el('span', { class: 'chip-tag', attrs: { title: 'edit:true：自定义组，可删除表情' } }, '自定义'))
    }
    if (group.using === true) chip.append(el('span', { class: 'chip-tag chip-tag-using', attrs: { title: 'using:true' } }, '使用中'))
    chip.addEventListener('click', () => onSelect(group))
    container.append(chip)
  }
}

function showInlineError(target, text, onRetry) {
  setChildren(
    target,
    el('span', { text: text }),
    typeof onRetry === 'function'
      ? el('button', { class: 'btn btn-sm', attrs: { type: 'button' }, on: { click: onRetry } }, '重试')
      : null,
  )
  target.hidden = false
}

function hideInlineError(target) {
  target.hidden = true
  target.replaceChildren()
}

// ── 登录态 / cookie ──────────────────────────────────────────

function setAuthBadge(kind, text) {
  const badge = $id('auth-badge')
  if (!badge) return
  badge.className = `badge badge-${kind}`
  badge.textContent = text
}

function updateCookieHint() {
  const hint = $id('cookie-hint')
  if (!hint) return
  const value = getCookie()
  if (value) {
    hint.textContent = `已填 cookie（${value.length} 字符），自动保存到 localStorage[${STORAGE_KEY}]；请求会带 cookie=…（日志里打码为 ***）。`
  } else {
    hint.textContent = `未填 cookie：请求不带 cookie，由服务端用 NETEASE_COOKIE 兜底；填写后自动保存到 localStorage[${STORAGE_KEY}]。`
  }
}

async function refreshAuth() {
  setAuthBadge('neutral', '登录态：检查中…')
  try {
    const body = await userAccount()
    const data = body && typeof body === 'object' && body.data && typeof body.data === 'object' ? body.data : {}
    // 实测本仓库 /user/account 把 account / profile 放在顶层（不包一层 data）；这里两种形状都兼容。
    const account = data.account || (body && body.account) || null
    const profile = data.profile || (body && body.profile) || null
    const id = account && account.id !== undefined && account.id !== null ? String(account.id).trim() : ''
    if (id) {
      const anonymous = account.anonymousUser === true || account.anonimousUser === true
      const nickname = profile && profile.nickname ? ` · ${profile.nickname}` : ''
      setAuthBadge(anonymous ? 'warn' : 'ok', `已登录${anonymous ? '（匿名/游客）' : ''}${nickname} · id=${id}`)
      logAction(
        `登录态：已登录（account.id=${id}${anonymous ? '，匿名/游客' : ''}${profile && profile.nickname ? `，nickname=${profile.nickname}` : ''}）`,
      )
    } else {
      setAuthBadge('warn', '未登录（/user/account 没有 account.id）')
      logAction('登录态：未登录（account.id 为空；可填写 cookie，或确认服务端 NETEASE_COOKIE 已配置）')
    }
  } catch (error) {
    // 失败详情已由 api.mjs 记入日志
    setAuthBadge('err', `登录态检查失败：${errText(error)}`)
  }
}

function handleCookieInput() {
  setCookie($id('cookie-input').value)
  updateCookieHint()
}

async function handleSaveCookie() {
  const value = setCookie($id('cookie-input').value)
  updateCookieHint()
  logAction(`保存 cookie（${value ? `${value.length} 字符` : '空'}）并检查登录态；已写入 localStorage[${STORAGE_KEY}]`)
  showToast(value ? 'cookie 已保存，正在检查登录态…' : '已清空 cookie，将使用服务端 NETEASE_COOKIE 兜底', 'info', 2600)
  await refreshAuth()
}

async function handleClearCookie() {
  setCookie('')
  $id('cookie-input').value = ''
  updateCookieHint()
  logAction(`清空 cookie（已移除 localStorage[${STORAGE_KEY}]），重新检查登录态`)
  showToast('已清空 cookie', 'info')
  await refreshAuth()
}

// ── 一、我的表情 / 一起听贴纸 ────────────────────────────────

function mineEmojiName(emoji, editable) {
  const name = emoji && typeof emoji.emojiName === 'string' ? emoji.emojiName.trim() : ''
  if (name) return name
  // emojiName 为空：自定义组显示 (自定义)，其它组退回 emojiId
  if (editable) return '(自定义)'
  const id = emoji && emoji.emojiId !== undefined && emoji.emojiId !== null ? String(emoji.emojiId) : ''
  return id ? `表情 ${id}` : '(未命名)'
}

function renderMineGroups({ loading = false } = {}) {
  const container = $id('mine-groups')
  if (!container) return
  if (loading) {
    setChipsMessage(container, `加载分组中（GET /social/emoji/groups?resourceType=${mine.resourceType}）…`)
    return
  }
  if (mine.groupsError) {
    setChipsMessage(container, `分组加载失败：${mine.groupsError}`, { error: true, onRetry: () => loadMineGroups() })
    return
  }
  if (!mine.groups.length) {
    setChipsMessage(container, '接口没有返回分组')
    return
  }
  renderChips(container, mine.groups, {
    activeId: mine.groupId,
    onSelect: (group) => handleMineGroupClick(group),
    titleFn: (group) =>
      `id=${group.id} · groupType=${group.groupType ?? '?'} · edit=${group.edit === true} · using=${group.using === true}`,
  })
}

function renderMineGroupHeader() {
  const titleEl = $id('mine-group-title')
  const badgesEl = $id('mine-group-badges')
  const apiEl = $id('mine-detail-api')
  if (!titleEl || !badgesEl) return
  const group = mine.group
  if (!group) {
    titleEl.textContent = mine.groups.length ? '请选择一个分组' : '暂无分组'
    badgesEl.replaceChildren()
    if (apiEl) apiEl.textContent = `GET /social/emoji/groups/detail/page?emojiGroupId=1&cursor=&size=${MINE_PAGE_SIZE}`
    return
  }
  titleEl.textContent = String(group.name || group.id)
  const badges = [el('span', { class: 'badge badge-neutral', text: `id ${group.id}` })]
  if (group.edit === true) {
    badges.push(el('span', { class: 'badge badge-custom', attrs: { title: 'edit:true：自定义组，每项可删除' } }, 'editable · 可删除'))
  } else {
    badges.push(el('span', { class: 'badge badge-neutral', attrs: { title: 'edit:false：只读分组，每项可收藏到自定义组' } }, '只读 · 可收藏'))
  }
  if (group.groupType !== undefined) badges.push(el('span', { class: 'badge badge-neutral', text: `groupType ${group.groupType}` }))
  setChildren(badgesEl, ...badges)
  if (apiEl) {
    apiEl.textContent = `GET /social/emoji/groups/detail/page?emojiGroupId=${group.id}&cursor=&size=${MINE_PAGE_SIZE}`
  }
}

function renderMineCounts() {
  const quota = $id('mine-quota')
  const loaded = $id('mine-loaded')
  if (!quota || !loaded) return
  if (!mine.group) {
    quota.textContent = ''
    quota.title = ''
    loaded.textContent = ''
    return
  }
  const count = mine.emojiCount
  if (count && typeof count === 'object') {
    quota.textContent = `emojiCount: ${count.availableNum ?? '?'} / ${count.totalLimitNum ?? '?'}`
    quota.title = `availableNum=${count.availableNum}，totalLimitNum=${count.totalLimitNum}（自定义组计入上限；非自定义组实测为 0 / 0）`
  } else {
    quota.textContent = 'emojiCount: —'
    quota.title = ''
  }
  loaded.textContent = mine.loading ? '加载中…' : `已加载 ${mine.emojis.length} 项`
}

function renderMineFooter({ failedMore = false } = {}) {
  const wrap = $id('mine-more-wrap')
  const button = $id('mine-more')
  const hint = $id('mine-more-hint')
  const errorEl = $id('mine-more-error')
  if (!wrap || !button || !hint || !errorEl) return
  if (!mine.group) {
    wrap.hidden = true
    return
  }
  wrap.hidden = false
  if (mine.loadingMore) {
    button.hidden = false
    button.disabled = true
    button.textContent = '加载更多…'
    hint.textContent = '正在请求下一页（追加并去重）…'
  } else if (mine.more) {
    button.hidden = false
    button.disabled = false
    button.textContent = failedMore ? '重试加载更多' : '加载更多'
    hint.textContent = `page.more=true，下一页 cursor=${mine.cursor || '(空)'}`
  } else {
    button.hidden = true
    button.disabled = true
    button.textContent = '加载更多'
    if (mine.loading) hint.textContent = '加载中…'
    else if (mine.emojis.length) hint.textContent = `已全部加载（${mine.emojis.length} 项，page.more=false）`
    else hint.textContent = ''
  }
  if (failedMore && mine.error) {
    errorEl.hidden = false
    errorEl.textContent = `加载更多失败：${mine.error}`
  } else {
    errorEl.hidden = true
    errorEl.textContent = ''
  }
}

function makeMineCard(emoji, group) {
  const editable = group && group.edit === true
  const name = mineEmojiName(emoji, editable)
  const url = emojiImageUrl(emoji)
  const key = emojiKey(emoji)
  const meta = emojiMeta(emoji)
  const emojiId = emoji && emoji.emojiId !== undefined && emoji.emojiId !== null ? String(emoji.emojiId) : ''
  const groupId = emoji && emoji.emojiGroupId !== undefined && emoji.emojiGroupId !== null ? String(emoji.emojiGroupId) : String(group.id)

  const actions = el('div', { class: 'emoji-actions' })
  let actionButton = null
  if (editable) {
    actionButton = el(
      'button',
      {
        class: 'btn btn-sm btn-danger',
        attrs: {
          type: 'button',
          title: `GET /social/emoji/cancel?emojiIds=${JSON.stringify([emojiId])}&timestamp=…`,
        },
      },
      '删除',
    )
    actions.append(actionButton)
  } else {
    const collected = collectedKeys.has(key)
    actionButton = el(
      'button',
      {
        class: `btn btn-sm${collected ? ' btn-ok' : ''}`,
        attrs: {
          type: 'button',
          'aria-pressed': collected ? 'true' : 'false',
          title: `GET /social/emoji/collect?emojiId=${emojiId}&emojiGroupId=${groupId}&timestamp=…`,
        },
      },
      collected ? '已收藏' : '收藏到我的表情',
    )
    if (collected) actionButton.disabled = true
    actions.append(actionButton)
  }

  const card = el(
    'article',
    {
      class: 'emoji-card',
      dataset: { emojiKey: key },
    },
    makeThumb(url, name),
    el(
      'div',
      { class: 'emoji-body' },
      el('div', { class: 'emoji-name', attrs: { title: name } }, name),
      el('div', { class: 'emoji-meta' }, meta),
      el('div', { class: 'emoji-id', attrs: { title: `emojiId=${emojiId}（大整数以字符串展示，避免精度丢失）` } }, emojiId ? `id ${emojiId}` : ''),
      actions,
    ),
  )

  if (actionButton) {
    if (editable) {
      actionButton.addEventListener('click', () => handleDeleteMine(emoji, card, actionButton))
    } else {
      actionButton.addEventListener('click', () => handleCollectMine(emoji, group, actionButton))
    }
  }
  return card
}

function renderMineDetail({ loading = false, failed = false } = {}) {
  renderMineGroupHeader()
  const grid = $id('mine-grid')
  if (!grid) return
  grid.replaceChildren()
  if (!mine.group) {
    grid.append(
      makePlaceholder(
        mine.groupsLoading
          ? '加载分组中…'
          : mine.groupsError
            ? '分组加载失败，见上方错误'
            : mine.groups.length
              ? '请选择上面的分组'
              : '暂无分组',
      ),
    )
  } else if (loading) {
    grid.append(makePlaceholder(`加载「${mine.group.name || mine.group.id}」第一页（size=${MINE_PAGE_SIZE}）…`))
  } else if (failed) {
    grid.append(makePlaceholder(`加载失败：${mine.error || '未知错误'}`, { error: true, onRetry: () => fetchMinePage({ reset: true }) }))
  } else if (!mine.emojis.length) {
    grid.append(makePlaceholder(`该分组暂无表情（接口返回 0 项）。`))
  } else {
    for (const emoji of mine.emojis) grid.append(makeMineCard(emoji, mine.group))
  }
  renderMineCounts()
  renderMineFooter()
}

function appendMineCards(fresh) {
  if (!fresh.length) return
  const grid = $id('mine-grid')
  if (!grid) return
  for (const node of grid.querySelectorAll('.placeholder')) node.remove()
  for (const emoji of fresh) grid.append(makeMineCard(emoji, mine.group))
}

async function loadMineGroups() {
  mine.seq += 1
  mine.groupsLoading = true
  mine.groupsError = ''
  mine.loading = false
  mine.loadingMore = false
  renderMineGroups({ loading: true })
  renderMineFooter()
  try {
    const { groups } = await getEmojiGroups({ resourceType: mine.resourceType })
    mine.groups = groups
    mine.groupsLoading = false
    mine.groupsError = ''
    if (!groups.length) {
      mine.groupId = null
      mine.group = null
      mine.emojis = []
      mine.seen = new Set()
      mine.cursor = ''
      mine.more = false
      mine.emojiCount = null
      mine.error = ''
      renderMineGroups()
      renderMineDetail()
      showToast('接口没有返回任何分组（data.emojiGroups 为空）', 'warn')
      return
    }
    renderMineGroups()
    const keep = mine.groupId !== null && groups.some((g) => String(g.id) === String(mine.groupId))
    const target = keep ? mine.groupId : groups[0].id
    await selectMineGroup(target)
  } catch (error) {
    mine.groups = []
    mine.groupsLoading = false
    mine.groupsError = errText(error)
    mine.groupId = null
    mine.group = null
    mine.emojis = []
    mine.seen = new Set()
    mine.cursor = ''
    mine.more = false
    mine.emojiCount = null
    mine.error = ''
    renderMineGroups()
    renderMineDetail()
    showToast(`加载分组失败：${mine.groupsError}`, 'error', 6000)
  }
}

async function selectMineGroup(groupId) {
  const group = mine.groups.find((g) => String(g.id) === String(groupId))
  if (!group) return
  mine.groupId = String(group.id)
  mine.group = group
  renderMineGroups()
  renderMineGroupHeader()
  return fetchMinePage({ reset: true })
}

async function fetchMinePage({ reset }) {
  const group = mine.group
  if (!group) return false
  if (!reset && (mine.loadingMore || !mine.more)) return false
  const seq = ++mine.seq
  const groupKey = String(group.id)

  if (reset) {
    mine.loading = true
    mine.loadingMore = false
    mine.error = ''
    mine.emojis = []
    mine.seen = new Set()
    mine.cursor = ''
    mine.more = false
    mine.emojiCount = null
    renderMineDetail({ loading: true })
  } else {
    mine.loadingMore = true
    mine.error = ''
    renderMineFooter()
  }

  try {
    const result = await getGroupDetailPage({
      emojiGroupId: group.id,
      cursor: reset ? '' : mine.cursor,
      size: MINE_PAGE_SIZE,
    })
    if (seq !== mine.seq || String(mine.group && mine.group.id) !== groupKey) return false

    const fresh = []
    for (const emoji of result.emojis) {
      const key = emojiKey(emoji)
      if (!key || mine.seen.has(key)) continue
      mine.seen.add(key)
      mine.emojis.push(emoji)
      fresh.push(emoji)
    }
    mine.cursor = result.page.cursor || ''
    mine.more = result.page.more === true
    if (result.emojiCount) mine.emojiCount = result.emojiCount
    mine.error = ''
    mine.loading = false
    mine.loadingMore = false

    if (reset) {
      renderMineDetail({ loading: false })
    } else {
      appendMineCards(fresh)
      renderMineCounts()
      renderMineFooter()
      if (!fresh.length && mine.more) {
        logAction(`加载更多：本页 ${result.emojis.length} 项全部与已加载项重复（已去重），仍可继续加载`)
      }
    }
    return true
  } catch (error) {
    if (seq !== mine.seq || String(mine.group && mine.group.id) !== groupKey) return false
    mine.loading = false
    mine.loadingMore = false
    mine.error = errText(error)
    if (reset) {
      mine.emojis = []
      mine.seen = new Set()
      renderMineDetail({ failed: true })
    } else {
      renderMineFooter({ failedMore: true })
    }
    showToast(`加载表情失败：${mine.error}`, 'error', 6000)
    return false
  }
}

async function handleMineGroupClick(group) {
  logAction(`选择分组：「${group.name}」（id=${group.id}${group.edit === true ? '，edit:true 可删除' : ''}）`)
  await selectMineGroup(group.id)
}

async function handleMineRefreshGroups() {
  logAction(`刷新分组列表（GET /social/emoji/groups?resourceType=${mine.resourceType}）`)
  await loadMineGroups()
}

async function handleMineRefresh() {
  if (!mine.group) {
    showToast('还没有选中分组', 'warn')
    return
  }
  logAction(`刷新当前分组第一页：「${mine.group.name}」（id=${mine.group.id}）`)
  await fetchMinePage({ reset: true })
}

async function handleMineMore() {
  if (!mine.group) return
  if (mine.loadingMore) return
  if (!mine.more) {
    showToast('没有更多了（page.more=false）', 'info')
    return
  }
  logAction(`加载更多：「${mine.group.name}」cursor=${mine.cursor || '(空)'}（追加去重）`)
  await fetchMinePage({ reset: false })
}

async function handleResourceTypeChange() {
  const select = $id('resource-type')
  const next = Number(select.value) || 3
  if (next === mine.resourceType) return
  mine.resourceType = next
  mine.groupId = null
  mine.group = null
  mine.emojis = []
  mine.seen = new Set()
  mine.cursor = ''
  mine.more = false
  mine.emojiCount = null
  mine.error = ''
  logAction(`切换 resourceType=${next}（${next === 3 ? '3 = 一起听房间' : '2 = 私信'}），重新加载分组`)
  await loadMineGroups()
}

async function handleCollectMine(emoji, group, button) {
  const key = emojiKey(emoji)
  const emojiId = emoji && emoji.emojiId !== undefined && emoji.emojiId !== null ? String(emoji.emojiId) : ''
  const emojiGroupId =
    emoji && emoji.emojiGroupId !== undefined && emoji.emojiGroupId !== null
      ? String(emoji.emojiGroupId)
      : String(group.id)
  if (!emojiId) {
    showToast('该表情缺少 emojiId，无法收藏', 'error')
    return
  }
  const originalText = button.textContent
  button.disabled = true
  button.textContent = '收藏中…'
  logAction(`收藏表情：emojiId=${emojiId} emojiGroupId=${emojiGroupId}（来自「${group.name}」）`)
  try {
    const data = await collectEmoji({ emojiId, emojiGroupId })
    collectedKeys.add(key)
    button.textContent = '已收藏'
    button.classList.add('btn-ok')
    button.disabled = true
    button.setAttribute('aria-pressed', 'true')
    button.title = `已收藏：GET /social/emoji/collect?emojiId=${emojiId}&emojiGroupId=${emojiGroupId}`
    const msg = data && typeof data.toast === 'string' && data.toast ? data.toast : '收藏成功'
    showToast(`${msg}（已加入「自定义表情」，点该分组即可看到）`, 'success')
    logAction(`收藏成功：emojiId=${emojiId} · ${msg}；切到「自定义表情」组会重新拉取详情`)
  } catch (error) {
    const message = errText(error)
    if (/已收藏|已经收藏|已存在|重复/.test(message)) {
      // 上游认为已经收藏过：按「已收藏」处理，避免误导
      collectedKeys.add(key)
      button.textContent = '已收藏'
      button.classList.add('btn-ok')
      button.disabled = true
      button.setAttribute('aria-pressed', 'true')
      showToast(message, 'info')
      logAction(`收藏状态：emojiId=${emojiId} 已在自定义组（${message}）`)
    } else {
      button.disabled = false
      button.textContent = originalText
      showToast(`收藏失败：${message}`, 'error', 6000)
      logAction(`收藏失败：emojiId=${emojiId} · ${message}`)
    }
  }
}

async function handleDeleteMine(emoji, card, button) {
  const emojiId = emoji && emoji.emojiId !== undefined && emoji.emojiId !== null ? String(emoji.emojiId) : ''
  if (!emojiId) {
    showToast('该表情缺少 emojiId，无法删除', 'error')
    return
  }
  const group = mine.group
  const groupKey = String(group && group.id)
  const groupName = (group && group.name) || '自定义表情'
  const key = emojiKey(emoji)
  const confirmText = [
    `确定从「${groupName}」删除这个表情吗？`,
    '',
    `emojiId: ${emojiId}`,
    `接口: GET /social/emoji/cancel?emojiIds=${JSON.stringify([emojiId])}`,
    '',
    '删除后不可恢复（可从原分组重新收藏）。',
  ].join('\n')
  if (!window.confirm(confirmText)) {
    logAction(`取消删除：emojiId=${emojiId}`)
    return
  }
  const originalText = button.textContent
  button.disabled = true
  button.textContent = '删除中…'
  logAction(`删除表情：emojiId=${emojiId}（来自「${groupName}」）`)
  try {
    const data = await cancelEmoji([emojiId])
    collectedKeys.delete(key)
    const msg = data && typeof data.toast === 'string' && data.toast ? data.toast : '删除成功'
    logAction(`删除成功：emojiId=${emojiId} · ${msg}`)
    showToast(msg, 'success')

    // 只有仍停留在同一分组时才更新界面状态（避免切组后误删当前组的项）
    if (String(mine.group && mine.group.id) === groupKey) {
      const index = mine.emojis.findIndex((item) => emojiKey(item) === key)
      if (index >= 0) mine.emojis.splice(index, 1)
      mine.seen.delete(key)
      if (mine.emojiCount && typeof mine.emojiCount.availableNum === 'number') {
        mine.emojiCount = {
          ...mine.emojiCount,
          availableNum: Math.max(0, mine.emojiCount.availableNum - 1),
        }
      }
      card.classList.add('emoji-card-removing')
      setTimeout(() => {
        if (card.isConnected) card.remove()
        if (String(mine.group && mine.group.id) === groupKey && mine.emojis.length === 0) {
          renderMineDetail({ loading: false })
        } else {
          renderMineCounts()
        }
      }, 180)
    }
  } catch (error) {
    button.disabled = false
    button.textContent = originalText
    const message = errText(error)
    showToast(`删除失败：${message}`, 'error', 6000)
    logAction(`删除失败：emojiId=${emojiId} · ${message}`)
  }
}

// ── 二、上传表情 ─────────────────────────────────────────────

function loadImageDimensions(url) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => {
      const width = image.naturalWidth
      const height = image.naturalHeight
      if (width > 0 && height > 0) resolve({ width, height })
      else reject(new Error('图片尺寸为 0'))
    }
    image.onerror = () => reject(new Error('图片解码失败'))
    image.src = url
  })
}

function isSupportedImageFile(file) {
  if (!file) return false
  if (file.type) return SUPPORTED_TYPES.has(file.type)
  // 有些环境拿不到 MIME，按扩展名兜底
  return SUPPORTED_EXT_RE.test(file.name || '')
}

function clearUploadPreview() {
  if (upload.objectUrl) {
    try {
      URL.revokeObjectURL(upload.objectUrl)
    } catch {
      // ignore
    }
    upload.objectUrl = ''
  }
  const preview = $id('upload-preview')
  const info = $id('upload-info')
  const wrap = $id('upload-preview-wrap')
  if (preview) preview.replaceChildren()
  if (info) info.textContent = ''
  if (wrap) wrap.hidden = true
}

function setUploadStatus(kind, text) {
  const status = $id('upload-status')
  if (!status) return
  status.className = `status-line${kind ? ` status-${kind}` : ''}`
  status.textContent = text || ''
}

function updateUploadUI() {
  const button = $id('upload-btn')
  const input = $id('upload-file')
  const info = $id('upload-info')
  if (!button || !input) return
  const ready = Boolean(upload.file) && upload.dimsReady && !upload.error && !upload.uploading
  button.disabled = !ready
  button.textContent = upload.uploading ? '上传中…' : '上传到自定义表情'
  input.disabled = upload.uploading
  if (info) {
    if (!upload.file) {
      info.textContent = ''
    } else if (upload.error) {
      info.textContent = `${upload.file.name} · ${formatBytes(upload.file.size)} · ${upload.error}`
      info.classList.add('upload-info-error')
    } else if (upload.dimsReady) {
      info.textContent = `${upload.file.name} · ${formatBytes(upload.file.size)} · ${upload.width}×${upload.height}（naturalWidth×naturalHeight，将随表单提交）`
      info.classList.remove('upload-info-error')
    } else {
      info.textContent = `${upload.file.name} · ${formatBytes(upload.file.size)} · 正在读取图片尺寸…`
      info.classList.remove('upload-info-error')
    }
  }
}

async function handleUploadFileChange() {
  const input = $id('upload-file')
  const file = input && input.files && input.files[0] ? input.files[0] : null
  clearUploadPreview()
  upload.file = null
  upload.width = 0
  upload.height = 0
  upload.dimsReady = false
  upload.error = ''
  setUploadStatus('', '')
  updateUploadUI()
  if (!file) {
    logAction('取消选择上传文件')
    return
  }

  logAction(`选择文件：${file.name || '(未命名)'}（${file.type || '未知类型'}，${formatBytes(file.size)}）`)
  upload.file = file

  // 先校验类型：不支持的类型不创建 objectURL 预览，避免出现破图 + 误导
  if (!isSupportedImageFile(file)) {
    upload.error = `不支持的文件类型（仅支持 png / jpeg / gif；当前 ${file.type || file.name || '未知'}）`
    updateUploadUI()
    setUploadStatus('error', `无法上传：${upload.error}`)
    return
  }

  const wrap = $id('upload-preview-wrap')
  const preview = $id('upload-preview')
  const objectUrl = URL.createObjectURL(file)
  upload.objectUrl = objectUrl
  if (preview) {
    preview.replaceChildren(el('img', { class: 'upload-preview-img', attrs: { src: objectUrl, alt: '待上传表情预览' } }))
  }
  if (wrap) wrap.hidden = false

  updateUploadUI()
  try {
    const dimensions = await loadImageDimensions(objectUrl)
    // 等待解码期间用户可能又换了文件
    if (upload.file !== file) return
    upload.width = dimensions.width
    upload.height = dimensions.height
    upload.dimsReady = true
    upload.error = ''
    updateUploadUI()
  } catch (error) {
    if (upload.file !== file) return
    upload.dimsReady = false
    upload.error = `读取图片尺寸失败（${error.message || '图片可能损坏'}），请换一张有效的 png / jpeg / gif`
    updateUploadUI()
    setUploadStatus('error', upload.error)
  }
}

function showUploadResult(data, refreshed) {
  const box = $id('upload-result')
  if (!box) return
  const emojiMap = data && Array.isArray(data.emojiMap) ? data.emojiMap : []
  const rows = [
    ['toast', data && data.toast !== undefined && data.toast !== null ? String(data.toast) : '（无）'],
    ['result', data && data.result !== undefined && data.result !== null ? String(data.result) : '（无）'],
    ['emojiMap', emojiMap.length ? `${emojiMap.length} 项` : '（空）'],
  ]
  const children = [el('div', { class: 'result-title' }, '上传返回（data）')]
  const dl = el('dl', { class: 'result-dl' })
  for (const [key, value] of rows) {
    dl.append(el('dt', {}, key), el('dd', {}, value))
  }
  children.push(dl)
  if (emojiMap.length) {
    const list = el('ul', { class: 'result-list' })
    for (const item of emojiMap) {
      list.append(
        el(
          'li',
          {},
          el('code', {}, `emojiId=${item && item.emojiId !== undefined ? item.emojiId : '?'}`),
          ' ',
          el('code', {}, `picId=${item && item.picId !== undefined ? item.picId : '?'}`),
        ),
      )
    }
    children.push(list)
  }
  children.push(
    el(
      'p',
      { class: 'hint' },
      refreshed
        ? '已自动切到并刷新「自定义表情」（组 1）第一页；可到上方「我的表情」查看新上传的表情。'
        : '未能自动刷新「自定义表情」组（分组列表可能尚未加载成功），请点上方「刷新分组」。',
    ),
  )
  setChildren(box, ...children)
  box.hidden = false
}

function resetUploadSelection() {
  clearUploadPreview()
  const input = $id('upload-file')
  if (input) input.value = ''
  upload.file = null
  upload.width = 0
  upload.height = 0
  upload.dimsReady = false
  upload.error = ''
  updateUploadUI()
}

async function refreshCustomGroupAfterUpload() {
  const customGroup = mine.groups.find((group) => String(group.id) === '1')
  if (!customGroup) {
    logAction('上传成功，但分组列表里没有 id=1 的自定义组（可能分组未加载成功），请手动点「刷新分组」')
    return false
  }
  logAction('上传成功：切到并刷新「自定义表情」（id=1）第一页')
  const ok = await selectMineGroup('1')
  if (!ok) logAction('上传成功，但刷新「自定义表情」组第一页失败（详见上方错误日志）')
  return ok
}

async function handleUpload() {
  if (upload.uploading) return
  if (!upload.file || !upload.dimsReady || upload.error) {
    showToast('请先选择一张有效的 png / jpeg / gif 图片', 'warn')
    return
  }
  const file = upload.file
  const width = upload.width
  const height = upload.height
  upload.uploading = true
  const resultBox = $id('upload-result')
  if (resultBox) resultBox.hidden = true
  setUploadStatus('uploading', `上传中…（先传 NOS 拿 picId，再调上游加入自定义表情；${width}×${height}）`)
  updateUploadUI()
  logAction(`开始上传：${file.name || '(未命名)'}（${formatBytes(file.size)}，${width}×${height}），POST /social/emoji/upload（multipart：imgFile + width + height）`)

  try {
    const data = await uploadEmoji({ file, width, height })
    const toastMessage = data && typeof data.toast === 'string' && data.toast ? data.toast : '上传成功'
    const map = Array.isArray(data && data.emojiMap) ? data.emojiMap : []
    logAction(
      `上传成功：${toastMessage}${map.length ? ` · emojiMap=${JSON.stringify(map.map((item) => ({ emojiId: item.emojiId, picId: item.picId })))}` : ''}`,
    )
    setUploadStatus('ok', `上传成功：${toastMessage}。正在刷新「自定义表情」组…`)
    let refreshed = false
    try {
      refreshed = await refreshCustomGroupAfterUpload()
    } catch (refreshError) {
      logAction(`上传成功，但刷新「自定义表情」组失败：${errText(refreshError)}`)
    }
    showUploadResult(data, refreshed)
    setUploadStatus(
      'ok',
      `${toastMessage}${refreshed ? '；已刷新「自定义表情」组第一页' : '；未能自动刷新「自定义表情」组，请点上方「刷新分组」'}`,
    )
    showToast(`${toastMessage}${refreshed ? '，已刷新「自定义表情」' : ''}`, 'success', 5000)
    // 上传成功后清空选择，避免误重复上传；保留状态与返回结果供查看
    resetUploadSelection()
  } catch (error) {
    const message = errText(error)
    setUploadStatus('error', `上传失败：${message}`)
    showToast(`上传失败：${message}`, 'error', 7000)
    logAction(`上传失败：${file.name || '(未命名)'} · ${message}`)
  } finally {
    upload.uploading = false
    updateUploadUI()
  }
}

// ── 三、评论大表情（只读） ──────────────────────────────────

function makeBffCard(emoji) {
  const name = String((emoji && (emoji.name || emoji.emojiName)) || '').trim() || `表情 ${emoji && emoji.emojiId !== undefined ? emoji.emojiId : ''}`
  const url = emojiImageUrl(emoji)
  const meta = emojiMeta(emoji)
  const emojiId = emoji && emoji.emojiId !== undefined && emoji.emojiId !== null ? String(emoji.emojiId) : ''
  const vipMessage = emoji && typeof emoji.vipMessage === 'string' ? emoji.vipMessage.trim() : ''
  const vipValue = emoji ? emoji.vip : undefined
  const hasVipInfo = Boolean(vipMessage) || (vipValue !== undefined && vipValue !== null && Number(vipValue) !== 0)
  const badges = el('div', { class: 'emoji-badges' })
  if (hasVipInfo) {
    badges.append(
      el(
        'span',
        {
          class: 'badge badge-vip',
          attrs: {
            title: [vipMessage, vipValue !== undefined ? `vip=${JSON.stringify(vipValue)}` : ''].filter(Boolean).join(' · ') || 'VIP 表情',
          },
        },
        'VIP',
      ),
    )
  }

  return el(
    'article',
    { class: 'emoji-card' },
    makeThumb(url, name),
    el(
      'div',
      { class: 'emoji-body' },
      el('div', { class: 'emoji-name', attrs: { title: name } }, name),
      el('div', { class: 'emoji-meta' }, meta),
      badges,
      el('div', { class: 'emoji-id', attrs: { title: `emojiId=${emojiId}` } }, emojiId ? `id ${emojiId}` : ''),
    ),
  )
}

function renderBffGroups({ loading = false } = {}) {
  const container = $id('bff-groups')
  if (!container) return
  if (loading) {
    setChipsMessage(container, `加载评论表情分组中（GET /social/emoji/bff/home/groups?scene=${bff.scene}）…`)
    return
  }
  if (bff.groupsError) {
    setChipsMessage(container, `分组加载失败：${bff.groupsError}`, { error: true, onRetry: () => loadBffGroups({ keepSelection: true }) })
    return
  }
  if (!bff.groups.length) {
    setChipsMessage(container, '接口没有返回分组')
    return
  }
  renderChips(container, bff.groups, {
    activeId: bff.groupId,
    onSelect: (group) => handleBffGroupClick(group),
    titleFn: (group) =>
      `id=${group.id} · groupType=${group.groupType ?? '?'} · spanCount=${group.spanCount ?? '?'} · uiStyle=${group.uiStyle ?? '?'} · type=${group.type ?? '?'}`,
  })
}

function renderBffGroupHeader() {
  const titleEl = $id('bff-group-title')
  const badgesEl = $id('bff-group-badges')
  const apiEl = $id('bff-detail-api')
  const loadedEl = $id('bff-loaded')
  const vipNote = $id('bff-vip-note')
  if (!titleEl || !badgesEl) return
  const group = bff.group
  if (!group) {
    titleEl.textContent = bff.groups.length ? '请选择一个分组' : '暂无分组'
    badgesEl.replaceChildren()
    if (apiEl) apiEl.textContent = 'GET /social/emoji/bff/home/detail?groupId=925002&type=0&scene=comment'
    if (loadedEl) loadedEl.textContent = ''
    if (vipNote) vipNote.hidden = true
    return
  }
  titleEl.textContent = String(group.name || group.id)
  const badges = [el('span', { class: 'badge badge-neutral', text: `id ${group.id}` })]
  if (group.uiStyle) badges.push(el('span', { class: 'badge badge-neutral', text: `uiStyle ${group.uiStyle}` }))
  if (group.spanCount !== undefined && group.spanCount !== null) {
    badges.push(el('span', { class: 'badge badge-neutral', text: `spanCount ${group.spanCount}` }))
  }
  if (group.type !== undefined && group.type !== null) badges.push(el('span', { class: 'badge badge-neutral', text: `type ${group.type}` }))
  setChildren(badgesEl, ...badges)
  const scenePart = bff.scene ? `&scene=${bff.scene}` : ''
  if (apiEl) apiEl.textContent = `GET /social/emoji/bff/home/detail?groupId=${group.id}&type=0${scenePart}`
  if (loadedEl) loadedEl.textContent = bff.loading ? '加载中…' : `已加载 ${bff.emojis.length} 项`

  if (vipNote) {
    if (bff.emojis.length) {
      const messageSet = new Set()
      const vipCounts = new Map()
      let withMessage = 0
      for (const emoji of bff.emojis) {
        const message = emoji && typeof emoji.vipMessage === 'string' ? emoji.vipMessage.trim() : ''
        if (message) {
          withMessage += 1
          messageSet.add(message)
        }
        const vipKey = emoji && emoji.vip !== undefined && emoji.vip !== null ? String(emoji.vip) : 'null'
        vipCounts.set(vipKey, (vipCounts.get(vipKey) || 0) + 1)
      }
      const vipParts = Array.from(vipCounts.entries())
        .map(([key, count]) => `${key}×${count}`)
        .join('、')
      const messages = Array.from(messageSet)
      vipNote.textContent = `VIP 字段（实测）：${withMessage}/${bff.emojis.length} 项带 vipMessage${vipParts ? `；vip 取值 ${vipParts}` : ''}${messages.length ? `；vipMessage=${messages.join(' / ')}` : ''}。卡片上的 VIP 徽标悬停可看完整 vipMessage；本页只读展示，不区分是否可收藏。`
      vipNote.hidden = false
    } else {
      vipNote.hidden = true
      vipNote.textContent = ''
    }
  }
}

function renderBffDetail({ loading = false, failed = false } = {}) {
  renderBffGroupHeader()
  const grid = $id('bff-grid')
  if (!grid) return
  grid.replaceChildren()
  if (!bff.group) {
    grid.append(
      makePlaceholder(
        bff.groupsLoading
          ? '加载评论表情分组中…'
          : bff.groupsError
            ? '分组加载失败，见上方错误'
            : bff.groups.length
              ? '请选择上面的分组'
              : '暂无分组',
      ),
    )
  } else if (loading) {
    grid.append(makePlaceholder(`加载「${bff.group.name || bff.group.id}」（GET /social/emoji/bff/home/detail…）…`))
  } else if (failed) {
    grid.append(makePlaceholder(`加载失败：${bff.error || '未知错误'}`, { error: true, onRetry: () => fetchBffDetail() }))
  } else if (!bff.emojis.length) {
    grid.append(
      makePlaceholder(
        `该分组暂无表情（bff/home/detail 返回 data.emojis = []）。实测 id=-1 / -2 / -3 以及仅 NOTE_COMMENT 出现的分组会返回空数组；可换一个分组查看。`,
      ),
    )
  } else {
    for (const emoji of bff.emojis) grid.append(makeBffCard(emoji))
  }
  renderBffGroupHeader()
}

async function loadBffGroups({ keepSelection = true } = {}) {
  bff.seq += 1
  bff.groupsLoading = true
  bff.groupsError = ''
  if (!keepSelection) {
    bff.groupId = null
    bff.group = null
    bff.emojis = []
    bff.error = ''
    bff.loading = false
    renderBffDetail({ loading: true })
  }
  renderBffGroups({ loading: true })
  try {
    const { groups } = await getBffHomeGroups({ scene: bff.scene })
    bff.groups = groups
    bff.groupsLoading = false
    bff.groupsError = ''
    if (!groups.length) {
      bff.groupId = null
      bff.group = null
      bff.emojis = []
      renderBffGroups()
      renderBffDetail()
      showToast('bff/home/groups 没有返回分组', 'warn')
      return
    }
    renderBffGroups()
    const keep = keepSelection && bff.groupId !== null && groups.some((g) => String(g.id) === String(bff.groupId))
    const target = keep ? bff.groupId : groups[0].id
    await selectBffGroup(target)
  } catch (error) {
    bff.groups = []
    bff.groupsLoading = false
    bff.groupsError = errText(error)
    bff.groupId = null
    bff.group = null
    bff.emojis = []
    renderBffGroups()
    renderBffDetail()
    showToast(`加载评论表情分组失败：${bff.groupsError}`, 'error', 6000)
  }
}

async function selectBffGroup(groupId) {
  const group = bff.groups.find((g) => String(g.id) === String(groupId))
  if (!group) return
  bff.groupId = String(group.id)
  bff.group = group
  bff.emojis = []
  bff.error = ''
  renderBffGroups()
  renderBffGroupHeader()
  await fetchBffDetail()
}

async function fetchBffDetail() {
  const group = bff.group
  if (!group) return
  const seq = ++bff.seq
  const groupKey = String(group.id)
  const scene = bff.scene
  bff.loading = true
  bff.error = ''
  renderBffDetail({ loading: true })
  try {
    const { emojis } = await getBffHomeDetail({ groupId: group.id, type: 0, scene })
    if (seq !== bff.seq || String(bff.group && bff.group.id) !== groupKey || bff.scene !== scene) return
    bff.emojis = emojis
    bff.loading = false
    renderBffDetail()
  } catch (error) {
    if (seq !== bff.seq || String(bff.group && bff.group.id) !== groupKey || bff.scene !== scene) return
    bff.loading = false
    bff.emojis = []
    bff.error = errText(error)
    renderBffDetail({ failed: true })
    showToast(`加载评论表情失败：${bff.error}`, 'error', 6000)
  }
}

async function handleBffGroupClick(group) {
  logAction(`选择评论表情分组：「${group.name}」（id=${group.id}，scene=${bff.scene || '空串'}）`)
  await selectBffGroup(group.id)
}

async function handleBffRefresh() {
  if (!bff.group) {
    showToast('还没有选中评论表情分组', 'warn')
    return
  }
  logAction(`刷新评论表情分组：「${bff.group.name}」（id=${bff.group.id}，scene=${bff.scene || '空串'}）`)
  await fetchBffDetail()
}

async function handleBffSceneChange() {
  const select = $id('bff-scene')
  bff.scene = select.value
  logAction(`切换 scene=${bff.scene === '' ? '（空串）' : bff.scene}，重新加载评论表情分组`)
  await loadBffGroups({ keepSelection: false })
}

// ── 3.2 表情字典（bff/home/all） ─────────────────────────────

function renderDict({ loading = false, failed = false } = {}) {
  const grid = $id('dict-grid')
  const countEl = $id('dict-count')
  const errorEl = $id('dict-error')
  const button = $id('dict-load')
  const search = $id('dict-search')
  if (!grid) return
  if (button) {
    button.disabled = loading
    button.textContent = loading ? '加载字典中…' : dict.loaded ? '刷新表情字典（bff/home/all）' : '加载 / 刷新表情字典（bff/home/all）'
  }
  if (errorEl) {
    if (failed && dict.error) showInlineError(errorEl, `加载表情字典失败：${dict.error}`, () => loadDictionary())
    else hideInlineError(errorEl)
  }
  if (loading) {
    if (countEl) countEl.textContent = ''
    setChildren(grid, makePlaceholder('加载表情字典中（GET /social/emoji/bff/home/all）…'))
    return
  }
  if (failed) {
    if (countEl) countEl.textContent = ''
    grid.replaceChildren()
    return
  }
  if (!dict.loaded) {
    if (countEl) countEl.textContent = ''
    setChildren(grid, makePlaceholder('尚未加载。点击上方按钮调用 GET /social/emoji/bff/home/all（实测 149 项，data.emojis）。'))
    return
  }
  if (search) search.disabled = false
  renderDictList()
}

function renderDictList() {
  const grid = $id('dict-grid')
  const countEl = $id('dict-count')
  if (!grid) return
  const query = dict.query.trim().toLowerCase()
  const all = dict.emojis
  const filtered = query
    ? all.filter((emoji) => {
        const name = String((emoji && (emoji.emojiName || emoji.name)) || '').toLowerCase()
        return name.includes(query)
      })
    : all
  const shown = filtered.slice(0, DICT_MAX_RENDER)
  if (countEl) {
    countEl.textContent = query
      ? `匹配 ${filtered.length} / ${all.length} 项${filtered.length > shown.length ? `（仅显示前 ${shown.length} 项）` : ''}`
      : `共 ${all.length} 项${all.length > shown.length ? `（仅显示前 ${shown.length} 项）` : ''}`
  }
  grid.replaceChildren()
  if (!shown.length) {
    grid.append(makePlaceholder(query ? `没有 emojiName 包含「${dict.query.trim()}」的表情` : '接口返回 0 项'))
    return
  }
  for (const emoji of shown) {
    const name = String((emoji && (emoji.emojiName || emoji.name)) || '').trim()
    const display = name || `表情 ${emoji && emoji.emojiId !== undefined ? emoji.emojiId : ''}`
    const url = emojiImageUrl(emoji)
    const text = name ? `[${name}]` : ''
    const copyButton = el(
      'button',
      {
        class: 'btn btn-sm btn-ghost',
        attrs: { type: 'button', title: text ? `复制文本表情 ${text}` : '该表情没有 emojiName', disabled: text ? undefined : true },
      },
      text ? `复制 ${text}` : '无名称',
    )
    if (text) copyButton.addEventListener('click', () => handleCopyText(text, name))
    const item = el(
      'div',
      { class: 'dict-item' },
      el('div', { class: 'dict-thumb' }, makeThumb(url, display, { className: 'dict-thumb-inner' })),
      el(
        'div',
        { class: 'dict-body' },
        el('div', { class: 'dict-name', attrs: { title: `emojiName=${name || '（空）'} · emojiId=${emoji.emojiId ?? '?'}` } }, text || display),
        el('div', { class: 'emoji-meta' }, emojiMeta(emoji)),
        el('div', { class: 'emoji-id', attrs: { title: `emojiId=${emoji.emojiId ?? '?'} · picId=${emoji.picId ?? '?'}` } }, `picId ${emoji.picId ?? '—'}`),
        copyButton,
      ),
    )
    grid.append(item)
  }
}

async function loadDictionary() {
  if (dict.loading) return
  dict.loading = true
  dict.error = ''
  const button = $id('dict-load')
  const search = $id('dict-search')
  if (button) button.disabled = true
  if (search) search.disabled = true
  renderDict({ loading: true })
  try {
    const { emojis } = await getBffHomeAll()
    dict.emojis = emojis
    dict.loaded = true
    dict.loading = false
    dict.error = ''
    logAction(`表情字典已加载：${emojis.length} 项（data.emojis；picId 为精确字符串）`)
    renderDict()
    showToast(`表情字典已加载：${emojis.length} 项`, 'success')
  } catch (error) {
    dict.loading = false
    dict.loaded = false
    dict.error = errText(error)
    renderDict({ failed: true })
    showToast(`加载表情字典失败：${dict.error}`, 'error', 6000)
  }
}

async function handleCopyText(text, name) {
  let ok = false
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text)
      ok = true
    }
  } catch {
    ok = false
  }
  if (!ok) {
    // 兜底：临时 textarea + execCommand
    try {
      const area = document.createElement('textarea')
      area.value = text
      area.setAttribute('readonly', '')
      area.style.position = 'fixed'
      area.style.opacity = '0'
      document.body.append(area)
      area.select()
      ok = document.execCommand('copy')
      area.remove()
    } catch {
      ok = false
    }
  }
  if (ok) {
    showToast(`已复制 ${text}`, 'success', 2400)
    logAction(`复制文本表情：${text}${name ? `（emojiName=${name}）` : ''}`)
  } else {
    showToast(`复制失败，请手动复制：${text}`, 'warn', 5000)
    logAction(`复制文本表情失败（浏览器不允许剪贴板）：${text}`)
  }
}

async function handleDictSearch() {
  dict.query = $id('dict-search').value || ''
  if (dict.loaded) renderDictList()
}

async function handleDictLoad() {
  logAction(dict.loaded ? '刷新表情字典（GET /social/emoji/bff/home/all）' : '加载表情字典（GET /social/emoji/bff/home/all）')
  await loadDictionary()
}

// ── 3.3 官方评论区表情包（comment/expression/list）──────────

function renderExprGroup(group, index) {
  const key = String(group && group.id !== undefined && group.id !== null ? group.id : `idx-${index}`)
  const name = String((group && group.name) || '').trim() || `表情包 ${index + 1}`
  const picIds = group && Array.isArray(group.picIds) ? group.picIds : []
  const expanded = expr.expanded.has(key)
  const visible = expanded ? picIds : picIds.slice(0, EXPR_PREVIEW_COUNT)

  const grid = el('div', { class: 'emoji-grid expr-grid' })
  for (let i = 0; i < visible.length; i++) {
    const picId = String(visible[i])
    // picIds 只有 id、没有 format 字段；按默认 jpg 拼（实测扩展名不影响取图）
    const url = picIdToUrl(picId, 'jpg')
    grid.append(
      el(
        'figure',
        { class: 'expr-item', attrs: { title: `picId=${picId}` } },
        makeThumb(url, `${name} 第 ${i + 1} 张`, { className: 'emoji-thumb expr-thumb' }),
        el('figcaption', { class: 'expr-cap' }, `#${i + 1}`),
      ),
    )
  }
  if (!visible.length) grid.append(makePlaceholder('该表情包没有 picIds'))

  const metaParts = [
    group && group.id !== undefined ? `id=${group.id}` : '',
    group && group.artistId !== undefined && group.artistId !== null ? `artistId=${group.artistId}` : '',
    `picIds ${picIds.length} 张`,
    group && group.enable !== undefined ? `enable=${String(group.enable)}` : '',
    `已显示 ${visible.length} 张`,
  ].filter(Boolean)

  const headChildren = [
    el('h4', { class: 'expr-title' }, name),
    el('span', { class: 'expr-meta', text: metaParts.join(' · ') }),
  ]
  if (group && group.startUsingText) {
    headChildren.push(el('span', { class: 'badge badge-neutral', attrs: { title: String(group.startUsingText) } }, String(group.startUsingText)))
  }

  const head = el('div', { class: 'expr-head' }, ...headChildren)
  if (picIds.length > EXPR_PREVIEW_COUNT) {
    const toggle = el(
      'button',
      { class: 'btn btn-sm', attrs: { type: 'button', 'aria-expanded': expanded ? 'true' : 'false' } },
      expanded ? `收起（只显示前 ${EXPR_PREVIEW_COUNT} 张）` : `展开全部（${picIds.length} 张）`,
    )
    toggle.addEventListener('click', () => {
      if (expr.expanded.has(key)) expr.expanded.delete(key)
      else expr.expanded.add(key)
      const nowExpanded = expr.expanded.has(key)
      logAction(`${nowExpanded ? '展开' : '收起'}表情包「${name}」（${picIds.length} 张，id=${group.id ?? key}）`)
      const next = renderExprGroup(group, index)
      article.replaceWith(next)
    })
    head.append(toggle)
  }

  const article = el('article', { class: 'expr-group' }, head, grid)
  return article
}

function renderExpr() {
  const list = $id('expr-list')
  const meta = $id('expr-meta')
  const errorEl = $id('expr-error')
  if (!list) return
  if (errorEl) {
    if (expr.error) showInlineError(errorEl, `加载表情包列表失败：${expr.error}`, () => loadExpressions())
    else hideInlineError(errorEl)
  }
  if (expr.loading) {
    if (meta) meta.textContent = '加载中（GET /comment/expression/list?updateTime=0）…'
    setChildren(list, makePlaceholder('加载表情包列表中…'))
    return
  }
  if (expr.error) {
    if (meta) meta.textContent = ''
    list.replaceChildren()
    return
  }
  if (!expr.loaded) {
    if (meta) meta.textContent = ''
    setChildren(list, makePlaceholder('尚未加载'))
    return
  }
  if (meta) {
    meta.textContent = `data.expressions 共 ${expr.groups.length} 组 · data.updateTime=${expr.updateTime ?? '—'}（请求参数 updateTime=0）· enable 实测全为 false，本页不过滤`
  }
  list.replaceChildren()
  if (!expr.groups.length) {
    list.append(makePlaceholder('comment/expression/list 返回的 data.expressions 为空'))
    return
  }
  expr.groups.forEach((group, index) => {
    list.append(renderExprGroup(group, index))
  })
}

async function loadExpressions() {
  if (expr.loading) return
  expr.loading = true
  expr.error = ''
  renderExpr()
  try {
    const { expressions, updateTime } = await getExpressionList()
    expr.groups = expressions
    expr.updateTime = updateTime
    expr.loaded = true
    expr.loading = false
    renderExpr()
  } catch (error) {
    expr.loading = false
    expr.loaded = false
    expr.error = errText(error)
    renderExpr()
    showToast(`加载表情包列表失败：${expr.error}`, 'error', 6000)
  }
}

// ── 事件绑定 / 初始化 ───────────────────────────────────────

function handleLogClear() {
  const list = $id('log-list')
  if (list) list.replaceChildren()
  appendLog('action', '日志已清空')
}

function bindEvents() {
  const cookieInput = $id('cookie-input')
  cookieInput.addEventListener('input', handleCookieInput)
  cookieInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      handleSaveCookie()
    }
  })
  $id('save-cookie').addEventListener('click', () => handleSaveCookie())
  $id('clear-cookie').addEventListener('click', () => handleClearCookie())

  $id('resource-type').addEventListener('change', () => handleResourceTypeChange())
  $id('mine-refresh-groups').addEventListener('click', () => handleMineRefreshGroups())
  $id('mine-refresh').addEventListener('click', () => handleMineRefresh())
  $id('mine-more').addEventListener('click', () => handleMineMore())

  $id('upload-file').addEventListener('change', () => handleUploadFileChange())
  $id('upload-btn').addEventListener('click', () => handleUpload())

  $id('bff-scene').addEventListener('change', () => handleBffSceneChange())
  $id('bff-refresh').addEventListener('click', () => handleBffRefresh())

  $id('dict-load').addEventListener('click', () => handleDictLoad())
  $id('dict-search').addEventListener('input', () => handleDictSearch())

  $id('log-clear').addEventListener('click', handleLogClear)

  window.addEventListener('beforeunload', () => {
    if (upload.objectUrl) {
      try {
        URL.revokeObjectURL(upload.objectUrl)
      } catch {
        // ignore
      }
    }
  })
}

async function init() {
  // api.mjs 的请求/响应/错误日志统一进页面底部日志
  setLogHandler(({ level, text }) => appendLog(level, text))
  logAction('页面初始化：加载 cookie、登录态与只读数据（不会自动调用 collect / cancel / upload）')

  const cookieInput = $id('cookie-input')
  cookieInput.value = loadCookieFromStorage()
  updateCookieHint()
  updateUploadUI()
  bindEvents()

  // 初始占位
  renderMineGroups({ loading: true })
  renderMineDetail()
  renderBffGroups({ loading: true })
  renderBffDetail()
  renderExpr()

  await Promise.allSettled([refreshAuth(), loadMineGroups(), loadBffGroups(), loadExpressions()])

  logAction('初始化完成：可切换分组、加载更多、收藏/删除（写接口只在点击按钮时调用）、上传或浏览评论大表情')
}

init().catch((error) => {
  appendLog('error', `初始化异常：${errText(error)}`)
  showToast(`页面初始化异常：${errText(error)}`, 'error', 7000)
})
