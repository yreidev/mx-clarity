/** core 的 webhook：验签与事件 → 缓存 */
import { Buffer } from 'node:buffer'
import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { affectsPages, ALL_CACHES, cachesForEvent, pageInvalidationScopeOf, routePathOfPageCacheKey, verifyWebhookSignature } from '../../app/utils/mx/webhook'

const SECRET = 'test-secret'
const sign = (body: string, secret = SECRET) => createHmac('sha256', secret).update(body).digest('hex')

describe('验签', () => {
	const body = JSON.stringify({ id: '1', title: '文章' })

	it('对原始字节算 HMAC-SHA256，对上才过', () => {
		expect(verifyWebhookSignature(body, sign(body), SECRET)).toBe(true)
		expect(verifyWebhookSignature(Buffer.from(body), sign(body), SECRET)).toBe(true)
	})

	it('密钥不对、正文被改、签名形状不对、没设密钥，一律不过（不抛错）', () => {
		expect(verifyWebhookSignature(body, sign(body, 'other'), SECRET)).toBe(false)
		expect(verifyWebhookSignature(`${body} `, sign(body), SECRET)).toBe(false)
		for (const bad of [undefined, '', 'abc', sign(body).toUpperCase(), `${sign(body)}00`, ['x']])
			expect(verifyWebhookSignature(body, bad, SECRET), String(bad)).toBe(false)
		expect(verifyWebhookSignature(body, sign(body, ''), '')).toBe(false)
	})
})

describe('事件 → 要清的缓存', () => {
	it('内容事件清对应的列表、订阅源、sitemap、统计与划词块', () => {
		expect(cachesForEvent('post.update')).toEqual(expect.arrayContaining(['mx-articles', 'mx-post-detail', 'mx-anchor-blocks', 'mx-feed', 'mx-sitemap', 'mx-stats', 'mx-timeline']))
		expect(cachesForEvent('note.create')).toEqual(expect.arrayContaining(['mx-notes', 'mx-note-detail', 'mx-anchor-blocks', 'mx-timeline', 'mx-feed']))
		expect(cachesForEvent('page.delete')).toEqual(['mx-page-links', 'mx-page-detail', 'mx-sitemap'])
		expect(cachesForEvent('recently.create')).toContain('mx-thinking')
		expect(cachesForEvent('comment.create')).toEqual(['mx-activity'])
		expect(cachesForEvent('project.update')).toEqual(['mx-projects'])
		expect(cachesForEvent('link.create')).toEqual(['mx-links'])
		expect(cachesForEvent('snippet.update')).toEqual(['mx-theme-config', 'mx-skill'])
	})

	it('站点设置与主题片段按 source 分开清；payload 别的内容不用', () => {
		expect(cachesForEvent('aggregate.update', { source: 'theme', keys: ['theme'] })).toContain('mx-theme-config')
		expect(cachesForEvent('aggregate.update', { source: 'config', keys: ['seo'] })).toContain('mx-site-config')
		expect(cachesForEvent('aggregate.update', { source: 'owner' })).toContain('mx-site-config')
	})

	it('恢复备份清全部；health_check 与不认识的事件什么都不做', () => {
		expect(cachesForEvent('content.refresh')).toEqual(ALL_CACHES)
		expect(cachesForEvent('health_check')).toBeUndefined()
		expect(cachesForEvent('gateway.connect')).toBeUndefined()
		expect(cachesForEvent('')).toBeUndefined()
	})
})

describe('清了哪些缓存才要清整页缓存', () => {
	it('新评论只清「最近动态」，不进页面，整页缓存不动；文章、日记、站点配置这些会进页面的要清', () => {
		expect(affectsPages(cachesForEvent('comment.create')!)).toBe(false)
		expect(affectsPages(['mx-feed', 'mx-sitemap', 'mx-feed-says', 'mx-feed-thinking', 'mx-top'])).toBe(false)
		expect(affectsPages([])).toBe(false)
		for (const event of ['post.update', 'note.create', 'page.update', 'recently.create', 'say.create', 'topic.update', 'category.update', 'translation.update', 'content.refresh'])
			expect(affectsPages(cachesForEvent(event)!), event).toBe(true)
		expect(affectsPages(cachesForEvent('aggregate.update', { source: 'theme' })!)).toBe(true)
		// 不认识的缓存名按会进页面算
		expect(affectsPages(['mx-something-new'])).toBe(true)
	})

	it('整页缓存按栏目精准失效：说说/碎碎念/专栏/项目/友链只清各自路径（含语言前缀），文章/日记/配置全量清', () => {
		expect(routePathOfPageCacheKey('blog.example.com/en/says?page=2')).toBe('/says')
		expect(routePathOfPageCacheKey('127.0.0.1:3000/zh-TW/thinking/123')).toBe('/thinking/123')
		expect(routePathOfPageCacheKey('blog.example.com/en')).toBe('/')

		expect(pageInvalidationScopeOf(cachesForEvent('comment.create')!)).toBe('none')
		expect(pageInvalidationScopeOf(['mx-anchor-blocks', 'mx-feed'])).toBe('none')
		expect(pageInvalidationScopeOf(cachesForEvent('post.update')!)).toBe('all')
		expect(pageInvalidationScopeOf(cachesForEvent('note.update')!)).toBe('all')
		expect(pageInvalidationScopeOf(cachesForEvent('page.update')!)).toBe('all')
		expect(pageInvalidationScopeOf(['mx-unknown'])).toBe('all')

		const saysScope = pageInvalidationScopeOf(cachesForEvent('say.update')!)
		expect(typeof saysScope).toBe('function')
		if (typeof saysScope === 'function') {
			expect(saysScope('blog.example.com/says')).toBe(true)
			expect(saysScope('blog.example.com/en/says?page=2')).toBe(true)
			expect(saysScope('blog.example.com/archive')).toBe(false)
			expect(saysScope('blog.example.com/posts/tech/says')).toBe(false)
		}

		const thinkingScope = pageInvalidationScopeOf(cachesForEvent('recently.create')!)
		expect(typeof thinkingScope).toBe('function')
		if (typeof thinkingScope === 'function') {
			expect(thinkingScope('blog.example.com/thinking')).toBe(true)
			expect(thinkingScope('blog.example.com/ja/thinking/99')).toBe(true)
			expect(thinkingScope('blog.example.com/')).toBe(false)
		}

		const topicScope = pageInvalidationScopeOf(cachesForEvent('topic.update')!)
		expect(typeof topicScope).toBe('function')
		if (typeof topicScope === 'function') {
			expect(topicScope('blog.example.com/notes/series/rust')).toBe(true)
			expect(topicScope('blog.example.com/en/timeline?type=note')).toBe(true)
			expect(topicScope('blog.example.com/posts/tech/hello')).toBe(false)
		}
	})
})
