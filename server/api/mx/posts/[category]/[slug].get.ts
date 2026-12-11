import type { ArticleDetail } from '~~/app/types/article'
import { articleFromPost, languagesOf, tagGlossaryOf, tagNamesOf, translationOf } from '~~/app/utils/mx/adapter'
import { uiLangOfClient } from '~~/app/utils/mx/client'
import { pickAuthCookies } from '~~/app/utils/mx/cookie'
import { contentExtrasOf } from '~~/app/utils/mx/extras'
import { paywallFrom } from '~~/app/utils/mx/membership'
import { renderPostBody } from '~~/app/utils/mx/render'

/**
 * 文章详情：`ArticleProps` + 渲染好的正文 AST 与目录（路径 A 或 B）。
 *
 * - 带登录 cookie 的请求不走缓存，转发访客 IP 与 Better Auth cookie（站长草稿、会员/已购全文）；
 * - 匿名公开且无付费墙的文章走内存短缓存（`mx-post-detail`，上限 5 分钟，Webhook 改文时立即清），
 *   使站内 SPA 路由切换与 Peek 预览免于每次回源并重复解析 AST；
 * - 付费文章因人而异，不入共享缓存，标成 `private, no-store`。
 */

export default defineEventHandler(async (event): Promise<ArticleDetail> => {
	// 分类与 slug 会拼进发往 core 的路径，先挡住能改写路径的字符与点段
	const category = segmentOf(getRouterParam(event, 'category', { decode: true }))
	const slug = segmentOf(getRouterParam(event, 'slug', { decode: true }))
	if (!category || !slug)
		throw notFound()

	// 前缀版带 ?lang=<语言>（在主题配置开了的语言里才认），看原文带 ?lang=original，其余一律按站点语言取
	const lang = await requestLangOf(event, { allowOriginal: true })
	const signedIn = Boolean(pickAuthCookies(getHeader(event, 'cookie')))
	if (signedIn)
		setHeader(event, 'cache-control', 'private, no-store')

	const ttl = Math.min(300, Number(useRuntimeConfig(event).pageCache) || 0)
	const detail = await withPublicDetailCache<ArticleDetail>({
		name: 'mx-post-detail',
		key: `${lang ?? 'default'}:${encodeURIComponent(category)}:${encodeURIComponent(slug)}`,
		ttlSeconds: ttl,
		bypass: signedIn,
		isCacheable: value => !value.paywall && !value.article.draft,
		load: async () => {
			const client = useServerMxClient(event, { withReaderSession: signedIn, lang })
			const [post, options] = await Promise.all([
				client.post.getPost(encodeURIComponent(category), encodeURIComponent(slug)).catch((error) => {
					throw toHttpError(error)
				}),
				articleMappingOptions(),
			])
			const paywall = paywallFrom(post.$meta)
			// Lexical 文章走路径 A，其余与解析失败的走路径 B；股票、地图块的数据在服务端取好嵌进去
			// 正文里主题生成的文字（占位、链接卡片的属性名、地图的距离……）跟这一版的界面语言
			const ui = uiLangOfClient(client)
			const rendered = await renderPostBody(post, { enrichments: (post.$meta as { enrichments?: unknown } | undefined)?.enrichments, ui })
			await hydrateRichBlocks(rendered.body, ui)
			const article = articleFromPost(post, options)
			const tagNames = tagNamesOf(article.tags, tagGlossaryOf(post.$meta))
			return {
				article: tagNames ? { ...article, tagNames } : article,
				translation: translationOf(post.$meta, post.id),
				languages: languagesOf(post.$meta, post.id),
				...rendered,
				paywall,
				extras: contentExtrasOf(post.meta, post.$meta, { locked: paywall?.locked }),
			}
		},
	})

	if (detail.paywall)
		setHeader(event, 'cache-control', 'private, no-store')
	return detail
})
