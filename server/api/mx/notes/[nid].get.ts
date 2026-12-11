import { uiLangOfClient } from '~~/app/utils/mx/client'
import { loadNoteDetail } from '~~/app/utils/mx/notes'

/**
 * 日记详情：公开未加密且已到公开时间的日记走内存短缓存（`mx-note-detail`）；
 * 此接口不转发读者会话 cookie（与身份无关），登录读者同样复用公开缓存；加密与定时未公开的日记由 `isCacheable` 拦截不入缓存
 */
export default defineEventHandler(async (event) => {
	const nid = getRouterParam(event, 'nid') ?? ''
	// 从 1 开始的正整数；/notes/abc 这类地址在页面里得到 0，这里直接 404
	if (!/^[1-9]\d{0,8}$/.test(nid))
		throw notFound()
	try {
		// 前缀版带 ?lang=<语言>，看原文带 ?lang=original
		const lang = await requestLangOf(event, { allowOriginal: true })
		const ttl = Math.min(300, Number(useRuntimeConfig(event).pageCache) || 0)
		return await withPublicDetailCache({
			name: 'mx-note-detail',
			key: `${lang ?? 'default'}:${nid}`,
			ttlSeconds: ttl,
			isCacheable: detail => 'body' in detail && !detail.locked,
			load: async () => {
				const client = useServerMxClient(event, { lang })
				const detail = await loadNoteDetail(client, Number(nid))
				// 股票、地图块的数据在服务端取好嵌进去
				if ('body' in detail)
					await hydrateRichBlocks(detail.body, uiLangOfClient(client))
				return detail
			},
		})
	}
	catch (error) {
		throw toHttpError(error)
	}
})
