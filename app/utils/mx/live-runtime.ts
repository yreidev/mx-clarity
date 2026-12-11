import type { LiveServerMessage } from '~/types/live'
import type { MxClient } from '~/utils/mx/client'
import type { CommentMapOptions } from '~/utils/mx/comments'
import type { RelayState } from '~/utils/mx/live'
import { coreAckOf, coreWsUrlOf, presenceListOf, presenceReportOf, relayCoreFrame, roomFrame } from '~/utils/mx/live'

export interface LiveContext {
	/** 浏览器直连 core 的地址（同源的 `/api/v3`）；实时连接在同一主机的 `/ws/web` */
	apiUrl: string
	/** 报阅读位置、取在读列表用的客户端（不带 cookie） */
	core: () => Promise<MxClient>
	/** 映射新评论用的站点设置 */
	commentOptions: () => CommentMapOptions
	/** 站长的名字：阅读位置里与它同名的写成「匿名」 */
	ownerName: () => string | undefined
}

export interface LiveEngine {
	join: (id: string) => void
	leave: (id: string) => void
	presence: (position: number, name?: string) => void
	dispose?: () => void
}

const SESSION_KEY = 'mx-clarity:live-session'
const IDENTITY_KEY = 'mx-clarity:live-identity'
const PING_INTERVAL = 25_000
const PONG_TIMEOUT = 10_000
/** 阅读位置最多这么久报一次 */
const PRESENCE_INTERVAL = 2000

/**
 * 存在 `sessionStorage` 里的随机串：会话 id 同一会话开多个标签页算一人（core 按它去重）；
 * 阅读位置的标识另起一个，不拿会话 id 当标识（core 会把标识广播给同一篇的读者）。
 * 局域网 http 下没有 crypto.randomUUID，用 getRandomValues
 */
function storedId(key: string) {
	try {
		const saved = sessionStorage.getItem(key)
		if (saved)
			return saved
	}
	catch {}
	const id = Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('')
	try {
		sessionStorage.setItem(key, id)
	}
	catch {}
	return id
}

export function startLiveEngine(
	context: LiveContext,
	emit: (message: LiveServerMessage) => void,
	onDisconnect: () => void,
): LiveEngine {
	let socket: WebSocket | undefined
	let room: string | undefined
	let retries = 0
	let pingTimer: ReturnType<typeof setInterval> | undefined
	let pongTimer: ReturnType<typeof setTimeout> | undefined
	let reconnectTimer: ReturnType<typeof setTimeout> | undefined
	let disposed = false
	let connectedBefore = false
	/** 最近一次要报的位置；换房间时清掉 */
	let position: { position: number, name?: string } | undefined
	let presenceSentAt = 0
	let presenceTimer: ReturnType<typeof setTimeout> | undefined
	/** 这次 `room.join` 的信封 id，与 ack 对上才算进了房间 */
	let joinId: string | undefined
	let joins = 0
	let joined = false
	let pings = 0
	let pingId: string | undefined
	const sid = storedId(SESSION_KEY)
	const state: RelayState = { identity: storedId(IDENTITY_KEY), maskIdentity: identity => identity, liveDeskSignal: true }

	const sendRaw = (frame: string) => {
		if (socket?.readyState === WebSocket.OPEN)
			socket.send(frame)
	}

	function stopTimers() {
		clearInterval(pingTimer)
		clearTimeout(pongTimer)
	}

	function joinRoom() {
		state.room = room
		if (!room)
			return
		joined = false
		joinId = `join-${++joins}`
		sendRaw(roomFrame('room.join', room, joinId))
	}

	function reportPresence() {
		clearTimeout(presenceTimer)
		if (!room || !joined || !position || !state.identity)
			return
		const wait = presenceSentAt + PRESENCE_INTERVAL - Date.now()
		if (wait > 0) {
			presenceTimer = setTimeout(reportPresence, wait)
			return
		}
		presenceSentAt = Date.now()
		const data = presenceReportOf({ identity: state.identity, room, sid, position: position.position, name: position.name, ownerName: context.ownerName() })
		context.core().then(client => client.proxy('activity')('presence')('update').post<unknown>({ data } as never)).catch(() => undefined)
	}

	/** 进了房间：补报位置，再取一份这一篇现在的在读列表（带 ts，绕开 core 的 15 秒缓存） */
	function onJoined() {
		joined = true
		reportPresence()
		const current = room
		if (!current)
			return
		context.core()
			.then(client => client.proxy('activity')('presence').get<unknown>({ params: { roomName: `article-${current}`, ts: Date.now() }, transformResponse: false } as never))
			.then((raw) => {
				if (room === current && joined)
					emit(presenceListOf(raw, state))
			})
			.catch(() => undefined)
	}

	const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false

	function scheduleReconnect() {
		clearTimeout(reconnectTimer)
		reconnectTimer = undefined
		if (disposed || isOffline())
			return
		const delay = Math.min(30_000, 1000 * 2 ** retries) * (0.5 + Math.random() / 2)
		retries++
		reconnectTimer = setTimeout(() => {
			reconnectTimer = undefined
			open()
		}, delay)
	}

	function open() {
		clearTimeout(reconnectTimer)
		reconnectTimer = undefined
		if (disposed || isOffline())
			return
		const ws = new WebSocket(coreWsUrlOf(new URL(context.apiUrl, location.href).href, sid))
		socket = ws
		ws.addEventListener('open', () => {
			// 断线后又连上了：断线期间的推送丢了，告诉要的组件自己重新取一次
			if (connectedBefore)
				emit({ type: 'reconnected' })
			connectedBefore = true
			retries = 0
			presenceSentAt = 0
			joinRoom()
			pingTimer = setInterval(() => {
				pingId = `ping-${++pings}`
				sendRaw(JSON.stringify({ v: 1, event: 'ping', id: pingId }))
				pongTimer = setTimeout(() => ws.close(), PONG_TIMEOUT)
			}, PING_INTERVAL)
		})
		ws.addEventListener('message', (event) => {
			const raw = String(event.data)
			const ack = coreAckOf(raw)
			if (ack) {
				if (ack.id === pingId)
					clearTimeout(pongTimer)
				else if (ack.ok && ack.id === joinId)
					onJoined()
				return
			}
			state.comments = context.commentOptions()
			state.ownerName = context.ownerName()
			const message = relayCoreFrame(raw, state)
			if (message)
				emit(message)
		})
		ws.addEventListener('close', () => {
			stopTimers()
			if (socket === ws) {
				onDisconnect()
				joined = false
				scheduleReconnect()
			}
		})
	}

	function wakeReconnect() {
		if (disposed || isOffline())
			return
		// 断线退避等待期间，网络恢复或读者切回可见标签页时立即重置退避重连
		if (!socket || socket.readyState === WebSocket.CLOSED) {
			clearTimeout(reconnectTimer)
			reconnectTimer = undefined
			retries = 0
			open()
		}
	}

	function onOffline() {
		clearTimeout(reconnectTimer)
		reconnectTimer = undefined
	}

	function onVisibilityChange() {
		if (typeof document !== 'undefined' && document.visibilityState === 'visible')
			wakeReconnect()
	}

	if (typeof window !== 'undefined') {
		window.addEventListener('online', wakeReconnect)
		window.addEventListener('offline', onOffline)
	}
	if (typeof document !== 'undefined')
		document.addEventListener('visibilitychange', onVisibilityChange)

	open()

	return {
		join(id) {
			if (room === id)
				return
			if (room)
				sendRaw(roomFrame('room.leave', room))
			position = undefined
			room = id
			joinRoom()
		},
		leave(id) {
			if (room !== id)
				return
			sendRaw(roomFrame('room.leave', id))
			room = undefined
			state.room = undefined
			joined = false
			position = undefined
			clearTimeout(presenceTimer)
		},
		presence(value, name) {
			const next = { position: Math.round(Math.min(100, Math.max(0, value))), ...(name ? { name: name.slice(0, 20) } : {}) }
			if (position?.position === next.position && position.name === next.name)
				return
			position = next
			reportPresence()
		},
		dispose() {
			disposed = true
			stopTimers()
			clearTimeout(reconnectTimer)
			clearTimeout(presenceTimer)
			if (typeof window !== 'undefined') {
				window.removeEventListener('online', wakeReconnect)
				window.removeEventListener('offline', onOffline)
			}
			if (typeof document !== 'undefined')
				document.removeEventListener('visibilitychange', onVisibilityChange)
			const current = socket
			socket = undefined
			current?.close()
		},
	}
}
