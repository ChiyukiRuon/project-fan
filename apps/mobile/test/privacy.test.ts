import assert from 'node:assert/strict'
import test from 'node:test'
import { readStoredSession, sessionUsername } from '../src/session-storage.ts'

const userId = '432ec821-3178-4f48-a3e4-94ee4443754e'
const mobileSession = 'device-session'

test('legacy and outdated sessions require consent without losing the device session', () => {
    for (const username of [userId, JSON.stringify({ userId, privacyVersion: 'old' })]) {
        assert.deepEqual(readStoredSession(username, mobileSession), {
            session: { userId, mobileSession },
            needsConsent: true,
        })
    }
})

test('confirmed sessions restore without collecting consent again', () => {
    assert.deepEqual(readStoredSession(sessionUsername(userId), mobileSession), {
        session: { userId, mobileSession },
        needsConsent: false,
    })
})
