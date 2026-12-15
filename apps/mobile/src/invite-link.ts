const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const invite = new RegExp(
    '^(?:https?://[^/?#\\s]+/invite|top\\.chiyukiruon\\.fan://invite)#(' +
        uuid +
        '\\.' +
        uuid +
        ')$',
    'i',
)

export function invitationToken(input: string) {
    return invite.exec(input.trim())?.[1] ?? ''
}
