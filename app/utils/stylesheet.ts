/** 只在 SSR 时异步加载，避免 Unhead 水合时把已生效的样式从 all 改回 print。 */
export function externalStylesheet(href: string) {
	return {
		rel: 'stylesheet' as const,
		href,
		...(import.meta.server ? { media: 'print', onload: 'this.media=\'all\'' } : {}),
	}
}

const fontStylesheets = [
	'https://fonts.googleapis.cn/css2?family=JetBrains+Mono:ital,wght@0,100..800;1,100..800&family=Noto+Serif+SC:wght@200..900&display=swap',
	'https://fonts.bytedance.com/dfd/api/v1/css?family=DOUYINSANSBOLD-GB&display=swap',
]

export const fontStylesheetHead = {
	link: fontStylesheets.map(externalStylesheet),
	noscript: [{ innerHTML: fontStylesheets.map(href => `<link rel="stylesheet" href="${href}">`).join('') }],
}
