import { useState } from 'react'
import { Button, Card, Checkbox, Label, Link, toast, Typography } from '@heroui/react'
import { PRIVACY_SECTIONS, PRIVACY_SUMMARY, PRIVACY_VERSION } from '@fan/core'
import { ModalBody, ModalSheet } from '../../ui'
import styles from './privacy-page.module.css'

function PrivacyPolicy() {
    return (
        <div className={styles.policy}>
            <Typography.Paragraph>更新日期 {PRIVACY_VERSION}</Typography.Paragraph>
            <Typography.Paragraph className={styles.summary}>
                {PRIVACY_SUMMARY}
            </Typography.Paragraph>
            {PRIVACY_SECTIONS.map(({ title, text, link }) => (
                <section key={title}>
                    <Typography.Heading level={2}>{title}</Typography.Heading>
                    <Typography.Paragraph>{text}</Typography.Paragraph>
                    {link && (
                        <Link href={link.url} target="_blank" rel="noopener noreferrer">
                            《{link.label}》
                        </Link>
                    )}
                </section>
            ))}
        </div>
    )
}

export function PrivacyPage({
    onAccept,
    onLogout,
}: {
    onAccept?: () => void
    onLogout?: () => Promise<void>
}) {
    return (
        <main className={styles.page}>
            <Card className={styles.card}>
                <Typography.Heading level={1}>饭计划隐私政策</Typography.Heading>
                <PrivacyPolicy />
                {onAccept ? (
                    <div className={styles.actions}>
                        <Button
                            variant="ghost"
                            onPress={() =>
                                void onLogout?.().catch(() =>
                                    toast.danger('退出失败，请检查网络后重试'),
                                )
                            }
                        >
                            退出饭计划
                        </Button>
                        <Button onPress={onAccept}>我已阅读并同意</Button>
                    </div>
                ) : (
                    <Link href="/">返回饭计划</Link>
                )}
            </Card>
        </main>
    )
}

export function PrivacyConsent({
    accepted,
    onChange,
}: {
    accepted: boolean
    onChange: (value: boolean) => void
}) {
    const [open, setOpen] = useState(false)
    return (
        <div className={styles.consent}>
            <Checkbox
                isSelected={accepted}
                onChange={(checked) => (checked ? setOpen(true) : onChange(false))}
            >
                <Checkbox.Content>
                    <Checkbox.Control className={styles.control}>
                        <Checkbox.Indicator />
                    </Checkbox.Control>
                    <Label>我已阅读并同意</Label>
                </Checkbox.Content>
            </Checkbox>
            <Button className={styles.read} variant="ghost" onPress={() => setOpen(true)}>
                《隐私政策》
            </Button>
            <ModalSheet open={open} size="lg" title="饭计划隐私政策" onClose={() => setOpen(false)}>
                <ModalBody>
                    <PrivacyPolicy />
                    {!accepted && (
                        <Button
                            fullWidth
                            className={styles.accept}
                            onPress={() => {
                                onChange(true)
                                setOpen(false)
                            }}
                        >
                            我已阅读并同意
                        </Button>
                    )}
                </ModalBody>
            </ModalSheet>
        </div>
    )
}
