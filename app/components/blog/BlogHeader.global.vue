<script setup lang="ts">
withDefaults(defineProps<{
	tag?: string
}>(), {
	tag: 'div',
})
const { data: site } = useMxSite()
const { data: theme } = useMxTheme()
// 侧栏顶部的图片：主题配置里指定的，否则用站长头像；同站 core 对象图归一到 /_mx_obj/ 走 IPX 缩放与 WebP 转码
const logo = computed(() => mxObjectImageOf(theme.value.header.logo || site.value.author.avatar, site.value) || '/images/avatar.svg')
const logoFormat = computed(() => isMxObjectImageSrc(logo.value) ? 'webp' : undefined)
const titleFont = computed(() => theme.value.header.titleFont
	? { fontFamily: `${JSON.stringify(theme.value.header.titleFont.family)}, "Noto Sans SC", sans-serif` }
	: undefined)
</script>

<template>
<UtilLink class="blog-header">
	<div v-if="theme.header.emojiTail.length" class="emoji-tail">
		<span
			v-for="(emoji, emojiIndex) in theme.header.emojiTail"
			:key="emojiIndex"
			class="split-char"
			:style="getFixedDelay(emojiIndex * .6 - 3)"
			v-text="emoji"
		/>
	</div>

	<NuxtImg
		:src="logo"
		:format="logoFormat"
		class="blog-logo round-cobblestone"
		:class="{ circle: theme.header.showTitle }"
		:alt="site.title"
		width="48"
		height="48"
		loading="eager"
		decoding="async"
	/>

	<div v-if="theme.header.showTitle" class="blog-text">
		<component :is="tag" class="header-title" :style="titleFont">
			<span
				v-for="(char, charIndex) in site.title"
				:key="charIndex"
				class="split-char"
				:style="getFixedDelay((charIndex + 1) * .1)"
				v-text="char"
			/>
		</component>

		<div v-if="theme.subtitle || site.introduce" class="header-subtitle">
			{{ theme.subtitle || site.introduce }}
		</div>
	</div>
</UtilLink>
</template>

<style scoped>
.blog-header {
	contain: layout;
	display: flex;
	align-items: center;
	gap: 0.5em;
	position: relative;
	margin: clamp(1rem, 2rem, 5vh) 1rem min(1rem, 5vh);
	line-height: 1.4;
	color: var(--c-text);
	user-select: none;
}

.blog-logo {
	height: 3em;

	&.circle {
		width: 3em;
		border-radius: 50%;
		box-shadow: var(--box-shadow-1), var(--box-shadow-3);
	}
}

/* 站名字体在主题配置的 header.titleFont 里设（字体名 + 字体文件地址），没设时用下面的后备字体。 */
/* 上游用阿里妈妈方圆体（可变字体）只含站名几个字的子集；用它的话先读字体的授权 */
.header-title {
	font-family: "Noto Sans SC", sans-serif;
	font-size: 1.5em;
	font-synthesis: none;
	font-variation-settings: "wght" 600, "BEVL" 100;

	> .split-char {
		animation: 3.14s infinite alternate vf-weight, 2.72s infinite alternate vf-bevel;
		animation-delay: var(--delay);
		animation-play-state: paused;
	}
}

.header-subtitle {
	font-size: 0.75em;
	color: var(--c-text-2);
}

@keyframes vf-weight {
	0% { font-weight: 600; }
	38.2% { font-weight: 300; }
	100% { font-weight: 900; }
}

@keyframes vf-bevel {
	from { font-variation-settings: "BEVL" 100; }
	to { font-variation-settings: "BEVL" 1; }
}

.emoji-tail {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(0, 1fr));
	align-content: center;
	justify-items: center;
	position: absolute;
	opacity: 0.2;
	inset: 0;
	font-size: 4rem;
	transition: opacity 1s;
	filter: blur(2px);
	pointer-events: none;
	z-index: -2;

	> .split-char {
		animation: 5s infinite alternate emoji-floating;
		animation-delay: var(--delay);
		animation-play-state: paused;
	}
}

.blog-header:hover {
	.emoji-tail {
		opacity: 0.5;
	}

	.split-char {
		animation-play-state: running;
	}
}

@keyframes emoji-floating {
	50% {
		transform: translate(-12px, -4px) scale(1.2);
		filter: blur(4px);
	}

	100% {
		transform: translate(-4px, -12px) scale(0.9);
		filter: blur(1px);
	}
}
</style>
