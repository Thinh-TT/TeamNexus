import React, { useState } from 'react'
import {
  CheckCircleFilled,
  CloseCircleFilled,
  DownOutlined,
  LoadingOutlined,
  RightOutlined,
  ToolOutlined,
} from '@ant-design/icons'
import { Flex, Tag, Typography } from 'antd'
import type { AgentToolTraceItem } from '../../types/unifiedAgentChat.types'

const { Text } = Typography

interface ToolActivityAccordionProps {
  steps: AgentToolTraceItem[]
  isLive?: boolean
}

function decisionSourceLabel(source?: string | null): { text: string; color: string } | null {
  if (!source) return null
  const normalized = source.toLowerCase()
  if (normalized === 'cascade-local' || normalized === 'local') {
    return { text: 'Local ONNX · $0', color: 'green' }
  }
  if (normalized === 'cascade-cloud' || normalized === 'cloud') {
    return { text: 'Jev Cloud', color: 'purple' }
  }
  if (normalized === 'fake') {
    return { text: 'Offline Fake', color: 'default' }
  }
  return { text: source, color: 'blue' }
}

/**
 * Collapsible Rovo-style tool execution timeline.
 * Shows live spinner steps while streaming, and collapses cleanly once complete.
 */
export const ToolActivityAccordion: React.FC<ToolActivityAccordionProps> = ({
  steps,
  isLive = false,
}) => {
  const [expanded, setExpanded] = useState(isLive)

  if (!steps || steps.length === 0) {
    return null
  }

  const runningCount = steps.filter((s) => s.status === 'running').length
  const totalMs = steps.reduce((acc, s) => acc + (s.durationMs || 0), 0)
  const durationLabel = totalMs >= 1000 ? `${(totalMs / 1000).toFixed(1)}s` : `${totalMs}ms`
  const hasError = steps.some((s) => s.isError)

  const headerText =
    runningCount > 0
      ? `Đang thực thi: ${steps[steps.length - 1]?.label ?? 'công cụ'}...`
      : `Đã sử dụng ${steps.length} công cụ (${durationLabel})`

  return (
    <div
      data-testid="tool-activity-accordion"
      style={{
        marginBottom: 8,
        borderRadius: 8,
        border: '1px solid rgba(0, 0, 0, 0.08)',
        backgroundColor: '#f8fafc',
        overflow: 'hidden',
      }}
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        data-testid="tool-activity-toggle"
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          padding: '6px 10px',
          border: 'none',
          backgroundColor: 'transparent',
          cursor: 'pointer',
          textAlign: 'left',
        }}
      >
        <Flex align="center" gap={7} style={{ minWidth: 0 }}>
          {runningCount > 0 ? (
            <LoadingOutlined style={{ color: '#7c3aed', fontSize: 12 }} spin />
          ) : hasError ? (
            <CloseCircleFilled style={{ color: '#dd5b00', fontSize: 12 }} />
          ) : (
            <ToolOutlined style={{ color: '#64748b', fontSize: 12 }} />
          )}
          <Text
            style={{
              fontSize: 11.5,
              fontWeight: 500,
              color: '#475569',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {headerText}
          </Text>
        </Flex>
        {expanded ? (
          <DownOutlined style={{ fontSize: 10, color: '#94a3b8', flexShrink: 0 }} />
        ) : (
          <RightOutlined style={{ fontSize: 10, color: '#94a3b8', flexShrink: 0 }} />
        )}
      </button>

      {expanded && (
        <div
          style={{
            borderTop: '1px solid rgba(0, 0, 0, 0.06)',
            padding: '6px 10px',
            display: 'flex',
            flexDirection: 'column',
            gap: 5,
          }}
        >
          {steps.map((step) => {
            const sourcePill = decisionSourceLabel(step.decisionSource)
            return (
              <Flex
                key={step.callId}
                justify="space-between"
                align="flex-start"
                gap={8}
                data-testid={`tool-step-${step.name}`}
              >
                <Flex align="flex-start" gap={6} style={{ minWidth: 0, flex: 1 }}>
                  {step.status === 'running' ? (
                    <LoadingOutlined style={{ color: '#7c3aed', fontSize: 11, marginTop: 3 }} spin />
                  ) : step.isError ? (
                    <CloseCircleFilled style={{ color: '#c9372c', fontSize: 11, marginTop: 3 }} />
                  ) : (
                    <CheckCircleFilled style={{ color: '#1aae39', fontSize: 11, marginTop: 3 }} />
                  )}
                  <div style={{ minWidth: 0 }}>
                    <Flex align="center" gap={6} wrap="wrap">
                      <Text style={{ fontSize: 11.5, fontWeight: 600, color: '#1e293b' }}>
                        {step.label}
                      </Text>
                      {sourcePill && (
                        <Tag
                          color={sourcePill.color}
                          style={{
                            margin: 0,
                            fontSize: 10,
                            lineHeight: '16px',
                            padding: '0 5px',
                            borderRadius: 4,
                            fontFamily: 'var(--tn-font-mono)',
                          }}
                        >
                          {sourcePill.text}
                        </Tag>
                      )}
                    </Flex>
                    {step.summary && (
                      <Text
                        type="secondary"
                        style={{
                          fontSize: 11,
                          display: 'block',
                          color: step.isError ? '#c9372c' : '#64748b',
                        }}
                      >
                        {step.summary}
                      </Text>
                    )}
                  </div>
                </Flex>

                {step.status !== 'running' && (
                  <Text
                    style={{
                      fontSize: 10.5,
                      color: '#94a3b8',
                      fontFamily: 'var(--tn-font-mono)',
                      flexShrink: 0,
                    }}
                  >
                    {step.durationMs}ms
                  </Text>
                )}
              </Flex>
            )
          })}
        </div>
      )}
    </div>
  )
}
