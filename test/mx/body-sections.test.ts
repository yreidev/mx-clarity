import type { MDCElement, MDCNode } from '@nuxtjs/mdc'
import { describe, expect, it } from 'vitest'
import { bodySections } from '../../app/utils/body-sections'

const element = (tag: string, children: MDCNode[] = [], props?: MDCElement['props']): MDCElement => ({ type: 'element', tag, children, props })

describe('长文按交互需求分段', () => {
	it('公式、只读任务列表和原生标题保留 SSR，嵌套控件不会连带其他段落立即水合', () => {
		const children = [
			element('h2'),
			element('p', [element('math', [element('semantics', [element('mi')])])]),
			element('ul', [element('li', [element('input', [], { disabled: true })])]),
			element('alert', [element('p', [element('blur')])]),
			element('map-block'),
			element('mx-gallery', [element('pic')]),
			element('mx-poll'),
			element('p', [element('code', [], { copy: '' })]),
			element('pre'),
			element('input', [], { disabled: false }),
			element('unknown-widget'),
		]
		const sections = bodySections({ type: 'root', children })
		expect(sections.map(s => [s.mode, s.body.children.length])).toEqual([
			['static', 3],
			['eager', 1],
			['visible', 3],
			['eager', 4],
		])
		expect(sections.flatMap(s => s.body.children)).toEqual(children)
	})

	it('相邻的增强链接按批启用，整个列表保持在同一段内', () => {
		const list = element('ul', Array.from({ length: 20 }, () => element('li', [element('a')])))
		const sections = bodySections({ type: 'root', children: [...Array.from({ length: 8 }, () => element('a')), list] })
		expect(sections.map(s => s.body.children.length)).toEqual([8, 1])
		expect(sections[1]?.body.children[0]).toBe(list)
	})
})
