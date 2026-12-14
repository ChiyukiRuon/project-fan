import { Input, Label, TextField as HeroTextField } from '@heroui/react'
import type { ComponentProps } from 'react'
import styles from './text-field.module.css'

export interface TextFieldProps
    extends
        Omit<
            ComponentProps<typeof Input>,
            'onChange' | 'required' | 'value' | 'type' | 'className'
        >,
        Pick<ComponentProps<typeof HeroTextField>, 'type' | 'value' | 'isRequired' | 'onChange'> {
    label: string
    className?: string
}

export function TextField({
    label,
    className,
    name,
    type,
    value,
    isRequired,
    onChange,
    ...inputProps
}: TextFieldProps) {
    return (
        <HeroTextField
            className={[styles.field, className].filter(Boolean).join(' ')}
            name={name}
            type={type}
            value={value}
            isRequired={isRequired}
            onChange={onChange}
        >
            <Label className={styles.label}>{label}</Label>
            <Input {...inputProps} />
        </HeroTextField>
    )
}
