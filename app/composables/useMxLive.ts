import type { Ref } from 'vue'
import type { LiveServerMessage } from '~/types/live'
import type { LiveContext, LiveEngine } from '~/utils/mx/live-runtime'

/**
 * 实时活动：全站一条连接，浏览器直连 core 的 `/ws/web`（同源，由反向代理交给 core）。
 * 这里只保留轻量的响应式状态桩；真正的 WebSocket 引擎、帧协议与评论解析在 `app/utils/mx/live-runtime.ts`，
 * 由 `app/plugins/mx-live.client.ts` 在水合**之后**按需异步加载，不进入首屏同步 JS 包。
 */

export type { LiveContext }

export interface MxLive {
	/** 当前在线人数；还没连上时为空 */
	online: Ref<number | undefined>
	/** 收到过实时更新的阅读次数，没收到过时为空 */
	readCountOf: (kind: 'post' | 'note', id: string) => number | undefined
	/** 进入某篇内容的房间（「正在阅读」据此统计），同时只在一个 */
	join: (id: string) => void
	leave: (id: string) => void
	/** 报告自己在当前房间读到哪（0–100）；没进房间时不发，重连后自动补报 */
	presence: (position: number, name?: string) => void
	/** 收实时消息（新评论、阅读位置、新文章……）；返回取消订阅的函数 */
	subscribe: (handler: (message: LiveServerMessage) => void) => () => void
}

interface LiveHub extends MxLive {
	start: (context: LiveContext) => void
}

function createLiveHub(): LiveHub {
	const online = ref<number>()
	const reads = reactive<Record<string, number>>({})
	const listeners = new Set<(message: LiveServerMessage) => void>()
	let engine: LiveEngine | undefined
	let started = false
	/** 引擎异步加载完成前暂存的房间与位置，连上后立刻回放 */
	let pendingRoom: string | undefined
	let pendingPresence: { position: number, name?: string } | undefined

	function emit(message: LiveServerMessage) {
		switch (message.type) {
			case 'online':
				online.value = message.count
				break
			case 'read':
				reads[`${message.kind}:${message.id}`] = message.count
				break
		}
		for (const handler of listeners) {
			try {
				handler(message)
			}
			catch {}
		}
	}

	return {
		start(context) {
			if (started)
				return
			started = true
			import('~/utils/mx/live-runtime').then(({ startLiveEngine }) => {
				engine = startLiveEngine(context, emit, () => {
					online.value = undefined
				})
				if (pendingRoom) {
					engine.join(pendingRoom)
					if (pendingPresence)
						engine.presence(pendingPresence.position, pendingPresence.name)
				}
			}).catch(() => {
				started = false
			})
		},
		online,
		readCountOf: (kind, id) => reads[`${kind}:${id}`],
		join(id) {
			pendingRoom = id
			pendingPresence = undefined
			engine?.join(id)
		},
		leave(id) {
			if (pendingRoom === id) {
				pendingRoom = undefined
				pendingPresence = undefined
			}
			engine?.leave(id)
		},
		presence(position, name) {
			pendingPresence = { position, name }
			engine?.presence(position, name)
		},
		subscribe(handler) {
			listeners.add(handler)
			return () => listeners.delete(handler)
		},
	}
}

let instance: LiveHub | undefined

const idle: MxLive = {
	online: ref(),
	readCountOf: () => undefined,
	join() {},
	leave() {},
	presence() {},
	subscribe: () => () => {},
}

export function useMxLive(): MxLive {
	if (import.meta.server)
		return idle
	instance ??= createLiveHub()
	return instance
}

/** 左下角的提示：新发布、这篇更新了……最多留 3 条，新的在前 */
export interface LiveNoticeItem {
	id: number
	text: string
	/** 带链接的提示（新发布）：点标题去那一篇 */
	link?: { path: string, title: string }
}

let noticeSeq = 0

export function useLiveNotices() {
	const items = useState<LiveNoticeItem[]>('mx-live-notices', () => [])
	return {
		items,
		push(notice: Omit<LiveNoticeItem, 'id'>) {
			const id = ++noticeSeq
			items.value = [{ ...notice, id }, ...items.value].slice(0, 3)
			// 纯文字的提示 8 秒后自己消失；带链接的（新发布）留着等读者看
			if (!notice.link && import.meta.client)
				setTimeout(() => items.value = items.value.filter(item => item.id !== id), 8000)
		},
		clear() {
			items.value = []
		},
	}
}

/**
 * 详情页用：当前这一篇被站长改了就在后台重取（付费墙照常由服务端按读者身份判定）并提示；
 * 被删除或下线就返回 true，页面把正文换成说明
 */
export function useLiveContent(id: MaybeRefOrGetter<string | undefined>, refresh: () => Promise<unknown>) {
	const removed = ref(false)
	const notices = useLiveNotices()
	const t = useT()
	useLiveMessages((message) => {
		if ((message.type !== 'content-updated' && message.type !== 'content-removed') || message.id !== toValue(id))
			return
		if (message.type === 'content-removed') {
			removed.value = true
			return
		}
		refresh().then(() => notices.push({ text: t('site.authorUpdatedPage') }), () => undefined)
	})
	watch(() => toValue(id), () => removed.value = false)
	return removed
}

/** 组件里收实时消息：挂载后订阅，卸载时退订 */
export function useLiveMessages(handler: (message: LiveServerMessage) => void) {
	let off: (() => void) | undefined
	onMounted(() => {
		off = useMxLive().subscribe(handler)
	})
	onBeforeUnmount(() => off?.())
}

/** 建立连接；只该在水合之后调用（见文件头） */
export function startMxLive(context: LiveContext) {
	if (import.meta.server)
		return
	instance ??= createLiveHub()
	instance.start(context)
}

const REPORTED_KEY = 'mx-clarity:read-reported'

/** 同一会话同一篇只报一次（本站另有按 IP 的去重）；报成功了才记下，失败的下次打开还会再报 */
function reportOnce(kind: 'post' | 'note', id: string) {
	const key = `${kind}:${id}`
	const reported = (): string[] => {
		try {
			return JSON.parse(sessionStorage.getItem(REPORTED_KEY) ?? '[]')
		}
		catch {
			return []
		}
	}
	if (reported().includes(key))
		return
	$fetch('/api/mx/read', { method: 'POST', body: { kind, id } }).then(() => {
		try {
			sessionStorage.setItem(REPORTED_KEY, JSON.stringify([...reported().filter(k => k !== key), key].slice(-200)))
		}
		catch {}
	}, () => undefined)
}

/**
 * 详情页用：打开时上报一次阅读、进入「正在阅读」的房间，离开时退出。
 * 独立页没有阅读次数，只进房间。
 * `options.presence` 为 false 时不进房间——解锁进来的加密日记要这样，否则它的标题会出现在「正在阅读」里
 */
export function useArticleActivity(
	kind: 'post' | 'note' | 'page',
	id: MaybeRefOrGetter<string | undefined>,
	options: { presence?: MaybeRefOrGetter<boolean> } = {},
) {
	const live = useMxLive()
	onMounted(() => {
		watch(() => [toValue(id), toValue(options.presence ?? true)] as const, ([current, presence], previous) => {
			const [before] = previous ?? []
			if (before && before !== current)
				live.leave(before)
			if (!current)
				return
			if (kind !== 'page')
				reportOnce(kind, current)
			if (presence)
				live.join(current)
			else
				live.leave(current)
		}, { immediate: true })
	})
	onBeforeUnmount(() => {
		const current = toValue(id)
		if (current)
			live.leave(current)
	})
}
