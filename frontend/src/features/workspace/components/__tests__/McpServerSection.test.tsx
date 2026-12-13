import React from 'react'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { aiActionApi } from '../../../ai/services/aiActionApi'
import type { AiActionLogDetail } from '../../../ai/types/aiAction.types'
import { WorkspaceSettingsPage } from '../../pages/WorkspaceSettingsPage'
import { mcpApi } from '../../services/mcpApi'
import type {
  CreateMcpTokenResponse,
  McpAuditLogResponse,
  McpAuditPageResponse,
  McpTokenListResponse,
  McpTokenResponse,
} from '../../types/mcp.types'

vi.mock('../../../../shared/components/AppHeader', () => ({
  AppHeader: () => <div data-testid="app-header-mock" />,
}))

vi.mock('../../../../shared/hooks/useWorkspaceRole', () => ({
  useWorkspaceRole: () => ({
    isManagerOrAdmin: true,
    isAdmin: true,
    isOwner: true,
    loading: false,
  }),
}))

vi.mock('../../hooks/useWorkspaceDetail', () => ({
  useWorkspaceDetail: () => ({
    detail: {
      id: 'ws-1',
      name: 'Không Gian MCP',
      description: 'Workspace phục vụ kiểm thử MCP',
      createdAt: '2026-09-01T00:00:00Z',
      updatedAt: '2026-09-10T00:00:00Z',
      ownerId: 'u-1',
      ownerDisplayName: 'Trần Trường Thịnh',
      memberCount: 5,
      boardCount: 2,
      currentUserRole: 'Admin',
    },
    loading: false,
    save: vi.fn().mockResolvedValue(true),
    transfer: vi.fn().mockResolvedValue(true),
    remove: vi.fn().mockResolvedValue(true),
  }),
}))

vi.mock('../../../board/hooks/useWorkspaceMembers', () => ({
  useWorkspaceMembers: () => ({
    members: [],
    loading: false,
  }),
}))

vi.mock('../../../board/services/boardApi', () => ({
  boardApi: {
    getBoards: vi.fn().mockResolvedValue([]),
  },
}))

vi.mock('../../services/integrationApi', () => ({
  integrationApi: {
    listWebhooks: vi.fn(),
    getGitHubIntegration: vi.fn(),
    getGitHubDeliveries: vi.fn(),
  },
}))

vi.mock('../../services/mcpApi', () => ({
  mcpApi: {
    listTokens: vi.fn(),
    createToken: vi.fn(),
    revokeToken: vi.fn(),
    deleteToken: vi.fn(),
    listAuditLogs: vi.fn(),
  },
}))

vi.mock('../../../ai/services/aiActionApi', () => ({
  aiActionApi: {
    getAiAction: vi.fn(),
    approveAiAction: vi.fn(),
    rejectAiAction: vi.fn(),
    undoAiAction: vi.fn(),
  },
}))

describe('McpServerSection via WorkspaceSettingsPage Tab 3', () => {
  const activeToken: McpTokenResponse = {
    id: 'tok-active',
    name: 'Cursor — Dev Backend',
    tokenPrefix: 'tnx_mcp_7f3a9c12',
    allowedScopes: ['read', 'propose'],
    createdByUserId: 'u-1',
    createdByName: 'Trần Trường Thịnh',
    expiresAt: '2027-01-12T00:00:00+00:00',
    lastUsedAt: '2026-12-13T07:05:00+00:00',
    revokedAt: null,
    status: 'Active',
    createdAt: '2026-12-13T07:00:00+00:00',
  }

  const revokedToken: McpTokenResponse = {
    id: 'tok-revoked',
    name: 'Old Inspector Token',
    tokenPrefix: 'tnx_mcp_11223344',
    allowedScopes: ['read'],
    createdByUserId: 'u-1',
    createdByName: 'Trần Trường Thịnh',
    expiresAt: null,
    lastUsedAt: null,
    revokedAt: '2026-12-12T10:00:00+00:00',
    status: 'Revoked',
    createdAt: '2026-12-10T07:00:00+00:00',
  }

  const auditItem1: McpAuditLogResponse = {
    id: 'aud-1',
    createdAt: '2026-12-13T07:05:00+00:00',
    tokenId: 'tok-active',
    tokenName: 'Cursor — Dev Backend',
    actorUserId: 'u-1',
    actorDisplayName: 'Trần Trường Thịnh',
    rpcMethod: 'tools/call',
    targetName: 'propose_create_subtasks',
    clientName: 'Cursor/1.0',
    status: 'Succeeded',
    errorCode: null,
    latencyMs: 42,
    aiActionLogId: 'act-1',
    aiActionStatus: 'Pending',
  }

  const auditItem2: McpAuditLogResponse = {
    id: 'aud-2',
    createdAt: '2026-12-13T07:04:00+00:00',
    tokenId: 'tok-active',
    tokenName: 'Cursor — Dev Backend',
    actorUserId: 'u-1',
    actorDisplayName: 'Trần Trường Thịnh',
    rpcMethod: 'tools/call',
    targetName: 'get_task_detail',
    clientName: 'Cursor/1.0',
    status: 'InvalidRequest',
    errorCode: 'NotFound',
    latencyMs: 11,
    aiActionLogId: null,
    aiActionStatus: null,
  }

  const defaultTokensResponse: McpTokenListResponse = {
    endpointUrl: 'https://api.teamnexus.cloud/mcp',
    enabled: true,
    tokens: [activeToken, revokedToken],
  }

  const defaultAuditPage: McpAuditPageResponse = {
    items: [auditItem1],
    nextCursor: '2026-12-13T07:05:00.0000000+00:00|aud-1',
    hasMore: true,
  }

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(mcpApi.listTokens).mockResolvedValue(defaultTokensResponse)
    vi.mocked(mcpApi.listAuditLogs).mockResolvedValue(defaultAuditPage)
  })

  afterEach(() => {
    cleanup()
  })

  const renderSettingsPage = () =>
    render(
      <MemoryRouter initialEntries={['/workspaces/ws-1/settings']}>
        <Routes>
          <Route path="/workspaces/:workspaceId/settings" element={<WorkspaceSettingsPage />} />
        </Routes>
      </MemoryRouter>
    )

  const openMcpTab = async () => {
    const tab = await screen.findByTestId('workspace-mcp-tab')
    fireEvent.click(tab)
    await screen.findByTestId('mcp-server-section')
  }

  it('rendersEndpointTokensAndAuditTables', async () => {
    renderSettingsPage()

    // Lazy-load invariant: MCP API must not fire on the default "general" tab.
    expect(mcpApi.listTokens).not.toHaveBeenCalled()
    expect(mcpApi.listAuditLogs).not.toHaveBeenCalled()

    await openMcpTab()

    await waitFor(() => {
      expect(screen.getByTestId('mcp-endpoint-url')).toHaveTextContent(
        'https://api.teamnexus.cloud/mcp'
      )
      expect(screen.getByText('tnx_mcp_7f3a9c12••••')).toBeInTheDocument()
      expect(screen.getByText('Old Inspector Token')).toBeInTheDocument()
      expect(screen.getByText('propose_create_subtasks')).toBeInTheDocument()
      expect(screen.getByText('42 ms')).toBeInTheDocument()
    })
  })

  it('showsDisabledWarningWhenMcpIsOff', async () => {
    vi.mocked(mcpApi.listTokens).mockResolvedValueOnce({
      endpointUrl: 'https://api.teamnexus.cloud/mcp',
      enabled: false,
      tokens: [],
    })
    vi.mocked(mcpApi.listAuditLogs).mockResolvedValueOnce({
      items: [],
      nextCursor: null,
      hasMore: false,
    })

    renderSettingsPage()
    await openMcpTab()

    expect(await screen.findByTestId('mcp-disabled-alert')).toBeInTheDocument()
    expect(screen.getByTestId('create-mcp-token-btn')).toBeDisabled()
  })

  it('opensCreateModalAndWarnsAboutExecuteAgentScope', async () => {
    renderSettingsPage()
    await openMcpTab()

    fireEvent.click(await screen.findByTestId('create-mcp-token-btn'))
    const modal = await screen.findByRole('dialog')

    expect(within(modal).queryByTestId('mcp-execute-agent-warning')).not.toBeInTheDocument()

    const executeAgentCheckbox = within(modal).getByTestId('mcp-scope-execute_agent')
    fireEvent.click(executeAgentCheckbox)

    expect(await within(modal).findByTestId('mcp-execute-agent-warning')).toBeInTheDocument()
  })

  it('creatingATokenShowsThePlainTokenOnce', async () => {
    const created: CreateMcpTokenResponse = {
      token: {
        ...activeToken,
        id: 'tok-new',
        name: 'Antigravity Dev',
        tokenPrefix: 'tnx_mcp_deadbeef',
      },
      plainToken: 'tnx_mcp_deadbeef_1234567890123456789012345678901234567890123',
      endpointUrl: 'https://api.teamnexus.cloud/mcp',
    }
    vi.mocked(mcpApi.createToken).mockResolvedValueOnce(created)

    renderSettingsPage()
    await openMcpTab()

    fireEvent.click(await screen.findByTestId('create-mcp-token-btn'))
    const modal = await screen.findByRole('dialog')

    fireEvent.change(within(modal).getByTestId('mcp-token-name-input'), {
      target: { value: 'Antigravity Dev' },
    })
    fireEvent.click(within(modal).getByTestId('mcp-scope-propose'))
    fireEvent.click(within(modal).getByTestId('mcp-token-submit'))

    await waitFor(() => {
      expect(mcpApi.createToken).toHaveBeenCalledWith('ws-1', {
        name: 'Antigravity Dev',
        allowedScopes: ['read', 'propose'],
        expiresInDays: 30,
      })
    })

    expect(await within(modal).findByTestId('mcp-plain-token')).toHaveTextContent(
      created.plainToken
    )
    expect(within(modal).getByTestId('mcp-config-snippet').textContent).toContain(
      created.plainToken
    )
  })

  it('switchingBetweenTheFourConfigTabsKeepsEachSnippet', async () => {
    const created: CreateMcpTokenResponse = {
      token: { ...activeToken, id: 'tok-tabs', name: 'Multi-IDE' },
      plainToken: 'tnx_mcp_abcdef01_1234567890123456789012345678901234567890123',
      endpointUrl: 'https://api.teamnexus.cloud/mcp',
    }
    vi.mocked(mcpApi.createToken).mockResolvedValueOnce(created)

    renderSettingsPage()
    await openMcpTab()

    fireEvent.click(await screen.findByTestId('create-mcp-token-btn'))
    const modal = await screen.findByRole('dialog')
    fireEvent.change(within(modal).getByTestId('mcp-token-name-input'), {
      target: { value: 'Multi-IDE' },
    })
    fireEvent.click(within(modal).getByTestId('mcp-token-submit'))

    await within(modal).findByTestId('mcp-plain-token')

    // Default tab: Cursor
    expect(within(modal).getByTestId('mcp-config-snippet').textContent).toContain('"Cursor"')

    // Switch to Claude Desktop
    fireEvent.click(within(modal).getByRole('tab', { name: 'Claude Desktop' }))
    expect(within(modal).getByTestId('mcp-config-snippet').textContent).toContain('mcp-remote')

    // Switch to VS Code Copilot
    fireEvent.click(within(modal).getByRole('tab', { name: 'VS Code Copilot' }))
    expect(within(modal).getByTestId('mcp-config-snippet').textContent).toContain('"type": "http"')

    // Switch to Antigravity
    fireEvent.click(within(modal).getByRole('tab', { name: 'Antigravity' }))
    expect(within(modal).getByTestId('mcp-config-snippet').textContent).toContain('"Antigravity"')
  })

  it('closingTheModalDismissesTheOneTimeToken', async () => {
    const created: CreateMcpTokenResponse = {
      token: { ...activeToken, id: 'tok-once', name: 'One Time' },
      plainToken: 'tnx_mcp_12345678_secret_value_should_vanish_after_close_0000',
      endpointUrl: 'https://api.teamnexus.cloud/mcp',
    }
    vi.mocked(mcpApi.createToken).mockResolvedValueOnce(created)

    renderSettingsPage()
    await openMcpTab()

    fireEvent.click(await screen.findByTestId('create-mcp-token-btn'))
    const modal = await screen.findByRole('dialog')
    fireEvent.change(within(modal).getByTestId('mcp-token-name-input'), {
      target: { value: 'One Time' },
    })
    fireEvent.click(within(modal).getByTestId('mcp-token-submit'))

    await within(modal).findByTestId('mcp-plain-token')

    fireEvent.click(within(modal).getByTestId('close-mcp-token-modal-btn'))

    // Reopen modal — must be back on Step 1 without plaintext token.
    fireEvent.click(screen.getByTestId('create-mcp-token-btn'))
    const reopened = await screen.findByRole('dialog')
    expect(within(reopened).queryByTestId('mcp-plain-token')).not.toBeInTheDocument()
    expect(within(reopened).getByTestId('mcp-token-name-input')).toBeInTheDocument()
  })

  it('revokeCallsTheApiForAnActiveToken', async () => {
    vi.mocked(mcpApi.revokeToken).mockResolvedValueOnce({
      ...activeToken,
      status: 'Revoked',
      revokedAt: '2026-12-13T08:00:00Z',
    })

    renderSettingsPage()
    await openMcpTab()

    const revokeBtn = await screen.findByTestId('revoke-mcp-token-tok-active')
    fireEvent.click(revokeBtn)

    const confirmBtn = await screen.findByRole('button', { name: 'Thu hồi' })
    fireEvent.click(confirmBtn)

    await waitFor(() => {
      expect(mcpApi.revokeToken).toHaveBeenCalledWith('ws-1', 'tok-active')
    })
  })

  it('deleteIsDisabledForAnActiveTokenAndEnabledForARevokedOne', async () => {
    vi.mocked(mcpApi.deleteToken).mockResolvedValueOnce(undefined)

    renderSettingsPage()
    await openMcpTab()

    const activeDeleteBtn = await screen.findByTestId('delete-mcp-token-tok-active')
    const revokedDeleteBtn = screen.getByTestId('delete-mcp-token-tok-revoked')

    expect(activeDeleteBtn).toBeDisabled()
    expect(revokedDeleteBtn).not.toBeDisabled()

    fireEvent.click(revokedDeleteBtn)
    const confirmBtn = await screen.findByRole('button', { name: 'Xoá' })
    fireEvent.click(confirmBtn)

    await waitFor(() => {
      expect(mcpApi.deleteToken).toHaveBeenCalledWith('ws-1', 'tok-revoked')
    })
  })

  it('filtersAuditLogsByStatusAndShowsInvalidRequestOption', async () => {
    vi.mocked(mcpApi.listAuditLogs)
      .mockResolvedValueOnce(defaultAuditPage)
      .mockResolvedValueOnce({
        items: [auditItem2],
        nextCursor: null,
        hasMore: false,
      })

    renderSettingsPage()
    await openMcpTab()

    const select = await screen.findByTestId('mcp-audit-filter')
    fireEvent.mouseDown(select.querySelector('.ant-select-selector') ?? select)

    const invalidReqOption = await screen.findByTitle('Yêu cầu không hợp lệ')
    fireEvent.click(invalidReqOption)

    await waitFor(() => {
      expect(mcpApi.listAuditLogs).toHaveBeenLastCalledWith('ws-1', {
        take: 30,
        status: 'InvalidRequest',
      })
      expect(screen.getByText('get_task_detail')).toBeInTheDocument()
      expect(screen.getByText('NotFound')).toBeInTheDocument()
    })
  })

  it('loadMoreAppendsTheNextAuditPage', async () => {
    vi.mocked(mcpApi.listAuditLogs)
      .mockResolvedValueOnce(defaultAuditPage)
      .mockResolvedValueOnce({
        items: [auditItem2],
        nextCursor: null,
        hasMore: false,
      })

    renderSettingsPage()
    await openMcpTab()

    const loadMoreBtn = await screen.findByTestId('mcp-audit-load-more')
    fireEvent.click(loadMoreBtn)

    await waitFor(() => {
      expect(mcpApi.listAuditLogs).toHaveBeenLastCalledWith('ws-1', {
        take: 30,
        cursor: defaultAuditPage.nextCursor,
        status: null,
      })
      expect(screen.getByText('propose_create_subtasks')).toBeInTheDocument()
      expect(screen.getByText('get_task_detail')).toBeInTheDocument()
      expect(screen.queryByTestId('mcp-audit-load-more')).not.toBeInTheDocument()
    })
  })

  it('viewActionOpensTheProposalModal', async () => {
    const detail: AiActionLogDetail = {
      id: 'act-1',
      action: 'CreateSubtasks',
      entityType: 'Board',
      entityId: 'b-1',
      status: 'Pending',
      requestedByUserId: 'u-1',
      requestedByName: 'Trần Trường Thịnh',
      decidedByUserId: null,
      decidedByName: null,
      decidedAt: null,
      decisionNote: null,
      taskCount: 1,
      createdAt: '2026-12-13T07:05:00Z',
      updatedAt: '2026-12-13T07:05:00Z',
      source: 'mcp',
      sourceLabel: 'Cursor — Dev Backend',
      basis: {
        source: 'mcp',
        tokenName: 'Cursor — Dev Backend',
        toolName: 'propose_create_subtasks',
        rationale: 'Phân rã mục tiêu MCP',
      },
      beforeSnapshot: null,
      afterSnapshot: {
        description: 'Phân rã mục tiêu MCP',
        summary: null,
        columnId: null,
        tasks: [
          {
            title: 'Subtask từ MCP',
            description: 'Mô tả chi tiết',
            priority: 'High',
            labels: [],
            assignee: null,
          },
        ],
      },
      appliedSnapshot: null,
      createdTaskIds: [],
    }
    vi.mocked(aiActionApi.getAiAction).mockResolvedValueOnce(detail)

    renderSettingsPage()
    await openMcpTab()

    fireEvent.click(await screen.findByTestId('view-mcp-ai-action-aud-1'))

    const modal = await screen.findByRole('dialog')
    await waitFor(() => {
      expect(aiActionApi.getAiAction).toHaveBeenCalledWith('act-1')
      expect(within(modal).getByTestId('ai-action-source-mcp')).toHaveTextContent('MCP')
      expect(
        within(modal).getByText(
          'MCP (Cursor — Dev Backend) · propose_create_subtasks — Phân rã mục tiêu MCP'
        )
      ).toBeInTheDocument()
      expect(within(modal).getByText('Subtask từ MCP')).toBeInTheDocument()
    })
  })

  it('reportsErrorWhenClipboardApiIsUnavailable', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })

    renderSettingsPage()
    await openMcpTab()

    fireEvent.click(await screen.findByTestId('copy-mcp-endpoint-btn'))

    expect(
      await screen.findByText(
        'Trình duyệt không cho phép sao chép — hãy bôi đen và sao chép thủ công.'
      )
    ).toBeInTheDocument()
  })
})
