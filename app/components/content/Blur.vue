<script setup lang="ts">
defineProps<{
	text?: string
}>()

// 剧透：鼠标悬停时看得到；键盘与读屏靠无内嵌文本的触发层展开（避免未展开时模糊文字触发 WCAG 2.5.3 label-content-name-mismatch）
const revealed = ref(false)
const t = useT()
</script>

<template>
<span
	class="blur-wrap"
	:class="{ revealed }"
	@click="!revealed && (revealed = true)"
>
	<span
		class="blur blur-trigger"
		role="button"
		tabindex="0"
		:aria-expanded="revealed"
		:aria-label="t('content.spoilerPressReveal')"
		@click.stop="revealed = !revealed"
		@keydown.enter.prevent="revealed = !revealed"
		@keydown.space.prevent="revealed = !revealed"
	/>
	<span class="blur-content" :aria-hidden="!revealed || undefined"><slot>{{ text }}</slot></span>
</span>
</template>

<style scoped>
.blur-wrap {
	position: relative;
	cursor: pointer;

	&.revealed {
		cursor: auto;
	}

	&:has(> .blur-trigger:focus-visible) {
		border-radius: 0.2em;
		outline: 2px solid var(--c-primary);
		outline-offset: 2px;
	}
}

.blur-trigger {
	position: absolute;
	inset: -3px 0;
	min-width: 24px;
	min-height: 24px;

	&:focus {
		outline: none;
	}

	.blur-wrap.revealed > & {
		pointer-events: none;
	}
}

.blur-content {
	transition: filter 0.2s;
	filter: blur(4px);
	user-select: none;

	.blur-wrap:hover > &,
	.blur-wrap.revealed > & {
		filter: blur(0);
	}

	.blur-wrap.revealed > & {
		user-select: auto;
	}
}
</style>
