import { useState } from 'react'
import { Button } from '@heroui/react'
import { TextField } from '../../ui'
import styles from './add-friend-form.module.css'

export interface AddFriendFormProps {
    onSubmit: (userId: string) => Promise<boolean> | void
}

export function AddFriendForm({ onSubmit }: AddFriendFormProps) {
    const [friendId, setFriendId] = useState('')
    return (
        <form
            className={styles.form}
            onSubmit={async (event) => {
                event.preventDefault()
                const value = friendId.trim()
                if (!value) return
                const ok = await onSubmit(value)
                if (ok !== false) setFriendId('')
            }}
        >
            <TextField
                label="好友 ID"
                placeholder="输入对方的好友 UUID"
                autoCapitalize="none"
                autoCorrect="off"
                required
                value={friendId}
                onChange={(event) => setFriendId(event.target.value)}
            />
            <Button type="submit" fullWidth isDisabled={!friendId.trim()}>
                添加好友
            </Button>
        </form>
    )
}
