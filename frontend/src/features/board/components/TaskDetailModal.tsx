import React, { useEffect, useMemo, useState } from 'react'
import {
  CalendarOutlined,
  CheckCircleFilled,
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
  FlagOutlined,
  GithubOutlined,
  LinkOutlined,
  LoadingOutlined,
  PlusOutlined,
  RobotOutlined,
  SendOutlined,
  TagOutlined,
  UserOutlined,
} from '@ant-design/icons'
import {
  Avatar,
  Badge,
  Button,
  Card,
  Col,
  ColorPicker,
  DatePicker,
  Divider,
  Dropdown,
  Flex,
  Form,
  Input,
  Mentions,
  type MenuProps,
  Modal,
  Popconfirm,
  Row,
  Segmented,
  Select,
  Space,
  Tabs,
  Tag,
  Tooltip,
  Typography,
  message,
} from 'antd'
import dayjs from 'dayjs'
import { useAuth } from '../../auth/hooks/useAuth'
import { boardApi } from '../services/boardApi'
import {
  GITHUB_BOT_USER_ID,
  formatTaskCode,
  getExternalLinkStateMeta,
} from '../utils/externalLinkHelpers'
import { isSafeHref, renderMarkdown } from '../utils/markdown'
import { extractMentionUserIds } from '../utils/mentionUtils'
import type {
  ColumnResponse,
  CommentResponse,
  CreateCommentRequest,
  CreateLabelRequest,
  LabelResponse,
  TaskResponse,
  UpdateTaskRequest,
  WorkspaceMemberResponse,
} from '../types/board.types'
import { useWorkspaceMembers } from '../hooks/useWorkspaceMembers'
import { useBoardStore } from '../stores/boardStore'
import { AgentRunPanel, AttachmentList, useAgentRuns } from '../../ai'
import { AiChatPanel } from '../../ai/components/AiChatPanel'
import { JevTriagePanel } from '../../ai/components/JevTriagePanel'
import { AssigneeSuggestion } from '../../ai/components/AssigneeSuggestion'
import { type TriageSkipReason, useJevTriage } from '../../ai/hooks/useJevTriage'
import { jevApi } from '../../ai/services/jevApi'
import { useTriageCacheStore } from '../../ai/store/useTriageCacheStore'
import type { ApplyTaskTriageRequest, TriageOption } from '../../ai/types/jev.types'

interface TaskDetailModalProps {
  task: TaskResponse | null
  columns: ColumnResponse[]
  workspaceLabels: LabelResponse[]
  workspaceId?: string
  workspaceMembers?: WorkspaceMemberResponse[]
  isManagerOrAdmin?: boolean
  open: boolean
  onClose: () => void
  onUpdateTask: (taskId: string, data: UpdateTaskRequest) => Promise<unknown>
  onMoveTask: (
    taskId: string,
    sourceColId: string,
    destColId: string,
    position: number
  ) => Promise<unknown>
  onDeleteTask: (taskId: string) => Promise<unknown>
  onCreateLabel: (data: CreateLabelRequest) => Promise<LabelResponse | undefined>
  onAttachLabel: (taskId: string, labelId: string) => Promise<unknown>
  onDetachLabel: (taskId: string, labelId: string) => Promise<unknown>
  onApplyTriage?: (taskId: string, data: ApplyTaskTriageRequest) => Promise<TaskResponse | undefined>
  onRefreshBoard?: () => void
}

const DEFAULT_DOMAIN_ALIASES: Record<string, string[]> = {
  backend: ['backend'],
  frontend: ['frontend'],
  devops: ['devops', 'devops / infra'],
  database: ['database'],
  mobile: ['mobile'],
  'ui/ux': ['ui/ux'],
  'qa/testing': ['qa/testing', 'qa / testing'],
}

const DEFAULT_WORK_TYPE_ALIASES: Record<string, string[]> = {
  feature: ['feature'],
  bug: ['bug'],
  refactor: ['refactor'],
  techdebt: ['techdebt', 'tech debt'],
  security: ['security'],
  documentation: ['documentation'],
}

const DEFAULT_TAXONOMY_COLORS: Record<string, string> = {
  backend: '#1677FF',
  frontend: '#722ED1',
  devops: '#13C2C2',
  database: '#FA8C16',
  mobile: '#EB2F96',
  'ui/ux': '#A0D911',
  'qa/testing': '#FAAD14',
  feature: '#1677FF',
  bug: '#FF4D4F',
  refactor: '#13C2C2',
  techdebt: '#FA8C16',
  security: '#CF1322',
  documentation: '#8C8C8C',
}

const PRESET_LABEL_COLORS = [
  '#ef4444',
  '#f97316',
  '#f59e0b',
  '#10b981',
  '#06b6d4',
  '#3b82f6',
  '#0075de',
  '#8b5cf6',
  '#ec4899',
  '#615d59',
]

export const TaskDetailModal: React.FC<TaskDetailModalProps> = ({
  task,
  columns,
  workspaceLabels,
  workspaceId,
  workspaceMembers,
  isManagerOrAdmin = false,
  open,
  onClose,
  onUpdateTask,
  onMoveTask,
  onDeleteTask,
  onCreateLabel,
  onAttachLabel,
  onDetachLabel,
  onApplyTriage,
  onRefreshBoard,
}) => {
  const { user } = useAuth()
  const [form] = Form.useForm()

  const { members: fetchedMembers, refetch: refetchMembers } = useWorkspaceMembers(
    workspaceMembers ? undefined : workspaceId
  )
  const members = workspaceMembers || fetchedMembers

  const {
    currentRun,
    runDetail,
    loading: agentLoading,
    actionLoading: agentActionLoading,
    fetchRuns,
    startRun,
    rerun,
    cancelRun,
  } = useAgentRuns({ taskId: task?.id, autoFetch: open && !!task?.id })

  // Comments state
  const [comments, setComments] = useState<CommentResponse[]>([])
  const [loadingComments, setLoadingComments] = useState(false)
  const [newCommentContent, setNewCommentContent] = useState('')
  const [isSubmittingComment, setIsSubmittingComment] = useState(false)
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null)
  const [editingCommentContent, setEditingCommentContent] = useState('')

  // New label inline form state
  const [isCreatingLabel, setIsCreatingLabel] = useState(false)
  const [newLabelName, setNewLabelName] = useState('')
  const [newLabelColor, setNewLabelColor] = useState('#0075de')

  const refreshComments = async () => {
    if (!task?.id) return
    try {
      const data = await boardApi.getComments(task.id)
      setComments(data)
    } catch {
      // ignore
    }
  }

  // Description tab mode (Soạn vs Xem trước)
  const [descMode, setDescMode] = useState<'write' | 'preview'>('write')
  const [isApplyingTriage, setIsApplyingTriage] = useState(false)
  const [applyingOptionKey, setApplyingOptionKey] = useState<string | null>(null)

  const titleWatch = Form.useWatch('title', form)
  const descriptionWatch = Form.useWatch('description', form)

  const cachedTaxonomy = useTriageCacheStore((s) =>
    workspaceId ? s.taxonomiesByWorkspace[workspaceId] : undefined
  )
  const setWorkspaceTaxonomies = useTriageCacheStore((s) => s.setWorkspaceTaxonomies)
  const isTaskDismissed = useTriageCacheStore((s) => s.isTaskDismissed)

  useEffect(() => {
    if (!open || !workspaceId || cachedTaxonomy) return
    let active = true
    jevApi
      .getTaxonomies?.(workspaceId)
      ?.then((data) => {
        if (active && data) {
          setWorkspaceTaxonomies(workspaceId, data)
        }
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [open, workspaceId, cachedTaxonomy, setWorkspaceTaxonomies])

  const { domainAliasSet, workTypeAliasSet, taxonomyAliasesByKey, taxonomyColorByKey } =
    useMemo(() => {
      const domainSet = new Set<string>()
      const workTypeSet = new Set<string>()
      const aliases: Record<string, string[]> = {}
      const colors: Record<string, string> = { ...DEFAULT_TAXONOMY_COLORS }

      if (cachedTaxonomy) {
        for (const d of cachedTaxonomy.domains) {
          const k = d.key.trim().toLowerCase()
          const l = d.label.trim().toLowerCase()
          const list = Array.from(new Set([k, l]))
          domainSet.add(k)
          domainSet.add(l)
          aliases[k] = list
          aliases[l] = list
          if (d.colorHex) {
            colors[k] = d.colorHex
            colors[l] = d.colorHex
          }
        }
        for (const w of cachedTaxonomy.workTypes) {
          const k = w.key.trim().toLowerCase()
          const l = w.label.trim().toLowerCase()
          const list = Array.from(new Set([k, l]))
          workTypeSet.add(k)
          workTypeSet.add(l)
          aliases[k] = list
          aliases[l] = list
          if (w.colorHex) {
            colors[k] = w.colorHex
            colors[l] = w.colorHex
          }
        }
      } else {
        for (const [key, list] of Object.entries(DEFAULT_DOMAIN_ALIASES)) {
          list.forEach((alias) => domainSet.add(alias))
          aliases[key] = list
          list.forEach((alias) => {
            aliases[alias] = list
          })
        }
        for (const [key, list] of Object.entries(DEFAULT_WORK_TYPE_ALIASES)) {
          list.forEach((alias) => workTypeSet.add(alias))
          aliases[key] = list
          list.forEach((alias) => {
            aliases[alias] = list
          })
        }
      }

      return {
        domainAliasSet: domainSet,
        workTypeAliasSet: workTypeSet,
        taxonomyAliasesByKey: aliases,
        taxonomyColorByKey: colors,
      }
    }, [cachedTaxonomy])

  const currentColumn = columns.find((c) => c.id === task?.columnId)
  const isDoneColumn = Boolean(currentColumn?.isDone)
  const effectiveTitle = titleWatch !== undefined ? titleWatch : (task?.title || '')
  const effectiveDescription =
    descriptionWatch !== undefined ? descriptionWatch : task?.description

  const attachedLabelNames = useMemo(
    () => (task?.labels ?? []).map((l) => l.name),
    [task?.labels]
  )

  const hasDomainLabel = Boolean(
    task?.labels?.some((l) => domainAliasSet.has(l.name.trim().toLowerCase()))
  )
  const hasWorkTypeLabel = Boolean(
    task?.labels?.some((l) => workTypeAliasSet.has(l.name.trim().toLowerCase()))
  )
  const isFullyClassified = Boolean(task?.priority) && hasDomainLabel && hasWorkTypeLabel

  const skipReason: TriageSkipReason = !open || !task
    ? null
    : isDoneColumn
      ? 'done'
      : isFullyClassified
        ? 'already_classified'
        : isTaskDismissed(task.id, effectiveTitle, effectiveDescription)
          ? 'dismissed'
          : null

  const {
    triageData,
    isLoading: isTriageLoading,
    isDegraded: isTriageDegraded,
    isFromCache: isTriageFromCache,
    isSkipped: isTriageSkipped,
    reset: resetTriage,
    dismissTriage,
    triggerTriage,
  } = useJevTriage({
    boardId: task?.boardId || '',
    taskId: task?.id,
    title: effectiveTitle,
    description: effectiveDescription,
    enabled: open && Boolean(task?.boardId),
    skipReason,
  })

  // Sync task data into form
  useEffect(() => {
    if (!task || !open) return

    form.setFieldsValue({
      title: task.title,
      description: task.description || '',
      columnId: task.columnId,
      priority: task.priority || null,
      dueDate: task.dueDate ? dayjs(task.dueDate) : null,
    })
  }, [
    task?.id,
    task?.title,
    task?.description,
    task?.columnId,
    task?.priority,
    task?.dueDate,
    open,
    form,
    task,
  ])

  // Fetch comments only when opening a card or switching to another card
  useEffect(() => {
    const currentTaskId = task?.id
    if (!currentTaskId || !open) return

    let ignore = false
    const fetchComments = async () => {
      setLoadingComments(true)
      try {
        const data = await boardApi.getComments(currentTaskId)
        if (!ignore) setComments(data)
      } catch {
        if (!ignore) message.error('Không thể tải bình luận')
      } finally {
        if (!ignore) setLoadingComments(false)
      }
    }

    fetchComments()

    return () => {
      ignore = true
    }
  }, [task?.id, open])

  // Sync real-time comment events (Added / Updated / Deleted) while modal is open
  useEffect(() => {
    const currentTaskId = task?.id
    if (!open || !currentTaskId) return

    let lastSeq = useBoardStore.getState().lastCommentEvent?.seq ?? 0
    return useBoardStore.subscribe((state) => {
      const evt = state.lastCommentEvent
      if (!evt || evt.seq <= lastSeq) return
      lastSeq = evt.seq

      if (evt.taskId !== currentTaskId) return

      if (evt.type === 'added' && evt.comment) {
        const incoming = evt.comment
        setComments((prev) =>
          prev.some((c) => c.id === incoming.id)
            ? prev.map((c) => (c.id === incoming.id ? incoming : c))
            : [...prev, incoming]
        )
      } else if (evt.type === 'updated' && evt.comment) {
        const updated = evt.comment
        setComments((prev) => prev.map((c) => (c.id === updated.id ? updated : c)))
      } else if (evt.type === 'deleted' && evt.commentId) {
        const deletedId = evt.commentId
        setComments((prev) => prev.filter((c) => c.id !== deletedId))
      }
    })
  }, [open, task?.id])

  if (!task) return null

  const handleSaveMetadata = async () => {
    try {
      const values = await form.validateFields()

      const updateData: UpdateTaskRequest = {
        title: values.title.trim(),
        description: values.description ? values.description.trim() : null,
        priority: values.priority || null,
        dueDate: values.dueDate ? values.dueDate.toISOString() : null,
        assigneeId: task.assigneeId,
      }

      await onUpdateTask(task.id, updateData)

      // Check if column was changed
      if (values.columnId && values.columnId !== task.columnId) {
        await onMoveTask(task.id, task.columnId, values.columnId, 0)
      }
    } catch {
      // Form validation error
    }
  }

  const handleAssigneeChange = async (newAssigneeId: string | null) => {
    if (!task) return
    const wasAiAgent = task.assigneeIsAiAgent
    const values = form.getFieldsValue()
    const updateData: UpdateTaskRequest = {
      title: values.title ? values.title.trim() : task.title,
      description: values.description ? values.description.trim() : task.description,
      priority: values.priority || task.priority,
      dueDate: values.dueDate ? values.dueDate.toISOString() : task.dueDate,
      assigneeId: newAssigneeId,
    }

    await onUpdateTask(task.id, updateData)

    const selectedMember = members.find((m) => m.userId === newAssigneeId)
    const isNowAgent = selectedMember?.memberType === 'ai_agent'
    if (wasAiAgent !== isNowAgent || isNowAgent) {
      refetchMembers()
      onRefreshBoard?.()
    }
  }

  // ---- Comment Handlers ----
  const handleAddComment = async () => {
    const trimmed = newCommentContent.trim()
    if (!trimmed) return

    setIsSubmittingComment(true)
    try {
      const mentionUserIds = extractMentionUserIds(newCommentContent, members, user?.id)
      const req: CreateCommentRequest = {
        content: trimmed,
        mentionUserIds: mentionUserIds.length > 0 ? mentionUserIds : undefined,
      }
      const newComment = await boardApi.createComment(task.id, req)
      setComments((prev) =>
        prev.some((c) => c.id === newComment.id)
          ? prev.map((c) => (c.id === newComment.id ? newComment : c))
          : [...prev, newComment]
      )
      setNewCommentContent('')
      message.success('Đã gửi bình luận')
    } catch {
      message.error('Gửi bình luận thất bại')
    } finally {
      setIsSubmittingComment(false)
    }
  }

  const handleUpdateComment = async (commentId: string) => {
    const trimmed = editingCommentContent.trim()
    if (!trimmed) return

    try {
      const updated = await boardApi.updateComment(task.id, commentId, { content: trimmed })
      setComments((prev) => prev.map((c) => (c.id === commentId ? updated : c)))
      setEditingCommentId(null)
      message.success('Đã sửa bình luận')
    } catch {
      message.error('Sửa bình luận thất bại')
    }
  }

  const handleDeleteComment = async (commentId: string) => {
    try {
      await boardApi.deleteComment(task.id, commentId)
      setComments((prev) => prev.filter((c) => c.id !== commentId))
      message.success('Đã xoá bình luận')
    } catch {
      message.error('Xoá bình luận thất bại')
    }
  }

  // ---- Label Handlers ----
  const handleQuickCreateLabel = async () => {
    if (!newLabelName.trim()) return
    try {
      const created = await onCreateLabel({
        name: newLabelName.trim(),
        color: newLabelColor,
      })
      if (created) {
        await onAttachLabel(task.id, created.id)
      }
      setNewLabelName('')
      setIsCreatingLabel(false)
    } catch {
      // Handled in hook
    }
  }

  const unattachedLabels = workspaceLabels.filter(
    (wl) => !task.labels.some((tl) => tl.id === wl.id)
  )

  const labelMenuItems: MenuProps['items'] = [
    ...unattachedLabels.map((lbl) => ({
      key: lbl.id,
      label: (
        <Flex align="center" gap={8}>
          <div
            style={{
              width: 12,
              height: 12,
              borderRadius: 3,
              backgroundColor: lbl.color,
            }}
          />
          <span>{lbl.name}</span>
        </Flex>
      ),
      onClick: () => onAttachLabel(task.id, lbl.id),
    })),
    ...(isManagerOrAdmin
      ? [
          ...(unattachedLabels.length > 0 ? [{ type: 'divider' as const }] : []),
          {
            key: 'create_new_label',
            icon: <PlusOutlined />,
            label: 'Tạo nhãn mới',
            onClick: () => setIsCreatingLabel(true),
          },
        ]
      : unattachedLabels.length === 0
        ? [
            {
              key: 'no_labels',
              disabled: true,
              label: 'Không còn nhãn nào để gắn',
            },
          ]
        : []),
  ]

  const isInReviewColumn = Boolean(currentColumn?.isInReview)
  const currentColumnName = currentColumn?.name ?? 'Kanban'
  const taskCode = formatTaskCode(task.taskNumber)

  const findAttachedLabelForCandidate = (candidate: string) => {
    const lower = candidate.trim().toLowerCase()
    const aliases = taxonomyAliasesByKey[lower] ?? [lower]
    return task.labels?.find((lbl) => {
      const lblLower = lbl.name.trim().toLowerCase()
      return lblLower === lower || aliases.includes(lblLower)
    })
  }

  const applyTriageSuggestions = async (
    payload: ApplyTaskTriageRequest,
    successMessage: string
  ) => {
    if (onApplyTriage) {
      const updated = await onApplyTriage(task.id, payload)
      if (payload.priority) {
        form.setFieldValue('priority', updated?.priority ?? payload.priority)
      }
      message.success(successMessage)
      return
    }

    // Fallback when TaskDetailModal is rendered standalone (e.g. unit tests without BoardView).
    if (
      payload.priority &&
      payload.priority.trim().toLowerCase() !== (task.priority ?? '').trim().toLowerCase()
    ) {
      form.setFieldValue('priority', payload.priority)
      const values = form.getFieldsValue()
      await onUpdateTask(task.id, {
        title: (values.title || task.title).trim(),
        description: values.description ? values.description.trim() : task.description,
        priority: payload.priority as UpdateTaskRequest['priority'],
        dueDate: values.dueDate ? values.dueDate.toISOString() : task.dueDate,
        assigneeId: task.assigneeId,
      })
    }

    const requestedNames = [payload.domain, payload.workType].filter(
      (v): v is string => Boolean(v && v.trim())
    )
    for (const rawName of requestedNames) {
      const trimmed = rawName.trim()
      if (findAttachedLabelForCandidate(trimmed)) continue

      const lower = trimmed.toLowerCase()
      const aliases = taxonomyAliasesByKey[lower] ?? [lower]
      let targetLabel = workspaceLabels.find((wl) => {
        const wlLower = wl.name.trim().toLowerCase()
        return wlLower === lower || aliases.includes(wlLower)
      })

      if (!targetLabel) {
        const color = taxonomyColorByKey[lower] ?? '#0075DE'
        targetLabel = await onCreateLabel({ name: trimmed, color })
      }

      if (targetLabel) {
        await onAttachLabel(task.id, targetLabel.id)
      }
    }

    message.success(successMessage)
  }

  const handleApplyDirectTriage = async (sug: {
    domain?: string | null
    workType?: string | null
    priority?: string | null
  }) => {
    const payload: ApplyTaskTriageRequest = {}
    const appliedParts: string[] = []

    if (sug.domain && !findAttachedLabelForCandidate(sug.domain)) {
      payload.domain = sug.domain
      appliedParts.push(sug.domain)
    }
    if (sug.workType && !findAttachedLabelForCandidate(sug.workType)) {
      payload.workType = sug.workType
      appliedParts.push(sug.workType)
    }
    if (
      sug.priority &&
      sug.priority.trim().toLowerCase() !== (task.priority ?? '').trim().toLowerCase()
    ) {
      payload.priority = sug.priority
      appliedParts.push(`Ưu tiên ${sug.priority}`)
    }

    if (appliedParts.length === 0) {
      message.info('Thẻ đã có đầy đủ các gợi ý này.')
      return
    }

    setIsApplyingTriage(true)
    try {
      await applyTriageSuggestions(payload, `Đã áp dụng: ${appliedParts.join(', ')}`)
    } finally {
      setIsApplyingTriage(false)
    }
  }

  const handleSelectTriageOption = async (opt: TriageOption) => {
    const optionKey = `${opt.field}:${opt.value}`
    setApplyingOptionKey(optionKey)
    try {
      if (opt.field === 'priority') {
        if (opt.value.trim().toLowerCase() === (task.priority ?? '').trim().toLowerCase()) {
          message.info(`Mức ưu tiên hiện tại đã là ${opt.value}.`)
          return
        }
        await applyTriageSuggestions(
          { priority: opt.value },
          `Đã chọn mức ưu tiên: ${opt.value}`
        )
        return
      }

      if (opt.field === 'domain' || opt.field === 'workType') {
        const existingAttached = findAttachedLabelForCandidate(opt.value)
        if (existingAttached) {
          await onDetachLabel(task.id, existingAttached.id)
          return
        }

        await applyTriageSuggestions(
          opt.field === 'domain' ? { domain: opt.value } : { workType: opt.value },
          `Đã gắn nhãn: ${opt.value}`
        )
      }
    } finally {
      setApplyingOptionKey(null)
    }
  }

  const handleCopyTaskCode = async () => {
    if (!taskCode) return

    if (!navigator.clipboard?.writeText) {
      // Optional chaining alone would await `undefined` and report a false success (review 15.5 F2).
      message.error('Trình duyệt không cho phép sao chép — hãy bôi đen mã và sao chép thủ công.')
      return
    }

    try {
      await navigator.clipboard.writeText(taskCode)
      message.success(`Đã sao chép mã ${taskCode}`)
    } catch {
      message.error('Không thể sao chép mã công việc')
    }
  }

  return (
    <Modal
      open={open}
      onCancel={() => {
        setDescMode('write')
        resetTriage()
        form.resetFields()
        onClose()
      }}
      width={880}
      style={{ top: 28 }}
      footer={null}
      destroyOnHidden
    >
      <Form form={form} layout="vertical" onFinish={handleSaveMetadata}>
        {/* Top Context Breadcrumb Bar (Stitch Preview 3) */}
        <Flex
          align="center"
          justify="space-between"
          wrap="wrap"
          gap={8}
          style={{
            paddingBottom: 12,
            marginBottom: 14,
            borderBottom: '1px solid #f1f5f9',
            paddingRight: 28,
          }}
        >
          <Space size={8} wrap>
            {taskCode ? (
              <Space size={4} align="center">
                <Tag
                  data-testid="task-detail-number"
                  style={{
                    margin: 0,
                    borderRadius: 6,
                    backgroundColor: '#f1f5f9',
                    borderColor: 'rgba(0,0,0,0.09)',
                    color: '#191919',
                    fontFamily: 'var(--tn-font-mono, monospace)',
                    fontSize: 12,
                    fontWeight: 700,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {taskCode}
                </Tag>
                <Tooltip title={`Sao chép mã ${taskCode}`}>
                  <Button
                    type="text"
                    size="small"
                    icon={<CopyOutlined style={{ fontSize: 12 }} />}
                    aria-label={`Sao chép mã ${taskCode}`}
                    data-testid="copy-task-number-btn"
                    onClick={() => void handleCopyTaskCode()}
                    style={{ color: '#615d59', padding: '0 4px', height: 22 }}
                  />
                </Tooltip>
              </Space>
            ) : (
              <Tag
                data-testid="task-detail-number"
                style={{
                  margin: 0,
                  borderRadius: 6,
                  backgroundColor: '#f1f5f9',
                  borderColor: 'rgba(0,0,0,0.09)',
                  color: '#615d59',
                  fontFamily: 'var(--tn-font-mono, monospace)',
                  fontSize: 11.5,
                  fontWeight: 600,
                  whiteSpace: 'nowrap',
                }}
              >
                #{task.id.slice(0, 8).toUpperCase()}
              </Tag>
            )}
            <Tag
              color={isDoneColumn ? 'success' : isInReviewColumn ? 'purple' : 'processing'}
              style={{
                margin: 0,
                borderRadius: 9999,
                fontSize: 11.5,
                fontWeight: 600,
                padding: '0 10px',
                whiteSpace: 'nowrap',
              }}
            >
              Cột: {currentColumnName}
            </Tag>
            {isInReviewColumn && (
              <Tag
                color="purple"
                icon={<GithubOutlined />}
                style={{ margin: 0, borderRadius: 9999, fontWeight: 600, whiteSpace: 'nowrap' }}
              >
                Đang duyệt PR
              </Tag>
            )}
            {task.activeAgentRunId && (
              <Tag color="purple" icon={<RobotOutlined />} style={{ margin: 0, borderRadius: 9999, fontWeight: 600 }}>
                AI Agent đang xử lý
              </Tag>
            )}
          </Space>
        </Flex>

        <Row gutter={24}>
          {/* Main Content Area (Left) */}
          <Col xs={24} md={16}>
            {/* Title */}
            <Form.Item
              name="title"
              rules={[{ required: true, message: 'Tiêu đề không được để trống' }]}
              style={{ marginBottom: 12 }}
            >
              <Input.TextArea
                autoSize={{ minRows: 1, maxRows: 3 }}
                placeholder="Tiêu đề thẻ..."
                style={{
                  fontSize: 18,
                  fontWeight: 700,
                  lineHeight: 1.4,
                  color: '#191919',
                  borderRadius: 8,
                  border: '1px solid rgba(0,0,0,0.09)',
                  backgroundColor: '#f6f5f4',
                  padding: '8px 12px',
                  whiteSpace: 'normal',
                  wordBreak: 'break-word',
                  resize: 'none',
                }}
                onPressEnter={(e) => {
                  e.preventDefault()
                  void handleSaveMetadata()
                }}
                onBlur={handleSaveMetadata}
              />
            </Form.Item>

            {/* Labels Section */}
            <div style={{ marginBottom: 16 }}>
              <Typography.Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 6 }}>
                <TagOutlined style={{ marginRight: 4 }} /> Nhãn:
              </Typography.Text>
              <Flex wrap="wrap" gap={6} align="center">
                {task.labels?.map((label) => (
                  <Tag
                    key={label.id}
                    closable
                    onClose={(e) => {
                      e.preventDefault()
                      onDetachLabel(task.id, label.id)
                    }}
                    style={{
                      margin: 0,
                      padding: '2px 8px',
                      fontSize: 12,
                      borderRadius: 4,
                      backgroundColor: `${label.color}18`,
                      borderColor: `${label.color}50`,
                      color: label.color,
                      fontWeight: 500,
                    }}
                  >
                    {label.name}
                  </Tag>
                ))}

                <Dropdown menu={{ items: labelMenuItems }} trigger={['click']}>
                  <Button
                    size="small"
                    icon={<PlusOutlined />}
                    style={{ borderRadius: 4, fontSize: 12, color: '#615d59' }}
                  >
                    Gán nhãn
                  </Button>
                </Dropdown>
              </Flex>

              {/* Inline Create Label Form */}
              {isCreatingLabel && (
                <Card
                  size="small"
                  style={{
                    marginTop: 10,
                    borderRadius: 8,
                    border: '1px solid #cbd5e1',
                    background: '#f6f5f4',
                  }}
                  styles={{ body: { padding: 10 } }}
                >
                  <Typography.Text strong style={{ fontSize: 12, display: 'block', marginBottom: 6 }}>
                    Tạo nhãn mới cho Workspace:
                  </Typography.Text>
                  <Flex gap={8} align="center">
                    <ColorPicker
                      value={newLabelColor}
                      presets={[{ label: 'Gợi ý màu', colors: PRESET_LABEL_COLORS }]}
                      onChange={(c) => setNewLabelColor(c.toHexString())}
                    />
                    <Input
                      placeholder="Tên nhãn..."
                      value={newLabelName}
                      onChange={(e) => setNewLabelName(e.target.value)}
                      size="small"
                      style={{ flex: 1 }}
                      onPressEnter={handleQuickCreateLabel}
                    />
                    <Button size="small" type="primary" onClick={handleQuickCreateLabel}>
                      Lưu
                    </Button>
                    <Button size="small" onClick={() => setIsCreatingLabel(false)}>
                      Huỷ
                    </Button>
                  </Flex>
                </Card>
              )}
            </div>

            {/* Description */}
            <div style={{ marginBottom: 16 }}>
              <Flex justify="space-between" align="center" style={{ marginBottom: 8 }}>
                <Typography.Text style={{ fontSize: 13, fontWeight: 500 }}>
                  Mô tả chi tiết
                </Typography.Text>
                <Segmented
                  size="small"
                  value={descMode}
                  onChange={(val) => setDescMode(val as 'write' | 'preview')}
                  options={[
                    { label: 'Soạn', value: 'write' },
                    { label: 'Xem trước', value: 'preview' },
                  ]}
                />
              </Flex>

              <div style={{ display: descMode === 'write' ? 'block' : 'none' }}>
                <Form.Item name="description" noStyle>
                  <Input.TextArea
                    rows={4}
                    placeholder="Thêm mô tả chi tiết cho thẻ này..."
                    style={{ borderRadius: 8 }}
                    onBlur={handleSaveMetadata}
                  />
                </Form.Item>
              </div>

              {descMode === 'preview' && (
                <div
                  data-testid="description-preview"
                  style={{
                    minHeight: 96,
                    padding: '8px 12px',
                    borderRadius: 8,
                    border: '1px solid rgba(0,0,0,0.09)',
                    backgroundColor: '#f6f5f4',
                    lineHeight: '1.6',
                  }}
                >
                  {renderMarkdown(descriptionWatch) || (
                    <Typography.Text type="secondary">Chưa có mô tả</Typography.Text>
                  )}
                </div>
              )}
            </div>

            {/* External GitHub Links (PRs & Issues) */}
            {task.externalLinks && task.externalLinks.length > 0 && (
              <Card
                size="small"
                data-testid="task-external-links"
                style={{
                  marginBottom: 16,
                  borderRadius: 10,
                  borderColor: 'rgba(0,0,0,0.09)',
                  backgroundColor: '#f6f5f4',
                }}
                styles={{ body: { padding: '10px 12px' } }}
              >
                <Flex align="center" gap={6} style={{ marginBottom: 8 }}>
                  <GithubOutlined style={{ color: '#191919', fontSize: 14 }} />
                  <Typography.Text strong style={{ fontSize: 12.5, color: '#191919' }}>
                    Liên kết GitHub ({task.externalLinks.length})
                  </Typography.Text>
                </Flex>
                <Flex vertical gap={6}>
                  {task.externalLinks.map((link) => {
                    const stateMeta = getExternalLinkStateMeta(link.state)
                    const isPr = link.linkType === 'pull_request'
                    const safeUrl = isSafeHref(link.externalUrl) ? link.externalUrl : null
                    return (
                      <Flex
                        key={link.id}
                        justify="space-between"
                        align="center"
                        gap={8}
                        style={{
                          padding: '6px 10px',
                          borderRadius: 8,
                          backgroundColor: '#ffffff',
                          border: '1px solid rgba(0,0,0,0.09)',
                        }}
                      >
                        <Flex align="center" gap={8} style={{ minWidth: 0, flex: 1 }}>
                          <Tag
                            style={{
                              margin: 0,
                              fontSize: 10.5,
                              fontWeight: 600,
                              borderRadius: 5,
                              backgroundColor: stateMeta.bg,
                              borderColor: stateMeta.border,
                              color: stateMeta.color,
                              whiteSpace: 'nowrap',
                              flexShrink: 0,
                            }}
                          >
                            {stateMeta.label}
                          </Tag>
                          <Typography.Text
                            style={{
                              fontSize: 11.5,
                              fontFamily: 'var(--tn-font-mono, monospace)',
                              color: '#615d59',
                              whiteSpace: 'nowrap',
                              flexShrink: 0,
                            }}
                          >
                            {isPr ? 'PR' : 'Issue'} · {link.externalId}
                          </Typography.Text>
                          <Typography.Text ellipsis style={{ fontSize: 12.5, color: '#191919' }}>
                            {link.title}
                          </Typography.Text>
                        </Flex>
                        {safeUrl && (
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              fontSize: 12,
                              fontWeight: 500,
                              color: '#0075de',
                              whiteSpace: 'nowrap',
                              flexShrink: 0,
                            }}
                          >
                            <LinkOutlined />
                            <span>Mở GitHub</span>
                          </a>
                        )}
                      </Flex>
                    )
                  })}
                </Flex>
              </Card>
            )}

            {/* Jev Triage Panel */}
            <div style={{ marginBottom: 16 }}>
              <JevTriagePanel
                triageData={triageData}
                isLoading={isTriageLoading}
                isDegraded={isTriageDegraded}
                isSkipped={isTriageSkipped}
                skipReason={skipReason}
                isFromCache={isTriageFromCache}
                currentPriority={task.priority}
                attachedLabelNames={attachedLabelNames}
                taxonomyAliasesByKey={taxonomyAliasesByKey}
                isApplying={isApplyingTriage}
                applyingOptionKey={applyingOptionKey}
                onManualTrigger={() =>
                  void triggerTriage(effectiveTitle, effectiveDescription, {
                    forceRefresh: skipReason === 'already_classified',
                  })
                }
                onRefresh={() =>
                  void triggerTriage(effectiveTitle, effectiveDescription, { forceRefresh: true })
                }
                onDismiss={dismissTriage}
                onApplyDirect={(sug) => {
                  void handleApplyDirectTriage(sug)
                }}
                onSelectOption={(opt) => {
                  void handleSelectTriageOption(opt)
                }}
              />
            </div>

            <Divider style={{ margin: '16px 0' }} />

            {/* Tabs (Comments & Activity) */}
            <Tabs
              defaultActiveKey="comments"
              items={[
                {
                  key: 'comments',
                  label: `Bình luận (${comments.length})`,
                  children: (
                    <Flex vertical gap={12} style={{ paddingBottom: 16 }}>
                      {/* Comments List */}
                      <div
                        style={{
                          maxHeight: 240,
                          overflowY: 'auto',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 12,
                          paddingRight: 4,
                        }}
                      >
                        {loadingComments && (
                          <Typography.Text type="secondary">Đang tải bình luận...</Typography.Text>
                        )}
                        {!loadingComments && comments.length === 0 && (
                          <Typography.Text type="secondary" style={{ fontStyle: 'italic', fontSize: 13 }}>
                            Chưa có bình luận nào. Hãy bắt đầu cuộc thảo luận!
                          </Typography.Text>
                        )}
                        {comments.map((comment) => {
                          const legacyUserId = (comment as CommentResponse & { userId?: string })
                            .userId
                          // Identity comes from the authenticated user id, never from the display name:
                          // `authorName` is user-controlled and would let someone impersonate the bot.
                          const isGitHubBot =
                            comment.authorId === GITHUB_BOT_USER_ID ||
                            legacyUserId === GITHUB_BOT_USER_ID
                          const isAuthor = user?.id === comment.authorId && !isGitHubBot
                          const isEditing = editingCommentId === comment.id

                          return (
                            <Flex key={comment.id} gap={10} align="flex-start">
                              {isGitHubBot ? (
                                <Avatar
                                  size={30}
                                  icon={<GithubOutlined />}
                                  style={{ backgroundColor: '#191919', color: '#ffffff', flexShrink: 0 }}
                                  data-testid="github-bot-comment-avatar"
                                />
                              ) : (
                                <Avatar size={30} style={{ backgroundColor: '#0075de', flexShrink: 0 }}>
                                  {comment.authorName?.[0]?.toUpperCase() ?? 'U'}
                                </Avatar>
                              )}
                              <div
                                style={{
                                  flex: 1,
                                  background: isGitHubBot ? '#f1f5f9' : '#f6f5f4',
                                  padding: '8px 12px',
                                  borderRadius: 8,
                                  border: isGitHubBot ? '1px solid #cbd5e1' : '1px solid rgba(0,0,0,0.09)',
                                }}
                              >
                                <Flex justify="space-between" align="center">
                                  <Space size={6} wrap>
                                    <Typography.Text strong style={{ fontSize: 13 }}>
                                      {comment.authorName}
                                    </Typography.Text>
                                    {isGitHubBot && (
                                      <Tag
                                        data-testid="github-bot-comment-tag"
                                        style={{
                                          margin: 0,
                                          fontSize: 10,
                                          fontWeight: 700,
                                          lineHeight: '16px',
                                          borderRadius: 4,
                                          backgroundColor: '#191919',
                                          borderColor: '#191919',
                                          color: '#ffffff',
                                          whiteSpace: 'nowrap',
                                          flexShrink: 0,
                                        }}
                                      >
                                        GITHUB BOT
                                      </Tag>
                                    )}
                                    <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                                      {dayjs(comment.createdAt).format('HH:mm DD/MM/YYYY')}
                                    </Typography.Text>
                                  </Space>

                                  {isAuthor && !isEditing && (
                                    <Space size={4}>
                                      <Button
                                        type="text"
                                        size="small"
                                        icon={<EditOutlined style={{ fontSize: 12 }} />}
                                        onClick={() => {
                                          setEditingCommentId(comment.id)
                                          setEditingCommentContent(comment.content)
                                        }}
                                      />
                                      <Popconfirm
                                        title="Xoá bình luận?"
                                        okText="Xoá"
                                        cancelText="Huỷ"
                                        okButtonProps={{ danger: true }}
                                        onConfirm={() => handleDeleteComment(comment.id)}
                                      >
                                        <Button
                                          type="text"
                                          size="small"
                                          danger
                                          icon={<DeleteOutlined style={{ fontSize: 12 }} />}
                                        />
                                      </Popconfirm>
                                    </Space>
                                  )}
                                </Flex>

                                {isEditing ? (
                                  <div style={{ marginTop: 8 }}>
                                    <Input.TextArea
                                      value={editingCommentContent}
                                      onChange={(e) => setEditingCommentContent(e.target.value)}
                                      rows={2}
                                      style={{ marginBottom: 6 }}
                                    />
                                    <Space size={6}>
                                      <Button
                                        size="small"
                                        type="primary"
                                        onClick={() => handleUpdateComment(comment.id)}
                                      >
                                        Lưu
                                      </Button>
                                      <Button
                                        size="small"
                                        onClick={() => setEditingCommentId(null)}
                                      >
                                        Huỷ
                                      </Button>
                                    </Space>
                                  </div>
                                ) : isGitHubBot ? (
                                  <div style={{ margin: '4px 0 0 0', fontSize: 13, lineHeight: 1.55 }}>
                                    {renderMarkdown(comment.content)}
                                  </div>
                                ) : (
                                  <Typography.Paragraph
                                    style={{ margin: '4px 0 0 0', fontSize: 13, whiteSpace: 'pre-wrap' }}
                                  >
                                    {comment.content}
                                  </Typography.Paragraph>
                                )}
                              </div>
                            </Flex>
                          )
                        })}
                      </div>

                      {/* Add comment input */}
                      <Flex gap={8} align="flex-start" style={{ marginTop: 8 }}>
                        <Avatar size={30} src={user?.avatarUrl} style={{ backgroundColor: '#0075de' }}>
                          {user?.displayName?.[0]?.toUpperCase() ?? 'U'}
                        </Avatar>
                        <div style={{ flex: 1 }}>
                          <Mentions
                            placeholder="Viết bình luận..."
                            value={newCommentContent}
                            onChange={(val) => setNewCommentContent(val)}
                            rows={2}
                            style={{ resize: 'none', borderRadius: 8, width: '100%' }}
                            prefix="@"
                            options={members
                              .filter((m) => m.memberType !== 'ai_agent' && Boolean(m.displayName))
                              .map((m) => ({
                                value: m.displayName,
                                label: m.displayName,
                              }))}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                                handleAddComment()
                              }
                            }}
                          />
                          <Flex justify="flex-end" style={{ marginTop: 6 }}>
                            <Button
                              type="primary"
                              size="small"
                              icon={<SendOutlined />}
                              loading={isSubmittingComment}
                              onClick={handleAddComment}
                              style={{ backgroundColor: '#0075de' }}
                            >
                              Gửi bình luận
                            </Button>
                          </Flex>
                        </div>
                      </Flex>
                    </Flex>
                  ),
                },
                {
                  key: 'agent',
                  label: (
                    <Space size={4}>
                      <RobotOutlined style={{ color: '#0075de' }} />
                      <span>AI Agent</span>
                      {currentRun && currentRun.status === 'Running' && (
                        <LoadingOutlined style={{ fontSize: 11, color: '#0075de' }} spin />
                      )}
                      {currentRun && currentRun.status === 'AwaitingClarification' && (
                        <Badge count="!" size="small" style={{ backgroundColor: '#f59e0b' }} />
                      )}
                    </Space>
                  ),
                  children: (
                    <AgentRunPanel
                      taskId={task.id}
                      currentRun={currentRun}
                      runDetail={runDetail}
                      loading={agentLoading}
                      actionLoading={agentActionLoading}
                      isManagerOrAdmin={isManagerOrAdmin}
                      onStartRun={startRun}
                      onRerun={rerun}
                      onCancelRun={cancelRun}
                      onRefresh={() => {
                        fetchRuns()
                        refreshComments()
                        onRefreshBoard?.()
                      }}
                    />
                  ),
                },
                {
                  key: 'attachments',
                  label: 'Tệp đính kèm',
                  children: <AttachmentList taskId={task.id} />,
                },
                {
                  key: 'ai',
                  label: (
                    <span data-testid="ai-chat-tab">
                      <Space size={4}>
                        <RobotOutlined style={{ color: '#0075de' }} />
                        {/* Phase 14.5 §B: the label now says WHICH chat this is. The board has an
                            "AI Agent Chat" panel of its own, so an unqualified "Hỏi AI" in two places
                            would leave the user guessing how the two differ. */}
                        <Tooltip title="Hỏi AI về đúng một thẻ này. Muốn hỏi cả bảng, dùng AI Agent Chat ở góc phải dưới bảng.">
                          <span>Hỏi AI về thẻ này</span>
                        </Tooltip>
                      </Space>
                    </span>
                  ),
                  children: <AiChatPanel taskId={task.id} />,
                },
              ]}
            />
          </Col>

          {/* Sidebar Area (Right) */}
          <Col xs={24} md={8}>
            <div
              style={{
                backgroundColor: '#f6f5f4',
                border: '1px solid rgba(0,0,0,0.09)',
                borderRadius: 12,
                padding: 16,
              }}
            >
              <Typography.Text
                strong
                style={{
                  fontSize: 12,
                  color: '#615d59',
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                  display: 'block',
                  marginBottom: 12,
                }}
              >
                Thuộc tính thẻ
              </Typography.Text>

              <Flex vertical gap={14}>
                {/* Column Status */}
                <div>
                  <Typography.Text
                    type="secondary"
                    style={{ fontSize: 11.5, fontWeight: 600, display: 'block', marginBottom: 4 }}
                  >
                    Cột trạng thái:
                  </Typography.Text>
                  <Form.Item name="columnId" noStyle>
                    <Select
                      style={{ width: '100%' }}
                      onChange={handleSaveMetadata}
                      options={columns.map((c) => ({
                        value: c.id,
                        label: (
                          <Space>
                            {c.isDone && <CheckCircleFilled style={{ color: '#10b981' }} />}
                            {c.isInReview && <GithubOutlined style={{ color: '#0075de' }} />}
                            <span>{c.name}</span>
                          </Space>
                        ),
                      }))}
                    />
                  </Form.Item>
                </div>

                {/* Priority */}
                <div>
                  <Typography.Text
                    type="secondary"
                    style={{ fontSize: 11.5, fontWeight: 600, display: 'block', marginBottom: 4 }}
                  >
                    <FlagOutlined style={{ marginRight: 4 }} /> Độ ưu tiên:
                  </Typography.Text>
                  <Form.Item name="priority" noStyle>
                    <Select
                      style={{ width: '100%' }}
                      allowClear
                      placeholder="Chọn mức độ ưu tiên"
                      onChange={handleSaveMetadata}
                      options={[
                        { value: 'Urgent', label: <Tag color="error">Khẩn cấp</Tag> },
                        { value: 'High', label: <Tag color="warning">Cao</Tag> },
                        { value: 'Medium', label: <Tag color="processing">Trung bình</Tag> },
                        { value: 'Low', label: <Tag color="default">Thấp</Tag> },
                      ]}
                    />
                  </Form.Item>
                </div>

                {/* Due Date */}
                <div>
                  <Typography.Text
                    type="secondary"
                    style={{ fontSize: 11.5, fontWeight: 600, display: 'block', marginBottom: 4 }}
                  >
                    <CalendarOutlined style={{ marginRight: 4 }} /> Hạn chót:
                  </Typography.Text>
                  <Form.Item name="dueDate" noStyle>
                    <DatePicker
                      style={{ width: '100%' }}
                      format="DD/MM/YYYY"
                      onChange={handleSaveMetadata}
                      placeholder="Chọn ngày hạn chót"
                    />
                  </Form.Item>
                </div>

                {/* Assignee */}
                <div>
                  <Typography.Text
                    type="secondary"
                    style={{ fontSize: 11.5, fontWeight: 600, display: 'block', marginBottom: 4 }}
                  >
                    <UserOutlined style={{ marginRight: 4 }} /> Người thực hiện:
                  </Typography.Text>
                  <Select
                    allowClear
                    placeholder="Chọn người thực hiện"
                    value={task.assigneeId || undefined}
                    onChange={(val) => handleAssigneeChange(val ?? null)}
                    style={{ width: '100%' }}
                    data-testid="assignee-select"
                    options={members.map((m) => ({
                      value: m.userId,
                      label: (
                        <Flex align="center" gap={6}>
                          <Avatar
                            size={20}
                            icon={m.memberType === 'ai_agent' ? <RobotOutlined /> : undefined}
                            style={{
                              backgroundColor: m.memberType === 'ai_agent' ? '#0075de' : '#0075de',
                              fontSize: 11,
                            }}
                          >
                            {m.memberType !== 'ai_agent' && (m.displayName?.[0]?.toUpperCase() || 'U')}
                          </Avatar>
                          <span style={{ fontSize: 13 }}>{m.displayName}</span>
                          {m.memberType === 'ai_agent' && (
                            <Tag color="purple" style={{ margin: 0, fontSize: 10, lineHeight: '16px' }}>
                              AI Agent
                            </Tag>
                          )}
                        </Flex>
                      ),
                    }))}
                  />

                  <div style={{ marginTop: 8 }}>
                    <AssigneeSuggestion
                      boardId={task.boardId}
                      taskId={task.id}
                      currentAssigneeId={task.assigneeId}
                      onSelectAssignee={(userId) => {
                        void handleAssigneeChange(userId)
                      }}
                    />
                  </div>
                </div>

                {/* Status info */}
                {(isDoneColumn || task.completedAt) && (
                  <div
                    style={{
                      padding: '8px 10px',
                      background: '#ecfdf5',
                      borderRadius: 8,
                      border: '1px solid #a7f3d0',
                    }}
                  >
                    <Flex align="center" gap={6}>
                      <CheckCircleFilled style={{ color: '#10b981' }} />
                      <Typography.Text strong style={{ color: '#065f46', fontSize: 12 }}>
                        Đã hoàn thành
                      </Typography.Text>
                    </Flex>
                    {task.completedAt && (
                      <Typography.Text type="secondary" style={{ fontSize: 11, display: 'block', marginTop: 2 }}>
                        Lúc: {dayjs(task.completedAt).format('HH:mm DD/MM/YYYY')}
                      </Typography.Text>
                    )}
                  </div>
                )}

                <Divider style={{ margin: '6px 0' }} />

                {/* Meta Timestamps */}
                <div style={{ fontSize: 11, color: '#615d59', fontFamily: 'var(--tn-font-mono, monospace)' }}>
                  <div>Tạo lúc: {dayjs(task.createdAt).format('HH:mm DD/MM/YYYY')}</div>
                  <div>Cập nhật: {dayjs(task.updatedAt).format('HH:mm DD/MM/YYYY')}</div>
                </div>

                {/* Delete Button */}
                <Popconfirm
                  title="Xoá thẻ này?"
                  description="Hành động này sẽ chuyển thẻ vào thùng rác."
                  okText="Xoá thẻ"
                  cancelText="Huỷ"
                  okButtonProps={{ danger: true }}
                  onConfirm={async () => {
                    await onDeleteTask(task.id)
                    resetTriage()
                    onClose()
                  }}
                >
                  <Button danger block icon={<DeleteOutlined />} style={{ marginTop: 4, borderRadius: 8 }}>
                    Xoá thẻ
                  </Button>
                </Popconfirm>
              </Flex>
            </div>
          </Col>
        </Row>
      </Form>
    </Modal>
  )
}
