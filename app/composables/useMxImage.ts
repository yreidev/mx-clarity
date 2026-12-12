/**
 * 将同站 core 本地存储的位图地址映射为 `/_mx_obj/...` 供 `<NuxtImg>` 或 `$img` 走服务端 IPX 缩放与 WebP 转码；
 * 外站头像（如 GitHub / Cravatar / 友链外链）、签名地址与非位图保持原样透传。
 */
export function useMxImage() {
	const { data: site } = useMxSite()

	function mxSrc(url?: string) {
		return mxObjectImageOf(url, site.value)
	}

	function mxFormat(url?: string) {
		return isMxObjectImageSrc(mxSrc(url)) ? 'webp' as const : undefined
	}

	return { mxSrc, mxFormat }
}
