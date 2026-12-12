import { isPathFile } from 'site-config-stack/urls'
import { msg } from './i18n'
import { domainIcons, mainDomainIcons } from './icon'

const domainTip: Record<string, string> = {
	'github.io': msg('friends.githubPagesDomain'),
	'netlify.app': msg('friends.netlifyDomain'),
	'pages.dev': msg('friends.cloudflareDomain'),
	'vercel.app': msg('friends.vercelDomain'),
	'zeabur.app': msg('friends.zeaburDomain'),
}

/** 常见二级公共后缀（ICANN） */
const ICANN_SECOND_LEVEL = new Set([
	'ac.cn',
	'ac.jp',
	'ac.uk',
	'co.in',
	'co.jp',
	'co.kr',
	'co.nz',
	'co.uk',
	'com.au',
	'com.br',
	'com.cn',
	'com.hk',
	'com.sg',
	'com.tw',
	'edu.cn',
	'gov.cn',
	'ne.jp',
	'net.cn',
	'or.jp',
	'org.cn',
	'org.uk',
])

/** 常见托管平台私有后缀（useIcann=false 时保留租户三级域，useIcann=true 时归为平台主域） */
const PRIVATE_SUFFIXES = new Set([
	'blogspot.com',
	'github.io',
	'herokuapp.com',
	'netlify.app',
	'pages.dev',
	'r2.dev',
	'vercel.app',
	'workers.dev',
	'zeabur.app',
])

export function getDomain(url: string) {
	const raw = url.trim()
	if (!raw)
		return url
	try {
		const withScheme = /^[a-z][\w+.-]*:\/\//i.test(raw)
			? raw
			: raw.startsWith('//')
				? `https:${raw}`
				: `https://${raw}`
		return new URL(withScheme).hostname.toLowerCase() || url
	}
	catch {
		return url
	}
}

export function getMainDomain(url: string, useIcann?: boolean) {
	const hostname = getDomain(url).replace(/\.+$/, '')
	if (!hostname || /^[\d.:[\]]+$/.test(hostname))
		return hostname
	const parts = hostname.split('.').filter(Boolean)
	if (parts.length <= 2)
		return hostname
	const lastTwo = `${parts.at(-2)}.${parts.at(-1)}`
	if (ICANN_SECOND_LEVEL.has(lastTwo) || (!useIcann && PRIVATE_SUFFIXES.has(lastTwo)))
		return parts.slice(-3).join('.')
	return lastTwo
}

export function getDomainIcon(url: string) {
	const domain = getDomain(url)
	const mainDomain = getMainDomain(url, true)
	if (domain in domainIcons)
		return domainIcons[domain]
	return mainDomainIcons[mainDomain]
}

export function getDomainType(mainDomain: string) {
	return domainTip[mainDomain]
}

const githubUsernameRegex = /github\.com\/([a-zA-Z0-9-]+)(?:\/[^/]+)?(\/?)$/

export function getGithubUsername(url?: string) {
	if (!url)
		return ''
	return url.match(githubUsernameRegex)?.[1] ?? ''
}

export function isExtLink(url?: string) {
	return url
		? url.includes(':') || url.startsWith('//') || !!isPathFile(url)
		: false
}

export function safelyDecodeUriComponent(str: string) {
	try {
		return decodeURIComponent(str)
	}
	catch {
		return str
	}
}

/** 静态托管添加的尾斜杠不应改变页面身份或 Content 缓存键。 */
export function normalizeContentPath(path: string) {
	return path.replace(/\/+$/, '') || '/'
}
