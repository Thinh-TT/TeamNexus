export type McpClientKey = 'cursor' | 'claudeDesktop' | 'vscode' | 'antigravity'

export interface McpClientOption {
  key: McpClientKey
  label: string
  fileName: string
  hint: string
}

export const MCP_CLIENT_OPTIONS: ReadonlyArray<McpClientOption> = [
  {
    key: 'cursor',
    label: 'Cursor',
    fileName: '.cursor/mcp.json',
    hint: 'Đặt tại thư mục gốc dự án.',
  },
  {
    key: 'claudeDesktop',
    label: 'Claude Desktop',
    fileName: 'claude_desktop_config.json',
    hint: 'Mở Settings → Developer → Edit Config (dùng cầu nối mcp-remote cho Streamable HTTP).',
  },
  {
    key: 'vscode',
    label: 'VS Code Copilot',
    fileName: '.vscode/mcp.json',
    hint: 'Cần VS Code 1.102+ hỗ trợ MCP Streamable HTTP.',
  },
  {
    key: 'antigravity',
    label: 'Antigravity',
    fileName: 'mcp_config.json',
    hint: 'Trình quản lý MCP của Antigravity.',
  },
]

export const MCP_TOKEN_PLACEHOLDER = 'tnx_mcp_YOUR_TOKEN'

const CLIENT_LABELS: Record<McpClientKey, string> = {
  cursor: 'Cursor',
  claudeDesktop: 'Claude Desktop',
  vscode: 'VS Code Copilot',
  antigravity: 'Antigravity',
}

export function buildMcpConfigSnippet(
  client: McpClientKey,
  opts: { endpointUrl: string; token?: string | null }
): string {
  const url = opts.endpointUrl.trim() || 'https://api.teamnexus.cloud/mcp'
  const rawToken = opts.token?.trim()
  const token = rawToken && rawToken.length > 0 ? rawToken : MCP_TOKEN_PLACEHOLDER
  const clientName = CLIENT_LABELS[client]

  if (client === 'vscode') {
    return JSON.stringify(
      {
        servers: {
          teamnexus: {
            type: 'http',
            url,
            headers: {
              Authorization: `Bearer ${token}`,
              'X-MCP-Client-Name': clientName,
            },
          },
        },
      },
      null,
      2
    )
  }

  if (client === 'claudeDesktop') {
    return JSON.stringify(
      {
        mcpServers: {
          teamnexus: {
            command: 'npx',
            args: [
              '-y',
              'mcp-remote',
              url,
              '--header',
              `Authorization: Bearer ${token}`,
              '--header',
              `X-MCP-Client-Name: ${clientName}`,
            ],
          },
        },
      },
      null,
      2
    )
  }

  return JSON.stringify(
    {
      mcpServers: {
        teamnexus: {
          url,
          headers: {
            Authorization: `Bearer ${token}`,
            'X-MCP-Client-Name': clientName,
          },
        },
      },
    },
    null,
    2
  )
}
