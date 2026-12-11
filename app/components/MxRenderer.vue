<script setup lang="ts">
import type { MDCElement, MDCNode, MDCRoot } from '@nuxtjs/mdc'
import MDCRenderer from '@nuxtjs/mdc/runtime/components/MDCRenderer.vue'
import { contentComponentsFor } from '~/utils/content-components'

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
const needsKatex = computed(() => hasMath(props.body.children))

useHead(() => (needsKatex.value
	? {
			link: [{ key: 'katex-css', rel: 'stylesheet', href: KATEX_CSS, media: 'print', onload: 'this.media=\'all\'' }],
			noscript: [{ key: 'katex-css-noscript', innerHTML: `<link rel="stylesheet" href="${KATEX_CSS}">` }],
		}
	: {}))
</script>

<template>
<MDCRenderer v-if="body.children?.length" :body :tag :components />
</template>
