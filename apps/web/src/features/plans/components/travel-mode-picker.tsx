import { ToggleButton, ToggleButtonGroup } from '@heroui/react'
import { routeModes, type RouteMode } from '@fan/contracts'
import { travelModes } from './travel-modes'
import styles from './travel-mode-picker.module.css'

interface TravelModePickerProps {
    label: string
    value: RouteMode
    disabled?: boolean
    compact?: boolean
    onChange: (mode: RouteMode) => void
}

export function TravelModePicker({
    label,
    value,
    disabled,
    compact,
    onChange,
}: TravelModePickerProps) {
    return (
        <ToggleButtonGroup
            className={compact ? styles.compact : styles.modes}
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
                    <ToggleButton
                        variant="ghost"
                        key={option}
                        id={option}
                        aria-label={label}
                        isIconOnly={compact}
                    >
                        <Icon size={19} aria-hidden="true" />
                        {!compact && label}
                    </ToggleButton>
                )
            })}
        </ToggleButtonGroup>
    )
}
