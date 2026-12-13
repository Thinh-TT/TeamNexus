import { beforeEach, describe, expect, it, vi } from 'vitest'
import { httpClient } from '../../../../shared/api/httpClient'
import { mcpApi } from '../mcpApi'

vi.mock('../../../../shared/api/httpClient', () => ({
  httpClient: {
    get: vi.fn(),
    post: vi.fn(),
    delete: vi.fn(),
  },
}))

describe('mcpApi', () => {
  const wsId = 'ws-123'

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('listTokens_callsTheTokensEndpoint', async () => {
    const payload = { endpointUrl: 'https://api.teamnexus.cloud/mcp', enabled: true, tokens: [] }
    vi.mocked(httpClient.get).mockResolvedValueOnce({ data: payload })

    const res = await mcpApi.listTokens(wsId)

    expect(httpClient.get).toHaveBeenCalledWith(`/workspaces/${wsId}/integrations/mcp/tokens`)
    expect(res).toEqual(payload)
  })

  it('createToken_postsNameScopesAndExpiry', async () => {
    const req = {
      name: 'Cursor — Dev Backend',
      allowedScopes: ['read', 'propose'] as Array<'read' | 'propose'>,
      expiresInDays: 30,
    }
    const payload = {
      token: { id: 'tok-1' },
      plainToken: 'tnx_mcp_7f3a9c12_secret',
      endpointUrl: 'https://api.teamnexus.cloud/mcp',
    }
    vi.mocked(httpClient.post).mockResolvedValueOnce({ data: payload })

    const res = await mcpApi.createToken(wsId, req)

    expect(httpClient.post).toHaveBeenCalledWith(`/workspaces/${wsId}/integrations/mcp/tokens`, req)
    expect(res).toEqual(payload)
  })

  it('revokeToken_postsToTheRevokeRoute', async () => {
    const payload = { id: 'tok-1', status: 'Revoked' }
    vi.mocked(httpClient.post).mockResolvedValueOnce({ data: payload })

    const res = await mcpApi.revokeToken(wsId, 'tok-1')

    expect(httpClient.post).toHaveBeenCalledWith(
      `/workspaces/${wsId}/integrations/mcp/tokens/tok-1/revoke`
    )
    expect(res).toEqual(payload)
  })

  it('deleteToken_usesDelete', async () => {
    vi.mocked(httpClient.delete).mockResolvedValueOnce({ data: undefined })

    await mcpApi.deleteToken(wsId, 'tok-1')

    expect(httpClient.delete).toHaveBeenCalledWith(
      `/workspaces/${wsId}/integrations/mcp/tokens/tok-1`
    )
  })

  it('listAuditLogs_passesTakeCursorAndStatus', async () => {
    const payload = { items: [], nextCursor: null, hasMore: false }
    vi.mocked(httpClient.get).mockResolvedValueOnce({ data: payload })

    const res = await mcpApi.listAuditLogs(wsId, {
      take: 50,
      cursor: '2026-12-13T07:05:00.0000000+00:00|abc',
      status: 'InvalidRequest',
      tokenId: 'tok-1',
    })

    expect(httpClient.get).toHaveBeenCalledWith(
      `/workspaces/${wsId}/integrations/mcp/audit-logs`,
      {
        params: {
          take: 50,
          cursor: '2026-12-13T07:05:00.0000000+00:00|abc',
          status: 'InvalidRequest',
          tokenId: 'tok-1',
        },
      }
    )
    expect(res).toEqual(payload)
  })

  it('listAuditLogs_omitsUndefinedFilters', async () => {
    const payload = { items: [], nextCursor: null, hasMore: false }
    vi.mocked(httpClient.get).mockResolvedValueOnce({ data: payload })

    await mcpApi.listAuditLogs(wsId, { cursor: null, status: null })

    expect(httpClient.get).toHaveBeenCalledWith(
      `/workspaces/${wsId}/integrations/mcp/audit-logs`,
      {
        params: {
          take: 30,
        },
      }
    )
  })
})
