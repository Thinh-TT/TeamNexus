import React, { Suspense, useEffect } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { useAuthStore } from '../../../auth/store/useAuthStore'
import {
  COMPACT_PANEL_WIDTH,
  WIDE_PANEL_WIDTH,
  useAiAssistantStore,
} from '../../store/useAiAssistantStore'
import { AiPopupShell } from './AiPopupShell'
import { FloatingAiDockBar } from './FloatingAiDockBar'

const LazyUnifiedAgentChatPanel = React.lazy(() =>
  import('./UnifiedAgentChatPanel').then((m) => ({ default: m.UnifiedAgentChatPanel }))
)

interface GlobalAiAssistantHostProps {
  mode: 'global' | 'workspace'
}

/**
 * Renders the unified AI Assistant across Global (`/`, `/profile`) and Workspace (`/workspaces/:id/*`)
 * routes: shows the floating Light-Violet Glass dock bar when closed, or switches cleanly between the
 * Windows-style rise-up Popup and the docked right Side Panel when open. Also binds `Alt+A`.
 * On `/boards/:boardId`, `BoardView` renders those surfaces directly inside `<DndContext>`.
 */
export const GlobalAiAssistantHost: React.FC<GlobalAiAssistantHostProps> = ({ mode }) => {
  const { workspaceId, boardId } = useParams<{ workspaceId?: string; boardId?: string }>()
  const location = useLocation()
  const navigate = useNavigate()

  const user = useAuthStore((s) => s.user)
  const isOpen = useAiAssistantStore((s) => s.isOpen)
  const surfaceMode = useAiAssistantStore((s) => s.surfaceMode)
  const panelMode = useAiAssistantStore((s) => s.panelMode)
  const close = useAiAssistantStore((s) => s.close)
  const toggle = useAiAssistantStore((s) => s.toggle)

  const isBoardRoute = Boolean(boardId) || location.pathname.includes('/boards/')

  // Global keyboard shortcut: Alt+A toggles AI Assistant on every page
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'a') {
        e.preventDefault()
        toggle()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [toggle])

  // BoardView owns its own Dock / Side / Popup surfaces inside <DndContext> so drag-and-drop works seamlessly.
  if (mode === 'workspace' && isBoardRoute) {
    return null
  }

  if (!user) {
    return null
  }

  const scopeType = mode === 'workspace' && workspaceId ? 'Workspace' : 'Global'
  const scopedWorkspaceId = scopeType === 'Workspace' ? workspaceId : null

  if (!isOpen) {
    return <FloatingAiDockBar scopeType={scopeType} workspaceId={scopedWorkspaceId} />
  }

  const handleTaskKeyClick = (taskKey: string) => {
    if (workspaceId) {
      navigate(`/workspaces/${workspaceId}/search?q=${encodeURIComponent(taskKey)}`)
    }
  }

  if (surfaceMode === 'popup') {
    return (
      <AiPopupShell onClose={close}>
        <Suspense fallback={null}>
          <LazyUnifiedAgentChatPanel
            variant="popup"
            scopeType={scopeType}
            workspaceId={scopedWorkspaceId}
            width={760}
            onClose={close}
            onTaskKeyClick={workspaceId ? handleTaskKeyClick : undefined}
          />
        </Suspense>
      </AiPopupShell>
    )
  }

  const width = panelMode === 'wide' ? WIDE_PANEL_WIDTH : COMPACT_PANEL_WIDTH

  return (
    <div
      data-testid="global-ai-assistant-host"
      style={{
        height: mode === 'workspace' ? '100vh' : 'calc(100vh - 50px)',
        position: 'sticky',
        top: mode === 'workspace' ? 0 : 50,
        flexShrink: 0,
        zIndex: 25,
      }}
    >
      <Suspense fallback={null}>
        <LazyUnifiedAgentChatPanel
          variant="side"
          scopeType={scopeType}
          workspaceId={scopedWorkspaceId}
          width={width}
          onClose={close}
          onTaskKeyClick={workspaceId ? handleTaskKeyClick : undefined}
        />
      </Suspense>
    </div>
  )
}
