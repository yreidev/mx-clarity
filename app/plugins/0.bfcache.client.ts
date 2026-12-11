/**
 * 往返缓存（bfcache）保护：
 * `vue-router` 在内置路由插件启动时先于用户插件注册了 `window` 的 `pagehide` 监听器（`AT_TARGET` 阶段按注册顺序执行），
 * 并在其中调用 `history.replaceState` 写滚动位置，在 Chromium 中会触发同文档导航提交 IPC，导致页面以 `IgnoreEventAndEvict` 被驱逐。
 * 浏览器对进入 bfcache 的页面本来就原生保留完整 DOM 与滚动坐标，这里直接识别当前同步分发的 `window.event?.type === 'pagehide'`（以及捕获兜底标志），
 * 跳过离页瞬间的 `replaceState`，彻底恢复往返缓存。
 */
export default defineNuxtPlugin(() => {
	if (typeof window === 'undefined' || typeof history === 'undefined')
		return
	let inPageHide = false
	window.addEventListener('pagehide', () => {
		inPageHide = true
		setTimeout(() => {
			inPageHide = false
		}, 0)
	}, true)
	window.addEventListener('pageshow', () => {
		inPageHide = false
	}, true)
	const originalReplaceState = history.replaceState
	history.replaceState = function (...args) {
		const activeEvent = (window as unknown as { event?: Event }).event
		if (inPageHide || activeEvent?.type === 'pagehide')
			return
		return originalReplaceState.apply(this, args)
	}
})
