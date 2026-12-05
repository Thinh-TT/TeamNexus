import { createContext, useContext } from 'react'

export interface WorkspaceContextValue {
  workspaceId?: string
  workspaceName: string | null
}

export const WorkspaceContext = createContext<WorkspaceContextValue>({
  workspaceId: undefined,
  workspaceName: null,
})

export const useCurrentWorkspace = (): WorkspaceContextValue =>
  useContext(WorkspaceContext)
