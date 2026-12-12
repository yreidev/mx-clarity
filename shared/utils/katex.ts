import { version } from 'katex/package.json'

// 服务端、浏览器和静态目录使用同一个版本，升级后自动切换缓存键。
export const katexBase = `/_nuxt/katex-${version}`
