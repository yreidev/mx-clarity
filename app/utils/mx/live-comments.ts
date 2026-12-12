import type { LiveCommentMapper } from './live-core'
import { renderCommentBody } from './comment-body'
import { commentFromModel } from './comments'

export { commentMapOptionsOf } from './comment-options'

export const liveCommentMapper: LiveCommentMapper = {
	fromModel: commentFromModel as LiveCommentMapper['fromModel'],
	renderBody: renderCommentBody,
}
