import type { MxClient } from './client'
import { classifyMxError } from './errors'

/** 喜欢本站的总数；core 的 `GET /like_this` 回一个数 */
export async function loadSiteLikes(client: MxClient) {
	const count = await client.proxy('like_this').get<unknown>()
	return typeof count === 'number' && Number.isFinite(count) && count >= 0 ? Math.floor(count) : 0
}

/**
 * 喜欢本站。core 按 IP 记（`POST /like_this`，204），同一个 IP 再点回 400「Once a day is enough」：当作已经喜欢过。
 * 按源码看这个集合从不清空，实际是每个 IP 只能点一次
 */
export async function likeSite(client: MxClient): Promise<'liked' | 'already'> {
	try {
		await client.proxy('like_this').post({ data: {} })
		return 'liked'
	}
	catch (error) {
		if (classifyMxError(error).status === 400)
			return 'already'
		throw error
	}
}
