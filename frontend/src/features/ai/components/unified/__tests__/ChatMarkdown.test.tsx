import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ChatMarkdown } from '../ChatMarkdown'

describe('ChatMarkdown', () => {
  it('renders headings, lists, code blocks, and clickable TN-123 task chips without raw HTML', () => {
    const onTaskKeyClick = vi.fn()
    const md = [
      '### Tóm tắt tiến độ',
      '',
      '- Kiểm tra thẻ TN-42 và `TN-7` ngay.',
      '- Tham khảo [tài liệu](https://teamnexus.cloud/docs).',
      '',
      '```ts',
      'const x = 1',
      '```',
    ].join('\n')

    render(<ChatMarkdown content={md} onTaskKeyClick={onTaskKeyClick} />)

    expect(screen.getByText('Tóm tắt tiến độ')).toBeInTheDocument()
    expect(screen.getByText('const x = 1')).toBeInTheDocument()

    const chip42 = screen.getByTestId('chat-task-chip-TN-42')
    fireEvent.click(chip42)
    expect(onTaskKeyClick).toHaveBeenCalledWith('TN-42')

    const chip7 = screen.getByTestId('chat-task-chip-TN-7')
    fireEvent.click(chip7)
    expect(onTaskKeyClick).toHaveBeenCalledWith('TN-7')
  })

  it('blocks unsafe javascript: links and keeps plain text', () => {
    const { container } = render(
      <ChatMarkdown content="Nhấn [bẫy](javascript:alert(1)) ở đây" />
    )
    expect(container.querySelector('a')).toBeNull()
    expect(screen.getByText(/javascript:alert\(1\)/)).toBeInTheDocument()
  })
})
