import { useState } from 'react'
import { Button, Card, Form, Spinner, Typography } from '@heroui/react'
import { LogIn, Sparkles } from 'lucide-react'
import type { AccountViewProps } from '@fan/core'
import { ErrorBanner } from '../../ui'
import { TokenField } from './token-field'
import styles from './login-page.module.css'

interface LoginPageProps extends Pick<
    AccountViewProps,
    'onLogin' | 'demoToken' | 'onChangeAccount'
> {
    busy: boolean
    error: string
    hasInvitation: boolean
}

export function LoginPage({
    busy,
    error,
    hasInvitation,
    onLogin,
    demoToken,
    onChangeAccount,
}: LoginPageProps) {
    const [token, setToken] = useState('')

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
                {onLogin && (
                    <Button fullWidth size="lg" isDisabled={busy} onPress={onLogin}>
                        {busy ? <Spinner size="sm" /> : <LogIn size={18} aria-hidden="true" />}
                        使用 Rauthy 登录
                    </Button>
                )}
                {demoToken && (
                    <Form
                        className={styles.form}
                        onSubmit={(event) => {
                            event.preventDefault()
                            if (token.trim()) onChangeAccount(token.trim())
                        }}
                    >
                        <TokenField value={token} onChange={setToken} />
                        <Button fullWidth type="submit" isDisabled={!token.trim() || busy}>
                            登录
                        </Button>
                        <Button
                            fullWidth
                            type="button"
                            variant="secondary"
                            isDisabled={busy}
                            onPress={() => onChangeAccount(demoToken)}
                        >
                            <Sparkles size={16} aria-hidden="true" />
                            使用演示账号
                        </Button>
                    </Form>
                )}
                {!onLogin && !demoToken && (
                    <Button fullWidth variant="secondary" onPress={() => location.reload()}>
                        重新加载
                    </Button>
                )}
            </Card>
        </main>
    )
}
