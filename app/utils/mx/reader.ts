import type { ReaderSession } from '../../types/comment'
import type { MxClient } from './client'
import { objectField, stringField } from './validate'

const HTTPS_URL = /^https:\/\//i
const PROVIDER = /^[a-z][\w-]{0,31}$/

/** 头像只收 https：页面是 https 时 http 图片会被拦，也不该让评论者借头像降级连接 */
export function httpsUrl(url: unknown) {
	return typeof url === 'string' && HTTPS_URL.test(url) ? url : undefined
}

/** 社交登录方式的名字；邮箱密码登录（`credential`）不算 */
export function providerOf(value: unknown) {
	return typeof value === 'string' && PROVIDER.test(value) && value !== 'credential' ? value : undefined
}

interface RawSession {
	id?: string | null
	name?: string | null
	displayUsername?: string | null
	handle?: string | null
	image?: string | null
	provider?: string | null
	role?: string | null
}

/**
 * `GET /auth/session` → 当前读者。只取昵称、头像、登录方式和是否站长，邮箱等一概不要；
 * 读者 id 不下发，给了 `tagOf` 时换成不透明标识
 */
export function readerFromSession(session: unknown, tagOf?: (readerId: string) => string): ReaderSession | null {
	if (!session || typeof session !== 'object')
		return null
	const data = session as RawSession
	const name = data.name?.trim() || data.displayUsername?.trim() || data.handle?.trim()
	if (!name)
		return null
	const isOwner = data.role === 'owner'
	return {
		name,
		avatar: httpsUrl(data.image),
		provider: providerOf(data.provider),
		isOwner,
		tag: !isOwner && typeof data.id === 'string' && data.id && tagOf ? tagOf(data.id) : undefined,
	}
}

export async function loadReaderSession(client: MxClient, tagOf?: (readerId: string) => string) {
	return readerFromSession(await client.proxy('auth')('session').get<unknown>(), tagOf)
}

/** 服务端自己用的会话身份（读者 id 与是否站长），不往外传 */
export async function loadSessionIdentity(client: MxClient): Promise<{ id: string, isOwner: boolean } | undefined> {
	const data = objectField(await client.proxy('auth')('session').get<unknown>().catch(() => undefined))
	const id = stringField(data.id)
	return id ? { id, isOwner: data.role === 'owner' } : undefined
}

/** core 上已配置的社交登录方式，全站一样 */
export async function loadAuthProviders(client: MxClient): Promise<string[]> {
	const providers = await client.proxy('auth')('providers').get<unknown>()
	return Array.isArray(providers) ? providers.filter((p): p is string => providerOf(p) !== undefined) : []
}
