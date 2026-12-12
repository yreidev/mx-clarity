import { describe, expect, it } from 'vitest'
import { ensurePx, parseCssTime } from '../../app/utils/anim'

describe('图片尺寸与过渡时间', () => {
	it('数字和数字字符串补 px，已有单位、空值和未设置的尺寸保持不变', () => {
		expect(ensurePx(48)).toBe('48px')
		expect(ensurePx('120')).toBe('120px')
		expect(ensurePx('50%')).toBe('50%')
		expect(ensurePx('2rem')).toBe('2rem')
		expect(ensurePx('')).toBe('')
		expect(ensurePx()).toBeUndefined()
	})

	it('把秒和毫秒转换成动画所用的毫秒', () => {
		expect(parseCssTime('0.2s')).toBe(200)
		expect(parseCssTime('150ms')).toBe(150)
		expect(parseCssTime(' .5s ')).toBe(500)
	})
})
