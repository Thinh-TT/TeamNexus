import React from 'react'
import { RobotOutlined, ThunderboltOutlined } from '@ant-design/icons'
import { Flex, Tag, Typography } from 'antd'
import type { AgentChatScopeType, StarterPromptItem } from '../../types/unifiedAgentChat.types'

const { Text } = Typography

interface StarterPromptsGridProps {
  scopeType: AgentChatScopeType
  scopeLabel: string
  prompts: StarterPromptItem[]
  onSelectPrompt: (item: StarterPromptItem) => void
}

export const StarterPromptsGrid: React.FC<StarterPromptsGridProps> = ({
  scopeType,
  scopeLabel,
  prompts,
  onSelectPrompt,
}) => {
  const headline =
    scopeType === 'Global'
      ? 'Trợ lý AI toàn không gian'
      : scopeType === 'Board'
        ? `Trợ lý bảng ${scopeLabel}`
        : `Trợ lý ${scopeLabel}`

  const subtitle =
    scopeType === 'Global'
      ? 'Tổng hợp nhiều workspace, theo dõi việc cá nhân và duyệt nhanh đề xuất AI.'
      : scopeType === 'Board'
        ? 'Kéo thẻ vào khung chat hoặc chọn một gợi ý nhanh bên dưới để phân tích & đề xuất hành động.'
        : 'Truy vấn xuyên bảng, tra cứu Kho tri thức RAG, phân loại System-1 và lập kế hoạch.'

  return (
    <Flex
      vertical
      gap={14}
      data-testid="starter-prompts-grid"
      style={{ padding: '16px 4px 8px' }}
    >
      <Flex vertical align="center" gap={6} style={{ textAlign: 'center', padding: '4px 8px' }}>
        <div
          style={{
            width: 38,
            height: 38,
            borderRadius: 12,
            background: 'linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)',
            color: '#ffffff',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 4px 12px rgba(79, 70, 229, 0.22)',
          }}
        >
          <RobotOutlined style={{ fontSize: 18 }} />
        </div>
        <Text strong style={{ fontSize: 14.5, color: '#191919' }}>
          {headline}
        </Text>
        <Text type="secondary" style={{ fontSize: 12, lineHeight: 1.5, maxWidth: 320 }}>
          {subtitle}
        </Text>
      </Flex>

      <Flex vertical gap={8}>
        {prompts.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectPrompt(item)}
            data-testid={`starter-prompt-${item.id}`}
            style={{
              width: '100%',
              textAlign: 'left',
              padding: '10px 12px',
              borderRadius: 10,
              border: '1px solid rgba(0, 0, 0, 0.08)',
              backgroundColor: '#ffffff',
              cursor: 'pointer',
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
              transition: 'border-color 0.15s ease, background-color 0.15s ease',
            }}
          >
            <Flex justify="space-between" align="center" gap={8}>
              <Flex align="center" gap={6} style={{ minWidth: 0 }}>
                <ThunderboltOutlined style={{ color: '#4f46e5', fontSize: 12, flexShrink: 0 }} />
                <Text strong style={{ fontSize: 12.5, color: '#191919' }}>
                  {item.title}
                </Text>
              </Flex>
              <Tag
                style={{
                  margin: 0,
                  fontSize: 10,
                  lineHeight: '16px',
                  borderRadius: 4,
                  color: '#4f46e5',
                  borderColor: '#e0e7ff',
                  backgroundColor: '#eef2ff',
                  flexShrink: 0,
                }}
              >
                {item.category}
              </Tag>
            </Flex>
            <Text type="secondary" style={{ fontSize: 11.5, lineHeight: 1.4 }}>
              {item.description}
            </Text>
          </button>
        ))}
      </Flex>
    </Flex>
  )
}
