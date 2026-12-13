import { useCallback, useEffect, useRef, useState } from 'react'
import { useAntdMessage } from '../../../shared/hooks/useAntdMessage'
import { mcpApi } from '../services/mcpApi'
import type {
  CreateMcpTokenRequest,
  CreateMcpTokenResponse,
  McpAuditLogResponse,
  McpAuditStatus,
  McpTokenResponse,
} from '../types/mcp.types'

function extractApiError(err: unknown, fallback: string): string {
  const resData = (err as { response?: { data?: { error?: string; message?: string } } })
    ?.response?.data
  return resData?.error || resData?.message || fallback
}

export interface UseWorkspaceMcpResult {
  tokens: McpTokenResponse[]
  endpointUrl: string | null
  mcpEnabled: boolean
  auditLogs: McpAuditLogResponse[]
  auditHasMore: boolean
  loading: boolean
  auditLoading: boolean
  error: string | null
  oneTimeCreatedToken: CreateMcpTokenResponse | null
  auditStatusFilter: McpAuditStatus | null
  createToken: (req: CreateMcpTokenRequest) => Promise<CreateMcpTokenResponse | null>
  revokeToken: (tokenId: string) => Promise<boolean>
  deleteToken: (tokenId: string) => Promise<boolean>
  loadMoreAuditLogs: () => Promise<void>
  refreshAuditLogs: (status?: McpAuditStatus | null) => Promise<void>
  reload: () => Promise<void>
  dismissOneTimeToken: () => void
}

export function useWorkspaceMcp(workspaceId?: string, enabled = true): UseWorkspaceMcpResult {
  const msg = useAntdMessage()
  const [tokens, setTokens] = useState<McpTokenResponse[]>([])
  const [endpointUrl, setEndpointUrl] = useState<string | null>(null)
  const [mcpEnabled, setMcpEnabled] = useState<boolean>(true)
  const [auditLogs, setAuditLogs] = useState<McpAuditLogResponse[]>([])
  const [nextCursor, setNextCursor] = useState<string | null>(null)
  const [auditHasMore, setAuditHasMore] = useState<boolean>(false)
  const [loading, setLoading] = useState<boolean>(false)
  const [auditLoading, setAuditLoading] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null)
  const [oneTimeCreatedToken, setOneTimeCreatedToken] = useState<CreateMcpTokenResponse | null>(
    null
  )
  const [auditStatusFilter, setAuditStatusFilter] = useState<McpAuditStatus | null>(null)

  const auditFilterRef = useRef<McpAuditStatus | null>(null)

  const reload = useCallback(async () => {
    if (!workspaceId || !enabled) return
    setLoading(true)
    setError(null)
    try {
      const [tokenList, auditPage] = await Promise.all([
        mcpApi.listTokens(workspaceId),
        mcpApi.listAuditLogs(workspaceId, {
          take: 30,
          status: auditFilterRef.current,
        }),
      ])
      setTokens(tokenList.tokens)
      setEndpointUrl(tokenList.endpointUrl)
      setMcpEnabled(tokenList.enabled)
      setAuditLogs(auditPage.items)
      setNextCursor(auditPage.nextCursor)
      setAuditHasMore(auditPage.hasMore)
    } catch (err: unknown) {
      setError(extractApiError(err, 'Không thể tải cấu hình MCP Server.'))
    } finally {
      setLoading(false)
    }
  }, [workspaceId, enabled])

  useEffect(() => {
    if (!workspaceId || !enabled) {
      return
    }
    let ignore = false
    Promise.resolve().then(() => {
      if (!ignore) {
        void reload()
      }
    })
    return () => {
      ignore = true
      setOneTimeCreatedToken(null)
    }
  }, [workspaceId, enabled, reload])

  const createToken = async (
    req: CreateMcpTokenRequest
  ): Promise<CreateMcpTokenResponse | null> => {
    if (!workspaceId) return null
    try {
      const created = await mcpApi.createToken(workspaceId, req)
      setOneTimeCreatedToken(created)
      setTokens((prev) => [created.token, ...prev])
      if (created.endpointUrl) {
        setEndpointUrl(created.endpointUrl)
      }
      msg.success('Đã tạo MCP Token.')
      return created
    } catch (err: unknown) {
      msg.error(extractApiError(err, 'Không thể tạo MCP Token.'))
      return null
    }
  }

  const revokeToken = async (tokenId: string): Promise<boolean> => {
    if (!workspaceId) return false
    try {
      const updated = await mcpApi.revokeToken(workspaceId, tokenId)
      setTokens((prev) => prev.map((row) => (row.id === tokenId ? updated : row)))
      msg.success('Đã thu hồi MCP Token.')
      return true
    } catch (err: unknown) {
      msg.error(extractApiError(err, 'Không thể thu hồi MCP Token.'))
      return false
    }
  }

  const deleteToken = async (tokenId: string): Promise<boolean> => {
    if (!workspaceId) return false
    try {
      await mcpApi.deleteToken(workspaceId, tokenId)
      setTokens((prev) => prev.filter((row) => row.id !== tokenId))
      msg.success('Đã xoá MCP Token.')
      return true
    } catch (err: unknown) {
      msg.error(extractApiError(err, 'Không thể xoá MCP Token.'))
      return false
    }
  }

  const refreshAuditLogs = useCallback(
    async (status?: McpAuditStatus | null): Promise<void> => {
      if (!workspaceId) return
      const effectiveStatus = status !== undefined ? status : auditFilterRef.current
      if (status !== undefined) {
        auditFilterRef.current = status
        setAuditStatusFilter(status)
      }
      setAuditLoading(true)
      try {
        const page = await mcpApi.listAuditLogs(workspaceId, {
          take: 30,
          status: effectiveStatus,
        })
        setAuditLogs(page.items)
        setNextCursor(page.nextCursor)
        setAuditHasMore(page.hasMore)
      } catch (err: unknown) {
        msg.error(extractApiError(err, 'Không thể tải nhật ký kiểm toán MCP.'))
      } finally {
        setAuditLoading(false)
      }
    },
    [workspaceId, msg]
  )

  const loadMoreAuditLogs = useCallback(async (): Promise<void> => {
    if (!workspaceId || !auditHasMore || !nextCursor || auditLoading) return
    setAuditLoading(true)
    try {
      const page = await mcpApi.listAuditLogs(workspaceId, {
        take: 30,
        cursor: nextCursor,
        status: auditFilterRef.current,
      })
      setAuditLogs((prev) => {
        const seen = new Set(prev.map((item) => item.id))
        const appended = page.items.filter((item) => !seen.has(item.id))
        return [...prev, ...appended]
      })
      setNextCursor(page.nextCursor)
      setAuditHasMore(page.hasMore)
    } catch (err: unknown) {
      msg.error(extractApiError(err, 'Không thể tải thêm nhật ký kiểm toán MCP.'))
    } finally {
      setAuditLoading(false)
    }
  }, [workspaceId, auditHasMore, nextCursor, auditLoading, msg])

  const dismissOneTimeToken = useCallback(() => {
    setOneTimeCreatedToken(null)
  }, [])

  return {
    tokens,
    endpointUrl,
    mcpEnabled,
    auditLogs,
    auditHasMore,
    loading,
    auditLoading,
    error,
    oneTimeCreatedToken: enabled ? oneTimeCreatedToken : null,
    auditStatusFilter,
    createToken,
    revokeToken,
    deleteToken,
    loadMoreAuditLogs,
    refreshAuditLogs,
    reload,
    dismissOneTimeToken,
  }
}
