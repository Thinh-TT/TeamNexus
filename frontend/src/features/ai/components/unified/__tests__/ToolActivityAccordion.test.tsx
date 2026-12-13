import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ToolActivityAccordion } from '../ToolActivityAccordion'

describe('ToolActivityAccordion', () => {
  it('renders live running state and decisionSource badges when expanded', () => {
    render(
      <ToolActivityAccordion
        isLive
        steps={[
          {
            callId: 'c1',
            name: 'triage_task_draft',
            label: 'Phân loại Hybrid AI (System-1)',
            status: 'completed',
            summary: 'DirectAssign (92%)',
            durationMs: 48,
            decisionSource: 'cascade-local',
            isError: false,
          },
          {
            callId: 'c2',
            name: 'search_workspace_knowledge',
            label: 'Tra cứu Kho tri thức (pgvector RAG)',
            status: 'running',
            summary: null,
            durationMs: 0,
            decisionSource: null,
            isError: false,
          },
        ]}
      />
    )

    expect(screen.getByText(/Đang thực thi: Tra cứu Kho tri thức/)).toBeInTheDocument()
    expect(screen.getByText('Local ONNX · $0')).toBeInTheDocument()
    expect(screen.getByText('48ms')).toBeInTheDocument()
  })

  it('collapses completed steps into summary bar and toggles open on click', () => {
    render(
      <ToolActivityAccordion
        isLive={false}
        steps={[
          {
            callId: 'c1',
            name: 'list_my_workspaces',
            label: 'Tổng hợp danh sách Workspace',
            status: 'completed',
            summary: 'Tìm thấy 2 không gian làm việc',
            durationMs: 120,
            decisionSource: null,
            isError: false,
          },
        ]}
      />
    )

    expect(screen.getByText('Đã sử dụng 1 công cụ (120ms)')).toBeInTheDocument()
    expect(screen.queryByTestId('tool-step-list_my_workspaces')).not.toBeInTheDocument()

    fireEvent.click(screen.getByTestId('tool-activity-toggle'))
    expect(screen.getByTestId('tool-step-list_my_workspaces')).toBeInTheDocument()
  })
})
