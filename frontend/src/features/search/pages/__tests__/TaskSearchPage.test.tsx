import React from 'react'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { TaskSearchPage } from '../TaskSearchPage'
import { searchApi } from '../../services/searchApi'

vi.mock('../../services/searchApi', () => ({
  searchApi: {
    searchTasks: vi.fn(),
  },
}))

vi.mock('../../../board/services/boardApi', () => ({
  boardApi: {
    getBoards: vi.fn().mockResolvedValue([]),
    getLabels: vi.fn().mockResolvedValue([]),
  },
}))

vi.mock('../../../board/hooks/useWorkspaceMembers', () => ({
  useWorkspaceMembers: vi.fn().mockReturnValue({
    members: [],
    loading: false,
    error: null,
    refetch: vi.fn(),
  }),
}))

vi.mock('../../../../shared/components/AppHeader', () => ({
  AppHeader: ({ children }: { children?: React.ReactNode }) => <header data-testid="app-header">{children}</header>,
}))

describe('TaskSearchPage', () => {
  const wsId = '11111111-1111-1111-1111-111111111111'

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(searchApi.searchTasks).mockResolvedValue({
      items: [],
      nextCursor: null,
      hasMore: false,
      hasQuery: false,
    })
  })

  it('renders search page and mounts with query from URL', async () => {
    render(
      <MemoryRouter initialEntries={[`/workspaces/${wsId}/search?q=testing`]}>
        <Routes>
          <Route path="/workspaces/:workspaceId/search" element={<TaskSearchPage />} />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByText('Tìm Kiếm & Lọc Thẻ')).toBeInTheDocument()
    const input = screen.getByTestId('search-input') as HTMLInputElement
    expect(input.value).toBe('testing')
  })

  it('shows no-results message instead of initial prompt when due date filters are active from Calendar (BUG-17-QA-02)', async () => {
    render(
      <MemoryRouter initialEntries={[`/workspaces/${wsId}/search?boardId=b-1&dueFrom=2026-12-17&dueTo=2026-12-17`]}>
        <Routes>
          <Route path="/workspaces/:workspaceId/search" element={<TaskSearchPage />} />
        </Routes>
      </MemoryRouter>
    )

    expect(
      await screen.findByText('Không tìm thấy thẻ nào phù hợp với điều kiện tìm kiếm')
    ).toBeInTheDocument()
  })
})
