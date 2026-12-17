import { useState } from 'react'
import { Button, Card, Spinner, Typography } from '@heroui/react'
import { LogIn } from 'lucide-react'
import type { LoginProviderInfo } from '@fan/contracts'
import { ErrorBanner, useDelayedFlag } from '../../ui'
import { PrivacyConsent } from './privacy-page'
import styles from './login-page.module.css'

interface LoginPageProps {
    providers: LoginProviderInfo[]
    onLogin: (provider: string) => void
    busy: boolean
    error: string
    hasInvitation: boolean
}

export function LoginPage({ busy, error, hasInvitation, onLogin, providers }: LoginPageProps) {
    const [accepted, setAccepted] = useState(false)
    const pending = useDelayedFlag(busy)
    return (
        <main className={styles.page}>
            <Card
                render={(props) => <section {...props} />}
                className={styles.card}
                aria-labelledby="login-title"
            >
                <header className={styles.header}>
                    <img src="/icon.svg" alt="" width={68} height={68} />
                    <Typography.Heading
                        level={1}
                        align="center"
                        id="login-title"
                        className={styles.title}
                    >
                        登录饭计划
                    </Typography.Heading>
                    <Typography.Paragraph align="center">
                        {hasInvitation
                            ? '登录以继续接受邀请。'
                            : '和好友约时间、选餐厅，一起吃顿饭。'}
                    </Typography.Paragraph>
                </header>

                {error && <ErrorBanner message={error} />}
                {providers.map(({ id, name }) => (
                    <Button
                        key={id}
                        fullWidth
                        size="lg"
                        isDisabled={!accepted || pending}
                        onPress={() => {
                            if (accepted && !busy) onLogin(id)
                        }}
                    >
                        <span className={styles.icon}>
                            {pending ? (
                                <Spinner size="sm" aria-label="登录中" />
                            ) : (
                                <LogIn size={18} aria-hidden="true" />
                            )}
                        </span>
                        使用 {name} 登录
                    </Button>
                ))}
                {!providers.length && (
                    <Button fullWidth variant="secondary" onPress={() => location.reload()}>
                        重新加载
                    </Button>
                )}
                <PrivacyConsent accepted={accepted} onChange={setAccepted} />
            </Card>
        </main>
    )
}
