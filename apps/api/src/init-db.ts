import { connect, initializeDatabase } from './db.ts'
const db = connect()
try {
    await initializeDatabase(db)
} finally {
    await db.close()
}
