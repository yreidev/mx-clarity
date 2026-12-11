import type { ArticleDetail } from '~/types/article'
import type { ThemeConfig } from '~/types/theme'

/**
 * 获取已加载的文章内容/元信息。文章、日记、独立页的详情共用 `mxPostKey`；
 * 日记没有 article 字段，只提供目录
 */
export function useArticle(path?: MaybeRefOrGetter<string | undefined>) {
	const route = useRoute()
	const pagePath = computed(() => toValue(path) ?? route.path)
	const detail = computed(() => useNuxtData<Partial<Pick<ArticleDetail, 'article' | 'toc'>> | null | undefined>(mxPostKey(pagePath.value)).data.value)

	return {
		post: computed(() => detail.value?.article),
		toc: computed(() => detail.value?.toc),
	}
}

/** 分类的图标与颜色：主题配置里的在前，blog.config.ts 的默认值兜底。模板里也会调用，所以只读已取好的数据 */
function themeCategoryOf(category?: string) {
	return useNuxtData<ThemeConfig>('mx-theme-config').data.value?.categories.find(c => c.name === category)
}

export function getCategoryIcon(category?: string) {
	const appConfig = useAppConfig()
	return themeCategoryOf(category)?.icon ?? appConfig.article.categories[category!]?.icon ?? 'tabler:folder'
}

export function getCategoryColor(category?: string) {
	const appConfig = useAppConfig()
	return themeCategoryOf(category)?.color ?? appConfig.article.categories[category!]?.color
}

const HEX_COLOR = /^#([\da-f]{3}|[\da-f]{6})$/i

function parseHexRgb(color: string): [number, number, number] | undefined {
	const raw = HEX_COLOR.exec(color.trim())?.[1]
	if (!raw)
		return undefined
	if (raw.length === 3) {
		return [
			Number.parseInt(raw[0]! + raw[0]!, 16),
			Number.parseInt(raw[1]! + raw[1]!, 16),
			Number.parseInt(raw[2]! + raw[2]!, 16),
		]
	}
	return [
		Number.parseInt(raw.slice(0, 2), 16),
		Number.parseInt(raw.slice(2, 4), 16),
		Number.parseInt(raw.slice(4, 6), 16),
	]
}

function relativeLuminance([r, g, b]: [number, number, number]) {
	const linear = (c: number) => {
		const s = c / 255
		return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
	}
	return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

function contrastRatio(l1: number, l2: number) {
	const [hi, lo] = l1 >= l2 ? [l1, l2] : [l2, l1]
	return (hi + 0.05) / (lo + 0.05)
}

function rgbToHsl([r, g, b]: [number, number, number]): [number, number, number] {
	const rn = r / 255
	const gn = g / 255
	const bn = b / 255
	const max = Math.max(rn, gn, bn)
	const min = Math.min(rn, gn, bn)
	const l = (max + min) / 2
	if (max === min)
		return [0, 0, l]
	const d = max - min
	const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
	let h = 0
	if (max === rn)
		h = (gn - bn) / d + (gn < bn ? 6 : 0)
	else if (max === gn)
		h = (bn - rn) / d + 2
	else
		h = (rn - gn) / d + 4
	return [h * 60, s, l]
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
	if (s === 0) {
		const v = Math.round(l * 255)
		return [v, v, v]
	}
	const c = (1 - Math.abs(2 * l - 1)) * s
	const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
	const m = l - c / 2
	let [r1, g1, b1] = [0, 0, 0]
	if (h < 60)
		[r1, g1, b1] = [c, x, 0]
	else if (h < 120)
		[r1, g1, b1] = [x, c, 0]
	else if (h < 180)
		[r1, g1, b1] = [0, c, x]
	else if (h < 240)
		[r1, g1, b1] = [0, x, c]
	else if (h < 300)
		[r1, g1, b1] = [x, 0, c]
	else
		[r1, g1, b1] = [c, 0, x]
	return [
		Math.round((r1 + m) * 255),
		Math.round((g1 + m) * 255),
		Math.round((b1 + m) * 255),
	]
}

function toHex([r, g, b]: [number, number, number]) {
	return `#${[r, g, b].map(v => Math.min(255, Math.max(0, v)).toString(16).padStart(2, '0')).join('')}`
}

function ensureAccessibleHex(color: string, rgb: [number, number, number], bgLum: number, minRatio = 4.6) {
	if (contrastRatio(relativeLuminance(rgb), bgLum) >= minRatio)
		return color
	const [h, s, l] = rgbToHsl(rgb)
	let low = bgLum > 0.5 ? 0 : l
	let high = bgLum > 0.5 ? l : 1
	let best = hslToRgb(h, s, bgLum > 0.5 ? 0 : 1)
	for (let i = 0; i < 16; i++) {
		const mid = (low + high) / 2
		const candidate = hslToRgb(h, s, mid)
		if (contrastRatio(relativeLuminance(candidate), bgLum) >= minRatio) {
			best = candidate
			if (bgLum > 0.5)
				low = mid
			else
				high = mid
		}
		else if (bgLum > 0.5) {
			high = mid
		}
		else {
			low = mid
		}
	}
	return toHex(best)
}

/**
 * 分类文字在浅色（`#f9fafb` / `#ffffff`）与深色（`#222429`）卡片上的无障碍颜色变量：
 * 站长配置的 hex 颜色若已满足 WCAG AA（>= 4.6:1）则原样保留；过亮或过暗时保持原色相与饱和度微调明度，SSR 与客户端输出一致无水合差异
 */
export function getCategoryTextStyle(category?: string): Record<string, string> | undefined {
	const color = getCategoryColor(category)
	if (!color)
		return undefined
	const rgb = parseHexRgb(color)
	if (!rgb)
		return { '--c-cat': color, '--c-cat-dark': color }
	return {
		'--c-cat': ensureAccessibleHex(color, rgb, 0.955),
		'--c-cat-dark': ensureAccessibleHex(color, rgb, 0.02),
	}
}

interface GetPostTypeClassNameOptions {
	prefix?: string
}

export function getPostTypeClassName(type = 'tech', options?: GetPostTypeClassNameOptions) {
	const { prefix = 'text' } = options || {}
	return `${prefix}-${type}`
}
