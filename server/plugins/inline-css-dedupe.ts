import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import process from 'node:process'
import { dedupeInlinedCssLinks } from '../utils/inline-css'

const SAFE_NUXT_CSS_HREF = /^\/_nuxt\/[\w.-]+\.css$/

function resolvePublicDir(): string | undefined {
	const candidates = [
		process.argv[1] ? resolve(dirname(process.argv[1]), '../public') : undefined,
		resolve(process.cwd(), '.output/public'),
	]
	return candidates.find(dir => dir && existsSync(resolve(dir, '_nuxt')))
}

export default defineNitroPlugin((nitroApp) => {
	if (import.meta.dev)
		return

	let publicDir: string | null | undefined
	const cssCache = new Map<string, string | null>()

	function readAssetCss(href: string): string | undefined {
		if (!SAFE_NUXT_CSS_HREF.test(href))
			return undefined
		if (cssCache.has(href))
			return cssCache.get(href) ?? undefined
		if (publicDir === undefined)
			publicDir = resolvePublicDir() ?? null
		if (!publicDir)
			return undefined
		const filePath = resolve(publicDir, href.slice(1))
		if (!filePath.startsWith(`${publicDir}/`)) {
			cssCache.set(href, null)
			return undefined
		}
		try {
			const content = readFileSync(filePath, 'utf8')
			if (cssCache.size >= 512)
				cssCache.delete(cssCache.keys().next().value!)
			cssCache.set(href, content)
			return content
		}
		catch {
			cssCache.set(href, null)
			return undefined
		}
	}

	nitroApp.hooks.hook('render:html', (html) => {
		html.head = dedupeInlinedCssLinks(html.head, readAssetCss)
	})
})
