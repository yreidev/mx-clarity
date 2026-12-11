import { describe, expect, it } from 'vitest'
import { relayCoreFrame as relayCoreFrameLite } from '../../app/utils/mx/live-core'
import { isAllowedIpxPathname, isMxObjectImageSrc, mxObjectImageOf } from '../../shared/utils/mx-image'

const SITE = {
	source: 'core',
	webUrl: 'https://blog.june.ink',
	serverUrl: 'https://blog.june.ink/api/v3',
}

describe('同站 core 对象图片与 IPX 安全路径', () => {
	it('同站 webUrl / serverUrl / 相对路径下的位图归一为 /_mx_obj/ 别名', () => {
		expect(mxObjectImageOf('https://blog.june.ink/api/v3/objects/avatar/zxdvfqmw2f0mraewz9.jpg', SITE))
			.toBe('/_mx_obj/avatar/zxdvfqmw2f0mraewz9.jpg')
		expect(mxObjectImageOf('https://api.example.com/v3/objects/image/cover.png', { source: 'core', webUrl: 'https://blog.example.com', serverUrl: 'https://api.example.com/v3' }))
			.toBe('/_mx_obj/image/cover.png')
		expect(mxObjectImageOf('/api/v3/objects/image/2026/a.webp', SITE))
			.toBe('/_mx_obj/image/2026/a.webp')
		expect(mxObjectImageOf('/objects/avatar/me.avif', SITE))
			.toBe('/_mx_obj/avatar/me.avif')
		expect(isMxObjectImageSrc('/_mx_obj/avatar/zxdvfqmw2f0mraewz9.jpg')).toBe(true)
	})

	it('静态兜底、外站 CDN、带查询签名、非位图（svg/gif/zip）与穿越路径保持原样不动', () => {
		const untouched = [
			'https://cdn.example.com/avatar.jpg',
			'https://blog.june.ink/api/v3/objects/avatar/me.jpg?token=signed',
			'https://blog.june.ink/api/v3/objects/image/anim.gif',
			'https://blog.june.ink/api/v3/objects/file/archive.zip',
			'/images/avatar.svg',
			'/api/v3/objects/../secret.jpg',
			'https://user@blog.june.ink/api/v3/objects/avatar/me.jpg',
		]
		for (const url of untouched)
			expect(mxObjectImageOf(url, SITE), url).toBe(url)
		expect(mxObjectImageOf('https://blog.june.ink/api/v3/objects/avatar/me.jpg', { ...SITE, source: 'static' }))
			.toBe('https://blog.june.ink/api/v3/objects/avatar/me.jpg')
	})

	it('内置 IPX 路径白名单：放行静态资源与合法 /_mx_obj 位图，拦截任意协议代理、二次编码与路径穿越', () => {
		expect(isAllowedIpxPathname('/_ipx/f_webp&s_96x96/_mx_obj/avatar/zxdvfqmw2f0mraewz9.jpg', true)).toBe(true)
		expect(isAllowedIpxPathname('/_ipx/_/images/avatar.svg', false)).toBe(true)
		expect(isAllowedIpxPathname('/_ipx/f_webp&s_96x96/_mx_obj/avatar/zxdvfqmw2f0mraewz9.jpg', false)).toBe(false)

		const blocked = [
			'/_ipx',
			'/_ipx/',
			'/_ipx/_/',
			'/_ipx/_/http://127.0.0.1:2333/api/v3/posts',
			'/_ipx/_/http%3A%2F%2F127.0.0.1%3A6379%2Finfo',
			'/_ipx/_/http%253A%252F%252Fmx-core%253A2333%252Fapi',
			'/_ipx/_//evil.example/a.jpg',
			'/_ipx/_/_mx_obj/../posts.jpg',
			'/_ipx/_/_mx_obj/..%2Fposts.jpg',
			'/_ipx/_/_mx_obj/file/archive.zip',
			'/_ipx/_/_mx_obj/avatar/icon.svg',
			'/_ipx/_/images/../secret.png',
		]
		for (const pathname of blocked)
			expect(isAllowedIpxPathname(pathname, true), pathname).toBe(false)
	})
})

describe('实时核心协议层（未加载评论解析器时）', () => {
	it('在线人数、阅读数与删除评论照常中继；新评论与改评论在未注入解析器时安全跳过', () => {
		expect(relayCoreFrameLite('{"v":1,"event":"visitor.online","payload":{"online":7}}')).toEqual({ type: 'online', count: 7 })
		expect(relayCoreFrameLite('{"v":1,"event":"comment.delete","payload":{"id":"184872548264054784"}}')).toEqual({ type: 'comment-delete', id: '184872548264054784' })
		expect(relayCoreFrameLite('{"v":1,"event":"comment.create","payload":{"id":"184872548264054784","refId":"1","createdAt":"2026-01-01T00:00:00Z"}}', { room: '1', comments: {} })).toBeUndefined()
		expect(relayCoreFrameLite('{"v":1,"event":"comment.update","payload":{"id":"184872548264054784","text":"hi"}}', { room: '1', comments: {} })).toBeUndefined()
	})
})
