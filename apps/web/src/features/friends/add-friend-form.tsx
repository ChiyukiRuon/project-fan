import { useState } from 'react'
import { Button, Form } from '@heroui/react'
import { ModalBody, ModalFooter, TextField } from '../../ui'
import styles from './add-friend-form.module.css'

export interface AddFriendFormProps {
    onSubmit: (userId: string) => Promise<boolean> | void
}

export function AddFriendForm({ onSubmit }: AddFriendFormProps) {
    const [friendId, setFriendId] = useState('')
    return (
        <Form
            className={styles.form}
            onSubmit={async (event) => {
                event.preventDefault()
                const value = friendId.trim()
                if (!value) return
                const ok = await onSubmit(value)
                if (ok !== false) setFriendId('')
            }}
        >
            <ModalBody>
                <TextField
                    label="好友 ID"
                    placeholder="输入对方的好友 UUID"
                    autoCapitalize="none"
                    autoCorrect="off"
                    isRequired
                    value={friendId}
                    onChange={setFriendId}
                />
            </ModalBody>
            <ModalFooter>
                <Button type="submit" isDisabled={!friendId.trim()}>
                    添加好友
                </Button>
            </ModalFooter>
        </Form>
    )
}
