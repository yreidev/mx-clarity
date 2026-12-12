import type { SiteConfig } from '../../types/site'
import type { ThemeConfig } from '../../types/theme'
import type { CommentMapOptions } from './comments'

/**
 * 评论图片在页面上显示的地址前缀：core 存在本地时是 `serverUrl` 下的 `/objects/image/`
 * （单域名部署时也就是站点的 `/api/v3/objects/image/`），存在 S3 时是主题配置 `comments.imageHosts` 里列的
 */
export function commentImagePrefixesOf(site: { webUrl?: string, serverUrl?: string } | undefined, extra: readonly string[] = []) {
	const prefixes = new Set(extra)
	const add = (base: string | undefined, path: string) => {
		try {
			if (base && /^https:\/\//i.test(base))
				prefixes.add(new URL(path, `${base.replace(/\/+$/, '')}/`).href)
		}
		catch {}
	}
	// 相对路径接在 core 地址后面；以 `/` 开头的从站点根上算
	add(site?.serverUrl, 'objects/image/')
	add(site?.webUrl, '/api/v3/objects/image/')
	return [...prefixes]
}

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
