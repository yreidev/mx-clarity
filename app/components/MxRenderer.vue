<script setup lang="ts">
import type { MDCElement, MDCNode, MDCRoot } from '@nuxtjs/mdc'
import MDCRenderer from '@nuxtjs/mdc/runtime/components/MDCRenderer.vue'
import { katexBase } from '~~/shared/utils/katex'
import { bodySections } from '~/utils/body-sections'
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

const katexCss = `${katexBase}/katex-swap.min.css`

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
const sections = computed(() => props.tag === 'article' && props.body.children.length > 8
	? bodySections(props.body)
	: undefined)
const needsKatex = computed(() => hasMath(props.body.children))

useHead(() => (needsKatex.value
	? {
			link: [{ key: 'katex-css', ...externalStylesheet(katexCss) }],
			noscript: [{ key: 'katex-css-noscript', innerHTML: `<link rel="stylesheet" href="${katexCss}">` }],
		}
	: {}))
</script>

<template>
<article v-if="sections">
	<template v-for="(section, index) in sections" :key="index">
		<MxBodySection v-if="section.mode === 'eager'" :body="section.body" />
		<LazyMxBodySection v-else-if="section.mode === 'static'" :body="section.body" hydrate-never />
		<LazyMxBodySection v-else :body="section.body" :hydrate-on-visible="{ rootMargin: '600px' }" />
	</template>
</article>
<MDCRenderer v-else-if="body.children?.length" :body :tag :components />
</template>
