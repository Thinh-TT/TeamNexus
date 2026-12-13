import { describe, expect, it } from 'vitest'
import {
  MCP_CLIENT_OPTIONS,
  MCP_TOKEN_PLACEHOLDER,
  buildMcpConfigSnippet,
} from '../mcpConfigSnippets'

describe('mcpConfigSnippets', () => {
  const endpointUrl = 'https://api.teamnexus.cloud/mcp'
  const token = 'tnx_mcp_7f3a9c12_abcdefghijklmnopqrstuvwxyz0123456789ABCDE'

  it('cursorSnippet_isValidJsonAndCarriesBearerAndUrl', () => {
    const raw = buildMcpConfigSnippet('cursor', { endpointUrl, token })
    const parsed = JSON.parse(raw)

    expect(parsed.mcpServers.teamnexus.url).toBe(endpointUrl)
    expect(parsed.mcpServers.teamnexus.headers.Authorization).toBe(`Bearer ${token}`)
    expect(parsed.mcpServers.teamnexus.headers['X-MCP-Client-Name']).toBe('Cursor')
  })

  it('claudeDesktopSnippet_usesMcpRemoteBridgeWithHeaders', () => {
    const raw = buildMcpConfigSnippet('claudeDesktop', { endpointUrl, token })
    const parsed = JSON.parse(raw)

    expect(parsed.mcpServers.teamnexus.command).toBe('npx')
    expect(parsed.mcpServers.teamnexus.args).toEqual([
      '-y',
      'mcp-remote',
      endpointUrl,
      '--header',
      `Authorization: Bearer ${token}`,
      '--header',
      'X-MCP-Client-Name: Claude Desktop',
    ])
  })

  it('vscodeSnippet_usesServersWithHttpType', () => {
    const raw = buildMcpConfigSnippet('vscode', { endpointUrl, token })
    const parsed = JSON.parse(raw)

    expect(parsed.servers.teamnexus.type).toBe('http')
    expect(parsed.servers.teamnexus.url).toBe(endpointUrl)
    expect(parsed.servers.teamnexus.headers.Authorization).toBe(`Bearer ${token}`)
    expect(parsed.servers.teamnexus.headers['X-MCP-Client-Name']).toBe('VS Code Copilot')
  })

  it('antigravitySnippet_usesMcpServersUrl', () => {
    const raw = buildMcpConfigSnippet('antigravity', { endpointUrl, token })
    const parsed = JSON.parse(raw)

    expect(parsed.mcpServers.teamnexus.url).toBe(endpointUrl)
    expect(parsed.mcpServers.teamnexus.headers.Authorization).toBe(`Bearer ${token}`)
    expect(parsed.mcpServers.teamnexus.headers['X-MCP-Client-Name']).toBe('Antigravity')
  })

  it('allSnippets_fallBackToThePlaceholderToken', () => {
    for (const option of MCP_CLIENT_OPTIONS) {
      const raw = buildMcpConfigSnippet(option.key, { endpointUrl, token: null })
      expect(() => JSON.parse(raw)).not.toThrow()
      expect(raw).toContain(`Bearer ${MCP_TOKEN_PLACEHOLDER}`)
    }
  })

  it('allSnippets_escapeQuotesInTheToken', () => {
    const trickyToken = 'tnx_mcp_12345678_abc"def\\ghi'
    for (const option of MCP_CLIENT_OPTIONS) {
      const raw = buildMcpConfigSnippet(option.key, { endpointUrl, token: trickyToken })
      const parsed = JSON.parse(raw)
      expect(JSON.stringify(parsed)).toContain('abc\\"def\\\\ghi')
    }
  })
})
