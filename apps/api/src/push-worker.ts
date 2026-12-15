import { setTimeout as sleep } from 'node:timers/promises'
import { connect } from './db.ts'
import { connectDevelopment } from './dev-db.ts'
import { pushKeys } from './modules/push/keys.ts'
import { configureSenders } from './modules/push/providers.ts'
import { deliverOne, dispatch } from './modules/push/queue.ts'

const keys = pushKeys(process.env.PUSH_SECRET)
if (!keys) throw new Error('PUSH_SECRET is required')
const senders = configureSenders(process.env)
const db = process.argv.includes('--dev') ? connectDevelopment() : connect()
let stopping = false
for (const signal of ['SIGTERM', 'SIGINT'])
    process.once(signal, () => {
        stopping = true
    })
console.log('Push worker enabled', Object.keys(senders))
try {
    while (!stopping) {
        try {
            await db.transaction(dispatch)
            const results = await Promise.allSettled(
                Array.from({ length: 4 }, () => deliverOne(db, keys, senders)),
            )
            if (results.some((r) => r.status === 'rejected')) throw new Error('Delivery failed')
            if (!results.some((r) => r.status === 'fulfilled' && r.value)) await sleep(1000)
        } catch {
            console.error('Push worker error. Check database, migration and PUSH_SECRET.')
            await sleep(5000)
        }
    }
} finally {
    await db.close()
}
