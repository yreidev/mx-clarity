/**
 * 实时活动的协议处理（完整版，预置评论解析器）：
 * 核心协议见 `./live-core`，浏览器端 `live-runtime.ts` 在无评论页面只引 `./live-core`，进入内容房间后再按需加载 `./live-comments`。
 *
 * 注意：core 15.2+（#2858）对匿名访客裁剪了 `comment.create` 里的明文邮箱、IP 与 UA；更早期版本以及各读者阅读位置的会话 id 仍会随 `/ws/web` 广播给在线访客。
 */
import type { LiveServerMessage } from '../../types/live'
import type { RelayState } from './live-core'
import { liveCommentMapper } from './live-comments'
import { relayCoreFrame as relayCoreFrameBase } from './live-core'

export {
	CORE_FRAME_MAX,
	coreAckOf,
	coreEventOf,
	coreWsUrlOf,
	createTtlSet,
	isCommentFrameEvent,
	presenceItemOf,
	presenceListOf,
	presenceNameOf,
	presenceReportOf,
	roomFrame,
} from './live-core'
export type { LiveCommentMapper, RelayState } from './live-core'

export function relayCoreFrame(raw: string, state: RelayState = {}): LiveServerMessage | undefined {
	return relayCoreFrameBase(raw, state, liveCommentMapper)
}
