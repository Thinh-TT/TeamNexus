import React, { useState } from 'react'
import { CheckOutlined, CopyOutlined } from '@ant-design/icons'
import { Button, Tooltip } from 'antd'
import { parseInlineMarkdown } from '../../../board/utils/markdown'

interface ChatMarkdownProps {
  content: string
  onTaskKeyClick?: (taskKey: string) => void
}

const TASK_KEY_REGEX = /\b(TN-\d{1,10})\b/gi

function renderTextWithTaskKeys(
  text: string,
  onTaskKeyClick?: (taskKey: string) => void,
  keyPrefix = 't'
): React.ReactNode {
  if (!onTaskKeyClick) {
    return text
  }

  const parts: React.ReactNode[] = []
  let lastIndex = 0
  let match: RegExpExecArray | null
  TASK_KEY_REGEX.lastIndex = 0

  while ((match = TASK_KEY_REGEX.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index))
    }
    const keyText = match[1].toUpperCase()
    parts.push(
      <button
        key={`${keyPrefix}-${match.index}`}
        type="button"
        onClick={() => onTaskKeyClick(keyText)}
        data-testid={`chat-task-chip-${keyText}`}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          padding: '0 6px',
          margin: '0 2px',
          borderRadius: 4,
          border: '1px solid #cde4fc',
          backgroundColor: '#f2f9ff',
          color: '#0075de',
          fontFamily: 'var(--tn-font-mono)',
          fontSize: '0.88em',
          fontWeight: 600,
          lineHeight: 1.45,
          cursor: 'pointer',
          verticalAlign: 'baseline',
        }}
      >
        {keyText}
      </button>
    )
    lastIndex = match.index + match[0].length
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex))
  }

  return parts.length > 0 ? parts : text
}

function renderInlineRich(
  line: string,
  onTaskKeyClick?: (taskKey: string) => void,
  keyPrefix = 'il'
): React.ReactNode {
  const nodes = parseInlineMarkdown(line)
  if (nodes.length === 0) return null

  return nodes.map((node, idx) => {
    switch (node.kind) {
      case 'strong':
        return (
          <strong key={`${keyPrefix}-${idx}`} style={{ fontWeight: 650, color: '#191919' }}>
            {renderTextWithTaskKeys(node.value, onTaskKeyClick, `${keyPrefix}-s-${idx}`)}
          </strong>
        )
      case 'em':
        return (
          <em key={`${keyPrefix}-${idx}`}>
            {renderTextWithTaskKeys(node.value, onTaskKeyClick, `${keyPrefix}-e-${idx}`)}
          </em>
        )
      case 'code': {
        const upper = node.value.trim().toUpperCase()
        if (onTaskKeyClick && /^TN-\d{1,10}$/.test(upper)) {
          return (
            <React.Fragment key={`${keyPrefix}-${idx}`}>
              {renderTextWithTaskKeys(upper, onTaskKeyClick, `${keyPrefix}-c-${idx}`)}
            </React.Fragment>
          )
        }
        return (
          <code
            key={`${keyPrefix}-${idx}`}
            style={{
              backgroundColor: 'rgba(15, 23, 42, 0.06)',
              padding: '1px 5px',
              borderRadius: 4,
              fontSize: '0.88em',
              fontFamily: 'var(--tn-font-mono)',
              color: '#334155',
            }}
          >
            {node.value}
          </code>
        )
      }
      case 'link':
        return (
          <a
            key={`${keyPrefix}-${idx}`}
            href={node.href}
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: '#0075de', textDecoration: 'underline' }}
          >
            {node.text}
          </a>
        )
      case 'text':
        return (
          <React.Fragment key={`${keyPrefix}-${idx}`}>
            {renderTextWithTaskKeys(node.value, onTaskKeyClick, `${keyPrefix}-t-${idx}`)}
          </React.Fragment>
        )
    }
  })
}

const CodeBlock: React.FC<{ language?: string; code: string }> = ({ language, code }) => {
  const [copied, setCopied] = useState(false)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      // Ignore clipboard failures in jsdom/unprivileged contexts
    }
  }

  return (
    <div
      style={{
        margin: '8px 0',
        borderRadius: 8,
        border: '1px solid #e2e8f0',
        backgroundColor: '#0f172a',
        color: '#e2e8f0',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '4px 10px',
          backgroundColor: '#1e293b',
          borderBottom: '1px solid rgba(255,255,255,0.08)',
          fontSize: 11,
          color: '#94a3b8',
          fontFamily: 'var(--tn-font-mono)',
        }}
      >
        <span>{language || 'code'}</span>
        <Tooltip title={copied ? 'Đã sao chép' : 'Sao chép'}>
          <Button
            type="text"
            size="small"
            icon={copied ? <CheckOutlined style={{ color: '#34d399' }} /> : <CopyOutlined style={{ color: '#cbd5e1' }} />}
            onClick={() => void handleCopy()}
            aria-label="Sao chép đoạn mã"
            style={{ height: 22, width: 24, padding: 0 }}
          />
        </Tooltip>
      </div>
      <pre
        style={{
          margin: 0,
          padding: '10px 12px',
          overflowX: 'auto',
          fontSize: 12,
          lineHeight: 1.5,
          fontFamily: 'var(--tn-font-mono)',
        }}
      >
        <code>{code}</code>
      </pre>
    </div>
  )
}

/**
 * Safe block + inline Markdown renderer for Rovo-style AI messages (zero dangerouslySetInnerHTML).
 * Supports headings, unordered/ordered lists, fenced code blocks, simple Markdown tables,
 * and clickable `TN-123` task chips.
 */
export const ChatMarkdown: React.FC<ChatMarkdownProps> = ({ content, onTaskKeyClick }) => {
  if (!content) return null

  const lines = content.replace(/\r\n/g, '\n').split('\n')
  const blocks: React.ReactNode[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]
    const trimmed = line.trim()

    // Blank line
    if (trimmed === '') {
      i++
      continue
    }

    // Fenced code block ```lang
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim()
      const codeLines: string[] = []
      i++
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i])
        i++
      }
      if (i < lines.length) i++ // consume closing ```
      blocks.push(<CodeBlock key={`code-${i}`} language={lang} code={codeLines.join('\n')} />)
      continue
    }

    // Heading (#, ##, ###)
    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed)
    if (headingMatch) {
      const level = headingMatch[1].length
      const fontSize = level === 1 ? 15 : level === 2 ? 14 : 13.2
      blocks.push(
        <div
          key={`h-${i}`}
          style={{
            fontWeight: 700,
            fontSize,
            color: '#191919',
            marginTop: blocks.length > 0 ? 10 : 0,
            marginBottom: 4,
            lineHeight: 1.4,
          }}
        >
          {renderInlineRich(headingMatch[2], onTaskKeyClick, `h-${i}`)}
        </div>
      )
      i++
      continue
    }

    // Unordered list (- or *)
    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = []
      const startIdx = i
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ''))
        i++
      }
      blocks.push(
        <ul
          key={`ul-${startIdx}`}
          style={{
            margin: '4px 0 6px',
            paddingLeft: 18,
            display: 'flex',
            flexDirection: 'column',
            gap: 3,
          }}
        >
          {items.map((item, idx) => (
            <li key={idx} style={{ lineHeight: 1.55 }}>
              {renderInlineRich(item, onTaskKeyClick, `ul-${startIdx}-${idx}`)}
            </li>
          ))}
        </ul>
      )
      continue
    }

    // Ordered list (1. 2.)
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = []
      const startIdx = i
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''))
        i++
      }
      blocks.push(
        <ol
          key={`ol-${startIdx}`}
          style={{
            margin: '4px 0 6px',
            paddingLeft: 20,
            display: 'flex',
            flexDirection: 'column',
            gap: 3,
          }}
        >
          {items.map((item, idx) => (
            <li key={idx} style={{ lineHeight: 1.55 }}>
              {renderInlineRich(item, onTaskKeyClick, `ol-${startIdx}-${idx}`)}
            </li>
          ))}
        </ol>
      )
      continue
    }

    // Lightweight Markdown table (| col1 | col2 |)
    if (trimmed.startsWith('|') && trimmed.endsWith('|') && i + 1 < lines.length && /^\|[\s:|-]+\|$/.test(lines[i + 1].trim())) {
      const startIdx = i
      const parseRow = (rowLine: string) =>
        rowLine
          .trim()
          .slice(1, -1)
          .split('|')
          .map((c) => c.trim())
      const headers = parseRow(lines[i])
      i += 2 // skip header + separator
      const rows: string[][] = []
      while (i < lines.length && lines[i].trim().startsWith('|') && lines[i].trim().endsWith('|')) {
        rows.push(parseRow(lines[i]))
        i++
      }
      blocks.push(
        <div key={`tbl-${startIdx}`} style={{ overflowX: 'auto', margin: '6px 0' }}>
          <table
            style={{
              width: '100%',
              borderCollapse: 'collapse',
              fontSize: 12,
              border: '1px solid #e2e8f0',
            }}
          >
            <thead>
              <tr style={{ backgroundColor: '#f8fafc' }}>
                {headers.map((h, hIdx) => (
                  <th
                    key={hIdx}
                    style={{
                      textAlign: 'left',
                      padding: '5px 8px',
                      borderBottom: '1px solid #e2e8f0',
                      fontWeight: 600,
                      color: '#334155',
                    }}
                  >
                    {renderInlineRich(h, onTaskKeyClick, `th-${startIdx}-${hIdx}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rIdx) => (
                <tr key={rIdx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  {row.map((cell, cIdx) => (
                    <td key={cIdx} style={{ padding: '5px 8px', color: '#191919' }}>
                      {renderInlineRich(cell, onTaskKeyClick, `td-${startIdx}-${rIdx}-${cIdx}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
      continue
    }

    // Paragraph (collect consecutive plain lines)
    const startIdx = i
    const paraLines: string[] = []
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].trim().startsWith('```') &&
      !/^#{1,3}\s+/.test(lines[i].trim()) &&
      !/^[-*]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i])
      i++
    }

    blocks.push(
      <p key={`p-${startIdx}`} style={{ margin: '0 0 6px', lineHeight: 1.58 }}>
        {paraLines.map((pLine, pIdx) => (
          <React.Fragment key={pIdx}>
            {pIdx > 0 && <br />}
            {renderInlineRich(pLine, onTaskKeyClick, `p-${startIdx}-${pIdx}`)}
          </React.Fragment>
        ))}
      </p>
    )
  }

  return (
    <div
      data-testid="chat-markdown-root"
      style={{ fontSize: 13, color: '#191919', wordBreak: 'break-word' }}
    >
      {blocks}
    </div>
  )
}
