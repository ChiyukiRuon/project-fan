export function optionalAvatar(row: Record<string, unknown>) {
    if (row.avatarUrl === null) delete row.avatarUrl
    return row
}
