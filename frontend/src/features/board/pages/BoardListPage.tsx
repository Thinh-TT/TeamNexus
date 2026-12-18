import React, { useCallback, useEffect, useState } from 'react'
import {
  DeleteOutlined,
  EditOutlined,
  FolderOpenOutlined,
  HistoryOutlined,
  PlusOutlined,
  ProjectOutlined,
  ReloadOutlined,
  RobotOutlined,
} from '@ant-design/icons'
import {
  Button,
  Card,
  Col,
  Empty,
  Flex,
  Layout,
  Popconfirm,
  Row,
  Space,
  Spin,
  Tooltip,
  Typography,
  message,
} from 'antd'
import dayjs from 'dayjs'
import { useNavigate, useParams } from 'react-router-dom'
import { useWorkspaceRole } from '../../../shared/hooks/useWorkspaceRole'
import { getApiErrorMessage } from '../../../shared/api/errorMessages'
import { AppHeader } from '../../../shared/components/AppHeader'
import { BoardModal } from '../components/BoardModal'
import { BoardTemplateModal } from '../../ai'
import { AiActionHistoryDrawer } from '../../ai/components/AiActionHistoryDrawer'
import { boardApi } from '../services/boardApi'
import { workspaceApi } from '../../workspace/services/workspaceApi'
import type { BoardResponse, CreateBoardRequest, UpdateBoardRequest } from '../types/board.types'

const { Content } = Layout

export const BoardListPage: React.FC = () => {
  const { workspaceId } = useParams<{ workspaceId: string }>()
  const navigate = useNavigate()
  const { isManagerOrAdmin } = useWorkspaceRole(workspaceId)

  const [boards, setBoards] = useState<BoardResponse[]>([])
  const [workspaceName, setWorkspaceName] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [modalOpen, setModalOpen] = useState(false)
  const [editingBoard, setEditingBoard] = useState<BoardResponse | null>(null)
  const [aiTemplateModalOpen, setAiTemplateModalOpen] = useState(false)

  /**
   * Workspace-wide AI history (Phase 14.5 A1.1). Separate from the board's own drawer on purpose: a log
   * that creates a board is scoped to the WORKSPACE, so without this the only way to approve or undo a
   * board-template proposal was to open the board it had already created.
   */
  const [aiHistoryOpen, setAiHistoryOpen] = useState(false)

  const fetchBoards = useCallback(async () => {
    if (!workspaceId) return
    setLoading(true)
    try {
      const data = await boardApi.getBoards(workspaceId)
      setBoards(data)
    } catch (err: unknown) {
      const errorMsg = getApiErrorMessage(err, 'Không thể tải danh sách bảng')
      message.error(errorMsg)
    } finally {
      setLoading(false)
    }
  }, [workspaceId])

  useEffect(() => {
    if (!workspaceId) return
    let ignore = false

    boardApi
      .getBoards(workspaceId)
      .then((data) => {
        if (!ignore) {
          setBoards(data)
          setLoading(false)
        }
      })
      .catch((err: unknown) => {
        if (!ignore) {
          const errorMsg = getApiErrorMessage(err, 'Không thể tải danh sách bảng')
          message.error(errorMsg)
          setLoading(false)
        }
      })

    workspaceApi
      .get(workspaceId)
      .then((ws) => {
        if (!ignore && ws?.name) {
          setWorkspaceName(ws.name)
        }
      })
      .catch(() => {
        // Non-blocking: fallback subtitle keeps page usable if workspace detail fails.
      })

    return () => {
      ignore = true
    }
  }, [workspaceId])

  const handleCreateOrUpdateBoard = async (data: CreateBoardRequest | UpdateBoardRequest) => {
    if (!workspaceId) return
    try {
      if (editingBoard) {
        const updated = await boardApi.updateBoard(workspaceId, editingBoard.id, data)
        setBoards((prev) => prev.map((b) => (b.id === updated.id ? updated : b)))
        message.success('Cập nhật bảng thành công')
      } else {
        const created = await boardApi.createBoard(workspaceId, data)
        setBoards((prev) => [created, ...prev])
        message.success(`Đã tạo bảng "${created.name}"`)
      }
    } catch (err: unknown) {
      const errorMsg = getApiErrorMessage(err, 'Thao tác thất bại')
      message.error(errorMsg)
      throw err
    }
  }

  const handleDeleteBoard = async (boardId: string) => {
    if (!workspaceId) return
    try {
      await boardApi.deleteBoard(workspaceId, boardId)
      setBoards((prev) => prev.filter((b) => b.id !== boardId))
      message.success('Đã xoá bảng thành công')
    } catch (err: unknown) {
      const errorMsg = getApiErrorMessage(err, 'Xoá bảng thất bại')
      message.error(errorMsg)
    }
  }

  return (
    <Layout style={{ minHeight: '100vh', backgroundColor: 'var(--tn-bg-canvas, #f8fafc)' }}>
      {/* Top Header */}
      <AppHeader workspaceId={workspaceId} />

      <Content className="tn-page-container">
        <Flex vertical gap={24}>
          {/* Flat Calm Page Header */}
          <Flex justify="space-between" align="flex-end" wrap="wrap" gap={12}>
            <div>
              <Typography.Title
                level={3}
                style={{ margin: 0, color: '#191919', fontWeight: 700, fontSize: 22, letterSpacing: '-0.02em' }}
              >
                Danh Sách Bảng Kanban
              </Typography.Title>
              <Typography.Text style={{ fontSize: 13.5, color: '#615d59', display: 'block', marginTop: 2 }}>
                {workspaceName ?? 'Quản lý các bảng công việc trong không gian làm việc'}
              </Typography.Text>
            </div>

            <Space wrap size={8}>
              <Tooltip title="Làm mới">
                <Button icon={<ReloadOutlined />} onClick={fetchBoards} style={{ borderRadius: 6 }} />
              </Tooltip>
              {isManagerOrAdmin && (
                <>
                  <Button
                    icon={<HistoryOutlined style={{ color: '#7c3aed' }} />}
                    data-testid="workspace-ai-history-btn"
                    style={{
                      borderRadius: 6,
                      borderColor: 'rgba(0, 0, 0, 0.12)',
                      color: '#191919',
                      backgroundColor: '#ffffff',
                    }}
                    onClick={() => setAiHistoryOpen(true)}
                  >
                    Lịch sử AI
                  </Button>
                  <Button
                    icon={<RobotOutlined style={{ color: '#7c3aed' }} />}
                    data-testid="board-template-btn"
                    style={{
                      borderRadius: 6,
                      borderColor: '#ddd6fe',
                      backgroundColor: '#f5f3ff',
                      color: '#6d28d9',
                      fontWeight: 600,
                    }}
                    onClick={() => setAiTemplateModalOpen(true)}
                  >
                    Tạo bảng bằng AI
                  </Button>
                  <Button
                    type="primary"
                    icon={<PlusOutlined />}
                    style={{
                      backgroundColor: '#0075de',
                      borderColor: '#0075de',
                      borderRadius: 6,
                      fontWeight: 600,
                    }}
                    onClick={() => {
                      setEditingBoard(null)
                      setModalOpen(true)
                    }}
                  >
                    Tạo Bảng Mới
                  </Button>
                </>
              )}
            </Space>
          </Flex>

          {/* Boards Grid */}
          {loading ? (
            <Flex align="center" justify="center" style={{ height: 300 }}>
              <Spin size="large" description="Đang tải danh sách bảng..." />
            </Flex>
          ) : boards.length === 0 ? (
            <Card style={{ borderRadius: 12, padding: 32, textAlign: 'center' }}>
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="Workspace chưa có bảng Kanban nào"
              >
                {isManagerOrAdmin && (
                  <Button
                    type="primary"
                    icon={<PlusOutlined />}
                    style={{ backgroundColor: '#0075de', borderColor: '#0075de', marginTop: 12 }}
                    onClick={() => {
                      setEditingBoard(null)
                      setModalOpen(true)
                    }}
                  >
                    Tạo bảng đầu tiên
                  </Button>
                )}
              </Empty>
            </Card>
          ) : (
            <Row gutter={[16, 16]}>
              {boards.map((board) => (
                <Col xs={24} sm={12} lg={8} key={board.id}>
                  <Card
                    hoverable
                    className="tn-card-calm tn-card-calm-interactive"
                    style={{
                      borderRadius: 10,
                      border: '1px solid rgba(0, 0, 0, 0.09)',
                      height: '100%',
                      display: 'flex',
                      flexDirection: 'column',
                    }}
                    styles={{ body: { flex: 1, display: 'flex', flexDirection: 'column' } }}
                    onClick={() => navigate(`/workspaces/${workspaceId}/boards/${board.id}`)}
                  >
                    <Flex justify="space-between" align="flex-start" style={{ marginBottom: 12 }}>
                      <Flex align="center" gap={10}>
                        <div
                          style={{
                            width: 34,
                            height: 34,
                            borderRadius: 8,
                            backgroundColor: '#f6f5f4',
                            border: '1px solid rgba(0, 0, 0, 0.08)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: '#615d59',
                            fontSize: 16,
                          }}
                        >
                          <ProjectOutlined />
                        </div>
                        <div>
                          <Typography.Text strong style={{ fontSize: 15.5, color: '#191919' }}>
                            {board.name}
                          </Typography.Text>
                          <Typography.Text style={{ display: 'block', fontSize: 11.5, color: '#9b9a97' }}>
                            Tạo: {dayjs(board.createdAt).format('DD/MM/YYYY')}
                          </Typography.Text>
                        </div>
                      </Flex>

                      {isManagerOrAdmin && (
                        <Space size={4} onClick={(e) => e.stopPropagation()}>
                          <Button
                            type="text"
                            size="small"
                            aria-label="Sửa bảng"
                            icon={<EditOutlined />}
                            onClick={() => {
                              setEditingBoard(board)
                              setModalOpen(true)
                            }}
                          />
                          <Popconfirm
                            title="Xoá bảng này?"
                            description="Tất cả các cột và thẻ trong bảng sẽ bị xoá."
                            okText="Xoá"
                            cancelText="Huỷ"
                            okButtonProps={{ danger: true }}
                            onConfirm={() => handleDeleteBoard(board.id)}
                          >
                            <Button
                              type="text"
                              size="small"
                              danger
                              aria-label="Xoá bảng"
                              icon={<DeleteOutlined />}
                            />
                          </Popconfirm>
                        </Space>
                      )}
                    </Flex>

                    <Typography.Paragraph
                      type="secondary"
                      ellipsis={{ rows: 2 }}
                      style={{ fontSize: 13, flex: 1, margin: '8px 0 16px 0' }}
                    >
                      {board.description || 'Không có mô tả'}
                    </Typography.Paragraph>

                    <Flex justify="flex-end" align="center" style={{ borderTop: '1px solid rgba(0, 0, 0, 0.06)', paddingTop: 10 }}>
                      <Button
                        type="link"
                        size="small"
                        icon={<FolderOpenOutlined />}
                        style={{ color: '#0075de', padding: 0, fontWeight: 500 }}
                      >
                        Mở bảng Kanban →
                      </Button>
                    </Flex>
                  </Card>
                </Col>
              ))}
            </Row>
          )}
        </Flex>
      </Content>

      <BoardModal
        open={modalOpen}
        board={editingBoard}
        onClose={() => {
          setModalOpen(false)
          setEditingBoard(null)
        }}
        onSubmit={handleCreateOrUpdateBoard}
      />

      <BoardTemplateModal
        open={aiTemplateModalOpen}
        onClose={() => setAiTemplateModalOpen(false)}
        workspaceId={workspaceId ?? ''}
        onCreated={fetchBoards}
      />

      {/* Workspace-scoped history: an approved board-template action CREATES a board, so the list has to be
          re-fetched after a decision — otherwise the new board only appears on the next manual reload. */}
      {isManagerOrAdmin && (
        <AiActionHistoryDrawer
          open={aiHistoryOpen}
          onClose={() => setAiHistoryOpen(false)}
          workspaceId={workspaceId ?? ''}
          onBoardChanged={fetchBoards}
        />
      )}
    </Layout>
  )
}
