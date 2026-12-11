/**
 * 站点配置的取数与降级链。
 *
 * `/aggregate` 在没有公开可见的日记时必定 404（它顺带查最新一篇已发布、没加密、已到公开时间的日记，查不到就整个失败），所以它失败时退到
 * `/aggregate/site`；那里没有站长头像，再从公开的 `/owner` 补（只取名字与头像，它还带着站长邮箱）。
 * 两级都失败就抛出，由调用方再退到 blog.config.ts 的静态值。
 */
import type { SiteConfig } from '../../types/site'
import type { MxClient } from './client'
import type { MxFailure } from './errors'
import { siteConfigFromAggregate, siteConfigFromSiteInfo } from './adapter'
import { classifyMxError } from './errors'

/**
 * `/aggregate` 失败后是否值得继续请求同一台 core 的 `/aggregate/site` + `/owner`：
 * - 404（无公开可见日记）或单接口 500 值得降级回退；
 * - 网络断连/超时（status=0）、429 限流、502/503/504 网关不可达说明 core 整体不可用或正在限流，
 *   继续追加两个请求只会把超时时间翻倍并放大故障流量，应立即快速失败。
 */
export function shouldFallbackSiteAggregate(failure: Pick<MxFailure, 'kind' | 'status'>) {
	if (failure.status === 0 || failure.kind === 'rate-limited')
		return false
	if (failure.status === 502 || failure.status === 503 || failure.status === 504)
		return false
	return true
}

/** `onFallback`：第一级失败、改走第二级时回调（服务端用来记降级日志） */
export async function loadSiteConfig(client: MxClient, onFallback?: (error: unknown) => void): Promise<SiteConfig> {
	let firstError: unknown
	try {
		return siteConfigFromAggregate(await client.aggregate.getAggregateData<Record<string, unknown>>())
	}
	catch (error) {
		firstError = error
		onFallback?.(error)
		if (!shouldFallbackSiteAggregate(classifyMxError(error)))
			throw error
	}
	try {
		const [info, owner] = await Promise.all([
			client.aggregate.getSiteMetadata(),
			client.owner.getOwnerInfo().then(res => res as unknown as { name?: string, avatar?: string }).catch(() => undefined),
		])
		return siteConfigFromSiteInfo(info, owner)
	}
	catch {
		throw firstError
	}
}

/** core 的版本：公开的 `GET /info` 返回 `{ data: { version } }`。认不出时是空串 */
export async function loadCoreVersion(fetchJson: (path: string) => Promise<unknown>): Promise<string> {
	const version = (await fetchJson('/info') as { data?: { version?: unknown } } | undefined)?.data?.version
	return typeof version === 'string' && /^[\w.+-]{1,40}$/.test(version) ? version : ''
}
