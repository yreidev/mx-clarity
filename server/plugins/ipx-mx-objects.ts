import type { IPXStorage } from 'ipx'
import { Buffer } from 'node:buffer'
import { createError, defineEventHandler, sendWebResponse, toWebRequest } from 'h3'
import { createIPX, createIPXFetchHandler, HTTPError, parseIPXURL } from 'ipx'
import { LRUCache } from 'lru-cache'
import { isMxObjectImageSrc, MX_OBJECT_IMAGE_PREFIX, parseSafeIpxId } from '~~/shared/utils/mx-image'

const MAX_IMAGE_BYTES = 15 * 1024 * 1024
const CACHE_MAX_AGE = 86_400

async function readImageBytes(res: Response): Promise<Buffer> {
	if (!res.body)
		return Buffer.alloc(0)
	const reader = res.body.getReader()
	const chunks: Uint8Array[] = []
	let total = 0
	for (;;) {
		const { done, value } = await reader.read()
		if (done)
			break
		total += value.byteLength
		if (total > MAX_IMAGE_BYTES) {
			await reader.cancel()
			throw new HTTPError({ statusCode: 413, statusText: 'IPX_IMAGE_TOO_LARGE', message: 'Upstream image exceeds 15 MiB limit' })
		}
		chunks.push(value)
	}
	return Buffer.concat(chunks)
}

function createMxObjectIpxFetch(mxObjectsUrl: string) {
	const storage: IPXStorage = {
		name: 'ipx:mx-objects',
		getMeta(id) {
			if (!isMxObjectImageSrc(id))
				return undefined
			return { maxAge: CACHE_MAX_AGE }
		},
		async getData(id) {
			if (!isMxObjectImageSrc(id))
				return undefined
			const rest = id.slice(MX_OBJECT_IMAGE_PREFIX.length)
			const res = await fetch(`${mxObjectsUrl}/${rest}`, {
				redirect: 'error',
				signal: AbortSignal.timeout(5000),
				headers: { 'user-agent': 'mx-clarity-ipx' },
			})
			if (res.status === 404)
				return undefined
			if (!res.ok)
				throw new HTTPError({ statusCode: 502, statusText: 'IPX_UPSTREAM_ERROR', message: `Upstream core image returned ${res.status}` })
			return readImageBytes(res)
		},
	}

	const ipx = createIPX({
		maxAge: CACHE_MAX_AGE,
		storage,
	})

	const transform = createIPXFetchHandler(ipx, {
		parseURL(url) {
			const parsed = new URL(url)
			const pathname = parsed.pathname.startsWith('/_ipx/') ? parsed.pathname.slice('/_ipx'.length) : parsed.pathname
			return parseIPXURL(`${parsed.origin}${pathname}${parsed.search}`)
		},
	})

	// 只缓存固定格式的公开缩略图。条件请求和按 Accept 协商格式的请求仍由 IPX 处理。
	const thumbnails = new LRUCache<string, { bytes: ArrayBuffer, headers: Headers }>({
		max: 512,
		maxSize: 16 * 1024 * 1024,
		maxEntrySize: 512 * 1024,
		sizeCalculation: item => item.bytes.byteLength,
		ttl: 600_000,
	})
	return async (request: Request) => {
		const { pathname, search } = new URL(request.url)
		if (request.method !== 'GET' || search || request.headers.has('if-none-match') || request.headers.has('if-modified-since')
			|| !/^\/_ipx\/(?:[^/]+&)?f_(?:webp|avif)(?:&[^/]+)?\//.test(pathname)) {
			return transform(request)
		}

		const hit = thumbnails.get(pathname)
		if (hit)
			return new Response(hit.bytes, { headers: hit.headers })
		const response = await transform(request)
		if (response.status !== 200 || response.headers.has('vary') || !response.headers.get('content-type')?.startsWith('image/'))
			return response
		const bytes = await response.arrayBuffer()
		if (bytes.byteLength)
			thumbnails.set(pathname, { bytes, headers: response.headers })
		return new Response(bytes, { headers: response.headers })
	}
}

/**
 * 运行时将站内 `/_mx_obj/<path>` 别名接入专用只读 IPX 存储：
 * - 容器启动时从 `NUXT_MX_API_URL`（如 `http://mx-core:2333/api/v3`）派生 `${mxApiUrl}/objects`，直接走内网拉原图缩放并转成 WebP/AVIF，
 *   无需构建期写死站点域名、无需额外 `HEAD` 预检请求、亦不修改只读的 `runtimeConfig`；
 * - 通过 H3 栈首层中间件严格校验所有 `/_ipx/**` 请求：仅放行 `public/` 静态资源与合法位图 `/_mx_obj/<dir>/<file>.(jpg|jpeg|png|webp|avif)`，
 *   禁止重定向并限制单图 15 MiB，彻底封死任意协议代理与内网端口探测（SSRF）。
 */
export default defineNitroPlugin((nitroApp) => {
	const rawApiUrl = String(useRuntimeConfig().mxApiUrl || '').trim().replace(/\/+$/, '')

	let mxObjectsUrl: string | undefined
	if (rawApiUrl) {
		try {
			const parsed = new URL(rawApiUrl)
			if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && !parsed.username && !parsed.password)
				mxObjectsUrl = `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}/objects`
		}
		catch {}
	}

	const mxObjectFetch = mxObjectsUrl ? createMxObjectIpxFetch(mxObjectsUrl) : undefined

	nitroApp.h3App.stack.unshift({
		route: '/',
		match: undefined,
		handler: defineEventHandler(async (event) => {
			const pathname = event.path.split('?')[0] || '/'
			if (pathname !== '/_ipx' && !pathname.startsWith('/_ipx/'))
				return
			const id = parseSafeIpxId(pathname)
			if (!id)
				throw createError({ statusCode: 403, statusMessage: 'Forbidden IPX resource' })
			if (id === '/_mx_obj' || id.startsWith(MX_OBJECT_IMAGE_PREFIX)) {
				if (!mxObjectFetch || !isMxObjectImageSrc(id))
					throw createError({ statusCode: 403, statusMessage: 'Forbidden IPX resource' })
				const response = await mxObjectFetch(toWebRequest(event))
				return sendWebResponse(event, response)
			}
		}),
	})
})
