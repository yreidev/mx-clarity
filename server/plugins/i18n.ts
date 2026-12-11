import type { LocaleNamespaces } from '~~/shared/utils/i18n'
import en from '~~/shared/locales/en'
import ja from '~~/shared/locales/ja'
import ko from '~~/shared/locales/ko'
import { registerUiCatalog } from '~~/shared/utils/i18n'

/**
 * 服务端启动时一次性注册全部界面语言词典（Nitro 端内存极小，保证 SSR 同步渲染任意语言零等待）；
 * 浏览器端则只内置中文，其余语言在访问 `/en`、`/ja`、`/ko` 时再按需下载
 */
export default defineNitroPlugin(() => {
	registerUiCatalog('en', en as LocaleNamespaces)
	registerUiCatalog('ja', ja as LocaleNamespaces)
	registerUiCatalog('ko', ko as LocaleNamespaces)
})
