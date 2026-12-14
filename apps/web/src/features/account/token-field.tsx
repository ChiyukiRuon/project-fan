import { TextField } from '../../ui'

interface TokenFieldProps {
    value: string
    onChange: (token: string) => void
}

export function TokenField({ value, onChange }: TokenFieldProps) {
    return (
        <TextField
            label="开发会话令牌"
            type="password"
            autoCapitalize="none"
            autoCorrect="off"
            placeholder="粘贴 pnpm seed 输出的 token"
            required
            value={value}
            onChange={(event) => onChange(event.target.value)}
        />
    )
}
