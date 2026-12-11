import { uiLangOfClient } from '~~/app/utils/mx/client'
import { loadPageDetail } from '~~/app/utils/mx/pages'

/** 独立页：不区分读者身份，全部公开页面走内存短缓存（`mx-page-detail`），Webhook 改页时立即清 */
export default defineEventHandler(async (event) => {
	const slug = segmentOf(getRouterParam(event, 'slug', { decode: true }))
	if (!slug)
		throw notFound()
	try {
		// 前缀版带 ?lang=<语言>，看原文带 ?lang=original
		const lang = await requestLangOf(event, { allowOriginal: true })
		const ttl = Math.min(300, Number(useRuntimeConfig(event).pageCache) || 0)
		return await withPublicDetailCache({
			name: 'mx-page-detail',
			key: `${lang ?? 'default'}:${encodeURIComponent(slug)}`,
			ttlSeconds: ttl,
			isCacheable: () => true,
			load: async () => {
				const client = useServerMxClient(event, { lang })
				const detail = await loadPageDetail(client, encodeURIComponent(slug))
				await hydrateRichBlocks(detail.body, uiLangOfClient(client))
				return detail
			},
		})
	}
	catch (error) {
		throw toHttpError(error)
	}
})
