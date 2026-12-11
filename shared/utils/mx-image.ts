export const MX_OBJECT_IMAGE_PREFIX = '/_mx_obj/'

const SAFE_OBJECT_IMAGE_PATH = /^[a-z\d][\w/.-]*\.(?:jpe?g|png|webp|avif)$/i

export function isSafeMxObjectImagePath(rest: string): boolean {
	return rest.length <= 240
		&& !rest.includes('..')
		&& !rest.includes('//')
		&& !rest.includes('\\')
		&& SAFE_OBJECT_IMAGE_PATH.test(rest)
}

export function isMxObjectImageSrc(src: string | undefined): boolean {
	return Boolean(src && src.startsWith(MX_OBJECT_IMAGE_PREFIX) && isSafeMxObjectImagePath(src.slice(MX_OBJECT_IMAGE_PREFIX.length)))
}

export interface MxImageSiteLike {
	source?: string
	webUrl?: string
	serverUrl?: string
}

function objectPrefixOf(base: string | undefined, suffix: string) {
	if (!base || !/^https?:\/\//i.test(base))
		return undefined
	try {
		const parsed = new URL(base)
		if (parsed.username || parsed.password || parsed.search || parsed.hash)
			return undefined
		return `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}${suffix}`
	}
	catch {
		return undefined
	}
}

/**
 * 将本站 / core 本地存储的位图地址（`/api/v3/objects/...`、`${webUrl}/api/v3/objects/...`、`${serverUrl}/objects/...`）
 * 归一成站内相对别名 `/_mx_obj/...`，让通用预构建镜像无需在构建期写死域名即可走服务端 IPX 缩放与 WebP 转码。
 * 带查询参数（如 S3 预签名）、外站 CDN、GIF / SVG / 非图片文件保持原样不动。
 */
export function mxObjectImageOf(url: string | undefined, site?: MxImageSiteLike): string | undefined {
	if (!url || site?.source === 'static')
		return url
	if (isMxObjectImageSrc(url))
		return url
	let rest: string | undefined
	if (url.startsWith('/api/v3/objects/')) {
		rest = url.slice('/api/v3/objects/'.length)
	}
	else if (url.startsWith('/objects/')) {
		rest = url.slice('/objects/'.length)
	}
	else if (/^https?:\/\//i.test(url)) {
		try {
			const parsed = new URL(url)
			if (parsed.username || parsed.password || parsed.search || parsed.hash)
				return url
			const normalized = parsed.href
			const candidates = [
				objectPrefixOf(site?.webUrl, '/api/v3/objects/'),
				objectPrefixOf(site?.serverUrl, '/objects/'),
			]
			for (const prefix of candidates) {
				if (prefix && normalized.startsWith(prefix)) {
					rest = normalized.slice(prefix.length)
					break
				}
			}
		}
		catch {
			return url
		}
	}
	return rest && isSafeMxObjectImagePath(rest) ? `${MX_OBJECT_IMAGE_PREFIX}${rest}` : url
}

/**
 * 解析并校验 `/_ipx/<modifiers>/<id>` 请求的目标资源 `id`（始终带前导 `/`）：
 * - 拒绝任何显式协议（`http:` / `https:`）、协议相对路径（`//`）、二次 URL 编码（`%`）、路径穿越（`.` / `..` / `\`）；
 * - 不合法时返回 `undefined`。
 */
export function parseSafeIpxId(pathname: string): string | undefined {
	if (!pathname.startsWith('/_ipx/'))
		return undefined
	const [modifiers, ...rawSegments] = pathname.slice('/_ipx/'.length).split('/')
	if (!modifiers || !rawSegments.length || rawSegments.some(seg => !seg))
		return undefined
	let decoded: string
	try {
		decoded = decodeURIComponent(rawSegments.join('/'))
	}
	catch {
		return undefined
	}
	if (!decoded || decoded.includes('%') || decoded.includes('\\') || decoded.includes('\0'))
		return undefined
	if (decoded.startsWith('//') || /^[a-z][a-z\d+.-]*:/i.test(decoded))
		return undefined
	const id = decoded.startsWith('/') ? decoded : `/${decoded}`
	const segments = id.slice(1).split('/')
	if (!segments.length || segments.some(seg => !seg || seg === '.' || seg === '..'))
		return undefined
	return id
}

/**
 * 校验 `/_ipx/<modifiers>/<id>` 请求路径：
 * - `/_mx_obj/` 前缀仅在服务端已配置 `mxApiUrl` 且后缀匹配安全位图路径时放行；
 * - 其余站内静态资源路径（如 `/images/avatar.svg`）交由内置 IPX 的 `fsStorage` 从 `public/` 读取。
 */
export function isAllowedIpxPathname(pathname: string, allowMxObjects: boolean): boolean {
	const id = parseSafeIpxId(pathname)
	if (!id)
		return false
	if (id === '/_mx_obj' || id.startsWith(MX_OBJECT_IMAGE_PREFIX))
		return allowMxObjects && isMxObjectImageSrc(id)
	return true
}
