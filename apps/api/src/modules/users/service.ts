import type { Sql } from '../../db.ts'
import { Failure } from '../../shared/failure.ts'
import * as repository from './repository.ts'

export { listFriends, removeFriend, syncIdentity } from './repository.ts'
export type { Identity } from './repository.ts'

export async function profile(sql: Sql, user: string) {
    const result = await repository.findProfile(sql, user)
    if (!result) throw new Failure(404, 'user_not_found')
    return result
}

export async function addFriend(sql: Sql, user: string, userId: string) {
    if (userId.toLowerCase() === user) throw new Failure(400, 'cannot_add_self')
    const friend = await profile(sql, userId)
    await repository.addFriend(sql, user, userId)
    return friend
}
