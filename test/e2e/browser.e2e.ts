/**
 * 真浏览器里的页面：内容安全策略下没有报错、站长脚本只执行一次、富内容照常渲染、几处无障碍要求。
 * 对外的请求一律拦下：站长脚本换成计数脚本，外部样式按需模拟，测试不依赖外网
 */
import type { Browser, BrowserContext, Page } from 'playwright-core'
import type { Router } from 'vue-router'
import type { FakeCore } from './fake-core'
import type { ThemeServer } from './harness'
import { chromium } from 'playwright-core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startFakeCore } from './fake-core'
import { chromePath, startTheme } from './harness'

const THEME_SCRIPT = 'https://stats.example.test/script.js'
const THEME = { timeZone: 'Asia/Shanghai', scripts: [{ src: THEME_SCRIPT, defer: true }] }
const PAGES = ['/', '/posts/tech/mx-syntax-sample', '/posts/tech/xss-probe', '/posts/tech', '/archive', '/timeline', '/notes', '/notes/2', '/notes/series', '/notes/series/sample-topic', '/thinking', '/thinking/184833891280883712', '/says', '/link', '/projects', '/membership', '/search?q=示例', '/about', '/nope-404']

const chrome = chromePath()

interface BlogRoot extends HTMLElement {
	__vue_app__: { $nuxt: { isHydrating: boolean, $router: Router } }
}

describe.skipIf(!chrome)('浏览器', () => {
	let core: FakeCore
	let theme: ThemeServer
	let browser: Browser
	let context: BrowserContext
	const external: string[] = []

	beforeAll(async () => {
		// 日记详情慢一点，站内跳转时看得到加载状态
		core = await startFakeCore({ theme: THEME, slow: /^\/notes\/nid\// })
		theme = await startTheme(core.apiUrl)
		browser = await chromium.launch({ executablePath: chrome, headless: true })
		context = await browser.newContext()
		await context.route('**/*', (route) => {
			const url = route.request().url()
			if (url.startsWith(theme.url))
				return route.continue()
			external.push(url)
			if (url === THEME_SCRIPT)
				return route.fulfill({ contentType: 'text/javascript', body: 'window.__themeScriptRuns = (window.__themeScriptRuns || 0) + 1' })
			return route.abort()
		})
		// CSP 违规与 aria-busy 的变化记在页面里；注入脚本走调试协议，不受 CSP 管
		await context.addInitScript(() => {
			const w = window as unknown as { __csp: string[], __busy: string[] }
			w.__csp = []
			w.__busy = []
			document.addEventListener('securitypolicyviolation', event => w.__csp.push(`${event.violatedDirective} ${event.blockedURI}`))
			new MutationObserver(records => records.forEach(record => w.__busy.push(String((record.target as Element).getAttribute('aria-busy')))))
				.observe(document, { subtree: true, attributes: true, attributeFilter: ['aria-busy'] })
		})
	})

	afterAll(async () => {
		await browser?.close()
		await theme?.close()
		await core?.close()
	})

	async function open(path: string) {
		const page = await context.newPage()
		const errors: string[] = []
		page.on('pageerror', error => errors.push(error.message))
		const res = await page.goto(`${theme.url}${encodeURI(path)}`, { waitUntil: 'networkidle' })
		return { page, errors, status: res?.status() ?? 0 }
	}

	const violations = (page: Page) => page.evaluate(() => (window as unknown as { __csp: string[] }).__csp)
	const themeScriptRuns = (page: Page) => page.evaluate(() => (window as unknown as { __themeScriptRuns?: number }).__themeScriptRuns ?? 0)
	const push = (page: Page, path: string) => page.evaluate(to => document.querySelector<BlogRoot>('#blog-root')!.__vue_app__.$nuxt.$router.push(to), path)

	it('逐页打开：没有 CSP 违规、没有页面错误；站长脚本执行且只执行一次', async () => {
		for (const path of PAGES) {
			const { page, errors, status } = await open(path)
			expect(status, path).toBeLessThan(500)
			expect(await violations(page), path).toEqual([])
			expect(errors, path).toEqual([])
			expect(await themeScriptRuns(page), path).toBe(1)
			await page.close()
		}
	})

	it('站内跳转：脚本由 strict-dynamic 放行，没有违规；站长脚本不重复插入；加载时容器 aria-busy', async () => {
		const { page, errors } = await open('/')
		for (const path of ['/posts/tech/mx-syntax-sample', '/archive', '/notes/2', '/thinking', '/membership']) {
			// push 在路由确认后就返回，页面的数据还在取：等过加载指示器的 200 毫秒节流，再等 aria-busy 去掉才跳下一页
			await push(page, path)
			await page.waitForTimeout(300)
			await page.waitForFunction(() => !document.querySelector('#main-content')?.hasAttribute('aria-busy'))
		}
		expect(await violations(page)).toEqual([])
		expect(errors).toEqual([])
		expect(await themeScriptRuns(page)).toBe(1)
		expect(await page.locator(`script[src="${THEME_SCRIPT}"]`).count()).toBe(1)
		// 日记详情慢 800 毫秒：跳过去的那段时间主体容器是 aria-busy，完了就去掉
		expect(await page.evaluate(() => (window as unknown as { __busy: string[] }).__busy)).toContain('true')
		expect(await page.locator('#main-content').getAttribute('aria-busy')).toBeNull()
		await page.close()
	})

	it.each(['水合前', '水合后'])('字体与 KaTeX 在%s加载完成，水合和站内切页后样式仍生效', async (timing) => {
		const page = await context.newPage()
		const article = '/posts/tech/mx-syntax-sample'
		const styles = page.locator('link[rel="stylesheet"]:is([href^="https:"], [href*="katex"])')
		const katex = styles.and(page.locator('[href*="katex"]'))
		const active = () => styles.evaluateAll(links => links.filter(link =>
			link instanceof HTMLLinkElement && link.sheet && matchMedia(link.media || 'all').matches,
		).length)
		const gate = Promise.withResolvers<void>()
		// 分别拦住 Nuxt 脚本或样式，确定加载顺序，不靠网络速度触发竞态。
		await page.route('**/*', async (route) => {
			const request = route.request()
			if (request.resourceType() === 'stylesheet' && (request.url().startsWith('https:') || request.url().includes('katex'))) {
				if (timing === '水合后')
					await gate.promise
				if (request.url().startsWith(theme.url))
					return route.fallback()
				return route.fulfill({ contentType: 'text/css', body: ':root { --test-style: loaded }' })
			}
			if (timing === '水合前' && request.resourceType() === 'script' && request.url().startsWith(theme.url))
				await gate.promise
			return route.fallback()
		})
		try {
			await page.goto(theme.url + article, { waitUntil: 'commit' })
			if (timing === '水合前') {
				await expect.poll(() => styles.and(page.locator('[media="all"]')).count(), { timeout: 10_000 }).toBe(3)
			}
			else {
				await page.waitForFunction(() => document.querySelector<BlogRoot>('#blog-root')?.__vue_app__?.$nuxt.isHydrating === false)
				expect(await styles.and(page.locator('[media="print"]')).count()).toBe(3)
			}
			gate.resolve()
			await page.waitForLoadState('networkidle')
			expect(await active()).toBe(3)
			expect(await katex.evaluate(el => new URL((el as HTMLLinkElement).href).origin)).toBe(theme.url)
			expect(await page.evaluate(async () => (await document.fonts.load('16px KaTeX_Main')).length)).toBeGreaterThan(0)
			await push(page, '/archive')
			await katex.waitFor({ state: 'detached' })
			expect(await active()).toBe(2)
			await push(page, article)
			await katex.waitFor({ state: 'attached' })
			await expect.poll(active, { timeout: 10_000 }).toBe(3)
			expect(await violations(page)).toEqual([])
		}
		finally {
			gate.resolve()
			await page.close()
		}
	})

	it('文章页：代码块、公式、mermaid、视频照常渲染；只有一个 keywords；代码高亮不从 esm.sh 取', async () => {
		const { page } = await open('/posts/tech/mx-syntax-sample')
		await page.locator('.mermaid-diagram').scrollIntoViewIfNeeded()
		await page.locator('.mermaid-diagram svg').waitFor()
		await page.locator('pre.shiki').first().scrollIntoViewIfNeeded()
		await page.locator('pre.shiki .line').first().waitFor()
		expect(await page.locator('pre.shiki').count()).toBeGreaterThan(0)
		expect(await page.locator('.katex').count()).toBeGreaterThan(0)
		// 第三方视频默认显示点击占位，点开后再挂载 iframe（不提前连第三方播放器）
		expect(await page.locator('iframe[src^="https://player.bilibili.com/"]').count()).toBe(0)
		await page.locator('button.video-facade').click()
		expect(await page.locator('iframe[src^="https://player.bilibili.com/"]').count()).toBe(1)
		expect(await page.locator('meta[name="keywords"]').count()).toBeLessThanOrEqual(1)
		expect(await violations(page)).toEqual([])
		expect(external.filter(url => url.includes('esm.sh'))).toEqual([])
		await page.close()
	})

	it('无障碍与按需样式：剧透能用键盘展开、提及链接带平台名、侧栏搜索是按钮、<menu> 仅含 <li>、无公式页不加载 KaTeX CSS', async () => {
		const home = await open('/')
		// 首页无公式，不加载 katex.min.css
		expect(await home.page.locator('link[href*="katex"]').count()).toBe(0)
		// 全页 <menu> 的直接子元素只能是 <li>（满足 Axe list 规则）
		expect(await home.page.evaluate(() => [...document.querySelectorAll('menu > *')].filter(el => el.tagName !== 'LI').map(el => el.tagName))).toEqual([])
		expect(await home.page.locator('h1').count()).toBe(1)
		await home.page.close()

		const { page } = await open('/posts/tech/mx-syntax-sample')
		expect(await page.locator('link[href*="katex"]').count()).toBe(1)
		const spoiler = page.locator('.blur[role="button"]').first()
		expect(await spoiler.getAttribute('aria-expanded')).toBe('false')
		expect(await spoiler.getAttribute('aria-label')).toBe('剧透内容，按下显示')
		await spoiler.focus()
		await page.keyboard.press('Enter')
		expect(await spoiler.getAttribute('aria-expanded')).toBe('true')
		expect(await page.locator('a[aria-label="X 用户 example"]').count()).toBe(1)
		expect(await page.locator('button.search-btn').count()).toBe(1)
		await page.close()
	})
})
