import type { SmartSetupTaskProposal } from './smartSetup.types'

export type AiActionStatus = 'Pending' | 'Approved' | 'Rejected' | 'Undone'

/**
 * Every AI write action the UI can label. Phase 14.5 added the two field-level actions the board chat can
 * propose; leaving them out would fall through to the raw action string in the history drawer and to a
 * generic icon in the log item.
 */
export type AiActionType =
  | 'CreateSubtasks'
  | 'CreateBoardFromTemplate'
  | 'UpdateTaskFields'
  | 'MoveTaskToColumn'
  // Phase 15.3/15.4 inbound GitHub automations. They are system-approved logs, but the history drawer still
  // has to label them and explain what GitHub event produced them.
  | 'GitHubPrMoveTask'
  | 'GitHubIssueCreateTask'
  // Phase 14.7 / 16.3 proposals (agent & external MCP clients)
  | 'PostComment'
  | 'PostAttachment'
  | 'CreateKnowledgeDocument'

export interface ConfirmSmartSetupRequest {
  description: string
  summary: string | null
  tasks: SmartSetupTaskProposal[]
  columnId: string | null
}

export interface AiActionLog {
  id: string
  action: AiActionType | string
  entityType: 'Board' | string
  entityId: string | null
  status: AiActionStatus
  requestedByUserId: string
  requestedByName: string | null
  decidedByUserId: string | null
  decidedByName: string | null
  decidedAt: string | null
  decisionNote: string | null
  taskCount: number
  createdAt: string
  updatedAt: string
  /** Giai đoạn 16.3: 'mcp' khi đề xuất đến từ AI client bên ngoài; null với mọi nguồn nội bộ. */
  source?: string | null
  sourceLabel?: string | null
}

export interface AiActionAppliedSnapshot {
  entityType: string
  entityId: string | null
  createdTaskIds: string[]
  createdLabelIds: string[]
  createdColumnIds?: string[]
  createdBoardId?: string
  warnings: string[]
  appliedAt: string
  undoWarnings?: string[]
}

export interface AiActionAfterSnapshot {
  description?: string | null
  summary?: string | null
  columnId?: string | null
  tasks?: SmartSetupTaskProposal[]
  // Phase 14.5 / 16.3 non-subtask snapshots
  taskId?: string
  title?: string | null
  priority?: string | null
  dueDate?: string | null
  content?: string | null
  [key: string]: unknown
}

export interface AiActionBasis {
  boardId?: string
  boardName?: string
  workspaceId?: string
  descriptionLength?: number
  descriptionExcerpt?: string
  memberCount?: number
  columnCount?: number
  taskCount?: number
  requestedAt?: string
  // Phase 15.3/15.4: GitHub webhook logs store the event context instead of a board description.
  repo?: string | null
  prNumber?: number | null
  issueNumber?: number | null
  issueTitle?: string | null
  state?: string | null
  sender?: string | null
  action?: string | null
  // Phase 16.3: MCP proposal provenance metadata
  source?: string | null
  tokenId?: string | null
  tokenName?: string | null
  tokenPrefix?: string | null
  toolName?: string | null
  clientName?: string | null
  rationale?: string | null
  targetColumnName?: string | null
  targetColumnIsDone?: boolean | null
  [key: string]: unknown
}

export interface AiActionLogDetail extends AiActionLog {
  basis: AiActionBasis | null
  beforeSnapshot: unknown | null
  afterSnapshot: AiActionAfterSnapshot | null
  appliedSnapshot: AiActionAppliedSnapshot | null
  createdTaskIds: string[]
}

export interface RejectAiActionRequest {
  note?: string | null
}
