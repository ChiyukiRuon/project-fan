export const ERROR_MESSAGES: Record<string, string> = {
    unauthorized: '登录已失效，请重新登录',
    login_unavailable: '暂时无法连接登录服务，请稍后重试',
    invalid_origin: '请使用服务配置的 Web 地址登录',
    photo_too_large: '请选取不超过 32 MB 的照片',
    invalid_photo: '照片格式或大小不符合要求，请重新选择',
    photo_unavailable: '饭局照片上传服务暂不可用',
    photo_upload_failed: '照片上传失败，请稍后重试',
    plan_not_started: '饭局尚未开始',
    plan_archived: '饭局已归档，可查看和保存已有照片',
    plan_cancelled: '饭局已取消，可查看和保存已有照片',
    invalid_avatar: '头像格式无效，请重新选择图片',
    avatar_unavailable: '头像上传服务暂不可用',
    avatar_upload_failed: '头像上传失败，请稍后重试',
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
    destination_changed: '行程终点已变更，请重新打开饭局',
    destination_required: '请先在地图上确认行程终点',
    route_changed: '路线已变化，请重新查询后选择',
    route_unavailable: '未找到可用路线，请换一种交通方式或检查地点',
    plan_ended: '饭局已结束',
    accept_first: '请先接受饭局邀请',
}

export function getErrorText(error: unknown): string {
    return (
        (error instanceof Error && ERROR_MESSAGES[error.message]) ||
        '操作失败，请检查网络和 API 服务'
    )
}
