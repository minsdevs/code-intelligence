import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { activateAiBudget, formatTokens, getAiBudget, parseTokens, saveAiBudget, type AiBudgetView } from './aiBudget'

const fetchMock = vi.fn()
const budget: AiBudgetView = {
  available: true, state: 'OFF', policyRevision: '7', activationToken: 'synthetic-activation-token', dailyTokenLimit: '0', monthlyTokenLimit: '0',
  heldTokens: '0', dailyUsedTokens: '0', monthlyUsedTokens: '0',
}
function path(input: RequestInfo | URL) {
  return new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, 'http://localhost').pathname
}
function respond(value: unknown, status = 200) {
  fetchMock.mockImplementation(async (input: RequestInfo | URL) => path(input) === '/api/csrf'
    ? new Response(null, { status: 204 }) : Response.json(value, { status }))
}
function changes() { return fetchMock.mock.calls.filter(call => call[1]?.method === 'POST' || call[1]?.method === 'PUT') }
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock) })
afterEach(() => { vi.unstubAllGlobals() })

describe('exact token amounts', () => {
  it('round trips zero, grouped digits, unsafe JS integers and the database bigint maximum exactly', () => {
    for (const [typed, tokens] of [
      ['0', '0'], ['1', '1'], ['999', '999'], ['1,000', '1000'], ['200,000', '200000'],
      ['9,007,199,254,740,993', '9007199254740993'], ['9,223,372,036,854,775,807', '9223372036854775807'],
    ]) {
      expect(parseTokens(typed)).toBe(tokens)
      expect(parseTokens(tokens)).toBe(tokens)
      expect(formatTokens(tokens)).toBe(typed)
    }
    expect(formatTokens('18446744073709551614')).toBe('18,446,744,073,709,551,614')
  })

  it('rejects signs, decimals, exponents, misplaced grouping, noncanonical and overflowing amounts', () => {
    for (const typed of ['', '-0', '-1', '+1', '1e2', '1.0', '1.5', '.5', '1.', ' 1', '1 ', '1\n', '1 000', '00', '01', '0,000', '01,000',
      ',100', '100,', '1,00', '1,0000', '1000,000', '1,,000', '1,5', 'NaN', 'Infinity', '9223372036854775808', '9,223,372,036,854,775,808', '1'.repeat(200)]) {
      expect(parseTokens(typed), typed).toBeNull()
    }
    for (const tokens of ['', '01', '-1', '1.1', '1e6', '1,000', '1\n', '1'.repeat(129)]) expect(() => formatTokens(tokens)).toThrow()
  })
})

describe('AI budget wire contract', () => {
  it('reads strings without normalizing large aggregate balances or activating', async () => {
    const large = { ...budget, heldTokens: '18446744073709551614' }
    respond(large)
    await expect(getAiBudget()).resolves.toEqual(large)
    expect(changes()).toHaveLength(0)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('posts the exact reviewed revision only on explicit activation and accepts the same authoritative view', async () => {
    respond({ ...budget, state: 'READY' })
    await expect(activateAiBudget('7', 'synthetic-activation-token')).resolves.toMatchObject({ state: 'READY', policyRevision: '7' })
    expect(changes()).toHaveLength(1)
    expect(path(changes()[0][0])).toBe('/api/ai/budget/activate')
    expect(JSON.parse(changes()[0][1].body)).toEqual({ expectedRevision: '7', activationToken: 'synthetic-activation-token' })
  })

  it('saves exact limits and accepts reconciliation state without claiming activation', async () => {
    const input = { expectedRevision: '7', dailyTokenLimit: '9007199254740993', monthlyTokenLimit: '9223372036854775807' }
    respond({ ...budget, ...input, policyRevision: '8', state: 'RECOVERY_REQUIRED' })
    await expect(saveAiBudget(input)).resolves.toMatchObject({ state: 'RECOVERY_REQUIRED', policyRevision: '8' })
    expect(changes()[0][1].method).toBe('PUT')
    expect(JSON.parse(changes()[0][1].body)).toEqual(input)
  })

  for (const field of ['policyRevision', 'dailyTokenLimit', 'monthlyTokenLimit', 'heldTokens', 'dailyUsedTokens', 'monthlyUsedTokens']) {
    it(`rejects lossy numeric ${field} in a status response`, async () => {
      respond({ ...budget, [field]: 9007199254740992 })
      await expect(getAiBudget()).rejects.toMatchObject({ status: 502 })
    })
  }

  it('rejects malformed status, unavailable READY and oversized values', async () => {
    for (const invalid of [
      null, { ...budget, state: 'ON' }, { ...budget, available: false, state: 'READY' },
      { ...budget, policyRevision: '01' }, { ...budget, dailyTokenLimit: '9223372036854775808' },
      { ...budget, heldTokens: '1'.repeat(129) },
      { ...budget, activationToken: undefined }, { ...budget, activationToken: '' },
    ]) {
      respond(invalid)
      await expect(getAiBudget()).rejects.toMatchObject({ status: 502 })
    }
  })

  it('rejects a save ACK that activates, loses exact limits, or does not advance revision', async () => {
    const input = { expectedRevision: '7', dailyTokenLimit: '1', monthlyTokenLimit: '2' }
    for (const invalid of [
      { state: 'READY', policyRevision: '8' }, { state: 'OFF', policyRevision: '7' },
      { state: 'OFF', policyRevision: '8', dailyTokenLimit: '0' },
    ]) {
      respond({ ...budget, ...input, ...invalid })
      await expect(saveAiBudget(input)).rejects.toMatchObject({ status: 502 })
    }
  })

  it('rejects invalid outbound amounts before any CSRF or mutation request', async () => {
    await expect(saveAiBudget({ expectedRevision: '7', dailyTokenLimit: '1e6', monthlyTokenLimit: '0' })).rejects.toMatchObject({ status: 400 })
    await expect(activateAiBudget('01', 'synthetic-activation-token')).rejects.toMatchObject({ status: 400 })
    await expect(activateAiBudget('7', '')).rejects.toMatchObject({ status: 400 })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  for (const [name, call] of [
    ['save', () => saveAiBudget({ expectedRevision: '7', dailyTokenLimit: '0', monthlyTokenLimit: '0' })],
    ['activate', () => activateAiBudget('7', 'synthetic-activation-token')],
  ] as const) {
    it(`does not replay ${name} after a CSRF 403`, async () => {
      respond({ detail: 'Synthetic forbidden' }, 403)
      await expect(call()).rejects.toMatchObject({ status: 403 })
      expect(changes()).toHaveLength(1)
      expect(fetchMock.mock.calls.filter(call => path(call[0]) === '/api/csrf')).toHaveLength(1)
    })
  }
})
