import type { AiActionLogDetail } from '../types/aiAction.types'

export const formatDateTime = (isoString?: string | null): string => {
  if (!isoString) return ''
  try {
    const d = new Date(isoString)
    return d.toLocaleString('vi-VN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return isoString
  }
}

export const getUndoConfirmDescription = (
  action: string,
  detail?: AiActionLogDetail | null
): string => {
  switch (action) {
    case 'CreateBoardFromTemplate':
      return 'Board và mọi thẻ trong đó sẽ bị ẩn khỏi không gian làm việc. Bạn có chắc chắn muốn hoàn tác?'
    case 'UpdateTaskFields':
      return 'Các trường của thẻ sẽ được khôi phục về giá trị trước khi áp dụng. Bạn có chắc chắn muốn hoàn tác?'
    case 'MoveTaskToColumn':
    case 'GitHubPrMoveTask':
      return 'Thẻ công việc sẽ được chuyển trở lại cột trước đó. Bạn có chắc chắn muốn hoàn tác?'
    case 'PostComment':
      return 'Bình luận do hành động này đăng sẽ bị xóa mềm khỏi thẻ. Bạn có chắc chắn muốn hoàn tác?'
    case 'PostAttachment':
      return 'Tệp đính kèm do hành động này tạo sẽ bị xóa khỏi thẻ. Bạn có chắc chắn muốn hoàn tác?'
    case 'CreateKnowledgeDocument':
      return 'Hành động sẽ được đánh dấu Đã hoàn tác (tài liệu tri thức đang chờ xử lý sẽ không bị xóa tự động). Bạn có chắc chắn muốn hoàn tác?'
    case 'RecoveryPlan': {
      const snap = detail?.afterSnapshot as Record<string, unknown> | undefined
      const kind = typeof snap?.kind === 'string' ? snap.kind : undefined
      switch (kind) {
        case 'ReassignTask':
          return 'Người phụ trách của thẻ sẽ được khôi phục về người được gán trước khi áp dụng. Thẻ công việc vẫn được giữ nguyên. Bạn có chắc chắn muốn hoàn tác?'
        case 'ExtendDeadline':
          return 'Hạn chót của thẻ sẽ được khôi phục về mốc thời gian trước khi gia hạn. Bạn có chắc chắn muốn hoàn tác?'
        case 'SplitSubtasks':
          return 'Các thẻ con được tách ra từ kế hoạch phục hồi sẽ bị xóa mềm khỏi bảng. Thẻ gốc vẫn được giữ nguyên. Bạn có chắc chắn muốn hoàn tác?'
        case 'EscalateManager':
          return 'Hành động báo cáo khẩn cấp sẽ được đánh dấu Đã hoàn tác (không thay đổi dữ liệu thẻ). Bạn có chắc chắn muốn hoàn tác?'
        default:
          return 'Các thay đổi do kế hoạch phục hồi áp dụng (người phụ trách, hạn chót hoặc thẻ con tạo thêm) sẽ được khôi phục về trạng thái trước đó. Bạn có chắc chắn muốn hoàn tác?'
      }
    }
    case 'CreateSubtasks':
    case 'GitHubIssueCreateTask':
      return 'Các thẻ công việc do hành động này tạo sẽ bị xóa mềm khỏi bảng. Bạn có chắc chắn muốn hoàn tác?'
    default:
      return 'Các thay đổi do hành động AI này áp dụng sẽ được khôi phục về trạng thái trước đó. Bạn có chắc chắn muốn hoàn tác?'
  }
}
