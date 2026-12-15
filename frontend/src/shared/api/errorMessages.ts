interface ApiErrorShape {
  response?: {
    status?: number
    data?: {
      error?: string
      message?: string
      title?: string
    }
  }
  message?: string
}

const EXACT_TRANSLATIONS: Array<[string, string]> = [
  [
    'requires manager or admin role in this workspace.',
    'Bạn cần quyền Quản lý (Manager) hoặc Quản trị viên (Admin) trong không gian làm việc này để thực hiện thao tác.',
  ],
  [
    'workspace not found or you are not a member.',
    'Không tìm thấy không gian làm việc hoặc bạn không có quyền truy cập.',
  ],
  [
    'board not found.',
    'Không tìm thấy bảng công việc hoặc bạn không có quyền truy cập.',
  ],
  [
    'column not found.',
    'Không tìm thấy cột công việc.',
  ],
  [
    'task not found.',
    'Không tìm thấy thẻ công việc.',
  ],
  [
    'column still has tasks (including deleted ones). move or remove them first.',
    'Không thể xoá cột vì cột vẫn còn thẻ hoặc từng chứa thẻ đã xoá mềm. Hãy di chuyển các thẻ sang cột khác trước.',
  ],
  [
    "the 'awaiting clarification' column is managed by the ai agent and cannot be deleted.",
    "Cột 'Chờ làm rõ' do AI Agent quản lý nên không thể xoá.",
  ],
  [
    'a label with this name already exists in the workspace.',
    'Nhãn với tên này đã tồn tại trong không gian làm việc.',
  ],
  [
    'board name must be 1–120 characters.',
    'Tên bảng phải từ 1 đến 120 ký tự.',
  ],
  [
    'column name must be 1–120 characters.',
    'Tên cột phải từ 1 đến 120 ký tự.',
  ],
]

export function getApiErrorStatus(err: unknown): number | null {
  const status = (err as ApiErrorShape | undefined)?.response?.status
  return typeof status === 'number' ? status : null
}

export function isTransientServerOrNetworkError(err: unknown): boolean {
  const status = getApiErrorStatus(err)
  return status === null || status >= 500
}

/**
 * Chuẩn hoá lỗi từ Axios/API sang tiếng Việt tự nhiên cho giao diện người dùng (UX-17-QA-02).
 * Giữ nguyên thông báo chung cho lỗi 404 non-member để không rò rỉ sự tồn tại của workspace.
 */
export function getApiErrorMessage(err: unknown, fallback: string): string {
  const errObj = err as ApiErrorShape | undefined
  const status = getApiErrorStatus(err)
  const rawMessage =
    errObj?.response?.data?.error ||
    errObj?.response?.data?.message ||
    errObj?.response?.data?.title ||
    ''

  const normalized = rawMessage.trim().toLowerCase()
  if (normalized) {
    for (const [pattern, vi] of EXACT_TRANSLATIONS) {
      if (normalized === pattern || normalized.startsWith(pattern)) {
        return vi
      }
    }
  }

  if (status === null) {
    return 'Không thể kết nối tới máy chủ. Vui lòng kiểm tra kết nối mạng hoặc thử lại sau ít giây.'
  }

  if (status >= 500) {
    return rawMessage.trim() || 'Máy chủ đang bận hoặc đang khởi động lại. Vui lòng thử lại sau ít giây.'
  }

  if (rawMessage.trim()) {
    return rawMessage.trim()
  }

  switch (status) {
    case 401:
      return fallback || 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
    case 403:
      return fallback || 'Bạn không có quyền thực hiện thao tác này.'
    case 404:
      return fallback || 'Không tìm thấy dữ liệu yêu cầu hoặc bạn không có quyền truy cập.'
    case 409:
      return fallback || 'Dữ liệu đã thay đổi hoặc bị xung đột. Vui lòng tải lại.'
    default:
      return fallback
  }
}
