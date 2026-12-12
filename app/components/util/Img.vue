<script setup lang="ts">
import { joinURL, withLeadingSlash, withTrailingSlash } from 'ufo'
import ImageComponent from '#build/mdc-image-component.mjs'

export interface UtilImgProps {
	src: string
	width?: string | number
	height?: string | number
	alt?: string
	densities?: string
	sizes?: string
	loading?: 'lazy' | 'eager'
	decoding?: 'async' | 'sync' | 'auto'
	fetchpriority?: 'high' | 'low' | 'auto'
	preload?: boolean | { fetchPriority: 'auto' | 'high' | 'low' }
	mirror?: ImgService
	filter?: string
}

const props = withDefaults(defineProps<UtilImgProps>(), {
	alt: '',
})

const { mxSrc } = useMxImage()

const src = computed(() => {
	if (props.mirror)
		return getImgUrl(props.src, props.mirror)
	const mapped = mxSrc(props.src) ?? props.src
	if (mapped.startsWith('/') && !mapped.startsWith('//') && !isMxObjectImageSrc(mapped)) {
		const _base = withLeadingSlash(withTrailingSlash(useRuntimeConfig().app.baseURL))
		if (_base !== '/' && !mapped.startsWith(_base))
			return joinURL(_base, mapped)
	}
	return mapped
})

const isMxObj = computed(() => !props.mirror && isMxObjectImageSrc(src.value))
const format = computed(() => isMxObj.value ? 'webp' : undefined)
const isExternalRaw = computed(() => !isMxObj.value && /^https?:\/\//i.test(src.value))
const resolvedSizes = computed(() => {
	if (isExternalRaw.value)
		return undefined
	if (props.sizes || !isMxObj.value)
		return props.sizes
	const w = Number(props.width)
	if (Number.isFinite(w) && w > 0 && w < 768)
		return `${Math.round(w)}px`
	return '412:100vw 769:768px'
})
</script>

<template>
<component
	:is="ImageComponent"
	:src
	:format
	:alt
	:width
	:height
	:densities
	:sizes="resolvedSizes"
	:loading
	:decoding
	:fetchpriority
	:preload
	:style="{
		filter,
		maxWidth: width && height ? `min(100%, ${ensurePx(width)})` : undefined,
		maxHeight: ensurePx(height),
	}"
	:referrerpolicy="mirror ? 'no-referrer' : undefined"
/>
</template>
