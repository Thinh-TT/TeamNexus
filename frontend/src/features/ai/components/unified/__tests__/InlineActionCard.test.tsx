import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { AgentInlineActionCard } from '../../../types/unifiedAgentChat.types'
import { InlineActionCard } from '../InlineActionCard'

const baseCard: AgentInlineActionCard = {
  actionLogId: 'log-1',
  action: 'MoveTaskToColumn',
  status: 'Pending',
  entityType: 'Task',
  workspaceId: 'ws-1',
  taskKey: 'TN-42',
  boardName: 'Sprint 1',
  summary: 'Chuyển TN-42 sang cột Done',
  canApprove: true,
  decidedByName: null,
  decidedAt: null,
  preview: null,
}

describe('InlineActionCard', () => {
  it('shows Approve and Reject buttons for Manager+ on Pending card and triggers handlers', () => {
    const onApprove = vi.fn().mockResolvedValue(undefined)
    const onReject = vi.fn().mockResolvedValue(undefined)
    const onUndo = vi.fn().mockResolvedValue(undefined)

    render(
      <InlineActionCard
        card={baseCard}
        onApprove={onApprove}
        onReject={onReject}
        onUndo={onUndo}
      />
    )

    expect(screen.getByText('Chờ duyệt')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('inline-approve-btn-log-1'))
    expect(onApprove).toHaveBeenCalledWith('log-1')
  })

  it('hides approval buttons for Member and shows pending notice', () => {
    render(
      <InlineActionCard
        card={{ ...baseCard, canApprove: false }}
        onApprove={vi.fn()}
        onReject={vi.fn()}
        onUndo={vi.fn()}
      />
    )

    expect(screen.queryByTestId('inline-approve-btn-log-1')).not.toBeInTheDocument()
    expect(screen.getByText(/Đề xuất đang chờ Quản lý phê duyệt/)).toBeInTheDocument()
  })

  it('shows Undo button when Approved for Manager+', () => {
    const onUndo = vi.fn().mockResolvedValue(undefined)
    render(
      <InlineActionCard
        card={{ ...baseCard, status: 'Approved', decidedByName: 'Admin' }}
        onApprove={vi.fn()}
        onReject={vi.fn()}
        onUndo={onUndo}
      />
    )

    expect(screen.getByText('Đã áp dụng')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('inline-undo-btn-log-1'))
    expect(onUndo).toHaveBeenCalledWith('log-1')
  })
})
