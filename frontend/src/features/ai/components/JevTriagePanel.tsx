import React from 'react'
import { Alert, Button, Card, Flex, Space, Tag, Tooltip, Typography } from 'antd'
import {
  ThunderboltOutlined,
  CheckCircleOutlined,
  WarningOutlined,
  QuestionCircleOutlined,
  SafetyCertificateOutlined,
  LoadingOutlined,
  ClockCircleOutlined,
  ReloadOutlined,
} from '@ant-design/icons'
import type { TaskTriageResponse, TriageOption } from '../types/jev.types'
import {
  formatConfidencePercent,
  getAdviceIconColor,
  getAdviceTagColor,
  isDirectAssign,
  isManualRequired,
  isOfferChoices,
} from '../utils/confidenceHelpers'

interface JevTriagePanelProps {
  triageData: TaskTriageResponse | null
  isLoading: boolean
  isDegraded: boolean
  onApplyDirect?: (suggestions: {
    domain?: string | null
    workType?: string | null
    priority?: string | null
  }) => void
  onSelectOption?: (option: TriageOption) => void
  onRefresh?: () => void
}

/** Human label for one suggestion field. */
const FIELD_LABELS: Record<string, string> = {
  domain: 'Miền kỹ thuật',
  workType: 'Loại hình',
  priority: 'Mức ưu tiên',
}

const fieldLabel = (field: string): string => FIELD_LABELS[field] ?? field

interface SourceBadgeSpec {
  label: string
  tooltip: string
  color: string
  bg: string
  border: string
}

const getDecisionSourceBadge = (source?: string | null): SourceBadgeSpec | null => {
  switch (source) {
    case 'local':
    case 'cascade-local':
      return {
        label: 'Local AI · $0',
        tooltip: 'Xử lý cục bộ bởi Student Model tự host — không tốn phí API bên thứ ba.',
        color: '#047857',
        bg: '#ecfdf5',
        border: '#a7f3d0',
      }
    case 'cascade-local-fallback':
      return {
        label: 'Local Fallback',
        tooltip: 'Jev Cloud tạm không khả dụng sau khi escalate — đang dùng kết quả từ Student Model cục bộ.',
        color: '#b45309',
        bg: '#fffbeb',
        border: '#fde68a',
      }
    case 'cascade-cloud':
      return {
        label: 'Jev Cloud',
        tooltip: 'Độ tự tin model cục bộ chưa đạt ngưỡng — hệ thống đã tự động chuyển tiếp lên Jev 1.13.',
        color: '#4338ca',
        bg: '#f2f9ff',
        border: '#cde4fc',
      }
    default:
      return null
  }
}

/**
 * Jev System 1 triage suggestions for a task (Giai đoạn 14.7 §A3).
 *
 * Styled with the Luminous Enterprise Workspace AI surface (Electric Violet `#0075de` / `#f2f9ff`)
 * using pure Ant Design components and explicit inline styles (no Tailwind utility classes).
 */
export const JevTriagePanel: React.FC<JevTriagePanelProps> = ({
  triageData,
  isLoading,
  isDegraded,
  onApplyDirect,
  onSelectOption,
  onRefresh,
}) => {
  if (isLoading) {
    return (
      <Card
        size="small"
        style={{
          borderRadius: 10,
          borderColor: '#cde4fc',
          background: 'linear-gradient(135deg, #f2f9ff 0%, #f2f9ff 100%)',
        }}
      >
        <Flex align="center" gap={8}>
          <LoadingOutlined style={{ fontSize: 14, color: '#0075de' }} />
          <Typography.Text style={{ fontSize: 12.5, color: '#5b21b6', fontWeight: 500 }}>
            Jev đang phân tích và triage thẻ...
          </Typography.Text>
        </Flex>
      </Card>
    )
  }

  if (isDegraded || triageData?.degraded) {
    return (
      <Alert
        type="warning"
        showIcon
        icon={<WarningOutlined />}
        title="Gợi ý AI tạm không khả dụng — bạn có thể tiếp tục điền thủ công."
        style={{ borderRadius: 10 }}
      />
    )
  }

  if (!triageData) {
    return null
  }

  const {
    suggestedDomain,
    suggestedWorkType,
    suggestedPriority,
    needsSecurityReview,
    confidenceScore,
    routingAdvice,
    options,
    latencyMs,
    decisionSource,
  } = triageData

  const confidencePct = formatConfidencePercent(confidenceScore)
  const sourceBadge = getDecisionSourceBadge(decisionSource)

  return (
    <Card
      data-testid="jev-triage-panel"
      size="small"
      style={{
        borderRadius: 10,
        borderColor: '#cde4fc',
        background: 'linear-gradient(180deg, #faf5ff 0%, #ffffff 100%)',
        boxShadow: '0 0 0 1px rgba(124, 58, 237, 0.06), 0 4px 12px rgba(124, 58, 237, 0.05)',
      }}
      styles={{ body: { padding: 14 } }}
    >
      <Flex vertical gap={12}>
        {/* ---- header: what this is, how sure Jev is, how long it took ---- */}
        <Flex align="center" justify="space-between" gap={8} wrap="wrap">
          <Flex align="center" gap={8} wrap="wrap">
            <div
              style={{
                width: 24,
                height: 24,
                borderRadius: 6,
                backgroundColor: '#0075de',
                color: '#ffffff',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <ThunderboltOutlined style={{ fontSize: 13 }} />
            </div>
            <Typography.Text strong style={{ fontSize: 13, color: '#191919' }}>
              Phân loại thông minh (Jev System 1)
            </Typography.Text>
            <Tag
              color={getAdviceTagColor(routingAdvice)}
              style={{ margin: 0, fontSize: 11, fontWeight: 600, borderRadius: 9999, padding: '0 8px' }}
            >
              {isDirectAssign(routingAdvice)
                ? `AI tự tin ${confidencePct}`
                : isOfferChoices(routingAdvice)
                  ? `AI gợi ý (${confidencePct})`
                  : 'Cần bạn tự chọn'}
            </Tag>
          </Flex>

          <Flex align="center" gap={6} style={{ flexShrink: 0 }}>
            {sourceBadge && (
              <Tooltip title={sourceBadge.tooltip}>
                <Tag
                  data-testid="jev-decision-source-badge"
                  style={{
                    margin: 0,
                    fontSize: 11,
                    fontWeight: 600,
                    fontFamily: 'var(--tn-font-mono, monospace)',
                    color: sourceBadge.color,
                    backgroundColor: sourceBadge.bg,
                    border: `1px solid ${sourceBadge.border}`,
                    borderRadius: 6,
                    padding: '1px 7px',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                  }}
                >
                  {sourceBadge.label}
                </Tag>
              </Tooltip>
            )}

            {latencyMs > 0 && (
              <Space
                size={4}
                style={{
                  padding: '1px 7px',
                  borderRadius: 6,
                  backgroundColor: '#f6f5f4',
                  border: '1px solid rgba(0,0,0,0.09)',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                }}
              >
                <ClockCircleOutlined style={{ fontSize: 11, color: '#615d59' }} />
                <Typography.Text
                  type="secondary"
                  style={{ fontSize: 11, fontFamily: 'var(--tn-font-mono, monospace)', fontWeight: 500 }}
                >
                  {latencyMs}ms
                </Typography.Text>
              </Space>
            )}

            {onRefresh && (
              <Tooltip title="Phân loại lại">
                <Button
                  type="text"
                  size="small"
                  icon={<ReloadOutlined style={{ fontSize: 12, color: '#615d59' }} />}
                  aria-label="Phân loại lại"
                  data-testid="jev-triage-refresh-btn"
                  onClick={onRefresh}
                  style={{ padding: '0 4px', height: 22 }}
                />
              </Tooltip>
            )}
          </Flex>
        </Flex>

        {needsSecurityReview && (
          <Alert
            type="error"
            showIcon
            icon={<SafetyCertificateOutlined />}
            title="Thẻ này có yếu tố bảo mật/dữ liệu nhạy cảm cần được rà soát."
            style={{ borderRadius: 8 }}
          />
        )}

        {/* ---- branch 1: DirectAssign (confidence >= 0.85) ---- */}
        {isDirectAssign(routingAdvice) && (
          <Flex vertical gap={10}>
            <Flex wrap="wrap" gap={8}>
              {[
                {
                  key: 'domain',
                  label: 'Miền kỹ thuật',
                  value: suggestedDomain || 'Chung',
                  color: '#0075de',
                  bg: '#f2f9ff',
                  border: '#cde4fc',
                },
                {
                  key: 'workType',
                  label: 'Loại hình',
                  value: suggestedWorkType || 'Feature',
                  color: '#0075de',
                  bg: '#f2f9ff',
                  border: '#cde4fc',
                },
                {
                  key: 'priority',
                  label: 'Mức ưu tiên',
                  value: suggestedPriority || 'Medium',
                  color: '#d97706',
                  bg: '#fffbeb',
                  border: '#fde68a',
                },
              ].map((item) => (
                <div
                  key={item.key}
                  style={{
                    flex: '1 1 110px',
                    minWidth: 'max-content',
                    padding: '8px 12px',
                    borderRadius: 8,
                    backgroundColor: '#ffffff',
                    border: `1px solid ${item.border}`,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 3,
                  }}
                >
                  <Typography.Text
                    type="secondary"
                    style={{ fontSize: 11, whiteSpace: 'nowrap', lineHeight: 1.2 }}
                  >
                    {item.label}
                  </Typography.Text>
                  <Typography.Text
                    strong
                    style={{
                      color: item.color,
                      fontSize: 12.5,
                      whiteSpace: 'nowrap',
                      lineHeight: 1.3,
                    }}
                  >
                    {item.value}
                  </Typography.Text>
                </div>
              ))}
            </Flex>

            {onApplyDirect && (
              <Button
                type="primary"
                block
                icon={<CheckCircleOutlined />}
                style={{
                  backgroundColor: '#0075de',
                  borderColor: '#0075de',
                  borderRadius: 8,
                  fontWeight: 600,
                  boxShadow: '0 2px 6px rgba(124, 58, 237, 0.25)',
                }}
                onClick={() =>
                  onApplyDirect({
                    domain: suggestedDomain,
                    workType: suggestedWorkType,
                    priority: suggestedPriority,
                  })
                }
              >
                Áp dụng toàn bộ gợi ý
              </Button>
            )}
          </Flex>
        )}

        {/* ---- branch 2: OfferChoices (0.50 <= confidence < 0.85) ---- */}
        {isOfferChoices(routingAdvice) && (
          <Flex vertical gap={8}>
            <Typography.Text style={{ fontSize: 12, color: '#615d59' }}>
              Jev đề xuất các lựa chọn tiềm năng nhất. Nhấp để chọn:
            </Typography.Text>

            <Space size={[6, 6]} wrap>
              {options.map((opt, idx) => {
                const probPct = Math.round(opt.probability * 100)
                const label = `${fieldLabel(opt.field)}: ${opt.value}`

                return (
                  <Tooltip key={`${opt.field}-${opt.value}-${idx}`} title={label}>
                    <Button
                      size="small"
                      aria-label={label}
                      style={{
                        borderRadius: 6,
                        borderColor: '#cde4fc',
                        backgroundColor: '#ffffff',
                      }}
                      onClick={() => onSelectOption?.(opt)}
                    >
                      <Space size={4}>
                        <Typography.Text type="secondary" style={{ fontSize: 10.5 }}>
                          {fieldLabel(opt.field)}
                        </Typography.Text>
                        <Typography.Text strong style={{ fontSize: 12, color: '#191919' }}>
                          {opt.value}
                        </Typography.Text>
                        {probPct > 0 && (
                          <Tag color="purple" style={{ margin: 0, fontSize: 10 }}>
                            {probPct}%
                          </Tag>
                        )}
                      </Space>
                    </Button>
                  </Tooltip>
                )
              })}
            </Space>
          </Flex>
        )}

        {/* ---- branch 3: ManualRequired (confidence < 0.50) ---- */}
        {isManualRequired(routingAdvice) && (
          <Flex align="flex-start" gap={8}>
            <QuestionCircleOutlined style={{ fontSize: 16, color: getAdviceIconColor(routingAdvice), flexShrink: 0, marginTop: 2 }} />
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              Thông tin chưa đủ để Jev tự tin phân loại. Vui lòng tự chọn nhãn ở phía trên và mức ưu tiên ở cột Thuộc tính thẻ bên phải.
            </Typography.Text>
          </Flex>
        )}
      </Flex>
    </Card>
  )
}
