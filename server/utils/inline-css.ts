const STYLE_TAG_RE = /<style(?:\s[^>]*)?>([\s\S]*?)<\/style>/gi
const NUXT_STYLESHEET_LINK_RE = /<link\s+rel="stylesheet"\s+href="(\/_nuxt\/[\w.-]+\.css)"(?:\s+crossorigin(?:="")?)?\s*>/gi

/**
 * Vite 8 (Rolldown) 在开启 `features.inlineStyles` 时仍会把共享静态块上的 `.css` 写进 SSR `<link rel="stylesheet">`，
 * 造成与 `<head>` 内已内联 `<style>` 的重复阻塞下载：
 * - 若该 `.css` 文件的全部规则已在当前页 `<style>` 中内联，直接移除重复的 `<link>`；
 * - 若其中含未参与 SSR 渲染的客户端子组件样式（如 `<ClientOnly>` 评论区、折叠弹窗），转为 `media="print" onload="this.media='all'"` 异步加载（`onload` 哈希已在 `server/utils/csp.ts` 放行），彻底消除首屏阻塞 `.css` 请求；
 * - 读取不到本地产物文件时原样保留 `<link>` 兜底。
 */
export function dedupeInlinedCssLinks(
	headChunks: string[],
	readAssetCss: (href: string) => string | undefined,
): string[] {
	const inlinedBlocks: string[] = []
	for (const chunk of headChunks) {
		for (const match of chunk.matchAll(STYLE_TAG_RE)) {
			const css = match[1]?.trim()
			if (css)
				inlinedBlocks.push(css)
		}
	}
	if (!inlinedBlocks.length)
		return headChunks

	return headChunks.map(chunk => chunk.replace(NUXT_STYLESHEET_LINK_RE, (fullTag, href: string) => {
		const assetCss = readAssetCss(href)
		if (assetCss === undefined)
			return fullTag
		let remaining = assetCss.trim()
		for (const block of inlinedBlocks) {
			if (remaining.includes(block))
				remaining = remaining.replaceAll(block, '').trim()
			if (!remaining)
				return ''
		}
		if (!remaining)
			return ''
		return `<link rel="stylesheet" href="${href}" media="print" onload="this.media='all'" crossorigin><noscript><link rel="stylesheet" href="${href}" crossorigin></noscript>`
	}))
}
