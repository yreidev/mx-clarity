/**
 * 为每个进入 Nitro 的顶层 HTTP 请求建立独立的 `RequestHealthScope`（AsyncLocalStorage）：
 * - 顶层页面 SSR 期间触发的内部 `$fetch('/api/mx/...')`（`localFetch`）自动继承同一个作用域，
 *   子接口发生兜底降级时直接标记外层页面请求，整页缓存据此跳过存储并回 `no-store`；
 * - 彼此独立的并发访客请求各自拥有独立作用域，单个旁路请求失败绝不连坐其他访客的整页与详情缓存。
 */
export default defineNitroPlugin((nitroApp) => {
	const originalHandler = nitroApp.h3App.handler
	nitroApp.h3App.handler = (event) => {
		const inherited = currentRequestHealth()
		const scope = inherited ?? createRequestHealthScope()
		event.context.requestHealth = scope
		return inherited ? originalHandler(event) : runWithRequestHealth(scope, () => originalHandler(event))
	}
})
