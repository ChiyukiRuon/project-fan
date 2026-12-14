import { Button, Chip } from '@heroui/react'
import { ChevronsUpDown, History, Inbox, LayoutGrid, UsersRound } from 'lucide-react'
import type { Profile } from '@fan/contracts'
import { NAV_TABS, type NavTabId } from '@fan/core'
import { Avatar } from '../ui'
import styles from './navigation.module.css'

const TAB_ICONS = {
    home: LayoutGrid,
    pending: Inbox,
    history: History,
    friends: UsersRound,
} as const

export interface NavigationProps {
    activePage: NavTabId
    pendingCount: number
    profile?: Profile
    isDemo: boolean
    onNavigate: (page: NavTabId) => void
    onOpenAccount: () => void
}

export function Navigation({
    activePage,
    pendingCount,
    profile,
    isDemo,
    onNavigate,
    onOpenAccount,
}: NavigationProps) {
    return (
        <div className={styles.sidebar}>
            <div className={styles.topBar}>
                <div className={styles.brand}>
                    <img
                        src="/icon.svg"
                        alt=""
                        width={38}
                        height={38}
                        className={styles.brandIcon}
                        aria-hidden="true"
                    />
                    <span className={styles.brandName}>饭计划</span>
                </div>

                <Button
                    variant="ghost"
                    type="button"
                    className={styles.account}
                    aria-label="切换或管理账号"
                    onPress={onOpenAccount}
                >
                    <Avatar
                        name={profile?.displayName || '我'}
                        avatarUrl={profile?.avatarUrl}
                        size="md"
                    />
                    <span className={styles.accountMeta}>
                        <strong className={styles.accountName}>
                            {profile?.displayName || '登录'}
                        </strong>
                        {isDemo && profile && <small className={styles.accountTag}>演示模式</small>}
                    </span>
                    <ChevronsUpDown
                        size={16}
                        className={styles.accountChevron}
                        aria-hidden="true"
                    />
                </Button>
            </div>

            <nav className={styles.nav} aria-label="主导航">
                {NAV_TABS.map(({ id, title, shortTitle }) => {
                    const Icon = TAB_ICONS[id]
                    const active = activePage === id
                    return (
                        <Button
                            variant="ghost"
                            key={id}
                            type="button"
                            className={styles.tab}
                            aria-current={active ? 'page' : undefined}
                            onPress={() => onNavigate(id)}
                        >
                            <Icon size={20} className={styles.tabIcon} aria-hidden="true" />
                            <span className={styles.tabLabelFull}>{title}</span>
                            <span className={styles.tabLabelShort}>{shortTitle}</span>
                            {id === 'pending' && pendingCount > 0 && (
                                <Chip
                                    size="sm"
                                    className={styles.badge}
                                    aria-label={`${pendingCount} 条待处理邀请`}
                                >
                                    {pendingCount > 99 ? '99+' : pendingCount}
                                </Chip>
                            )}
                        </Button>
                    )
                })}
            </nav>
        </div>
    )
}
