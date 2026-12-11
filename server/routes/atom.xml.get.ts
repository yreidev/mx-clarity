import { staticSiteConfig } from '~~/app/utils/mx/adapter'
import { classifyMxError } from '~~/app/utils/mx/errors'
import { buildAtomFeed } from '~~/app/utils/mx/feed'
import { loadFeedNotes, loadFeedPosts } from '~~/app/utils/mx/feed-data'
import blogConfig from '~~/blog.config'

/**
 * 订阅源：主题自己生成 Atom，站名、地址取 mx 的配置。文章与日记各取最新一页，带全文（付费文章只放摘要）；缓存 10 分钟。
 * - 单边失败时保留另一边，不让整个订阅源失败；
 * - 文章与日记双双失败（如 core 整体不可达）时直接抛错，交给 SWR 继续给上一份有效订阅源，绝不把空 XML 写进 10 分钟缓存
 */
export default defineCachedEventHandler(event => runDetachedHealthScope(async () => {
	const site = await getCachedSiteConfig().catch(() => staticSiteConfig())
	const client = useServerMxClient()
	let postsError: unknown
	let notesError: unknown
	const [posts, notes, timeZone] = await Promise.all([
		articleMappingOptions().then(options => loadFeedPosts(client, site.webUrl, options)).catch((error) => {
			postsError = error
			logDegraded('feed-posts', classifyMxError(error))
			return []
		}),
		loadFeedNotes(client, site.webUrl).catch((error) => {
			notesError = error
			logDegraded('feed-notes', classifyMxError(error))
			return []
		}),
		getSiteTimeZone(),
	])
	if (postsError && notesError)
		throw toHttpError(postsError, 'feed')
	setFeedHeaders(event)
	return buildAtomFeed(feedSiteOf(site, timeZone, blogConfig.language), [...posts, ...notes])
}), { name: 'mx-feed', maxAge: 600, swr: true, getKey: () => 'atom' })
