<script setup lang="ts">
const props = withDefaults(defineProps<{
	/** 视频类型，数字过长时需通过双引号传入字符串 */
	type?: 'raw' | 'bilibili' | 'bilibili-nano' | 'youtube' | 'douyin' | 'douyin-wide' | 'tiktok'
	id: string
	autoplay?: boolean
	/** 视频宽高比，如 `16 / 9` `1.6` */
	ratio?: string | number
	/** 仅 type 为 `raw` 时可用 */
	poster?: string
	/** 视频宽度 */
	width?: string
	/** 视频高度 */
	height?: string
	/** CSS Zoom 比例 */
	zoom?: number
}>(), {
	type: 'raw',
	height: '80vh',
})

const t = useT()

const PLATFORMS: Record<string, { label: string, title: string, icon: string }> = {
	'bilibili': { label: 'Bilibili', title: 'Bilibili video player', icon: 'ri:bilibili-fill' },
	'bilibili-nano': { label: 'Bilibili', title: 'Bilibili video player', icon: 'ri:bilibili-fill' },
	'youtube': { label: 'YouTube', title: 'YouTube video player', icon: 'tabler:brand-youtube' },
	'douyin': { label: 'Douyin', title: 'Douyin video player', icon: 'tabler:brand-tiktok' },
	'douyin-wide': { label: 'Douyin', title: 'Douyin video player', icon: 'tabler:brand-tiktok' },
	'tiktok': { label: 'TikTok', title: 'TikTok video player', icon: 'tabler:brand-tiktok' },
}

const platform = computed(() => PLATFORMS[props.type] ?? { label: 'Video', title: 'Embedded video player', icon: 'tabler:video' })

/** 第三方视频播放器默认使用点击占位（Facade），点击后再挂载 iframe：零首屏 TBT、零子帧 CLS、点播前零第三方请求与 Cookie */
const activated = ref(Boolean(props.autoplay))

const ratio = computed(() => {
	if (props.ratio) {
		return props.ratio
	}
	switch (props.type) {
		case 'raw':
			return undefined
		case 'douyin':
			return '27 / 56'
		case 'douyin-wide':
			return '1198 / 731'
		default:
			return '16 / 9'
	}
})

// 平台与 id 按格式校验后才拼地址（shared/utils/video.ts）；不合格的整个不渲染，raw 与封面只收站内路径与 http(s)
const src = computed(() => videoSrcOf(props.type, props.id, props.autoplay || activated.value))
const poster = computed(() => mediaUrlOf(props.poster))

const videoPlayer = useTemplateRef('video-player')

// 抖音会预检测宽度是否小于 730px，再返回竖屏或横屏模式
// douyin-wide 等点击激活后按容器宽度缩放触发横屏模式
const zoom = ref<number>()
const zoomFactorForFixed = {
	'douyin': 0.0031,
	'douyin-wide': 0.00134,
}

function useZoomHelper(resizeType: keyof typeof zoomFactorForFixed) {
	useResizeObserver(videoPlayer, ([entry]) => {
		if (!entry)
			return
		const { width } = entry.contentRect
		const zoomFactor = zoomFactorForFixed[resizeType]
		zoom.value = width * zoomFactor
	})
}

onMounted(() => {
	if (props.type in zoomFactorForFixed)
		useZoomHelper(props.type as keyof typeof zoomFactorForFixed)
})
</script>

<template>
<div
	v-if="src"
	ref="video-player"
	class="video"
	:style="{
		aspectRatio: ratio,
		maxWidth: width,
		maxHeight: height,
	}"
>
	<video
		v-if="type === 'raw'"
		:poster
		:src
		controls
		preload="none"
	/>
	<iframe
		v-else-if="activated"
		:src
		:title="platform.title"
		:style="{ zoom }"
		scrolling="no"
		allow="accelerometer; autoplay; clipboard-write; encrypted-media; fullscreen; gyroscope; picture-in-picture"
	/>
	<button
		v-else
		type="button"
		class="video-facade"
		:aria-label="t('content.loadVideoPlayer', { platform: platform.label })"
		@click="activated = true"
	>
		<span class="video-facade-play" aria-hidden="true">
			<Icon name="tabler:player-play-filled" />
		</span>
		<span class="video-facade-action">{{ t('content.playVideo') }}</span>
		<span class="video-facade-meta">
			<Icon :name="platform.icon" aria-hidden="true" />
			<span>{{ platform.label }}</span>
			<span class="video-facade-id">{{ id }}</span>
		</span>
	</button>
</div>
</template>

<style scoped>
.video {
	contain: paint;
	border-radius: 0.8rem;
	box-shadow: var(--box-shadow-2);
	background-color: var(--c-bg-2);

	article & {
		margin: 2rem auto;
	}
}

iframe, video {
	display: block;
	width: 100%;
	height: 100%;
}

.video-facade {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 0.65rem;
	width: 100%;
	height: 100%;
	padding: 1.25rem;
	border: 1px solid var(--c-border);
	border-radius: inherit;
	background: linear-gradient(135deg, var(--c-bg-2), var(--c-bg-3));
	color: var(--c-text);
	transition: background-color 0.2s, border-color 0.2s;

	&:hover, &:focus-visible {
		border-color: var(--c-primary);

		.video-facade-play {
			transform: scale(1.06);
		}
	}

	&:focus-visible {
		outline: 2px solid var(--c-primary);
		outline-offset: -2px;
	}
}

.video-facade-play {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 3.4rem;
	height: 3.4rem;
	border-radius: 50%;
	box-shadow: var(--box-shadow-2);
	background-color: var(--c-primary);
	font-size: 1.4rem;
	color: #FFF;
	transition: transform 0.2s;
}

.video-facade-action {
	font-size: 0.95rem;
	font-weight: 600;
	color: var(--c-text);
}

.video-facade-meta {
	display: inline-flex;
	align-items: center;
	gap: 0.4em;
	font-size: 0.82rem;
	color: var(--c-text-2);
}

.video-facade-id {
	font-family: var(--font-monospace);
	color: var(--c-text-3);
}
</style>
