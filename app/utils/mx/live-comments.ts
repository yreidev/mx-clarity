import type { SiteConfig } from '../../types/site'
import type { ThemeConfig } from '../../types/theme'
import type { CommentMapOptions } from './comments'
import type { LiveCommentMapper } from './live-core'
import { commentImagePrefixesOf, renderCommentBody } from './comment-body'
import { commentFromModel } from './comments'

const sameId = (id: string) => id

function hostsOf(urls: (string | undefined)[]) {
	return urls.flatMap((url) => {
		try {
			return url ? [new URL(url).hostname] : []
		}
		catch {
			return []
		}
	})
}

/** 映射评论要看的站点设置：可信的头像域名（站点与站长头像所在的域名）、要不要显示「浏览器 · 系统」、评论图片的地址前缀 */
export function commentMapOptionsOf(site: SiteConfig, theme: ThemeConfig): CommentMapOptions {
	return {
		avatarHosts: hostsOf([site.webUrl, site.author.avatar]),
		showAgent: theme.comments.showAgent,
		imagePrefixes: commentImagePrefixesOf(site, theme.comments.imageHosts),
		tagOf: sameId,
	}
}

export const liveCommentMapper: LiveCommentMapper = {
	fromModel: commentFromModel as LiveCommentMapper['fromModel'],
	renderBody: renderCommentBody,
}
