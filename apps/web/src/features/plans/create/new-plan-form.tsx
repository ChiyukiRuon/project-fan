import { useState } from 'react'
import { Button } from '@heroui/react'
import type { PlaceClient } from '@fan/client'
import type { Place } from '@fan/contracts'
import type { NewPlanFormProps } from '@fan/core'
import { useSchedule } from '@fan/hooks'
import { ModalBody, ModalFooter, TextField } from '../../../ui'
import { FriendPicker } from '../../friends'
import { PlaceField } from '../../places'
import { ScheduleFields } from '../schedule/schedule-editor'
import styles from './new-plan-form.module.css'

export interface WebNewPlanFormProps extends NewPlanFormProps {
    api: PlaceClient
}

export function NewPlanForm({ api, friends, onSubmit }: WebNewPlanFormProps) {
    const [title, setTitle] = useState('')
    const [place, setPlace] = useState<Place>()
    const schedule = useSchedule()
    const [inviteeIds, setInviteeIds] = useState<string[]>([])

    return (
        <form
            className={styles.form}
            onSubmit={(event) => {
                event.preventDefault()
                const trimmed = title.trim()
                if (!trimmed) return
                onSubmit({
                    title: trimmed,
                    ...schedule.values,
                    mealPlace: place,
                    inviteeIds,
                })
            }}
        >
            <ModalBody>
                <div className={styles.fields}>
                    <TextField
                        name="title"
                        label="饭局名称"
                        required
                        maxLength={100}
                        placeholder="必填"
                        value={title}
                        onChange={(event) => setTitle(event.target.value)}
                    />

                    <PlaceField label="用餐地点" api={api} value={place} onChange={setPlace} />

                    <ScheduleFields api={api} schedule={schedule} />

                    {friends.length > 0 && (
                        <FriendPicker
                            friends={friends}
                            selected={inviteeIds}
                            onConfirm={setInviteeIds}
                        />
                    )}
                </div>
            </ModalBody>
            <ModalFooter>
                <Button type="submit" isDisabled={!title.trim() || schedule.invalidOrder}>
                    创建饭局
                </Button>
            </ModalFooter>
        </form>
    )
}
