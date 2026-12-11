import { beforeEach, describe, expect, it } from 'vitest'
import {
	createRequestHealthScope,
	effectiveCoreTimeoutMs,
	isCoreTimeoutError,
	isRequestDegraded,
	markRequestDegraded,
	memoizeInRequest,
	noteCoreResponse,
	noteCoreTimeout,
	resetCoreHealthState,
	runDetachedHealthScope,
	runWithRequestHealth,
} from '../../server/utils/core-health'

beforeEach(() => {
	resetCoreHealthState()
})

describe('请求级降级隔离（AsyncLocalStorage）', () => {
	it('并发请求各自独立：A 请求降级不会连坐同时渲染的 B 请求', async () => {
		const scopeA = createRequestHealthScope()
		const scopeB = createRequestHealthScope()
		const [degradedA, degradedB] = await Promise.all([
			runWithRequestHealth(scopeA, async () => {
				await Promise.resolve()
				markRequestDegraded()
				return isRequestDegraded()
			}),
			runWithRequestHealth(scopeB, async () => {
				await Promise.resolve()
				return isRequestDegraded()
			}),
		])
		expect(degradedA).toBe(true)
		expect(degradedB).toBe(false)
	})

	it('runDetachedHealthScope：后台 SWR 静默回源失败不会污染前台请求作用域', async () => {
		const foreground = createRequestHealthScope()
		await runWithRequestHealth(foreground, async () => {
			await runDetachedHealthScope(async () => {
				await Promise.resolve()
				markRequestDegraded()
				expect(isRequestDegraded()).toBe(false)
			})
			expect(isRequestDegraded()).toBe(false)
		})
	})

	it('memoizeInRequest：同一请求内重复读取（含失败结果）只触发一次上游调用，新请求立即重新尝试', async () => {
		let calls = 0
		const failingLoader = async () => {
			calls++
			throw new Error('core down')
		}
		const scope1 = createRequestHealthScope()
		await runWithRequestHealth(scope1, async () => {
			await expect(memoizeInRequest('mx-theme-config:default', failingLoader)).rejects.toThrow('core down')
			await expect(memoizeInRequest('mx-theme-config:default', failingLoader)).rejects.toThrow('core down')
			await expect(memoizeInRequest('mx-theme-config:default', failingLoader)).rejects.toThrow('core down')
		})
		expect(calls).toBe(1)

		const scope2 = createRequestHealthScope()
		const result = await runWithRequestHealth(scope2, () => memoizeInRequest('mx-theme-config:default', async () => {
			calls++
			return 'recovered'
		}))
		expect(result).toBe('recovered')
		expect(calls).toBe(2)
	})
})

describe('超时态自适应预算', () => {
	it('发生挂起超时后 10 秒内收紧到 1500ms；一旦收到 core 任意响应或窗口过期立即恢复 5000ms', () => {
		expect(effectiveCoreTimeoutMs(5000, 1000)).toBe(5000)
		noteCoreTimeout(1000)
		expect(effectiveCoreTimeoutMs(5000, 2000)).toBe(1500)
		// 调用方本就比 1500ms 更短时不放大
		expect(effectiveCoreTimeoutMs(1000, 2000)).toBe(1000)
		// 窗口过去自动恢复
		expect(effectiveCoreTimeoutMs(5000, 11_500)).toBe(5000)

		// 再次超时后收到任意 HTTP 响应，0ms 立即恢复
		noteCoreTimeout(20_000)
		expect(effectiveCoreTimeoutMs(5000, 20_100)).toBe(1500)
		noteCoreResponse()
		expect(effectiveCoreTimeoutMs(5000, 20_100)).toBe(5000)
	})

	it('识别不同层次包装的超时错误', () => {
		expect(isCoreTimeoutError(Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' }))).toBe(true)
		expect(isCoreTimeoutError({ raw: { cause: { code: 'UND_ERR_CONNECT_TIMEOUT' } } })).toBe(true)
		expect(isCoreTimeoutError(new Error('404 Not Found'))).toBe(false)
	})
})
