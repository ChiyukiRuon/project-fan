import { createContext, useContext, type ReactNode } from 'react'
import { useWorkspace, type WorkspaceState } from '@fan/hooks'
import {
    clearInvitationUrl,
    isDemoToken,
    readInvitationToken,
    type BrowserSession,
} from './use-browser-session'

type WebWorkspace = WorkspaceState & Pick<BrowserSession, 'login' | 'logout' | 'loginError'>
const WorkspaceContext = createContext<WebWorkspace | null>(null)

export interface WorkspaceProviderProps extends BrowserSession {
    children: ReactNode
}

export function WorkspaceProvider({
    token,
    browserUserId,
    onSessionExpired,
    login,
    logout,
    loginError,
    changeAccount,
    children,
}: WorkspaceProviderProps) {
    const isDemo = isDemoToken(token)
    const workspace = useWorkspace({
        token,
        browserUserId,
        onSessionExpired,
        isDemo,
        apiBaseUrl: isDemo ? '/demo' : '',
        fallbackBaseUrl: isDemo ? '' : undefined,
        invitationToken: readInvitationToken(),
        onChangeAccount: changeAccount,
        onClearInvitation: clearInvitationUrl,
    })

    return (
        <WorkspaceContext.Provider value={{ ...workspace, login, logout, loginError }}>
            {children}
        </WorkspaceContext.Provider>
    )
}

export function useWorkspaceContext(): WebWorkspace {
    const value = useContext(WorkspaceContext)
    if (!value) throw new Error('WorkspaceProvider is required')
    return value
}
