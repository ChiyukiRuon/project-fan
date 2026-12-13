import { createContext, useContext, type ReactNode } from 'react'
import { useWorkspace, type WorkspaceState } from '@fan/hooks'
import {
    clearInvitationUrl,
    isDemoToken,
    readInvitationToken,
    type BrowserSession,
} from './use-browser-session'

const WorkspaceContext = createContext<WorkspaceState | null>(null)

export interface WorkspaceProviderProps extends BrowserSession {
    children: ReactNode
}

export function WorkspaceProvider({ token, changeAccount, children }: WorkspaceProviderProps) {
    const isDemo = isDemoToken(token)
    const workspace = useWorkspace({
        token,
        isDemo,
        apiBaseUrl: isDemo ? '/demo' : '',
        fallbackBaseUrl: isDemo ? '' : undefined,
        invitationToken: readInvitationToken(),
        onChangeAccount: changeAccount,
        onClearInvitation: clearInvitationUrl,
    })

    return <WorkspaceContext.Provider value={workspace}>{children}</WorkspaceContext.Provider>
}

export function useWorkspaceContext(): WorkspaceState {
    const value = useContext(WorkspaceContext)
    if (!value) throw new Error('WorkspaceProvider is required')
    return value
}
