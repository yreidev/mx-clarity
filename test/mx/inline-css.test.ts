import { describe, expect, it } from 'vitest'
import { dedupeInlinedCssLinks } from '../../server/utils/inline-css'

describe('inline-css dedupe', () => {
	it('removes _nuxt stylesheet links whose rules are 100% inlined in <style> tags', () => {
		const assets: Record<string, string> = {
			'/_nuxt/BlogWidget.abc123.css': '.a{color:red}.b{display:flex}\n',
			'/_nuxt/OrderToggle.def456.css': '.c{gap:1rem}.d{opacity:1}\n',
		}
		const head = [
			'<style>.a{color:red}.b{display:flex}</style><style>.c{gap:1rem}</style><style>.d{opacity:1}</style>'
			+ '<link rel="stylesheet" href="/_nuxt/BlogWidget.abc123.css" crossorigin>'
			+ '<link rel="stylesheet" href="/_nuxt/OrderToggle.def456.css" crossorigin>',
		]
		const out = dedupeInlinedCssLinks(head, href => assets[href])
		expect(out[0]).not.toContain('BlogWidget.abc123.css')
		expect(out[0]).not.toContain('OrderToggle.def456.css')
		expect(out[0]).toContain('<style>.a{color:red}.b{display:flex}</style>')
	})

	it('defers _nuxt stylesheet links that still contain client-only unrendered component CSS', () => {
		const assets: Record<string, string> = {
			'/_nuxt/Comment.xyz789.css': '.a{color:red}.comment-form{display:grid}\n',
		}
		const head = [
			'<style>.a{color:red}</style><link rel="stylesheet" href="/_nuxt/Comment.xyz789.css" crossorigin>',
		]
		const out = dedupeInlinedCssLinks(head, href => assets[href])
		expect(out[0]).toContain('<link rel="stylesheet" href="/_nuxt/Comment.xyz789.css" media="print" onload="this.media=\'all\'" crossorigin>')
		expect(out[0]).toContain('<noscript><link rel="stylesheet" href="/_nuxt/Comment.xyz789.css" crossorigin></noscript>')
	})

	it('keeps original link when asset file cannot be read or when no inline styles exist', () => {
		const raw = ['<link rel="stylesheet" href="/_nuxt/Unknown.111.css" crossorigin>']
		expect(dedupeInlinedCssLinks(raw, () => '.x{}')).toEqual(raw)

		const withStyle = ['<style>.a{}</style><link rel="stylesheet" href="/_nuxt/Missing.222.css" crossorigin>']
		expect(dedupeInlinedCssLinks(withStyle, () => undefined)).toEqual(withStyle)
	})
})
