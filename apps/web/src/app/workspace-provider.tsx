import { createContext, useContext, type ReactNode } from 'react'
import { useWorkspace, type WorkspaceState } from '@fan/hooks'
import { clearInvitationUrl, readInvitationToken, type BrowserSession } from './use-browser-session'

type WebWorkspace = WorkspaceState &
    Pick<BrowserSession, 'providers' | 'login' | 'logout' | 'loginError' | 'onSessionExpired'>
const WorkspaceContext = createContext<WebWorkspace | null>(null)

export interface WorkspaceProviderProps extends BrowserSession {
    children: ReactNode
}

export function WorkspaceProvider({
    browserUserId,
    onSessionExpired,
    providers,
    login,
    logout,
    loginError,
    children,
}: WorkspaceProviderProps) {
    const workspace = useWorkspace({
        browserUserId,
        onSessionExpired,
        apiBaseUrl: '',
        invitationToken: readInvitationToken(),
        onClearInvitation: clearInvitationUrl,
    })

    return (
        <WorkspaceContext.Provider
            value={{ ...workspace, providers, login, logout, loginError, onSessionExpired }}
        >
            {children}
        </WorkspaceContext.Provider>
    )
}

export function useWorkspaceContext(): WebWorkspace {
    const value = useContext(WorkspaceContext)
    if (!value) throw new Error('WorkspaceProvider is required')
    return value
}
