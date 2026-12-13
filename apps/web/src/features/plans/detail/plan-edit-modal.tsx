import { useState } from 'react'
import { Button } from '@heroui/react'
import type { PlaceClient } from '@fan/client'
import type { Place, PlanAction, PlanDetail } from '@fan/contracts'
import type { Permissions } from '@fan/core'
import { useSchedule } from '@fan/hooks'
import { ModalBody, ModalFooter, ModalSheet } from '../../../ui'
import { PlaceField } from '../../places'
import { ScheduleFields } from '../schedule/schedule-editor'
import styles from './plan-modals.module.css'

export interface PlanEditModalProps {
    open: boolean
    plan: PlanDetail
    can: Permissions
    api: PlaceClient
    onAct: (action: PlanAction) => Promise<boolean> | void
    onClose: () => void
}

function PlanEditContent({ plan, can, api, onAct, onClose }: Omit<PlanEditModalProps, 'open'>) {
    const [saving, setSaving] = useState(false)
    const [mealPlace, setMealPlace] = useState<Place | undefined>(plan.mealPlace ?? undefined)
    const [optionId, setOptionId] = useState<string>()
    const schedule = useSchedule(plan)
    const options = plan.options.filter((option) => option.id !== plan.selectedOptionId)
    const placeChanged = Boolean(
        optionId ||
        mealPlace?.placeName.trim() !== plan.mealPlace?.placeName ||
        (mealPlace?.address && mealPlace.address !== plan.mealPlace?.address) ||
        (mealPlace?.reference &&
            (mealPlace.reference.id !== plan.mealPlace?.reference?.id ||
                mealPlace.reference.provider !== plan.mealPlace?.reference?.provider)) ||
        (mealPlace?.coordinates &&
            (mealPlace.coordinates.longitude !== plan.mealPlace?.coordinates?.longitude ||
                mealPlace.coordinates.latitude !== plan.mealPlace?.coordinates?.latitude)),
    )
    const canSave =
        (placeChanged || schedule.changed) &&
        (!plan.mealPlace || mealPlace) &&
        (!mealPlace || mealPlace.placeName.trim()) &&
        (!plan.mealAt || schedule.meal) &&
        !schedule.invalidOrder

    function chooseOption(id: string) {
        const option = options.find((item) => item.id === id)
        if (!option) return
        setOptionId(option.id)
        setMealPlace({
            placeName: option.placeName,
            address: option.address ?? undefined,
            coordinates: option.coordinates ?? undefined,
            reference: option.reference ?? undefined,
        })
    }

    async function save() {
        if (!canSave || saving) return
        setSaving(true)
        try {
            const ok = await onAct({
                kind: 'setSchedule',
                ...(schedule.changed && schedule.changes),
                optionId,
                mealPlace: placeChanged && !optionId ? mealPlace : undefined,
            })
            if (ok !== false) onClose()
        } finally {
            setSaving(false)
        }
    }

    return (
        <>
            <ModalBody>
                <fieldset className={styles.editFields} disabled={saving}>
                    {can.confirm && (
                        <div className={styles.mealField}>
                            <PlaceField
                                label="用餐地点"
                                api={api}
                                value={mealPlace}
                                onChange={(place) => {
                                    setOptionId(undefined)
                                    setMealPlace(place)
                                }}
                            />
                            {options.length > 0 && (
                                <select
                                    aria-label="候选地点"
                                    value={optionId ?? ''}
                                    onChange={(event) => chooseOption(event.target.value)}
                                >
                                    <option disabled value="">
                                        从候选地点选择
                                    </option>
                                    {options.map((option) => (
                                        <option key={option.id} value={option.id}>
                                            {option.placeName} · {option.votes} 票
                                            {option.address && ' · ' + option.address}
                                        </option>
                                    ))}
                                </select>
                            )}
                        </div>
                    )}
                    <ScheduleFields api={api} plan={plan} schedule={schedule} />
                </fieldset>
            </ModalBody>
            <ModalFooter>
                <Button variant="ghost" isDisabled={saving} onPress={onClose}>
                    取消
                </Button>
                <Button isDisabled={saving || !canSave} onPress={() => void save()}>
                    {saving ? '保存中…' : '保存安排'}
                </Button>
            </ModalFooter>
        </>
    )
}

export function PlanEditModal({ open, plan, can, api, onAct, onClose }: PlanEditModalProps) {
    if (!open) return null

    return (
        <ModalSheet open title="编辑饭局" onClose={onClose} size="md">
            <PlanEditContent
                key={plan.version}
                plan={plan}
                can={can}
                api={api}
                onAct={onAct}
                onClose={onClose}
            />
        </ModalSheet>
    )
}
