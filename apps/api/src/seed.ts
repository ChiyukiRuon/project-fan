import { randomBytes } from 'node:crypto'
import { connect, digest } from './db.ts'
if (process.env.NODE_ENV === 'production') throw new Error('Development only')
const db = connect()
try {
    const token = randomBytes(32).toString('hex')
    const userId = await db.transaction(async (sql) => {
        const { rows } = await sql.query(
            'INSERT INTO users(display_name) VALUES ($1) RETURNING id',
            [process.argv[2] ?? '饭友'],
        )
        const id = rows[0]!.id
        await sql.query("INSERT INTO sessions VALUES ($1,$2,now()+interval '1 day')", [
            digest(token),
            id,
        ])
        return id
    })
    console.log({ userId, token })
} finally {
    await db.close()
}
