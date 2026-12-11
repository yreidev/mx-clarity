import type { H3Event } from 'h3'
import type { MxFailure } from '~~/app/utils/mx/errors'
import { AsyncLocalStorage } from 'node:async_hooks'

/**
 * core 健康状态与请求级降级隔离：
 * 1. 进程级遥测（`noteCoreFailure` / `coreFailedSince`）：记录最近一次上游 5xx / 429 / 断连时刻，供日志与监控单测使用；
 * 2. 超时态自适应预算（`noteCoreTimeout` / `noteCoreResponse` / `effectiveCoreTimeoutMs`）：
 *    当 core 发生连接挂起超时（而非快速返回响应）后的 10 秒内，将默认 5s 读超时收紧至 1.5s 快速探测；一旦收到任意 HTTP 响应立即 0ms 恢复原预算；
 * 3. 请求级降级作用域（`AsyncLocalStorage`）：每个顶层 HTTP 请求（含其 SSR 期间派生的 `localFetch` 子请求）共享同一个 `RequestHealthScope`：
 *    - 只有当前请求真正落入兜底值或报错时才标记该请求 `degraded`，互不污染并发正常页面；
 *    - `defineCachedFunction` 的上游取数经 `runDetachedHealthScope` 脱离调用方作用域，SWR 后台静默刷新失败不会反向污染已命中缓存的前台页面；
 *    - `memo` 在单次请求生命周期内复用核心配置的结算 Promise，避免 core 故障时同一 SSR 请求重复轰炸同一端点。
 */

const ADAPTIVE_TIMEOUT_WINDOW_MS = 10_000
const DEGRADED_TIMEOUT_MS = 1500

let lastFailureAt = 0
let lastTimeoutAt = 0

export interface RequestHealthScope {
	degraded: boolean
	memo: Map<string, Promise<unknown>>
}

const requestHealthStorage = new AsyncLocalStorage<RequestHealthScope>()

export function createRequestHealthScope(): RequestHealthScope {
	return { degraded: false, memo: new Map() }
}

/** 在指定请求作用域内运行（顶层请求入口使用） */
export function runWithRequestHealth<T>(scope: RequestHealthScope, fn: () => T): T {
	return requestHealthStorage.run(scope, fn)
}

/** 脱离当前请求作用域运行（用于共享缓存与后台 SWR 回源，避免后台刷新失败污染前台请求） */
export function runDetachedHealthScope<T>(fn: () => T): T {
	return requestHealthStorage.exit(fn)
}

export function currentRequestHealth(event?: H3Event): RequestHealthScope | undefined {
	return (event?.context?.requestHealth as RequestHealthScope | undefined) ?? requestHealthStorage.getStore()
}

/** 标记当前前台请求发生了数据降级（使用了兜底值、部分块不可用或上游报错），整页缓存与详情缓存不存本次结果 */
export function markRequestDegraded(event?: H3Event) {
	const scope = currentRequestHealth(event)
	if (scope)
		scope.degraded = true
	const activeStorageScope = requestHealthStorage.getStore()
	if (activeStorageScope)
		activeStorageScope.degraded = true
	if (event?.context)
		event.context.pageDegraded = true
}

/** 当前请求在渲染/取数期间是否发生过降级 */
export function isRequestDegraded(event?: H3Event): boolean {
	if (event?.context?.pageDegraded === true)
		return true
	return Boolean(currentRequestHealth(event)?.degraded || requestHealthStorage.getStore()?.degraded)
}

/** 在同一个顶层 HTTP 请求生命周期内记忆化异步读取（含失败结果），跨请求零残留 */
export function memoizeInRequest<T>(key: string, load: () => Promise<T>, event?: H3Event): Promise<T> {
	const scope = currentRequestHealth(event)
	if (!scope)
		return load()
	const existing = scope.memo.get(key) as Promise<T> | undefined
	if (existing)
		return existing
	const task = load()
	// 预先挂空 catch 防止同一请求内后续阶段才 await 时产生 unhandledRejection 警告
	task.catch(() => undefined)
	scope.memo.set(key, task)
	return task
}

/** 记一次失败；`not-found`、参数错、鉴权失败是 core 正常的回答，不算 */
export function noteCoreFailure(failure: Pick<MxFailure, 'kind'>, now = Date.now()) {
	if (failure.kind === 'unavailable' || failure.kind === 'rate-limited')
		lastFailureAt = Math.max(lastFailureAt, now)
}

/** `since` 之后（含）有没有失败过 */
export function coreFailedSince(since: number) {
	return lastFailureAt >= since
}

/** 判断错误是否源于请求超时（AbortSignal.timeout / ofetch timeout） */
export function isCoreTimeoutError(error: unknown): boolean {
	for (const candidate of [error, (error as { cause?: unknown } | undefined)?.cause, (error as { raw?: unknown } | undefined)?.raw, (error as { raw?: { cause?: unknown } } | undefined)?.raw?.cause]) {
		if (!candidate || typeof candidate !== 'object')
			continue
		const name = (candidate as { name?: unknown }).name
		if (name === 'TimeoutError' || name === 'AbortError')
			return true
		const code = (candidate as { code?: unknown }).code
		if (code === 'ETIMEDOUT' || code === 'UND_ERR_CONNECT_TIMEOUT' || code === 'UND_ERR_HEADERS_TIMEOUT')
			return true
		const message = (candidate as { message?: unknown }).message
		if (typeof message === 'string' && /timeout|timed out|aborted due to timeout/i.test(message))
			return true
	}
	return false
}

/** 记录一次 core 连接/响应超时 */
export function noteCoreTimeout(now = Date.now()) {
	lastTimeoutAt = Math.max(lastTimeoutAt, now)
}

/** 收到 core 的任何 HTTP 响应（哪怕是 404 或快速 503），说明连接未挂死，立即恢复常规超时预算 */
export function noteCoreResponse() {
	lastTimeoutAt = 0
}

/** 当前生效的上游请求超时预算（毫秒） */
export function effectiveCoreTimeoutMs(defaultMs = 5000, now = Date.now()) {
	if (lastTimeoutAt > 0 && now - lastTimeoutAt < ADAPTIVE_TIMEOUT_WINDOW_MS)
		return Math.min(defaultMs, DEGRADED_TIMEOUT_MS)
	return defaultMs
}

/**
 * 直接用 `$fetch` 请求 core 时抛的错（ofetch 的 FetchError）归成 core 失败没有：
 * 没有响应（连不上、超时）、5xx、429 算，其余（404 之类）不算
 */
export function isCoreFetchFailure(error: unknown) {
	const status = (error as { response?: { status?: number } } | undefined)?.response?.status
	return status === undefined || status >= 500 || status === 429
}

/** 仅供单测重置进程内健康状态 */
export function resetCoreHealthState() {
	lastFailureAt = 0
	lastTimeoutAt = 0
}
