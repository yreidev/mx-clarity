/** 日记列表，按页、按语言缓存在 `getCachedNotePage`（与 `/llms.txt` 共用同一份 `mx-notes` 缓存） */
export default defineEventHandler(async (event) => {
	try {
		return await getCachedNotePage(pageOf(event), await requestLangOf(event))
	}
	catch (error) {
		throw toHttpError(error)
	}
})
