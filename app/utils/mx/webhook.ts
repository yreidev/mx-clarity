/**
 * core 的 webhook：验签与「事件 → 要清的缓存」。纯模块，由 server 路由调用。
 *
 * core 对 `JSON.stringify(payload)` 算 HMAC-SHA256，放在 `X-Webhook-Signature256`（小写 hex）；事件名在 `X-Webhook-Event`。
 * 时间戳不在签名里，挡不住重放：所以 payload 的内容一概不用，只用事件名决定清哪些缓存，被重放也只是多清几次
 */
import { Buffer } from 'node:buffer'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { CANDIDATE_LANGS } from '~~/shared/utils/lang'

const HEX_SHA256 = /^[0-9a-f]{64}$/

/** 对请求体的原始字节验签：先看形状，再按等长比较 */
export function verifyWebhookSignature(body: Buffer | string, signature: unknown, secret: string) {
	if (!secret || typeof signature !== 'string' || !HEX_SHA256.test(signature))
		return false
	const expected = createHmac('sha256', secret).update(body).digest()
	const received = Buffer.from(signature, 'hex')
	return received.length === expected.length && timingSafeEqual(received, expected)
}

const POSTS = ['mx-articles', 'mx-post-detail', 'mx-anchor-blocks', 'mx-feed', 'mx-sitemap', 'mx-stats', 'mx-timeline', 'mx-activity']
const NOTES = ['mx-notes', 'mx-note-detail', 'mx-anchor-blocks', 'mx-timeline', 'mx-feed', 'mx-sitemap', 'mx-stats', 'mx-activity']
const SAYS = ['mx-says', 'mx-says-all', 'mx-feed-says']
const THINKING = ['mx-thinking', 'mx-top', 'mx-feed-thinking']

/** 不进服务端渲染页面的缓存：订阅源、站点地图，以及只在浏览器里取的「最近动态」、划词块、core 版本 */
const PAGELESS_CACHES = new Set([
	'mx-activity',
	'mx-top',
	'mx-feed',
	'mx-feed-says',
	'mx-feed-thinking',
	'mx-sitemap',
	'mx-anchor-blocks',
	'mx-core-version',
])

/**
 * 只影响特定栏目 SSR 页面的缓存：对应的挂件（随机说说、最近动态）在侧栏都是纯浏览器取数（`onMounted` / `server: false`），
 * 只有该栏目自己的页面在 SSR 渲染了这份数据，因此只需按路径精准淘汰该栏目的整页缓存，保留全站其余文章与列表缓存
 */
const SCOPED_PAGE_MATCHERS: Record<string, (routePath: string) => boolean> = {
	'mx-says': path => /^\/says(?:\/|$)/.test(path),
	'mx-says-all': path => /^\/says(?:\/|$)/.test(path),
	'mx-thinking': path => /^\/thinking(?:\/|$)/.test(path),
	'mx-topics': path => /^\/(?:notes|timeline)(?:\/|$)/.test(path),
	'mx-projects': path => /^\/projects(?:\/|$)/.test(path),
	'mx-links': path => /^\/link(?:\/|$)/.test(path),
	'mx-skill': path => /^\/skills(?:\/|$)/.test(path),
}

const CANDIDATE_LANG_SET = new Set<string>(CANDIDATE_LANGS)

/** 从整页缓存键（`<host><pathname>[?<query>]`）提取去掉语言前缀后的站内路由路径 */
export function routePathOfPageCacheKey(key: string): string {
	const slash = key.indexOf('/')
	if (slash < 0)
		return '/'
	const withQuery = key.slice(slash)
	const q = withQuery.indexOf('?')
	const pathname = q < 0 ? withQuery : withQuery.slice(0, q)
	const [, first = '', ...rest] = pathname.split('/')
	if (CANDIDATE_LANG_SET.has(first))
		return rest.length ? `/${rest.join('/')}` : '/'
	return pathname || '/'
}

/**
 * 清了这些缓存，整页缓存要不要跟着清：有一项会进页面就要。
 * 新评论只清「最近动态」，页面不用重渲染；不认识的名字按会进页面算
 */
export function affectsPages(names: readonly string[]) {
	return names.some(name => !PAGELESS_CACHES.has(name))
}

/**
 * 清了这些缓存后，整页缓存的失效范围：
 * - `'none'`：全是不进 SSR 页面的缓存（评论、订阅源、sitemap），整页缓存不动；
 * - 函数谓词：仅影响独立栏目页面（说说、碎碎念、专栏、项目、友链、Skill），只淘汰匹配路径的整页缓存；
 * - `'all'`：涉及跨页共享数据（文章、日记、独立页导航、站点或主题配置、统计、未知缓存名），全量清空整页缓存
 */
export function pageInvalidationScopeOf(names: readonly string[]): 'none' | 'all' | ((key: string) => boolean) {
	const pageAffecting = [...new Set(names)].filter(name => !PAGELESS_CACHES.has(name))
	if (!pageAffecting.length)
		return 'none'
	if (pageAffecting.some(name => !(name in SCOPED_PAGE_MATCHERS)))
		return 'all'
	const matchers = pageAffecting.map(name => SCOPED_PAGE_MATCHERS[name]!)
	return (key: string) => {
		const routePath = routePathOfPageCacheKey(key)
		return matchers.some(match => match(routePath))
	}
}

/** 全部缓存（`content.refresh`：core 恢复了备份） */
export const ALL_CACHES = [
	'mx-site-config',
	'mx-articles',
	'mx-post-detail',
	'mx-note-detail',
	'mx-page-detail',
	'mx-anchor-blocks',
	'mx-timeline',
	'mx-page-links',
	'mx-theme-config',
	'mx-notes',
	'mx-says',
	'mx-says-all',
	'mx-thinking',
	'mx-top',
	'mx-activity',
	'mx-feed',
	'mx-feed-says',
	'mx-feed-thinking',
	'mx-sitemap',
	'mx-stats',
	'mx-projects',
	'mx-links',
	'mx-topics',
	'mx-membership-offers',
	'mx-skill',
	'mx-owner-status',
	'mx-core-version',
]

/**
 * 事件 → 要清的缓存名。`health_check` 与不认识的事件返回 `undefined`（回 200、什么都不做）。
 * 同时兼容新版 core 可能发出的说说、专栏、友链、项目、片段事件
 */
export function cachesForEvent(event: string, payload?: unknown): string[] | undefined {
	const [kind] = event.split('.')
	switch (kind) {
		case 'post':
			return POSTS
		case 'note':
			return NOTES
		case 'page':
			return ['mx-page-links', 'mx-page-detail', 'mx-sitemap']
		case 'recently':
			return THINKING
		case 'say':
			return SAYS
		case 'topic':
			return ['mx-topics', 'mx-sitemap']
		case 'project':
			return ['mx-projects']
		case 'link':
			return ['mx-links']
		case 'snippet':
			return ['mx-theme-config', 'mx-skill']
		case 'category':
			return ['mx-articles', 'mx-post-detail', 'mx-sitemap', 'mx-feed']
		case 'comment':
			return ['mx-activity']
		case 'translation':
			return ['mx-articles', 'mx-post-detail', 'mx-notes', 'mx-note-detail', 'mx-page-detail', 'mx-anchor-blocks', 'mx-timeline']
		case 'content':
			return event === 'content.refresh' ? ALL_CACHES : undefined
		case 'aggregate': {
			if (event !== 'aggregate.update')
				return undefined
			// 只看 source 决定清哪组；payload 别的内容一概不用
			const source = (payload as { source?: unknown } | undefined)?.source
			if (source === 'theme')
				return ['mx-theme-config', 'mx-articles', 'mx-post-detail', 'mx-skill', 'mx-feed']
			return ['mx-site-config', 'mx-feed', 'mx-sitemap']
		}
	}
	return undefined
}
