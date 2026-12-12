/** 保留 NuxtImg 生成的响应式候选图，让浏览器在读到大段内联样式前就能选图。 */
export default defineNuxtPlugin(() => {
	injectHead().use({
		key: 'cover-preload',
		hooks: {
			'entries:normalize': ({ tags }) => {
				for (const tag of tags) {
					const { rel, as, fetchpriority } = tag.props
					if (tag.tag === 'link' && rel === 'preload' && as === 'image' && fetchpriority === 'high')
						tag.tagPriority = 15
				}
			},
		},
	})
})
