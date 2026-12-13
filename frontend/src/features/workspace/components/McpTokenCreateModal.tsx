import React, { useEffect, useState } from 'react'
import { CopyOutlined, KeyOutlined } from '@ant-design/icons'
import {
  Alert,
  Button,
  Checkbox,
  Flex,
  Form,
  Input,
  Modal,
  Radio,
  Space,
  Tabs,
  Tag,
  Typography,
} from 'antd'
import type { MessageInstance } from 'antd/es/message/interface'
import { useAntdMessage } from '../../../shared/hooks/useAntdMessage'
import {
  MCP_SCOPE_CATALOG,
  type CreateMcpTokenRequest,
  type CreateMcpTokenResponse,
  type McpScope,
} from '../types/mcp.types'
import {
  MCP_CLIENT_OPTIONS,
  buildMcpConfigSnippet,
  type McpClientKey,
} from '../utils/mcpConfigSnippets'

const { Text } = Typography

interface McpTokenCreateModalProps {
  open: boolean
  onClose: () => void
  onCreate: (req: CreateMcpTokenRequest) => Promise<CreateMcpTokenResponse | null>
  oneTimeCreatedToken: CreateMcpTokenResponse | null
  onDismissOneTimeToken: () => void
  endpointUrl: string | null
  submitLoading?: boolean
}

type ExpiryChoice = 7 | 30 | 90 | 'never'

interface TokenFormValues {
  name: string
  allowedScopes: McpScope[]
  expiresInDays: ExpiryChoice
}

async function copyTextSafe(
  msg: MessageInstance,
  value: string,
  successText: string
): Promise<void> {
  if (!navigator.clipboard?.writeText) {
    msg.error('Trình duyệt không cho phép sao chép — hãy bôi đen và sao chép thủ công.')
    return
  }
  try {
    await navigator.clipboard.writeText(value)
    msg.success(successText)
  } catch {
    msg.error('Trình duyệt không cho phép sao chép — hãy bôi đen và sao chép thủ công.')
  }
}

export const McpTokenCreateModal: React.FC<McpTokenCreateModalProps> = ({
  open,
  onClose,
  onCreate,
  oneTimeCreatedToken,
  onDismissOneTimeToken,
  endpointUrl,
  submitLoading = false,
}) => {
  const msg = useAntdMessage()
  const [form] = Form.useForm<TokenFormValues>()
  const [submitting, setSubmitting] = useState(false)
  const [activeClient, setActiveClient] = useState<McpClientKey>('cursor')

  const selectedScopes = Form.useWatch('allowedScopes', form) ?? []
  const hasExecuteAgent = selectedScopes.includes('execute_agent')

  useEffect(() => {
    if (open && !oneTimeCreatedToken) {
      form.setFieldsValue({
        name: '',
        allowedScopes: ['read'],
        expiresInDays: 30,
      })
    }
  }, [open, oneTimeCreatedToken, form])

  const handleClose = () => {
    onDismissOneTimeToken()
    setActiveClient('cursor')
    form.resetFields()
    onClose()
  }

  const handleSubmit = async (values: TokenFormValues) => {
    setSubmitting(true)
    try {
      await onCreate({
        name: values.name.trim(),
        allowedScopes: values.allowedScopes,
        expiresInDays: values.expiresInDays === 'never' ? null : values.expiresInDays,
      })
    } finally {
      setSubmitting(false)
    }
  }

  const effectiveEndpointUrl =
    oneTimeCreatedToken?.endpointUrl || endpointUrl || 'https://api.teamnexus.cloud/mcp'
  const activeOption =
    MCP_CLIENT_OPTIONS.find((item) => item.key === activeClient) ?? MCP_CLIENT_OPTIONS[0]
  const activeSnippet = oneTimeCreatedToken
    ? buildMcpConfigSnippet(activeClient, {
        endpointUrl: effectiveEndpointUrl,
        token: oneTimeCreatedToken.plainToken,
      })
    : ''

  return (
    <Modal
      open={open}
      onCancel={handleClose}
      footer={null}
      width={760}
      destroyOnHidden
      title={
        <Space size={8}>
          <KeyOutlined style={{ color: '#0075de' }} />
          <span>
            {oneTimeCreatedToken
              ? 'MCP Token đã được tạo — Cài đặt nhanh 1-Click'
              : 'Tạo MCP API Token mới'}
          </span>
        </Space>
      }
    >
      {!oneTimeCreatedToken ? (
        <Form<TokenFormValues>
          form={form}
          layout="vertical"
          onFinish={handleSubmit}
          initialValues={{
            name: '',
            allowedScopes: ['read'],
            expiresInDays: 30,
          }}
          style={{ marginTop: 12 }}
        >
          <Form.Item
            name="name"
            label="Tên gợi nhớ"
            rules={[
              { required: true, message: 'Vui lòng nhập tên gợi nhớ cho token.' },
              {
                validator: (_, value: string | undefined) => {
                  const trimmed = (value ?? '').trim()
                  if (trimmed.length > 0 && trimmed.length < 2) {
                    return Promise.reject(new Error('Tên token phải có ít nhất 2 ký tự.'))
                  }
                  if (trimmed.length > 100) {
                    return Promise.reject(new Error('Tên token tối đa 100 ký tự.'))
                  }
                  return Promise.resolve()
                },
              },
            ]}
          >
            <Input
              maxLength={100}
              placeholder="VD: Cursor — Dev Backend"
              data-testid="mcp-token-name-input"
            />
          </Form.Item>

          <Form.Item
            name="allowedScopes"
            label="Phạm vi quyền (Scopes)"
            rules={[
              {
                validator: (_, value: McpScope[] | undefined) => {
                  if (!value || value.length === 0) {
                    return Promise.reject(new Error('Vui lòng chọn ít nhất một phạm vi quyền.'))
                  }
                  return Promise.resolve()
                },
              },
            ]}
          >
            <Checkbox.Group style={{ width: '100%' }}>
              <Flex vertical gap={10} style={{ width: '100%' }}>
                {MCP_SCOPE_CATALOG.map((scope) => (
                  <div
                    key={scope.key}
                    style={{
                      padding: '8px 12px',
                      borderRadius: 8,
                      border: '1px solid rgba(0, 0, 0, 0.09)',
                      backgroundColor: '#fafafa',
                    }}
                  >
                    <Checkbox value={scope.key} data-testid={`mcp-scope-${scope.key}`}>
                      <Space size={8} wrap>
                        <Text strong>{scope.label}</Text>
                        <Tag
                          color={scope.color}
                          style={{
                            margin: 0,
                            fontFamily: 'var(--tn-font-mono)',
                            whiteSpace: 'nowrap',
                            flexShrink: 0,
                          }}
                        >
                          {scope.key}
                        </Tag>
                        {scope.requiresManager && (
                          <Tag
                            color="orange"
                            style={{ margin: 0, whiteSpace: 'nowrap', flexShrink: 0 }}
                          >
                            Yêu cầu Manager+
                          </Tag>
                        )}
                      </Space>
                    </Checkbox>
                    <div style={{ marginLeft: 24, marginTop: 4, fontSize: 12, color: '#615d59' }}>
                      {scope.description}
                    </div>
                  </div>
                ))}
              </Flex>
            </Checkbox.Group>
          </Form.Item>

          {hasExecuteAgent && (
            <Alert
              type="warning"
              showIcon
              data-testid="mcp-execute-agent-warning"
              title="Cảnh báo quyền kích hoạt AI Agent"
              description="Scope này cho phép AI client kích hoạt ReAct Agent (giới hạn 10 lượt/giờ/workspace), chỉ chạy trên thẻ đã gán AI Persona và không tự đổi người phụ trách."
              style={{ marginBottom: 16, borderRadius: 8 }}
            />
          )}

          <Form.Item name="expiresInDays" label="Thời hạn hiệu lực">
            <Radio.Group>
              <Space wrap>
                <Radio value={7}>7 ngày</Radio>
                <Radio value={30}>30 ngày (Khuyến nghị)</Radio>
                <Radio value={90}>90 ngày</Radio>
                <Radio value="never">Không hết hạn</Radio>
              </Space>
            </Radio.Group>
          </Form.Item>

          <Flex justify="flex-end" gap={8} style={{ marginTop: 8 }}>
            <Button onClick={handleClose} disabled={submitting || submitLoading}>
              Huỷ
            </Button>
            <Button
              type="primary"
              htmlType="submit"
              loading={submitting || submitLoading}
              data-testid="mcp-token-submit"
              style={{ backgroundColor: '#0075de', borderColor: '#0075de', fontWeight: 600 }}
            >
              Tạo Token
            </Button>
          </Flex>
        </Form>
      ) : (
        <Flex vertical gap={16} style={{ marginTop: 12 }}>
          <Alert
            type="warning"
            showIcon
            title="Khóa bí mật chỉ hiển thị đúng một lần"
            description="Sao chép và lưu ngay. Sau khi đóng hộp thoại, TeamNexus không thể hiển thị lại token này."
            style={{ borderRadius: 8 }}
          />

          <Flex vertical gap={6}>
            <Text strong>MCP Bearer Token</Text>
            <Flex
              align="center"
              justify="space-between"
              gap={12}
              style={{
                padding: '10px 12px',
                borderRadius: 8,
                backgroundColor: '#f6f5f4',
                border: '1px solid rgba(0, 0, 0, 0.09)',
              }}
            >
              <Text
                code
                copyable={false}
                data-testid="mcp-plain-token"
                style={{
                  fontFamily: 'var(--tn-font-mono)',
                  fontSize: 12.5,
                  wordBreak: 'break-all',
                  margin: 0,
                }}
              >
                {oneTimeCreatedToken.plainToken}
              </Text>
              <Button
                icon={<CopyOutlined />}
                onClick={() =>
                  void copyTextSafe(msg, oneTimeCreatedToken.plainToken, 'Đã sao chép MCP Token.')
                }
                data-testid="copy-mcp-plain-token-btn"
                style={{ flexShrink: 0 }}
              >
                Sao chép token
              </Button>
            </Flex>
          </Flex>

          <Flex vertical gap={8}>
            <Text strong>Cấu hình nhanh cho AI IDE (JSON)</Text>
            <Tabs
              activeKey={activeClient}
              onChange={(key) => setActiveClient(key as McpClientKey)}
              items={MCP_CLIENT_OPTIONS.map((option) => ({
                key: option.key,
                label: option.label,
              }))}
              style={{ marginBottom: 0 }}
            />
            <Flex justify="space-between" align="center" wrap="wrap" gap={8}>
              <Space size={8} wrap>
                <Text code style={{ fontFamily: 'var(--tn-font-mono)', fontSize: 12 }}>
                  {activeOption.fileName}
                </Text>
                <Text type="secondary" style={{ fontSize: 12 }}>
                  {activeOption.hint}
                </Text>
              </Space>
              <Button
                size="small"
                icon={<CopyOutlined />}
                onClick={() =>
                  void copyTextSafe(
                    msg,
                    activeSnippet,
                    `Đã sao chép cấu hình ${activeOption.label}.`
                  )
                }
                data-testid="copy-mcp-config-btn"
              >
                Sao chép cấu hình
              </Button>
            </Flex>
            <pre
              data-testid="mcp-config-snippet"
              style={{
                margin: 0,
                padding: 12,
                borderRadius: 8,
                backgroundColor: '#f6f5f4',
                border: '1px solid rgba(0, 0, 0, 0.09)',
                fontFamily: 'var(--tn-font-mono)',
                fontSize: 12,
                lineHeight: 1.5,
                overflowX: 'auto',
                color: '#191919',
              }}
            >
              {activeSnippet}
            </pre>
          </Flex>

          <Flex justify="flex-end">
            <Button
              type="primary"
              onClick={handleClose}
              data-testid="close-mcp-token-modal-btn"
              style={{ backgroundColor: '#0075de', borderColor: '#0075de', fontWeight: 600 }}
            >
              Đóng
            </Button>
          </Flex>
        </Flex>
      )}
    </Modal>
  )
}
