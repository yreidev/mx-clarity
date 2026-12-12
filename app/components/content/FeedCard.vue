<script setup lang="ts">
import type { CSSProperties } from 'vue'
import type { FeedEntry } from '~/types/feed'
// eslint-disable-next-line unused-imports/no-unused-imports
import { Temporal } from 'temporal-polyfill'

const props = defineProps<FeedEntry>()

const t = useT()
const locale = useUiLocale()
const { mxSrc, mxFormat } = useMxImage()
const appConfig = useAppConfig()
const route = useRoute()
const isInspect = computed(() => import.meta.dev && route.query.inspect !== undefined)

const title = computed(() => props.title ?? props.sitenick ?? props.author)
const domainTip = computed(() => getDomainType(getMainDomain(props.link, true)))
const domainIcon = computed(() => getDomainIcon(props.link))

function getInspectStyle(src: string): CSSProperties {
	src = getMainDomain(src)
	let color = 'red'

	if (src === getMainDomain(props.link))
		color = 'transparent' // 来自源站
	else if (src === 'gstatic.cn' || src === 'webp.se')
		color = 'yellow' // 来自API获取
	else if (src === 'qlogo.cn')
		color = 'lightblue' // 来自QQ头像
	else if (src === ('wsrv.nl'))
		color = 'lightgreen' // 来自GitHub头像

	return {
		border: `2px solid ${color}`,
		boxSizing: 'content-box',
	}
}
</script>

<template>
<Tooltip :delay="200" interactive ^role="link" hide-on-click="toggle">
	<UtilLink
		class="feed-card gradient-card"
		data-transition-enter
		:to="error ? undefined : link"
		rel="noopener"
		:data-error="error"
	>
		<div class="avatar" :title="feed || !appConfig.link.remindNoFeed ? undefined : t('content.noFeed')">
			<ClientOnly v-if="isInspect">
				<span style="position: absolute; left: 100%; white-space: nowrap;" v-text="title" />
				<NuxtImg v-if="icon" :src="icon" :title="icon" :style="getInspectStyle(icon)" />
				<NuxtImg v-if="avatar" :src="avatar" :title="avatar" :style="getInspectStyle(avatar)" />
			</ClientOnly>

			<NuxtImg
				v-else-if="avatar"
				class="round-cobblestone"
				:src="mxSrc(avatar)"
				:format="mxFormat(avatar)"
				width="40"
				height="40"
				:alt="author"
				loading="lazy"
				decoding="async"
			/>
			<Icon v-else class="round-cobblestone" name="tabler:user-circle" />
			<Icon v-if="appConfig.link.remindNoFeed && !feed" class="no-feed" name="tabler:bell-off" />
		</div>

		<span class="author">{{ author }}</span>
		<span class="sitenick">{{ sitenick }}</span>
	</UtilLink>

	<template #content>
		<div class="site-content">
			<NuxtImg
				v-if="icon"
				class="site-icon"
				:src="mxSrc(icon)"
				:format="mxFormat(icon)"
				width="24"
				height="24"
				:alt="title"
				loading="lazy"
				decoding="async"
			/>

			<div class="site-info">
				<h3 class="text-creative">
					{{ title }}
				</h3>

				<code class="domain" :title="domainTip && t(domainTip)">
					<span>{{ getDomain(link) }}</span>
					<Icon v-if="domainIcon" class="domain-mark" :name="domainIcon" />
				</code>
			</div>

			<Icon
				v-for="arch in archs" :key="arch"
				class="arch" :name="getArchIcon(arch)" :title="arch"
			/>
		</div>
		<div class="desc-content">
			<div v-if="date" class="date">
				{{ Temporal.PlainDate.from(date).toLocaleString(locale) }}
			</div>

			<p>{{ error ?? desc }}</p>

			<p v-if="comment">
				<Icon name="tabler:message-dots" /> {{ comment }}
			</p>
		</div>
	</template>
</Tooltip>
</template>

<style scoped>
.feed-card {
	display: flex;
	align-items: center;
	gap: 0.2em;
	width: 14em;
	margin: 1em auto;
	padding: 0.5em;
	line-height: 1.4;
	transition: transform 0.2s;

	:global(:where(:root[data-spa-nav])) & {
		animation: float-in 0.2s var(--delay) backwards;
	}

	&:hover {
		transform: translateY(-2px);
	}

	&[data-error] {
		opacity: 0.5;
		cursor: not-allowed;
	}

	.avatar {
		position: relative;
		margin: 0 0.5em 0 0;

		img {
			display: block;
			width: 2.5rem;
			height: 2.5rem;
			border-radius: 50%;
			box-shadow: var(--box-shadow-2);
			background-color: var(--ld-bg-card);
			object-fit: cover;
		}

		.no-feed {
			position: absolute;
			inset-inline-end: -0.5em;
			bottom: 0;
		}
	}

	.author {
		overflow: hidden; /* 长词折行 */
	}

	.sitenick {
		opacity: 0.4;
		font-size: 0.8em;
	}

	.no-feed {
		opacity: 0.6;
		font-size: 0.8em;
	}
}

/* https://vue-tippy.netlify.app/props#appendto */
/* Tooltip 位于组件根部时，interactive tippy 会插入到父组件 */
:deep() ~ [data-tippy-root] > .tippy-box {
	overflow: hidden;
	overflow: clip; /* 需保留气泡箭头 */
	padding: 0;

	&[data-placement="top"] > .tippy-svg-arrow {
		fill: var(--c-bg-1);
	}
}

.site-content {
	display: flex;
	align-items: center;
	gap: 0.5em;
	padding: 0.5em 1em;

	.site-icon {
		width: 1.5rem;
		height: 1.5rem;
		border-radius: 4px;
		object-fit: contain;
	}

	.site-info {
		flex: 1;
		margin-inline-end: 0.5em;

		.domain {
			font-size: 0.9em;
		}

		.domain-mark {
			font-size: 0.8em;
			vertical-align: super;
		}
	}
}

.desc-content {
	position: relative;
	padding: 0.5em 1em;
	background-color: var(--c-bg-1);

	p + p {
		margin-top: 0.5em;
	}

	.date {
		position: absolute;
		opacity: 0.1;
		inset-inline-end: -0.1em;
		bottom: -0.3em;
		font-size: 3em;
		font-weight: bold;
		white-space: nowrap;
		pointer-events: none;
	}
}
</style>
