export type McpScope = 'read' | 'triage' | 'propose' | 'execute_agent'

export type McpTokenStatus = 'Active' | 'Revoked' | 'Expired'

export type McpAuditStatus =
  | 'Succeeded'
  | 'Denied'
  | 'InvalidRequest'
  | 'RateLimited'
  | 'Failed'

export interface McpTokenResponse {
  id: string
  name: string
  tokenPrefix: string
  allowedScopes: McpScope[]
  createdByUserId: string
  createdByName: string
  expiresAt: string | null
  lastUsedAt: string | null
  revokedAt: string | null
  status: McpTokenStatus | string
  createdAt: string
}

export interface McpTokenListResponse {
  endpointUrl: string
  enabled: boolean
  tokens: McpTokenResponse[]
}

export interface CreateMcpTokenRequest {
  name: string
  allowedScopes: McpScope[]
  expiresInDays?: number | null
}

export interface CreateMcpTokenResponse {
  token: McpTokenResponse
  plainToken: string
  endpointUrl: string
}

export interface McpAuditLogResponse {
  id: string
  createdAt: string
  tokenId: string | null
  tokenName: string
  actorUserId: string
  actorDisplayName: string
  rpcMethod: string
  targetName: string | null
  clientName: string | null
  status: McpAuditStatus | string
  errorCode: string | null
  latencyMs: number
  aiActionLogId: string | null
  aiActionStatus: string | null
}

export interface McpAuditPageResponse {
  items: McpAuditLogResponse[]
  nextCursor: string | null
  hasMore: boolean
}

export interface McpScopeDefinition {
  key: McpScope
  label: string
  description: string
  color: string
  requiresManager: boolean
}

export const MCP_SCOPE_CATALOG: ReadonlyArray<McpScopeDefinition> = [
  {
    key: 'read',
    label: 'Đọc dữ liệu',
    description: 'Bảng, thẻ, bình luận, tri thức, 5 resource và 3 prompt. Không ghi dữ liệu.',
    color: 'blue',
    requiresManager: false,
  },
  {
    key: 'triage',
    label: 'Suy luận Triage',
    description: 'Soạn nháp thẻ và gợi ý người phụ trách qua Hybrid AI (read-only).',
    color: 'geekblue',
    requiresManager: false,
  },
  {
    key: 'propose',
    label: 'Tạo đề xuất',
    description:
      'Tạo đề xuất Pending chờ Quản lý duyệt (thẻ con, cập nhật/di chuyển thẻ, bình luận, tài liệu).',
    color: 'gold',
    requiresManager: false,
  },
  {
    key: 'execute_agent',
    label: 'Chạy AI Agent',
    description:
      'Kích hoạt và theo dõi ReAct Agent. Yêu cầu quyền Quản lý; tối đa 10 lượt/giờ/workspace.',
    color: 'magenta',
    requiresManager: true,
  },
]
