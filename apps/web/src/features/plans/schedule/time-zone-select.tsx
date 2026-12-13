import { Label, ListBox, Select } from '@heroui/react'
import { offsets } from '@fan/core'

export interface TimeZoneSelectProps {
    value: string
    onChange: (offset: string) => void
}

export function TimeZoneSelect({ value, onChange }: TimeZoneSelectProps) {
    const choices = offsets.includes(value) ? offsets : [value, ...offsets]
    return (
        <Select
            value={value}
            onChange={(key) => {
                if (typeof key === 'string') onChange(key)
            }}
        >
            <Label>时区</Label>
            <Select.Trigger>
                <Select.Value />
                <Select.Indicator />
            </Select.Trigger>
            <Select.Popover>
                <ListBox>
                    {choices.map((offset) => (
                        <ListBox.Item key={offset} id={offset} textValue={'GMT' + offset}>
                            GMT{offset}
                            <ListBox.ItemIndicator />
                        </ListBox.Item>
                    ))}
                </ListBox>
            </Select.Popover>
        </Select>
    )
}
