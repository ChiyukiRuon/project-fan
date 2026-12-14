import pg from 'pg'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'

export interface Sql {
    query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>
    exec(sql: string): Promise<unknown>
}
export interface Database {
    transaction<T>(fn: (sql: Sql) => Promise<T>): Promise<T>
}

export function connect(connectionString = process.env.DATABASE_URL, options?: string) {
    if (!connectionString) throw new Error('DATABASE_URL is required')
    const pool = new pg.Pool({ connectionString, options })
    return {
        async transaction<T>(fn: (sql: Sql) => Promise<T>) {
            const client = await pool.connect()
            try {
                await client.query('BEGIN')
                const result = await fn({
                    query: (sql, values) => client.query(sql, values),
                    exec: (sql) => client.query(sql),
                })
                await client.query('COMMIT')
                return result
            } catch (error) {
                await client.query('ROLLBACK')
                throw error
            } finally {
                client.release()
            }
        },
        close: () => pool.end(),
    }
}

export const digest = (value: string) => createHash('sha256').update(value).digest()

export async function applySchema(sql: Sql) {
    const schema = await readFile(new URL('../schema.sql', import.meta.url), 'utf8')
    await sql.exec(schema)
}

export async function initializeDatabase(db: Database) {
    await db.transaction(applySchema)
}
