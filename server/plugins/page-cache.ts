import type { CachedPage } from '../utils/page-cache'

/**
 * 页面渲染完之后存进整页缓存（只存 server/middleware/5.page-cache.ts 记了键的请求）：
 * 本次的 CSP nonce 换成占位符，响应头只留能共用的部分。
 * - 页面自己标了 `private` / `no-store`（付费文章、草稿预览，用 `useResponseHeader` 设在请求上，渲染器的响应头里没有）的不存；
 * - 本次请求自身发生过数据降级（`isRequestDegraded(event)`）的不存，并标成 `no-store`，前面的 CDN 也别存；
 * - 横跨 Webhook 清理时刻（`startedAt <= purgedAt`）的旧渲染结果不回写缓存；
 * - 无论成功落盘、跳过还是中途报错，都立即唤醒并发等待同一缓存键的 Follower 请求。
 */
export default defineNitroPlugin((nitroApp) => {
	const settleRender = (event: { context?: Record<string, unknown> } | undefined, page?: CachedPage) => {
		const finish = event?.context?.finishPageRender as ((page?: CachedPage) => void) | undefined
		finish?.(page)
	}

	nitroApp.hooks.hook('render:response', (response, { event }) => {
		if (!String(response.headers?.['content-type'] ?? '').startsWith('text/html')) {
			settleRender(event)
			return
		}
		if (isRequestDegraded(event)) {
			(response.headers ??= {})['cache-control'] = 'no-store'
			settleRender(event)
			return
		}
		const key = event.context.pageCacheKey as string | undefined
		if (!key || typeof response.body !== 'string') {
			settleRender(event)
			return
		}
		const headers = storableHeadersOf(response.headers)
		if (!isStorablePage(response.statusCode, withOwnCacheControl(headers, getResponseHeader(event, 'cache-control')))) {
			settleRender(event)
			return
		}
		const nonce = event.context.cspNonce as string | undefined
		const body = nonce ? response.body.replaceAll(nonce, NONCE_PLACEHOLDER) : response.body
		const entry: CachedPage = { body, headers, storedAt: Date.now() }
		const startedAt = event.context.pageRenderStartedAt as number | undefined
		const stored = pageStore.set(key, entry, startedAt)
		settleRender(event, stored ? entry : undefined)
	})

	nitroApp.hooks.hook('afterResponse', (event) => {
		settleRender(event)
	})

	nitroApp.hooks.hook('error', (_error, { event }) => {
		settleRender(event)
	})
})
