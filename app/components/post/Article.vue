<script setup lang="ts">
import type { ArticleProps } from '~/types/article'

const props = defineProps<{ to?: string, useUpdated?: boolean, priority?: boolean } & ArticleProps>()

const { mxSrc, mxFormat } = useMxImage()
const coverSrc = computed(() => mxSrc(props.image))
const coverFormat = computed(() => mxFormat(props.image))
const showAllDate = isTimeDiffSignificant(props.date, props.updated)
const t = useT()
const uiLang = useUiLang()
</script>

<template>
<li class="article-list-item">
	<UtilLink :to="to ?? path" class="article-card card upraise" :data-transition-key="path" data-transition-enter>
		<NuxtImg
			v-if="coverSrc"
			class="article-cover"
			:src="coverSrc"
			:format="coverFormat"
			:alt="title"
			width="320"
			height="180"
			sizes="320px"
			:loading="priority ? 'eager' : 'lazy'"
			:fetchpriority="priority ? 'high' : undefined"
			:preload="priority ? { fetchPriority: 'high' } : false"
			decoding="async"
		/>
		<article>
			<h2 class="article-title">
				{{ title }}
			</h2>

			<p v-if="description" class="article-description">
				{{ description }}
			</p>

			<div class="article-info">
				<UtilDate
					v-if="date && (showAllDate || !useUpdated || !updated)"
					:date
					icon="tabler:pencil-minus"
				/>

				<UtilDate
					v-if="updated && (showAllDate || useUpdated)"
					:class="{ 'use-updated': useUpdated }"
					:date="updated"
					icon="tabler:clock-edit"
				/>

				<span v-if="categories" class="article-category" :style="getCategoryTextStyle(categories[0])">
					<Icon :name="getCategoryIcon(categories[0])" />
					{{ categories[0] }}
				</span>

				<!-- 前缀版的列表里，这一篇拿到的是 AI 译文 -->
				<span v-if="translated" class="article-translated">
					<Icon name="tabler:language" />
					{{ t('post.aiTranslation') }}
				</span>

				<!-- 付费文章的字数只按预览算，不准，换成付费标记 -->
				<span v-if="premium" class="article-words">
					<Icon name="tabler:lock" />{{ t('post.membersOnly') }}
				</span>
				<span v-else-if="readingTime?.words" class="article-words">
					<Icon name="tabler:pilcrow" />
					{{ t('common.words', { n: formatNumber(readingTime?.words, uiLang) }) }}
				</span>
			</div>
		</article>
	</UtilLink>
</li>
</template>

<style scoped>
.article-list-item {
	margin: 1em 0;
}

.article-card {
	container-type: inline-size;
	position: relative;
	border-radius: 0.8em;
	color: var(--c-text);

	:global(:where(:root[data-spa-nav])) & {
		animation: float-in var(--motion-duration) var(--motion-easing) var(--delay, 0s) backwards;
	}

	> article {
		display: grid;
		gap: 0.5em;
		padding: 1em;
	}
}

.article-info {
	display: flex;
	flex-wrap: wrap;
	gap: 0.5em clamp(1em, 5%, 1.5em);
	font-size: 0.8em;
	color: var(--c-text-2);

	&:empty {
		display: none;
	}

	.use-updated {
		order: -1;
	}

	.article-translated {
		color: var(--c-primary);
	}

	.article-category {
		color: var(--c-cat, inherit);

		:global(.dark) & {
			color: var(--c-cat-dark, var(--c-cat, inherit));
		}
	}
}

.article-title {
	font-size: 1.2em;
	font-weight: 700;
	color: var(--c-text);
}

.article-description {
	font-size: 0.9em;
	color: var(--c-text-2);
}

.article-cover {
	position: absolute;
	opacity: 0.8;
	inset-inline-end: 0;
	top: 0;
	width: calc(40% + 2em);
	height: 100%;
	margin: 0;
	mask-image: linear-gradient(to var(--end), transparent, #FFF 50%);
	transition: opacity 0.2s;
	object-fit: cover;

	:hover > & {
		opacity: 1;
	}

	& + article {
		position: relative;
		width: 60%;
	}

	@media (max-width: 528px) {
		position: revert;
		width: 100%;
		height: auto;
		max-width: none;
		max-height: 256px;
		aspect-ratio: 2.4;
		margin-bottom: -10%;
		mask-image: linear-gradient(#FFF 50%, transparent);

		& + article {
			width: auto;

			> .article-title {
				text-shadow: 0 0 0.2em var(--ld-bg-card), 0 0 0.5em var(--ld-bg-card), 0 0 1em var(--ld-bg-card);
			}
		}
	}
}

@container (max-width: 528px) {
	.article-cover {
		position: revert;
		width: 100%;
		height: auto;
		max-width: none;
		max-height: 256px;
		aspect-ratio: 2.4;
		margin-bottom: -10%;
		mask-image: linear-gradient(#FFF 50%, transparent);

		& + article {
			width: auto;

			> .article-title {
				text-shadow: 0 0 0.2em var(--ld-bg-card), 0 0 0.5em var(--ld-bg-card), 0 0 1em var(--ld-bg-card);
			}
		}
	}
}
</style>
