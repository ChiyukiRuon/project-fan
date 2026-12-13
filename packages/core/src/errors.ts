export const ERROR_MESSAGES: Record<string, string> = {
    unauthorized: '令牌无效或已过期，请重新登录',
    invalid_request: '请检查填写的内容和格式',
    meeting_after_meal: '集合时间不能晚于用餐时间',
    time_expired: '请选择未来的时间',
    option_expired: '请先将用餐时间调整到未来',
    invite_unavailable: '邀请已失效或无法邀请此好友',
    user_not_found: '没有找到该用户',
    cannot_add_self: '不能添加自己',
    stale_version: '饭局有更新，已刷新详情，请确认后重试',
    plan_not_found: '饭局不存在或已无法访问',
    environment_unavailable: '服务暂不可用，可手动输入地点',
    forecast_unavailable: '暂无该日期预报',
}

export function getErrorText(error: unknown): string {
    return (
        (error instanceof Error && ERROR_MESSAGES[error.message]) ||
        '操作失败，请检查网络和 API 服务'
    )
}
