import { httpClient } from '../../../shared/api/httpClient'
import type {
  CreateMcpTokenRequest,
  CreateMcpTokenResponse,
  McpAuditPageResponse,
  McpAuditStatus,
  McpTokenListResponse,
  McpTokenResponse,
} from '../types/mcp.types'

export interface ListMcpAuditLogsParams {
  take?: number
  cursor?: string | null
  status?: McpAuditStatus | null
  tokenId?: string
}

export const mcpApi = {
  listTokens: async (workspaceId: string): Promise<McpTokenListResponse> => {
    const res = await httpClient.get<McpTokenListResponse>(
      `/workspaces/${workspaceId}/integrations/mcp/tokens`
    )
    return res.data
  },

  createToken: async (
    workspaceId: string,
    data: CreateMcpTokenRequest
  ): Promise<CreateMcpTokenResponse> => {
    const res = await httpClient.post<CreateMcpTokenResponse>(
      `/workspaces/${workspaceId}/integrations/mcp/tokens`,
      data
    )
    return res.data
  },

  revokeToken: async (workspaceId: string, tokenId: string): Promise<McpTokenResponse> => {
    const res = await httpClient.post<McpTokenResponse>(
      `/workspaces/${workspaceId}/integrations/mcp/tokens/${tokenId}/revoke`
    )
    return res.data
  },

  deleteToken: async (workspaceId: string, tokenId: string): Promise<void> => {
    await httpClient.delete(`/workspaces/${workspaceId}/integrations/mcp/tokens/${tokenId}`)
  },

  listAuditLogs: async (
    workspaceId: string,
    params?: ListMcpAuditLogsParams
  ): Promise<McpAuditPageResponse> => {
    const query: Record<string, string | number> = {
      take: params?.take ?? 30,
    }
    if (params?.cursor) {
      query.cursor = params.cursor
    }
    if (params?.status) {
      query.status = params.status
    }
    if (params?.tokenId) {
      query.tokenId = params.tokenId
    }

    const res = await httpClient.get<McpAuditPageResponse>(
      `/workspaces/${workspaceId}/integrations/mcp/audit-logs`,
      { params: query }
    )
    return res.data
  },
}
