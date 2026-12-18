import { Chip } from '@heroui/react'
import { PLAN_STATUS_LABELS, type StatusBadgeProps } from '@fan/core'
import { statusTones } from '@fan/design-tokens'
import styles from './status-badge.module.css'

export function StatusBadge({ status, active }: StatusBadgeProps & { active?: boolean }) {
    const tone = statusTones[status]
    return (
        <Chip
            size="sm"
            className={styles.badge}
            style={{ backgroundColor: tone.bg, color: tone.fg }}
        >
            {active ? '正在进行' : PLAN_STATUS_LABELS[status]}
        </Chip>
    )
}
