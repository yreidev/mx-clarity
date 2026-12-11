import apiClientPackage from '@mx-space/api-client/package.json'

/** 装的 api-client 版本（启动日志与侧栏技术信息用；独立于 client.ts 避免把整包拉进首屏） */
export const API_CLIENT_VERSION: string = apiClientPackage.version
