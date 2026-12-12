<script setup lang="ts">
import type { MDCElement, MDCNode, MDCRoot } from '@nuxtjs/mdc'
import MDCRenderer from '@nuxtjs/mdc/runtime/components/MDCRenderer.vue'
import htmlTags from '@nuxtjs/mdc/runtime/parser/utils/html-tags-list'
import { contentComponentsFor } from '~/utils/content-components'
import { externalStylesheet } from '~/utils/stylesheet'

/**
 * 正文渲染器，取代 Nuxt Content 的 `ContentRenderer`。
 * `MDCRenderer` 自己只认全局组件，blog-v3 的内容组件都是局部的，这里按正文里实际出现的标签给它组件表
 */
const props = withDefaults(defineProps<{
	body: MDCRoot
	tag?: string
}>(), {
	tag: 'div',
})

const KATEX_CSS = 'https://s4.zstatic.net/npm/katex@0.16.47/dist/katex.min.css'

function hasMath(nodes: MDCNode[] | undefined): boolean {
	if (!nodes?.length)
		return false
	for (const node of nodes) {
		if (node.type !== 'element')
			continue
		const el = node as MDCElement
		if (el.tag === 'math')
			return true
		const cls = el.props?.className
		if (Array.isArray(cls) && (cls.includes('katex') || cls.includes('katex-display')))
			return true
		if (typeof cls === 'string' && /\bkatex\b/.test(cls))
			return true
		if (hasMath(el.children))
			return true
	}
	return false
}

const components = computed(() => contentComponentsFor(props.body))
// 键盘可以直接聚焦屏幕外的控件。自定义组件、代码工具栏和表单必须能响应第一次按键。
function hasControl(node: MDCNode): boolean {
	return node.type === 'element' && (!htmlTags.has(node.tag)
		|| ['pre', 'button', 'input', 'select', 'textarea'].includes(node.tag)
		|| node.children.some(hasControl))
}

// 只按顶层块切分长文，避免拆开列表、表格或交互组件内部的插槽。
const sections = computed(() => {
	const size = 8
	if (props.tag !== 'article' || props.body.children.length <= size)
		return
	const chunks = []
	for (let i = 0; i < props.body.children.length; i += size) {
		const children = props.body.children.slice(i, i + size)
		chunks.push({ body: { ...props.body, children }, interactive: children.some(hasControl) })
	}
	return chunks
})
const needsKatex = computed(() => hasMath(props.body.children))

useHead(() => (needsKatex.value
	? {
			link: [{ key: 'katex-css', ...externalStylesheet(KATEX_CSS) }],
			noscript: [{ key: 'katex-css-noscript', innerHTML: `<link rel="stylesheet" href="${KATEX_CSS}">` }],
		}
	: {}))
</script>

<template>
<article v-if="sections">
	<template v-for="(section, index) in sections" :key="index">
		<MxBodySection v-if="section.interactive" :body="section.body" />
		<LazyMxBodySection v-else :body="section.body" :hydrate-on-visible="{ rootMargin: '600px' }" />
	</template>
</article>
<MDCRenderer v-else-if="body.children?.length" :body :tag :components />
</template>
