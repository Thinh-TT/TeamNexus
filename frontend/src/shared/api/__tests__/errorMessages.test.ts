import { describe, expect, it } from 'vitest'
import {
  getApiErrorMessage,
  getApiErrorStatus,
  isTransientServerOrNetworkError,
} from '../errorMessages'

describe('errorMessages', () => {
  it('translates known English RBAC and column errors to Vietnamese', () => {
    expect(
      getApiErrorMessage(
        { response: { status: 403, data: { error: 'Requires Manager or Admin role in this workspace.' } } },
        'Fallback'
      )
    ).toContain('Quản lý (Manager) hoặc Quản trị viên (Admin)')

    expect(
      getApiErrorMessage(
        { response: { status: 404, data: { error: 'Workspace not found or you are not a member.' } } },
        'Fallback'
      )
    ).toBe('Không tìm thấy không gian làm việc hoặc bạn không có quyền truy cập.')

    expect(
      getApiErrorMessage(
        {
          response: {
            status: 409,
            data: { error: 'Column still has tasks (including deleted ones). Move or remove them first.' },
          },
        },
        'Fallback'
      )
    ).toContain('từng chứa thẻ đã xoá mềm')
  })

  it('handles network and 5xx errors gracefully', () => {
    expect(getApiErrorMessage({ message: 'Network Error' }, 'Fallback')).toContain(
      'Không thể kết nối tới máy chủ'
    )
    expect(getApiErrorMessage({ response: { status: 503, data: {} } }, 'Fallback')).toContain(
      'Máy chủ đang bận hoặc đang khởi động lại'
    )
    expect(isTransientServerOrNetworkError({ message: 'Network Error' })).toBe(true)
    expect(isTransientServerOrNetworkError({ response: { status: 502 } })).toBe(true)
    expect(isTransientServerOrNetworkError({ response: { status: 403 } })).toBe(false)
    expect(getApiErrorStatus({ response: { status: 404 } })).toBe(404)
    expect(getApiErrorStatus(new Error('offline'))).toBeNull()
  })
})
