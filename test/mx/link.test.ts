import { describe, expect, it } from 'vitest'
import { getDomainIcon } from '../../shared/utils/icon'
import { getDomain, getDomainType, getMainDomain, normalizeContentPath } from '../../shared/utils/link'

describe('域名提取与主域归一化', () => {
	it('getDomain 从带或不带协议的网址提取小写主机名', () => {
		expect(getDomain('https://Blog.Example.com/posts/a')).toBe('blog.example.com')
		expect(getDomain('//cdn.example.org/x.png')).toBe('cdn.example.org')
		expect(getDomain('www.bilibili.com/video/BV1')).toBe('www.bilibili.com')
		expect(getDomain('')).toBe('')
	})

	it('getMainDomain 区分 ICANN 与托管平台私有后缀', () => {
		expect(getMainDomain('https://foo.github.io/blog', true)).toBe('github.io')
		expect(getMainDomain('https://foo.github.io/blog')).toBe('foo.github.io')
		expect(getMainDomain('https://demo.pages.dev', true)).toBe('pages.dev')
		expect(getMainDomain('https://demo.pages.dev')).toBe('demo.pages.dev')
		expect(getMainDomain('https://sub.example.com.cn/a', true)).toBe('example.com.cn')
		expect(getMainDomain('https://sub.example.co.uk/a')).toBe('example.co.uk')
		expect(getMainDomain('https://127.0.0.1:3000/a')).toBe('127.0.0.1')
	})

	it('友链域名提示与站点图标映射与原 parse-domain 保持一致', () => {
		expect(getDomainType(getMainDomain('https://alice.github.io', true))).toBeTruthy()
		expect(getDomainType(getMainDomain('https://demo.vercel.app', true))).toBeTruthy()
		expect(getDomainIcon('https://www.bilibili.com/video/1')).toBe('ri:bilibili-fill')
		expect(getDomainIcon('https://developer.mozilla.org/en-US/')).toBe('simple-icons:mdnwebdocs')
		expect(getDomainIcon('https://alice.github.io')).toBe('ri:github-fill')
		expect(normalizeContentPath('/posts/tech/')).toBe('/posts/tech')
		expect(normalizeContentPath('/')).toBe('/')
	})
})
