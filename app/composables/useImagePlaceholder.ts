import type { MaybeElementRef } from '@vueuse/core'
import { thumbHashToDataURL } from 'thumbhash'

const ACCENT = /^#(?:[\da-f]{3}|[\da-f]{6})$/i
const THUMBHASH = /^[A-Z0-9+/]{16,120}={0,2}$/i

/** base64 的 thumbhash → 模糊占位图的 data URL；格式不对、解码失败都返回 undefined */
export function thumbhashDataUrl(hash: string | undefined) {
	if (!hash || !THUMBHASH.test(hash))
		return undefined
	try {
		return thumbHashToDataURL(Uint8Array.from(atob(hash), char => char.charCodeAt(0)))
	}
	catch {
		return undefined
	}
}

/**
 * 图片加载前的占位：主色当底色（服务端渲染就有），进入视口前 300px 时再把 thumbhash 解成模糊图垫在图片底下
 * （避免屏外懒加载图片在水合时一次性生成并触发大量 data:image 请求），图片加载完就把两样都去掉
 */
export function useImagePlaceholder(options: MaybeRefOrGetter<{ accent?: string, thumbhash?: string }>, target: MaybeElementRef) {
	const loaded = ref(false)
	const blur = ref<string>()
	let stopObserver: (() => void) | undefined

	function revealBlur() {
		stopObserver?.()
		stopObserver = undefined
		if (loaded.value || blur.value)
			return
		blur.value = thumbhashDataUrl(toValue(options).thumbhash)
	}

	onMounted(() => {
		const el = unrefElement(target)
		if (el instanceof HTMLImageElement && el.complete && el.naturalWidth) {
			loaded.value = true
			return
		}
		if (!toValue(options).thumbhash)
			return
		if (typeof IntersectionObserver === 'undefined') {
			revealBlur()
			return
		}
		const { stop } = useIntersectionObserver(target, ([entry]) => {
			if (entry?.isIntersecting)
				revealBlur()
		}, { rootMargin: '300px' })
		stopObserver = stop
	})

	onBeforeUnmount(() => {
		stopObserver?.()
	})

	const style = computed(() => {
		if (loaded.value)
			return undefined
		const { accent } = toValue(options)
		return {
			backgroundColor: accent && ACCENT.test(accent) ? accent : undefined,
			backgroundImage: blur.value ? `url("${blur.value}")` : undefined,
			backgroundSize: blur.value ? 'cover' : undefined,
		}
	})

	function onLoad() {
		loaded.value = true
		stopObserver?.()
		stopObserver = undefined
	}

	return { style, onLoad }
}
