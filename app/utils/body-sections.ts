import type { MDCNode, MDCRoot } from '@nuxtjs/mdc'

// 只跳过已知的静态标签。新组件默认立即水合，以免键盘直接聚焦时漏掉第一次操作。
const staticTags = new Set([
	'p',
	'span',
	'div',
	'section',
	'h1',
	'h2',
	'h3',
	'h4',
	'h5',
	'h6',
	'hr',
	'br',
	'blockquote',
	'ul',
	'ol',
	'li',
	'strong',
	'em',
	'u',
	'del',
	'mark',
	'sup',
	'sub',
	'ruby',
	'rt',
	'thead',
	'tbody',
	'tr',
	'th',
	'td',
	'math',
	'svg',
	'path',
])
const visibleTags = new Set([
	'a',
	'img',
	'code',
	'table',
	'alert',
	'card-list',
	'chat',
	'file-card',
	'folding',
	'link-card',
	'map-block',
	'mermaid',
	'mx-gallery',
	'mx-poll',
	'pic',
	'stock-block',
])

type Mode = 'static' | 'visible' | 'eager'

function modeOf(node: MDCNode): Mode {
	if (node.type !== 'element')
		return 'static'
	const { tag, props, children } = node
	if (tag === 'math' || (tag === 'input' && props?.disabled != null && props.disabled !== false))
		return 'static'
	if (tag === 'code' && props?.copy != null && props.copy !== false)
		return 'eager'
	let mode: Mode = staticTags.has(tag) ? 'static' : 'visible'
	if (mode === 'visible' && !visibleTags.has(tag))
		return 'eager'
	for (const child of children) {
		const nested = modeOf(child)
		if (nested === 'eager')
			return 'eager'
		if (nested === 'visible')
			mode = 'visible'
	}
	return mode
}

/** 只合并相邻同类顶层块，不拆列表、表格和插槽。控制单次进入视口时的水合量。 */
export function bodySections(body: MDCRoot) {
	const sections: { mode: Mode, body: MDCRoot }[] = []
	for (const node of body.children) {
		const mode = modeOf(node)
		const last = sections.at(-1)
		if (last?.mode === mode && last.body.children.length < 8)
			last.body.children.push(node)
		else
			sections.push({ mode, body: { ...body, children: [node] } })
	}
	return sections
}
