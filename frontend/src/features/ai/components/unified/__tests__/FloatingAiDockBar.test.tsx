import { DndContext } from '@dnd-kit/core'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { useAiAssistantStore } from '../../../store/useAiAssistantStore'
import { FloatingAiDockBar } from '../FloatingAiDockBar'

describe('FloatingAiDockBar', () => {
  beforeEach(() => {
    useAiAssistantStore.setState({
      isOpen: false,
      surfaceMode: 'side',
      panelMode: 'compact',
      customWidth: null,
      activeConversationByScope: {},
      attachmentsByBoard: {},
      pendingPrompt: null,
    })
  })

  it('renders scope-specific placeholders across Global, Workspace, and Board scopes', () => {
    const { rerender } = render(<FloatingAiDockBar scopeType="Global" />)
    expect(screen.getByTestId('ai-floating-dock-bar')).toHaveAttribute('data-scope', 'Global')
    expect(
      screen.getByPlaceholderText('Hỏi AI về toàn bộ workspace của bạn...')
    ).toBeInTheDocument()

    rerender(<FloatingAiDockBar scopeType="Workspace" workspaceId="ws-1" />)
    expect(screen.getByTestId('ai-floating-dock-bar')).toHaveAttribute('data-scope', 'Workspace')
    expect(screen.getByPlaceholderText('Hỏi AI về workspace này...')).toBeInTheDocument()

    rerender(<FloatingAiDockBar scopeType="Board" workspaceId="ws-1" boardId="board-1" />)
    expect(screen.getByTestId('ai-floating-dock-bar')).toHaveAttribute('data-scope', 'Board')
    expect(
      screen.getByPlaceholderText('Hỏi AI về bảng này hoặc kéo thẻ vào đây...')
    ).toBeInTheDocument()
  })

  it('auto-hides when AI assistant is already open', () => {
    useAiAssistantStore.setState({ isOpen: true })
    render(<FloatingAiDockBar scopeType="Global" />)
    expect(screen.queryByTestId('ai-floating-dock-bar')).not.toBeInTheDocument()
  })

  it('submits on Enter to open Popup mode with pendingPrompt and clears input', () => {
    render(<FloatingAiDockBar scopeType="Workspace" workspaceId="ws-1" />)

    const input = screen.getByTestId('ai-floating-dock-input') as HTMLInputElement
    fireEvent.change(input, { target: { value: 'Tóm tắt thẻ quá hạn trong sprint' } })
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: false })

    const state = useAiAssistantStore.getState()
    expect(state.isOpen).toBe(true)
    expect(state.surfaceMode).toBe('popup')
    expect(state.pendingPrompt?.text).toBe('Tóm tắt thẻ quá hạn trong sprint')
    expect(screen.queryByTestId('ai-floating-dock-bar')).not.toBeInTheDocument()

    act(() => {
      useAiAssistantStore.getState().close()
    })
    expect((screen.getByTestId('ai-floating-dock-input') as HTMLInputElement).value).toBe('')
  })

  it('opens Popup mode without typing when clicking expand button', () => {
    render(<FloatingAiDockBar scopeType="Global" />)

    fireEvent.click(screen.getByTestId('ai-floating-dock-expand-btn'))

    const state = useAiAssistantStore.getState()
    expect(state.isOpen).toBe(true)
    expect(state.surfaceMode).toBe('popup')
    expect(state.pendingPrompt).toBeNull()
  })

  it('displays board attachment chips, detaches on click, and shows drag-and-drop hint', () => {
    useAiAssistantStore.setState({
      attachmentsByBoard: {
        'board-1': [{ taskId: 'task-1', title: 'Sửa lỗi đăng nhập' }],
      },
    })

    render(
      <DndContext>
        <FloatingAiDockBar
          scopeType="Board"
          workspaceId="ws-1"
          boardId="board-1"
          enableDropzone
          isDraggingTask
        />
      </DndContext>
    )

    expect(screen.getByTestId('ai-dock-drop-hint')).toBeInTheDocument()
    expect(screen.getByTestId('ai-dock-attachment-task-1')).toBeInTheDocument()
    expect(screen.getByText('1/8')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Gỡ Sửa lỗi đăng nhập' }))

    expect(useAiAssistantStore.getState().attachmentsByBoard['board-1']).toEqual([])
  })
})
