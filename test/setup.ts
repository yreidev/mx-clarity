import type { LocaleNamespaces } from '../shared/utils/i18n'
import en from '../shared/locales/en'
import ja from '../shared/locales/ja'
import ko from '../shared/locales/ko'
import { registerUiCatalog } from '../shared/utils/i18n'

registerUiCatalog('en', en as LocaleNamespaces)
registerUiCatalog('ja', ja as LocaleNamespaces)
registerUiCatalog('ko', ko as LocaleNamespaces)
