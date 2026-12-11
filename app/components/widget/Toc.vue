<script setup lang="ts">
import type { TocLink } from '@nuxtjs/mdc'

const [DefineTemplate, ReuseTemplate] = createReusableTemplate({
	props: {
		tocTree: { type: Array as PropType<TocLink[]> },
	},
})

const { toc } = useArticle()
const scrollableEl = useTemplateRef('toc')
const { tocOffsets, activeHeadingId } = useToc(toc, computed(() => scrollableEl.value?.body))

function hasHeading(tocTree: TocLink, heading?: string): boolean {
	return tocTree.id === heading || !!tocTree.children?.some(child => hasHeading(child, heading))
}

const t = useT()
</script>

<template>
<BlogWidget
	ref="toc"
	:title="t('site.tableContents')"
	shrink
	:style="{ minHeight: `clamp(4rem, ${tocOffsets.length}rem, 20rem)` }"
>
	<template #action>
		<!-- use <a> for anchor -->
		<a href="#main-content" :aria-label="t('site.backTop')">
			<Icon name="tabler:arrow-bar-to-up" />
		</a>

		<a href="#comments" :aria-label="t('common.comments')">
			<Icon name="tabler:message-dots" />
		</a>
	</template>

	<!-- 放在顶层会导致 Transition 失效 -->
	<DefineTemplate v-slot="{ tocTree }">
		<ol>
			<li
				v-for="(entry, index) in tocTree"
				:key="index"
				:class="{
					'has-active': hasHeading(entry, activeHeadingId),
					'active': entry.id === activeHeadingId,
				}"
			>
				<!-- 使用 <a> 确保键盘焦点切换 -->
				<a :href="`#${entry?.id}`" :title="entry.text">{{ entry.text }}</a>
				<ReuseTemplate v-if="entry.children" :toc-tree="entry.children" />
			</li>
		</ol>
	</DefineTemplate>

	<ReuseTemplate
		v-if="toc?.links.length"
		class="toc"
		:toc-tree="toc.links"
	/>
	<p v-else class="no-toc">
		{{ t('site.noTableContents') }}
	</p>
</BlogWidget>
</template>

<style scoped>
.toc {
	position: relative;

	&::before {
		content: "";
		position: absolute;
		inset: 0.3rem;
		width: 3px;
		border-radius: 1rem;
		background-color: var(--c-bg-soft);
	}
}

ol {
	padding-inline-start: 0.8rem;
}

li {
	font-size: 0.94em;
	color: var(--c-text);

	&.has-active, &.active {
		font-size: 1em;
	}

	&.active::before {
		content: "";
		position: absolute;
		inset-inline-start: 0.3rem;
		margin: 0.2rem 0;
		padding: 0.6rem 1.5px;
		border-radius: 1rem;
		background-color: var(--c-primary);
	}

	> a {
		display: block;
		overflow: hidden;
		min-height: 24px;
		padding: 0.22rem 0.5em;
		border-radius: 0.5em;
		line-height: 1.4;
		white-space: nowrap;
		text-overflow: ellipsis;
		color: var(--c-text-2);
		transition: all 0.2s;

		&:hover {
			background-color: var(--c-bg-soft);
			color: var(--c-text);
		}
	}

	&.has-active > a, &.active > a {
		color: var(--c-text);
	}
}

.no-toc {
	padding: 1em;
	text-align: center;
	color: var(--c-text-3);
}
</style>
