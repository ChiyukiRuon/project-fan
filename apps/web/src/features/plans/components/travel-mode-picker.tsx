import { ToggleButton, ToggleButtonGroup } from '@heroui/react'
import { routeModes, type RouteMode } from '@fan/contracts'
import { travelModes } from './travel-modes'
import styles from './travel-mode-picker.module.css'

interface TravelModePickerProps {
    label: string
    value: RouteMode
    disabled?: boolean
    onChange: (mode: RouteMode) => void
}

export function TravelModePicker({ label, value, disabled, onChange }: TravelModePickerProps) {
    return (
        <ToggleButtonGroup
            className={styles.modes}
            fullWidth
            isDetached
            selectionMode="single"
            disallowEmptySelection
            isDisabled={disabled}
            aria-label={label}
            selectedKeys={[value]}
            onSelectionChange={(keys) => {
                const next = routeModes.find((option) => keys.has(option))
                if (next) onChange(next)
            }}
        >
            {routeModes.map((option) => {
                const { label, Icon } = travelModes[option]
                return (
                    <ToggleButton variant="ghost" key={option} id={option}>
                        <Icon size={19} aria-hidden="true" />
                        {label}
                    </ToggleButton>
                )
            })}
        </ToggleButtonGroup>
    )
}
