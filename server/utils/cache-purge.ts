/**
 * 按缓存名清掉 Nitro 的缓存（webhook 用）。`defineCachedFunction` 的键是 `nitro:functions:<名字>:<键>.json`，
 * `defineCachedEventHandler` 的是 `nitro:handlers:<名字>:<键>.json`，都在 `useStorage('cache')` 里。
 *
 * - 同一个名字 3 秒内只清一次（防被刷）；
 * - 20 秒后再清一次：core 自己对公开接口有 15 秒的缓存，立刻回源可能拿到旧值，swr 的后台刷新也可能在清掉之后把旧值写回来；
 * - 记录每个缓存名的清理水位（`cachePurgedAt`），横跨清理时刻的在途取数不会把旧快照留作新缓存；
 * - 按 `pageInvalidationScopeOf` 决定整页缓存是全量清空、按栏目路径精准淘汰还是不动（例如新评论、仅订阅源更新时不动）。
 */
import { pageInvalidationScopeOf } from '~~/app/utils/mx/webhook'
import { clearMatchingPageCache, clearPageCache } from './page-cache'

const COALESCE = 3000
const SECOND_PASS = 20_000
const lastPurged = new Map<string, number>()
const purgedAt = new Map<string, number>()
const pending = new Set<string>()

/** 某个缓存名最近一次被清理的毫秒时间戳（未清过为 0） */
export function cachePurgedAt(name: string) {
	return purgedAt.get(name) ?? 0
}

export async function removeCacheByName(name: string) {
	const storage = useStorage('cache')
	for (const group of ['nitro:functions', 'nitro:handlers']) {
		const prefix = `${group}:${name}:`
		const keys = (await storage.getKeys(`${group}:${name}`)).filter(key => key.startsWith(prefix))
		await Promise.all(keys.map(key => storage.removeItem(key)))
	}
}

function invalidatePages(names: readonly string[], now: number) {
	const scope = pageInvalidationScopeOf(names)
	if (scope === 'all')
		clearPageCache(now)
	else if (typeof scope === 'function')
		clearMatchingPageCache(scope, now)
}

/** 清这些缓存；返回这次真的清了的名字（3 秒内清过的跳过） */
export async function purgeCaches(names: readonly string[], now = Date.now()) {
	const fresh = [...new Set(names)].filter(name => now - (lastPurged.get(name) ?? 0) >= COALESCE)
	for (const name of fresh) {
		lastPurged.set(name, now)
		purgedAt.set(name, Math.max(purgedAt.get(name) ?? 0, now))
	}
	await Promise.all(fresh.map(removeCacheByName))
	invalidatePages(fresh, now)
	for (const name of fresh) {
		if (pending.has(name))
			continue
		pending.add(name)
		setTimeout(() => {
			pending.delete(name)
			const passAt = Date.now()
			purgedAt.set(name, Math.max(purgedAt.get(name) ?? 0, passAt))
			removeCacheByName(name).then(() => invalidatePages([name], passAt), () => undefined)
		}, SECOND_PASS).unref?.()
	}
	return fresh
}
