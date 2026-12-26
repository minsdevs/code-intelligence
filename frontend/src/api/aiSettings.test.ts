import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadAiModels, saveAiSettings } from './aiSettings'

const fetchMock = vi.fn()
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

describe('AI model list', () => {
  it('posts the key in the body only and returns the list in server order', async () => {
    const models = [{ id: 'model-b', shutdownDate: null }, { id: 'model-a', shutdownDate: '2027-02-28' }, { id: 'x'.repeat(128), shutdownDate: null }]
    respond(models)
    await expect(loadAiModels('openai', 'synthetic-key')).resolves.toEqual(models)
    expect(changes()).toHaveLength(1)
    expect(changes()[0][0]).toBe('/api/ai/settings/models')
    expect(changes()[0][1].method).toBe('POST')
    expect(JSON.parse(changes()[0][1].body)).toEqual({ provider: 'openai', apiKey: 'synthetic-key' })
  })

  it('rejects a malformed list', async () => {
    const model = { id: 'model-a', shutdownDate: null }
    for (const invalid of [
      null, { models: [model] }, [null], ['model-a'], [{ ...model, id: '' }], [{ ...model, id: ' ' }], [{ ...model, id: 7 }],
      [{ ...model, id: 'x'.repeat(129) }], [model, model], [{ id: 'model-a' }], [{ ...model, shutdownDate: '' }],
      [{ ...model, shutdownDate: '2027-02-30' }], [{ ...model, shutdownDate: '2027-1-1' }], [{ ...model, shutdownDate: '2027-01-01T00:00:00Z' }],
    ]) {
      respond(invalid)
      await expect(loadAiModels('openai', ''), JSON.stringify(invalid)).rejects.toMatchObject({ status: 502 })
    }
  })

  it('keeps the failure code and does not resend after a CSRF rejection', async () => {
    respond({ detail: 'Synthetic refusal', code: 'AI_MODELS_KEY_REJECTED' }, 422)
    await expect(loadAiModels('openai', 'synthetic-key')).rejects.toMatchObject({ status: 422, code: 'AI_MODELS_KEY_REJECTED' })
    expect(changes()).toHaveLength(1)
    respond({ detail: 'Synthetic forbidden', code: 'CSRF_INVALID' }, 403)
    await expect(loadAiModels('openai', 'synthetic-key')).rejects.toMatchObject({ status: 403 })
    expect(changes()).toHaveLength(2)
  })
})

it('saves the whole setting with a null model default', async () => {
  respond({})
  await saveAiSettings({ provider: 'openai', model: 'model-a', reasoningEffort: null, maxOutputTokens: 4096 }, '')
  expect(changes()[0][1].method).toBe('PUT')
  expect(JSON.parse(changes()[0][1].body)).toEqual({ provider: 'openai', model: 'model-a', reasoningEffort: null, maxOutputTokens: 4096, apiKey: '' })
})
