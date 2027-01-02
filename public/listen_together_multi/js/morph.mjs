/**
 * 轻量 DOM 增量更新（morph）。
 *
 * 这个项目没有用前端框架，列表更新原本直接 `container.innerHTML = html`。
 * 但房间状态每几秒就刷新一次，整体替换会让所有 `<img>` 被重新创建：
 * 浏览器即便命中缓存也要重新解码/绘制，表现为封面、头像、贴纸在更新时闪烁，
 * 输入框外的滚动位置和懒加载状态也会被重置。
 *
 * 这里做一个只够用的 morph：
 *  - 带 `data-key` 的节点按 key 复用（聊天消息、队列、历史、成员、贴纸…）；
 *  - 未带 key 的节点按「同类型 + 同标签」顺序复用；
 *  - 复用节点只同步发生变化的属性与文本，`<img>` 的 src 不变时完全不动它；
 *  - 新增节点从 `<template>` 克隆，多余旧节点删除。
 *
 * 没有引入第三方依赖；容器内的事件都走委托，复用节点不会丢监听。
 */
const KEY_ATTR = 'data-key'

const isElement = (node) => node && node.nodeType === 1
const keyOf = (node) => (isElement(node) ? node.getAttribute(KEY_ATTR) || '' : '')

function syncAttributes(oldEl, newEl) {
  // 先删掉新 DOM 里没有的属性
  for (const attr of [...oldEl.attributes]) {
    if (!newEl.hasAttribute(attr.name)) oldEl.removeAttribute(attr.name)
  }
  // 再写入新增/变化的属性；值相同就不碰，避免 img.src 被重复赋值触发重新加载
  for (const attr of [...newEl.attributes]) {
    if (oldEl.getAttribute(attr.name) !== attr.value) {
      oldEl.setAttribute(attr.name, attr.value)
    }
  }
}

function morphChildren(oldParent, newParent) {
  const oldChildren = [...oldParent.childNodes]
  const newChildren = [...newParent.childNodes]

  // 旧节点按 key 建索引（重复 key 只认第一个，避免误复用）
  const keyed = new Map()
  for (const node of oldChildren) {
    const key = keyOf(node)
    if (key && !keyed.has(key)) keyed.set(key, node)
  }

  const used = new Set()
  const result = []
  let cursor = 0

  for (const next of newChildren) {
    const nextKey = keyOf(next)
    let match = null

    if (nextKey) {
      const candidate = keyed.get(nextKey)
      if (candidate && !used.has(candidate) && candidate.nodeName === next.nodeName) {
        match = candidate
      }
    } else {
      // 无 key：从上次位置向后找第一个未使用、同类型同标签且同样无 key 的旧节点
      for (let i = cursor; i < oldChildren.length; i += 1) {
        const old = oldChildren[i]
        if (used.has(old)) continue
        if (old.nodeType !== next.nodeType) continue
        if (next.nodeType === 1 && old.nodeName !== next.nodeName) continue
        if (keyOf(old)) continue
        match = old
        cursor = i + 1
        break
      }
    }

    if (match) {
      used.add(match)
      morphNode(match, next)
      result.push(match)
    } else {
      result.push(document.importNode(next, true))
    }
  }

  // 按目标顺序重排（复用节点会被移动而不是重建）
  for (let i = 0; i < result.length; i += 1) {
    const node = result[i]
    const current = oldParent.childNodes[i] || null
    if (current !== node) oldParent.insertBefore(node, current)
  }
  // 末尾多余的旧节点删掉
  while (oldParent.childNodes.length > result.length) {
    oldParent.removeChild(oldParent.lastChild)
  }
}

function morphNode(oldNode, newNode) {
  if (oldNode.nodeType !== newNode.nodeType || oldNode.nodeName !== newNode.nodeName) return
  if (oldNode.nodeType === 1) {
    syncAttributes(oldNode, newNode)
    morphChildren(oldNode, newNode)
    return
  }
  if (oldNode.nodeType === 3 || oldNode.nodeType === 8) {
    if (oldNode.nodeValue !== newNode.nodeValue) oldNode.nodeValue = newNode.nodeValue
  }
}

/**
 * 把 `root` 的子树增量更新成 `html` 描述的结构。
 * @param {Element} root
 * @param {string} html
 */
export function morph(root, html) {
  if (!root) return
  const template = document.createElement('template')
  template.innerHTML = String(html ?? '')
  morphChildren(root, template.content)
}
