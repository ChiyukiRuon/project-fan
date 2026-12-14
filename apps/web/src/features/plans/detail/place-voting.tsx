import { useState } from 'react'
import { Button, Card, Chip, Typography } from '@heroui/react'
import { CheckCircle2, MapPinPlus, MessageSquareMore, ThumbsUp } from 'lucide-react'
import type { PlaceClient } from '@fan/client'
import type { Place, PlanAction } from '@fan/contracts'
import type { ConfirmRequest, PlaceVotingProps } from '@fan/core'
import { ConfirmDialog } from '../../../ui'
import { PlaceField } from '../../places'
import styles from './plan-detail.module.css'

export interface WebPlaceVotingProps extends PlaceVotingProps {
    api: PlaceClient
}

interface PendingConfirm {
    request: ConfirmRequest
    action: PlanAction
}

export function PlaceVoting({ plan, can, api, onAct }: WebPlaceVotingProps) {
    const [place, setPlace] = useState<Place>()
    const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null)

    const options = plan.options.filter((option) => option.id !== plan.selectedOptionId)
    const showSection = can.discuss || options.length > 0 || can.vote || can.confirm

    if (!showSection) return null

    return (
        <section className={styles.section}>
            {can.discuss && (
                <Button
                    variant="secondary"
                    className={styles.discuss}
                    onPress={() => onAct({ kind: 'transition', status: 'discussing' })}
                >
                    <MessageSquareMore size={16} />
                    开启地点协商
                </Button>
            )}

            {options.length > 0 && (
                <div className={styles.subBlock}>
                    <Typography.Heading level={4} className={styles.sectionTitle}>
                        候选地点
                    </Typography.Heading>
                    <div className={styles.optionList}>
                        {options.map((option) => (
                            <Card variant="secondary" className={styles.optionCard} key={option.id}>
                                <div className={styles.optionInfo}>
                                    <div className={styles.optionTitleRow}>
                                        <strong className={styles.optionName}>
                                            {option.placeName}
                                        </strong>
                                        <Chip size="sm" className={styles.votePill}>
                                            {option.votes} 票
                                        </Chip>
                                    </div>
                                    {option.address && (
                                        <span className={styles.optionAddress}>
                                            {option.address}
                                        </span>
                                    )}
                                </div>

                                <div className={styles.optionActions}>
                                    {can.vote && (
                                        <Button
                                            size="sm"
                                            variant={option.supported ? 'primary' : 'secondary'}
                                            onPress={() =>
                                                onAct({
                                                    kind: 'vote',
                                                    optionId: option.id,
                                                    support: !option.supported,
                                                })
                                            }
                                        >
                                            <ThumbsUp size={14} />
                                            {option.supported ? '撤票' : '支持'}
                                        </Button>
                                    )}
                                    {can.confirm && (
                                        <Button
                                            size="sm"
                                            onPress={() =>
                                                setPendingConfirm({
                                                    request: {
                                                        title: '确定用餐地点',
                                                        description: `确定在「${option.placeName}」用餐？`,
                                                        confirmLabel: '确定地点',
                                                        tone: 'primary',
                                                    },
                                                    action: {
                                                        kind: 'confirm',
                                                        optionId: option.id,
                                                    },
                                                })
                                            }
                                        >
                                            <CheckCircle2 size={14} />
                                            选定
                                        </Button>
                                    )}
                                </div>
                            </Card>
                        ))}
                    </div>
                </div>
            )}

            {(can.vote || can.confirm) && (
                <div className={styles.proposeBox}>
                    <PlaceField api={api} label="新地点" value={place} onChange={setPlace} />
                    <div className={styles.actionRow}>
                        {can.vote && (
                            <Button
                                variant="secondary"
                                isDisabled={!place}
                                onPress={async () => {
                                    if (!place) return
                                    const ok = await onAct({ kind: 'propose', places: [place] })
                                    if (ok !== false) setPlace(undefined)
                                }}
                            >
                                <MapPinPlus size={15} />
                                提议地点
                            </Button>
                        )}
                        {can.confirm && (
                            <Button
                                isDisabled={!place}
                                onPress={() => {
                                    if (!place) return
                                    setPendingConfirm({
                                        request: {
                                            title: '确定用餐地点',
                                            description: `确定在「${place.placeName}」用餐？`,
                                            confirmLabel: '确定地点',
                                            tone: 'primary',
                                        },
                                        action: { kind: 'confirm', mealPlace: place },
                                    })
                                }}
                            >
                                <CheckCircle2 size={15} />
                                {plan.mealPlace ? '更换地点' : '直接确定地点'}
                            </Button>
                        )}
                    </div>
                </div>
            )}

            <ConfirmDialog
                request={pendingConfirm?.request ?? null}
                onCancel={() => setPendingConfirm(null)}
                onConfirm={async () => {
                    const current = pendingConfirm
                    setPendingConfirm(null)
                    if (!current) return
                    const ok = await onAct(current.action)
                    if (
                        ok !== false &&
                        current.action.kind === 'confirm' &&
                        'mealPlace' in current.action
                    ) {
                        setPlace(undefined)
                    }
                }}
            />
        </section>
    )
}
