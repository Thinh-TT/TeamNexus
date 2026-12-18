import React from 'react'
import { Alert, Button, Card, Flex, Space, Tag, Tooltip, Typography } from 'antd'
import {
  ThunderboltOutlined,
  CheckCircleOutlined,
  CheckOutlined,
  CloseOutlined,
  WarningOutlined,
  QuestionCircleOutlined,
  SafetyCertificateOutlined,
  LoadingOutlined,
  ClockCircleOutlined,
  ReloadOutlined,
  DatabaseOutlined,
} from '@ant-design/icons'
import type { TaskTriageResponse, TriageOption } from '../types/jev.types'
import type { TriageSkipReason } from '../hooks/useJevTriage'
import {
  formatConfidencePercent,
  getAdviceIconColor,
  getAdviceTagColor,
  isDirectAssign,
  isManualRequired,
  isOfferChoices,
} from '../utils/confidenceHelpers'
import { getTaskPriorityMeta } from '../../board/utils/taskPriority'

interface JevTriagePanelProps {
  triageData: TaskTriageResponse | null
  isLoading: boolean
  isDegraded: boolean
  isSkipped?: boolean
  skipReason?: TriageSkipReason
  isFromCache?: boolean
  currentPriority?: string | null
  attachedLabelNames?: string[]
  taxonomyAliasesByKey?: Record<string, string[]>
  isApplying?: boolean
  applyingOptionKey?: string | null
  onApplyDirect?: (suggestions: {
    domain?: string | null
    workType?: string | null
    priority?: string | null
  }) => void
  onSelectOption?: (option: TriageOption) => void
  onRefresh?: () => void
  onManualTrigger?: () => void
  onDismiss?: () => void
}

/** Human label for one suggestion field. */
const FIELD_LABELS: Record<string, string> = {
  domain: 'Miền kỹ thuật',
  workType: 'Loại hình',
  priority: 'Mức ưu tiên',
}

const FIELD_ORDER = ['domain', 'workType', 'priority'] as const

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
        bg: '#eef2ff',
        border: '#c7d2fe',
      }
    default:
      return null
  }
}

function getSkipMeta(skipReason?: TriageSkipReason): {
  tagLabel: string
  tagColor: string
  buttonLabel: string
  hint: string
} {
  switch (skipReason) {
    case 'done':
      return {
        tagLabel: 'Thẻ đã hoàn thành',
        tagColor: 'success',
        buttonLabel: 'Phân loại với Jev',
        hint: 'Bỏ qua phân loại tự động cho thẻ đã xong.',
      }
    case 'already_classified':
      return {
        tagLabel: 'Đã phân loại đủ',
        tagColor: 'blue',
        buttonLabel: 'Phân loại lại',
        hint: 'Thẻ đã có đủ miền kỹ thuật, loại hình và mức ưu tiên.',
      }
    case 'dismissed':
    default:
      return {
        tagLabel: 'Đã tạm ẩn gợi ý',
        tagColor: 'default',
        buttonLabel: 'Phân loại với Jev',
        hint: 'Gợi ý Jev đang được tạm ẩn cho thẻ này.',
      }
  }
}

function matchesLabelName(
  candidate: string | null | undefined,
  attachedLabelNames: string[] | undefined,
  aliasesByKey?: Record<string, string[]>
): boolean {
  if (!candidate || !attachedLabelNames || attachedLabelNames.length === 0) {
    return false
  }
  const normalizedTarget = candidate.trim().toLowerCase()
  const aliases = aliasesByKey?.[normalizedTarget] ?? [normalizedTarget]
  return attachedLabelNames.some((name) => {
    const lower = name.trim().toLowerCase()
    return lower === normalizedTarget || aliases.includes(lower)
  })
}

/**
 * Jev System 1 triage suggestions for a task (Giai đoạn 14.7 §A3, tối ưu Giai đoạn 17).
 *
 * Styled with the Luminous Enterprise Workspace AI surface using pure Ant Design components
 * and explicit inline styles (no Tailwind utility classes).
 */
export const JevTriagePanel: React.FC<JevTriagePanelProps> = ({
  triageData,
  isLoading,
  isDegraded,
  isSkipped = false,
  skipReason = null,
  isFromCache = false,
  currentPriority,
  attachedLabelNames,
  taxonomyAliasesByKey,
  isApplying = false,
  applyingOptionKey = null,
  onApplyDirect,
  onSelectOption,
  onRefresh,
  onManualTrigger,
  onDismiss,
}) => {
  if (isLoading) {
    return (
      <Card
        size="small"
        style={{
          borderRadius: 10,
          borderColor: '#ddd6fe',
          background: 'linear-gradient(135deg, #f5f3ff 0%, #eef2ff 100%)',
        }}
      >
        <Flex align="center" gap={8}>
          <LoadingOutlined style={{ fontSize: 14, color: '#7c3aed' }} />
          <Typography.Text style={{ fontSize: 12.5, color: '#5b21b6', fontWeight: 500 }}>
            Jev đang phân tích và phân loại thẻ...
          </Typography.Text>
        </Flex>
      </Card>
    )
  }

  if (isSkipped && !triageData && !isDegraded) {
    const meta = getSkipMeta(skipReason)
    const triggerFn = onManualTrigger ?? onRefresh

    return (
      <Card
        data-testid="jev-triage-skipped"
        size="small"
        style={{
          borderRadius: 10,
          borderColor: 'rgba(0, 0, 0, 0.09)',
          backgroundColor: '#f8fafc',
        }}
        styles={{ body: { padding: '10px 14px' } }}
      >
        <Flex align="center" justify="space-between" gap={8} wrap="wrap">
          <Flex align="center" gap={8} wrap="wrap">
            <div
              style={{
                width: 22,
                height: 22,
                borderRadius: 6,
                backgroundColor: '#f5f3ff',
                color: '#7c3aed',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <ThunderboltOutlined style={{ fontSize: 12 }} />
            </div>
            <Typography.Text strong style={{ fontSize: 12.5, color: '#191919' }}>
              Phân loại thông minh (Jev System 1)
            </Typography.Text>
            <Tooltip title={meta.hint}>
              <Tag
                color={meta.tagColor}
                style={{
                  margin: 0,
                  fontSize: 11,
                  fontWeight: 600,
                  borderRadius: 9999,
                  padding: '0 8px',
                  whiteSpace: 'nowrap',
                }}
              >
                {meta.tagLabel}
              </Tag>
            </Tooltip>
          </Flex>

          {triggerFn && (
            <Button
              size="small"
              icon={<ThunderboltOutlined />}
              data-testid="jev-triage-manual-trigger-btn"
              onClick={triggerFn}
              style={{
                borderRadius: 6,
                borderColor: '#ddd6fe',
                backgroundColor: '#f5f3ff',
                color: '#6d28d9',
                fontWeight: 500,
                fontSize: 12,
                whiteSpace: 'nowrap',
              }}
            >
              {meta.buttonLabel}
            </Button>
          )}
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
        action={
          onRefresh ? (
            <Button size="small" onClick={onRefresh}>
              Thử lại
            </Button>
          ) : undefined
        }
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
  const hasTaskStateContext =
    attachedLabelNames !== undefined || currentPriority !== undefined

  const domainAlreadyApplied = matchesLabelName(
    suggestedDomain,
    attachedLabelNames,
    taxonomyAliasesByKey
  )
  const workTypeAlreadyApplied = matchesLabelName(
    suggestedWorkType,
    attachedLabelNames,
    taxonomyAliasesByKey
  )
  const priorityAlreadyApplied = Boolean(
    suggestedPriority &&
      currentPriority &&
      suggestedPriority.trim().toLowerCase() === currentPriority.trim().toLowerCase()
  )

  const allDirectApplied =
    hasTaskStateContext &&
    (!suggestedDomain || domainAlreadyApplied) &&
    (!suggestedWorkType || workTypeAlreadyApplied) &&
    (!suggestedPriority || priorityAlreadyApplied) &&
    Boolean(suggestedDomain || suggestedWorkType || suggestedPriority)

  const groupedFields = [
    ...FIELD_ORDER.filter((field) => options.some((opt) => opt.field === field)),
    ...Array.from(new Set(options.map((opt) => opt.field))).filter(
      (field) => !(FIELD_ORDER as readonly string[]).includes(field)
    ),
  ]

  const isOptionSelected = (opt: TriageOption): boolean => {
    if (opt.field === 'priority') {
      return Boolean(
        currentPriority &&
          opt.value.trim().toLowerCase() === currentPriority.trim().toLowerCase()
      )
    }
    return matchesLabelName(opt.value, attachedLabelNames, taxonomyAliasesByKey)
  }

  return (
    <Card
      data-testid="jev-triage-panel"
      size="small"
      style={{
        borderRadius: 10,
        borderColor: '#ddd6fe',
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
                background: 'linear-gradient(135deg, #7c3aed 0%, #4f46e5 100%)',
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

            {isFromCache ? (
              <Tooltip title="Đọc từ bộ nhớ đệm — 0ms và không gọi lại API AI.">
                <Space
                  size={4}
                  data-testid="jev-triage-cache-badge"
                  style={{
                    padding: '1px 7px',
                    borderRadius: 6,
                    backgroundColor: '#f1f5f9',
                    border: '1px solid rgba(0,0,0,0.09)',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                  }}
                >
                  <DatabaseOutlined style={{ fontSize: 11, color: '#475569' }} />
                  <Typography.Text
                    type="secondary"
                    style={{ fontSize: 11, fontWeight: 500, color: '#475569' }}
                  >
                    Đã lưu
                  </Typography.Text>
                </Space>
              </Tooltip>
            ) : (
              latencyMs > 0 && (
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
              )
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

            {onDismiss && (
              <Tooltip title="Ẩn gợi ý cho thẻ này">
                <Button
                  type="text"
                  size="small"
                  icon={<CloseOutlined style={{ fontSize: 11, color: '#615d59' }} />}
                  aria-label="Ẩn gợi ý"
                  data-testid="jev-triage-dismiss-btn"
                  onClick={onDismiss}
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
                  color: '#6d28d9',
                  border: domainAlreadyApplied ? '#6ee7b7' : '#ddd6fe',
                  applied: domainAlreadyApplied,
                },
                {
                  key: 'workType',
                  label: 'Loại hình',
                  value: suggestedWorkType || 'Feature',
                  color: '#6d28d9',
                  border: workTypeAlreadyApplied ? '#6ee7b7' : '#ddd6fe',
                  applied: workTypeAlreadyApplied,
                },
                {
                  key: 'priority',
                  label: 'Mức ưu tiên',
                  value:
                    getTaskPriorityMeta(suggestedPriority || 'Medium')?.label ??
                    (suggestedPriority || 'Trung bình'),
                  color: '#d97706',
                  border: priorityAlreadyApplied ? '#6ee7b7' : '#fde68a',
                  applied: priorityAlreadyApplied,
                },
              ].map((item) => (
                <div
                  key={item.key}
                  style={{
                    flex: '1 1 110px',
                    minWidth: 'max-content',
                    padding: '8px 12px',
                    borderRadius: 8,
                    backgroundColor: item.applied ? '#f0fdf4' : '#ffffff',
                    border: `1px solid ${item.border}`,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 3,
                  }}
                >
                  <Flex align="center" justify="space-between" gap={6}>
                    <Typography.Text
                      type="secondary"
                      style={{ fontSize: 11, whiteSpace: 'nowrap', lineHeight: 1.2 }}
                    >
                      {item.label}
                    </Typography.Text>
                    {item.applied && (
                      <Typography.Text
                        style={{
                          fontSize: 10.5,
                          color: '#059669',
                          fontWeight: 600,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        ✓ Đã có
                      </Typography.Text>
                    )}
                  </Flex>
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
                loading={isApplying}
                disabled={allDirectApplied}
                data-testid="jev-triage-apply-all-btn"
                icon={<CheckCircleOutlined />}
                style={{
                  background: allDirectApplied
                    ? undefined
                    : 'linear-gradient(135deg, #7c3aed 0%, #4f46e5 100%)',
                  borderColor: allDirectApplied ? undefined : '#7c3aed',
                  borderRadius: 8,
                  fontWeight: 600,
                  boxShadow: allDirectApplied ? 'none' : '0 2px 6px rgba(124, 58, 237, 0.25)',
                }}
                onClick={() =>
                  onApplyDirect({
                    domain: suggestedDomain,
                    workType: suggestedWorkType,
                    priority: suggestedPriority,
                  })
                }
              >
                {allDirectApplied ? 'Đã áp dụng đầy đủ gợi ý' : 'Áp dụng toàn bộ gợi ý'}
              </Button>
            )}
          </Flex>
        )}

        {/* ---- branch 2: OfferChoices (0.50 <= confidence < 0.85) ---- */}
        {isOfferChoices(routingAdvice) && (
          <Flex vertical gap={8}>
            <Typography.Text style={{ fontSize: 12, color: '#615d59' }}>
              Jev đề xuất các lựa chọn tiềm năng nhất. Nhấp để gắn hoặc bỏ chọn:
            </Typography.Text>

            <Flex vertical gap={6}>
              {groupedFields.map((field) => {
                const fieldOptions = options.filter((opt) => opt.field === field)
                return (
                  <Flex key={field} align="center" gap={8} wrap="wrap">
                    <Typography.Text
                      type="secondary"
                      style={{
                        fontSize: 11.5,
                        fontWeight: 600,
                        minWidth: 88,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {fieldLabel(field)}:
                    </Typography.Text>
                    <Space size={[6, 6]} wrap>
                      {fieldOptions.map((opt, idx) => {
                        const probPct = Math.round(opt.probability * 100)
                        const displayValue =
                          opt.field === 'priority'
                            ? (getTaskPriorityMeta(opt.value)?.label ?? opt.value)
                            : opt.value
                        const label = `${fieldLabel(opt.field)}: ${displayValue}`
                        const selected = isOptionSelected(opt)
                        const optionKey = `${opt.field}:${opt.value}`
                        const optionLoading = applyingOptionKey === optionKey
                        const tooltipTitle = selected
                          ? opt.field === 'priority'
                            ? `${label} (đang áp dụng)`
                            : `${label} — nhấp để gỡ nhãn`
                          : `${label} — nhấp để áp dụng`

                        return (
                          <Tooltip key={`${opt.field}-${opt.value}-${idx}`} title={tooltipTitle}>
                            <Button
                              size="small"
                              loading={optionLoading}
                              aria-label={label}
                              aria-pressed={selected}
                              data-testid={`jev-option-${opt.field}-${opt.value}`}
                              style={{
                                borderRadius: 6,
                                borderColor: selected ? '#6d28d9' : '#ddd6fe',
                                backgroundColor: selected ? '#f5f3ff' : '#ffffff',
                              }}
                              onClick={() => onSelectOption?.(opt)}
                            >
                              <Space size={4}>
                                {selected && (
                                  <CheckOutlined style={{ fontSize: 11, color: '#6d28d9' }} />
                                )}
                                <Typography.Text
                                  strong
                                  style={{
                                    fontSize: 12,
                                    color: selected ? '#5b21b6' : '#191919',
                                  }}
                                >
                                  {displayValue}
                                </Typography.Text>
                                {probPct > 0 && (
                                  <Tag
                                    color={selected ? 'geekblue' : 'purple'}
                                    style={{ margin: 0, fontSize: 10 }}
                                  >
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
                )
              })}
            </Flex>
          </Flex>
        )}

        {/* ---- branch 3: ManualRequired (confidence < 0.50) ---- */}
        {isManualRequired(routingAdvice) && (
          <Flex align="flex-start" gap={8}>
            <QuestionCircleOutlined
              style={{
                fontSize: 16,
                color: getAdviceIconColor(routingAdvice),
                flexShrink: 0,
                marginTop: 2,
              }}
            />
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              Thông tin chưa đủ để Jev tự tin phân loại. Vui lòng tự chọn nhãn ở phía trên và mức ưu tiên ở cột Thuộc tính thẻ bên phải.
            </Typography.Text>
          </Flex>
        )}
      </Flex>
    </Card>
  )
}
