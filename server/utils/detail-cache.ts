import { cachePurgedAt } from './cache-purge'
import { createRequestHealthScope, markRequestDegraded, runWithRequestHealth } from './core-health'

/**
 * 匿名公开详情接口（文章、日记、独立页）的内存短缓存：
 * - 复用 Nitro 的 `useStorage('cache')`（已配 LRU 上限 `max: 2000`），键格式遵循 `nitro:functions:<name>:<key>`，
 *   因此会被 `server/utils/cache-purge.ts` 的 Webhook 清理（含 20 秒二次清理）自动覆盖；
 * - 仅在 `isCacheable(value)` 为真、**本次加载自身未发生降级**（独立 `RequestHealthScope`，不受其他并发请求影响）、
 *   且加载期间未横跨 Webhook 清理水位（`cachePurgedAt(name) < startedAt`）时写入缓存；
 * - 并发穿透时按 key 合并（singleflight），若本次加载发生了块级降级（如行情暂不可用），同步向所有合并等待的调用方传播降级标记。
 */

interface CacheEntry<T> {
	value: T
	expiresAt: number
}

interface InflightDetail<T> {
	promise: Promise<T>
	degraded: () => boolean
}

const inflight = new Map<string, InflightDetail<unknown>>()

export async function withPublicDetailCache<T>(options: {
	name: string
	key: string
	ttlSeconds: number
	bypass?: boolean
	load: () => Promise<T>
	isCacheable: (value: T) => boolean
}): Promise<T> {
	if (import.meta.dev || options.bypass || options.ttlSeconds <= 0)
		return options.load()

	const storage = useStorage('cache')
	const storageKey = `nitro:functions:${options.name}:${options.key}`
	const now = Date.now()
	const cached = await storage.getItem<CacheEntry<T>>(storageKey)
	if (cached && cached.expiresAt > now)
		return cached.value

	const existing = inflight.get(storageKey) as InflightDetail<T> | undefined
	if (existing) {
		const value = await existing.promise
		if (existing.degraded())
			markRequestDegraded()
		return value
	}

	const startedAt = now
	const loadScope = createRequestHealthScope()
	const promise = runWithRequestHealth(loadScope, async () => {
		const value = await options.load()
		if (!loadScope.degraded && cachePurgedAt(options.name) < startedAt && options.isCacheable(value)) {
			await storage.setItem<CacheEntry<T>>(storageKey, {
				value,
				expiresAt: Date.now() + options.ttlSeconds * 1000,
			})
		}
		return value
	}).finally(() => {
		inflight.delete(storageKey)
	})

	inflight.set(storageKey, { promise, degraded: () => loadScope.degraded })
	const value = await promise
	if (loadScope.degraded)
		markRequestDegraded()
	return value
}
