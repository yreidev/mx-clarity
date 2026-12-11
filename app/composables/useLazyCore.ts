import type { MxClient } from '~/utils/mx/client'

/**
 * 浏览器侧按需加载 core 客户端：避免首屏常驻组件与插件把 `@mx-space/api-client` 同步打入首屏入口包。
 * 底层仍统一经 `useCore.ts` 创建 client，遵守分层规则
 */
export function useLazyCoreClient(options: { anonymous?: boolean } = {}) {
	const config = useRuntimeConfig()
	const lang = useRouteLang()
	return async (): Promise<MxClient> => {
		if (import.meta.server)
			throw new Error('useLazyCoreClient() is client-only')
		const { createBrowserCoreClient } = await import('~/composables/useCore')
		return createBrowserCoreClient(config.public.mxBrowserApiUrl || '/api/v3', lang.value, options.anonymous)
	}
}
