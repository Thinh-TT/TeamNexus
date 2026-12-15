import React from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AiActionLogItem } from '../AiActionLogItem'
import { getUndoConfirmDescription } from '../../utils/aiActionHelpers'
import type { AiActionLog, AiActionLogDetail } from '../../types/aiAction.types'

const mockPendingLog: AiActionLog = {
  id: 'log-1',
  action: 'CreateSubtasks',
  entityType: 'Board',
  entityId: 'board-1',
  status: 'Pending',
  requestedByUserId: 'u-1',
  requestedByName: 'Thinh-TT',
  decidedByUserId: null,
  decidedByName: null,
  decidedAt: null,
  decisionNote: null,
  taskCount: 2,
  createdAt: '2026-09-10T08:00:00Z',
  updatedAt: '2026-09-10T08:00:00Z',
}

const mockApprovedLog: AiActionLog = {
  ...mockPendingLog,
  id: 'log-2',
  status: 'Approved',
  decidedByUserId: 'u-2',
  decidedByName: 'Manager-1',
  decidedAt: '2026-09-10T08:05:00Z',
}

const mockRejectedLog: AiActionLog = {
  ...mockPendingLog,
  id: 'log-3',
  status: 'Rejected',
  decidedByUserId: 'u-2',
  decidedByName: 'Manager-1',
  decidedAt: '2026-09-10T08:05:00Z',
  decisionNote: 'Không phù hợp với sprint này',
}

const mockUndoneLog: AiActionLog = {
  ...mockPendingLog,
  id: 'log-4',
  status: 'Undone',
  decidedByUserId: 'u-2',
  decidedByName: 'Manager-1',
  decidedAt: '2026-09-10T08:10:00Z',
}

describe('AiActionLogItem', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    cleanup()
  })

  it('renders Pending status tag and action buttons (Duyệt, Từ chối)', () => {
    const onApprove = vi.fn().mockResolvedValue({})
    const onReject = vi.fn().mockResolvedValue({})
    const onUndo = vi.fn().mockResolvedValue({})

    render(
      <AiActionLogItem
        log={mockPendingLog}
        onApprove={onApprove}
        onReject={onReject}
        onUndo={onUndo}
      />
    )

    expect(screen.getByText('Chờ duyệt')).toBeInTheDocument()
    expect(screen.getByText('Tạo sub-tasks đề xuất')).toBeInTheDocument()
    expect(screen.getByText('2 tasks')).toBeInTheDocument()
    expect(screen.getByText('Thinh-TT')).toBeInTheDocument()

    expect(screen.getByRole('button', { name: /Duyệt & áp dụng/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Từ chối/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Hoàn tác/i })).not.toBeInTheDocument()
  })

  it('renders Approved status and Hoàn tác button', () => {
    render(
      <AiActionLogItem
        log={mockApprovedLog}
        onApprove={vi.fn()}
        onReject={vi.fn()}
        onUndo={vi.fn()}
      />
    )

    expect(screen.getByText('Đã duyệt')).toBeInTheDocument()
    expect(screen.getByText('Manager-1')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Hoàn tác hành động/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Duyệt/i })).not.toBeInTheDocument()
  })

  it('renders Rejected status with decision note and no action buttons', () => {
    render(
      <AiActionLogItem
        log={mockRejectedLog}
        onApprove={vi.fn()}
        onReject={vi.fn()}
        onUndo={vi.fn()}
      />
    )

    expect(screen.getByText('Đã từ chối')).toBeInTheDocument()
    expect(screen.getByText('Không phù hợp với sprint này')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Duyệt/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Hoàn tác/i })).not.toBeInTheDocument()
  })

  it('renders Undone status and no action buttons', () => {
    render(
      <AiActionLogItem
        log={mockUndoneLog}
        onApprove={vi.fn()}
        onReject={vi.fn()}
        onUndo={vi.fn()}
      />
    )

    expect(screen.getByText('Đã hoàn tác')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Duyệt/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Hoàn tác/i })).not.toBeInTheDocument()
  })

  it('toggles detail collapse and fetches log detail', async () => {
    const mockDetail: AiActionLogDetail = {
      ...mockPendingLog,
      basis: { descriptionExcerpt: 'Mô tả tóm tắt 50 ký tự' },
      beforeSnapshot: null,
      afterSnapshot: {
        description: 'Mô tả',
        summary: null,
        columnId: null,
        tasks: [
          {
            title: 'Subtask 1: Backend API',
            description: 'Tạo REST API',
            priority: 'High',
            labels: [{ labelId: null, name: 'backend', exists: false }],
            assignee: null,
          },
        ],
      },
      appliedSnapshot: null,
      createdTaskIds: [],
    }

    const onFetchDetail = vi.fn().mockResolvedValue(mockDetail)

    render(
      <AiActionLogItem
        log={mockPendingLog}
        onApprove={vi.fn()}
        onReject={vi.fn()}
        onUndo={vi.fn()}
        onFetchDetail={onFetchDetail}
      />
    )

    const detailBtn = screen.getByRole('button', { name: /Chi tiết/i })
    fireEvent.click(detailBtn)

    await waitFor(() => {
      expect(onFetchDetail).toHaveBeenCalledWith('log-1')
      expect(screen.getByText('Mô tả tóm tắt 50 ký tự')).toBeInTheDocument()
      expect(screen.getByText('Subtask 1: Backend API')).toBeInTheDocument()
      expect(screen.getByText('Tạo REST API')).toBeInTheDocument()
    })
  })

  it('renders "Tạo board từ mẫu AI" label for action CreateBoardFromTemplate', () => {
    const templateLog: AiActionLog = {
      ...mockPendingLog,
      action: 'CreateBoardFromTemplate',
      entityType: 'Workspace',
    }

    render(
      <AiActionLogItem
        log={templateLog}
        onApprove={vi.fn()}
        onReject={vi.fn()}
        onUndo={vi.fn()}
      />
    )

    expect(screen.getByText('Tạo board từ mẫu AI')).toBeInTheDocument()
  })

  it('displays custom Popconfirm description for CreateBoardFromTemplate when Undo is clicked', async () => {
    const approvedTemplateLog: AiActionLog = {
      ...mockApprovedLog,
      action: 'CreateBoardFromTemplate',
      entityType: 'Workspace',
    }

    render(
      <AiActionLogItem
        log={approvedTemplateLog}
        onApprove={vi.fn()}
        onReject={vi.fn()}
        onUndo={vi.fn()}
      />
    )

    const undoBtn = screen.getByRole('button', { name: /Hoàn tác hành động/i })
    fireEvent.click(undoBtn)

    await waitFor(() => {
      expect(
        screen.getByText(/Board và mọi thẻ trong đó sẽ bị ẩn khỏi không gian làm việc/i)
      ).toBeInTheDocument()
    })
  })

  // Phase 14.5 §B: the two field-level actions the board chat can propose. Without their own labels they
  // would fall through to the raw action string ("UpdateTaskFields" / "MoveTaskToColumn").
  it('labels the UpdateTaskFields action the board chat proposes', () => {
    render(
      <AiActionLogItem
        log={{ ...mockPendingLog, action: 'UpdateTaskFields', entityType: 'Task', entityId: 'task-1' }}
        onApprove={vi.fn()}
        onReject={vi.fn()}
        onUndo={vi.fn()}
      />
    )

    expect(screen.getByText('Cập nhật thẻ (AI đề xuất)')).toBeInTheDocument()
  })

  it('labels the MoveTaskToColumn action the board chat proposes', () => {
    render(
      <AiActionLogItem
        log={{ ...mockPendingLog, action: 'MoveTaskToColumn', entityType: 'Task', entityId: 'task-1' }}
        onApprove={vi.fn()}
        onReject={vi.fn()}
        onUndo={vi.fn()}
      />
    )

    expect(screen.getByText('Di chuyển thẻ (AI đề xuất)')).toBeInTheDocument()
  })

  // Phase 15.3/15.4 review F9: system GitHub actions reach the same history drawer, so they need a
  // Vietnamese label, no misleading "0 tasks" tag, and a basis line that explains the GitHub event.
  it('labels the GitHubPrMoveTask action and hides the empty task-count tag', () => {
    render(
      <AiActionLogItem
        log={{ ...mockApprovedLog, action: 'GitHubPrMoveTask', taskCount: 0 }}
        onApprove={vi.fn()}
        onReject={vi.fn()}
        onUndo={vi.fn()}
      />
    )

    expect(screen.getByText('Tự động chuyển thẻ (GitHub PR)')).toBeInTheDocument()
    expect(screen.queryByText('0 tasks')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Hoàn tác hành động/i })).toBeInTheDocument()
  })

  it('labels the GitHubIssueCreateTask action and keeps its task count', () => {
    render(
      <AiActionLogItem
        log={{ ...mockApprovedLog, action: 'GitHubIssueCreateTask', taskCount: 1 }}
        onApprove={vi.fn()}
        onReject={vi.fn()}
        onUndo={vi.fn()}
      />
    )

    expect(screen.getByText('Tạo thẻ từ GitHub Issue')).toBeInTheDocument()
    expect(screen.getByText('1 tasks')).toBeInTheDocument()
  })

  it('describes the GitHub basis instead of rendering an empty description', async () => {
    const githubDetail: AiActionLogDetail = {
      ...mockApprovedLog,
      action: 'GitHubIssueCreateTask',
      taskCount: 0,
      basis: { repo: 'octocat/TeamNexus', issueNumber: 42, state: 'open' },
      beforeSnapshot: null,
      afterSnapshot: null,
      appliedSnapshot: null,
      createdTaskIds: [],
    }

    render(
      <AiActionLogItem
        log={{ ...mockApprovedLog, action: 'GitHubIssueCreateTask', taskCount: 0 }}
        onApprove={vi.fn()}
        onReject={vi.fn()}
        onUndo={vi.fn()}
        onFetchDetail={vi.fn().mockResolvedValue(githubDetail)}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: /Chi tiết/i }))

    await waitFor(() => {
      expect(
        screen.getByText('octocat/TeamNexus · Issue #42 · trạng thái open')
      ).toBeInTheDocument()
      expect(screen.queryByText(/Mô tả 0 ký tự/)).not.toBeInTheDocument()
    })
  })

  // Phase 16.4: MCP source badge, MCP basis formatting, 3 new action labels & snapshot previews.
  it('rendersTheMcpBadgeWithTokenTooltipWhenSourceIsMcp', async () => {
    render(
      <AiActionLogItem
        log={{
          ...mockPendingLog,
          source: 'mcp',
          sourceLabel: 'Cursor — Dev Backend',
        }}
        onApprove={vi.fn()}
        onReject={vi.fn()}
        onUndo={vi.fn()}
      />
    )

    const badge = screen.getByTestId('ai-action-source-mcp')
    expect(badge).toHaveTextContent('MCP')

    fireEvent.mouseOver(badge)
    expect(await screen.findByText('Nguồn: Cursor — Dev Backend')).toBeInTheDocument()
  })

  it('doesNotRenderTheMcpBadgeForInternalActions', () => {
    render(
      <AiActionLogItem
        log={mockPendingLog}
        onApprove={vi.fn()}
        onReject={vi.fn()}
        onUndo={vi.fn()}
      />
    )

    expect(screen.queryByTestId('ai-action-source-mcp')).not.toBeInTheDocument()
  })

  it('describesAnMcpBasisWithTokenToolAndRationale', async () => {
    const mcpDetail: AiActionLogDetail = {
      ...mockPendingLog,
      source: 'mcp',
      sourceLabel: 'Cursor — Dev Backend',
      basis: {
        source: 'mcp',
        tokenName: 'Cursor — Dev Backend',
        toolName: 'propose_create_subtasks',
        rationale: 'Phân rã mục tiêu MCP thành 2 thẻ con',
      },
      beforeSnapshot: null,
      afterSnapshot: null,
      appliedSnapshot: null,
      createdTaskIds: [],
    }

    render(
      <AiActionLogItem
        log={{ ...mockPendingLog, source: 'mcp', sourceLabel: 'Cursor — Dev Backend' }}
        onApprove={vi.fn()}
        onReject={vi.fn()}
        onUndo={vi.fn()}
        onFetchDetail={vi.fn().mockResolvedValue(mcpDetail)}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: /Chi tiết/i }))

    await waitFor(() => {
      expect(
        screen.getByText(
          'MCP (Cursor — Dev Backend) · propose_create_subtasks — Phân rã mục tiêu MCP thành 2 thẻ con'
        )
      ).toBeInTheDocument()
    })
  })

  it('labelsPostCommentPostAttachmentAndKnowledgeDocument', () => {
    const cases: Array<[string, string]> = [
      ['PostComment', 'Đăng bình luận (AI đề xuất)'],
      ['PostAttachment', 'Đính kèm tài liệu (AI đề xuất)'],
      ['CreateKnowledgeDocument', 'Cập nhật Kho tri thức (RAG)'],
    ]

    for (const [action, expectedLabel] of cases) {
      render(
        <AiActionLogItem
          log={{ ...mockPendingLog, id: `log-${action}`, action, taskCount: 0 }}
          onApprove={vi.fn()}
          onReject={vi.fn()}
          onUndo={vi.fn()}
        />
      )
      expect(screen.getByText(expectedLabel)).toBeInTheDocument()
      cleanup()
    }
  })

  it('rendersSnapshotPreviewAndAccurateUndoCopyForNonSubtaskActions', async () => {
    const commentDetail: AiActionLogDetail = {
      ...mockApprovedLog,
      action: 'PostComment',
      entityType: 'Task',
      taskCount: 0,
      source: 'mcp',
      sourceLabel: 'Antigravity',
      basis: {
        source: 'mcp',
        tokenName: 'Antigravity',
        toolName: 'propose_task_comment',
        rationale: 'Gửi kết quả điều tra kỹ thuật',
      },
      beforeSnapshot: null,
      afterSnapshot: {
        taskId: 'task-1',
        content: 'Nguyên nhân do cache cũ cần xóa.',
      },
      appliedSnapshot: null,
      createdTaskIds: [],
    }

    render(
      <AiActionLogItem
        log={{
          ...mockApprovedLog,
          action: 'PostComment',
          entityType: 'Task',
          taskCount: 0,
          source: 'mcp',
          sourceLabel: 'Antigravity',
        }}
        initialDetail={commentDetail}
        onApprove={vi.fn()}
        onReject={vi.fn()}
        onUndo={vi.fn()}
      />
    )

    expect(screen.getByTestId('ai-action-preview-comment')).toHaveTextContent(
      'Nguyên nhân do cache cũ cần xóa.'
    )

    fireEvent.click(screen.getByRole('button', { name: /Hoàn tác hành động/i }))
    expect(
      await screen.findByText(/Bình luận do hành động này đăng sẽ bị xóa mềm khỏi thẻ/i)
    ).toBeInTheDocument()
  })

  it('retries recovery plan details from the collapsed undo confirmation', async () => {
    const detail: AiActionLogDetail = {
      ...mockApprovedLog,
      action: 'RecoveryPlan',
      basis: {},
      beforeSnapshot: null,
      afterSnapshot: { kind: 'ReassignTask' } as AiActionLogDetail['afterSnapshot'],
      appliedSnapshot: null,
      createdTaskIds: [],
    }
    const onFetchDetail = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(detail)
    const onUndo = vi.fn().mockResolvedValue(undefined)
    render(
      <AiActionLogItem
        log={detail}
        onFetchDetail={onFetchDetail}
        onApprove={vi.fn()}
        onReject={vi.fn()}
        onUndo={onUndo}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: /Hoàn tác hành động/ }))
    expect(await screen.findByText('Không thể tải chi tiết kế hoạch phục hồi.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Hoàn tác' })).toBeDisabled()
    expect(onUndo).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }))
    expect(await screen.findByText(/Người phụ trách của thẻ sẽ được khôi phục/)).toBeInTheDocument()
    expect(onFetchDetail).toHaveBeenCalledTimes(2)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Hoàn tác' }))
    })
    expect(onUndo).toHaveBeenCalledWith(detail.id)
  })

  it('uses expanded legacy recovery plan details in the confirmation', async () => {
    const detail: AiActionLogDetail = {
      ...mockApprovedLog,
      action: 'RecoveryPlan',
      basis: {},
      beforeSnapshot: null,
      afterSnapshot: null,
      appliedSnapshot: null,
      createdTaskIds: [],
    }
    const onFetchDetail = vi.fn()
    render(
      <AiActionLogItem
        log={detail}
        initialDetail={detail}
        onFetchDetail={onFetchDetail}
        onApprove={vi.fn()}
        onReject={vi.fn()}
        onUndo={vi.fn()}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: /Hoàn tác hành động/ }))
    expect(await screen.findByText(/Các thay đổi do kế hoạch phục hồi áp dụng/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Hoàn tác' })).toBeEnabled()
    expect(onFetchDetail).not.toHaveBeenCalled()
  })

  it('shows action-specific Undo confirmation text for RecoveryPlan variants (UX-17-QA-03)', () => {
    expect(
      getUndoConfirmDescription('RecoveryPlan', {
        ...mockApprovedLog,
        basis: {},
        beforeSnapshot: null,
        afterSnapshot: { kind: 'ReassignTask' } as unknown as AiActionLogDetail['afterSnapshot'],
        appliedSnapshot: null,
        createdTaskIds: [],
      })
    ).toContain('Người phụ trách của thẻ sẽ được khôi phục')

    expect(
      getUndoConfirmDescription('RecoveryPlan', {
        ...mockApprovedLog,
        basis: {},
        beforeSnapshot: null,
        afterSnapshot: { kind: 'ExtendDeadline' } as unknown as AiActionLogDetail['afterSnapshot'],
        appliedSnapshot: null,
        createdTaskIds: [],
      })
    ).toContain('Hạn chót của thẻ sẽ được khôi phục')

    expect(
      getUndoConfirmDescription('RecoveryPlan', {
        ...mockApprovedLog,
        basis: {},
        beforeSnapshot: null,
        afterSnapshot: { kind: 'SplitSubtasks' } as unknown as AiActionLogDetail['afterSnapshot'],
        appliedSnapshot: null,
        createdTaskIds: [],
      })
    ).toContain('Các thẻ con được tách ra từ kế hoạch phục hồi sẽ bị xóa mềm')

    expect(
      getUndoConfirmDescription('RecoveryPlan', {
        ...mockApprovedLog,
        basis: {},
        beforeSnapshot: null,
        afterSnapshot: { kind: 'EscalateManager' } as unknown as AiActionLogDetail['afterSnapshot'],
        appliedSnapshot: null,
        createdTaskIds: [],
      })
    ).toContain('không thay đổi dữ liệu thẻ')

    expect(getUndoConfirmDescription('RecoveryPlan', null)).toContain(
      'Các thay đổi do kế hoạch phục hồi áp dụng'
    )
  })
})
