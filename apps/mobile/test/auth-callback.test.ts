import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mobileCallback } from '@fan/contracts'
import { authorizationState, callbackStatus } from '../src/auth-callback.ts'

test('authorization must name the app callback and include one state', () => {
    const url =
        'https://sso.example.org/authorize?redirect_uri=' + encodeURIComponent(mobileCallback)
    assert.equal(authorizationState(url + '&state=abc'), 'abc')
    assert.throws(() => authorizationState(url))
    assert.throws(() => authorizationState(url + '&state=a&state=b'))
    assert.throws(() => authorizationState('https://sso.example.org/authorize?state=a'))
})

test('the current login can complete or be cancelled', () => {
    const url = mobileCallback + '?state=abc'
    assert.equal(callbackStatus(url + '&code=123', 'abc'), 'success')
    assert.equal(callbackStatus(url + '&error=access_denied', 'abc'), 'cancelled')
})

test('reject callbacks from another login, malformed codes and mixed outcomes', () => {
    for (const value of [
        mobileCallback + '/other?state=abc&code=123',
        mobileCallback + '?state=old&code=123',
        mobileCallback + '?state=abc&error=access_denied&code=123',
        mobileCallback + '?state=abc&state=other&code=123',
        mobileCallback + '?state=abc&code=123&code=456',
        mobileCallback + '?state=abc&code=',
        mobileCallback + '?state=abc&error=server_error',
    ])
        assert.equal(callbackStatus(value, 'abc'), 'invalid')
})
