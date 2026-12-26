import { ApiError, apiGet, apiSend } from './client'

export const REASONING_EFFORTS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const
export type ReasoningEffort = (typeof REASONING_EFFORTS)[number]
export const MIN_OUTPUT_TOKENS = 256
export const MAX_OUTPUT_TOKENS = 128_000

export type AiSettingView = {
  provider: 'openai' | 'gemini' | null
  model: string | null
  /** Null is the model default: no value is sent to the provider. */
  reasoningEffort: ReasoningEffort | null
  maxOutputTokens: number
  keyMasked: string | null
  keySet: boolean
  state: 'ENABLED' | 'OFF' | 'RECONNECT_REQUIRED'
  /** Previously admitted requests; diagnostic only, not a budget or cancellation guarantee. */
  activeRequests: number
}

export type AiModelView = {
  id: string
  /** YYYY-MM-DD when the provider announced one. */
  shutdownDate: string | null
}

export type AiSettingInput = {
  provider: 'openai' | 'gemini'
  model: string
  reasoningEffort: ReasoningEffort | null
  maxOutputTokens: number
}

export function isReasoningEffort(value: unknown): value is ReasoningEffort {
  return REASONING_EFFORTS.some(effort => effort === value)
}

export function getAiSettings(): Promise<AiSettingView | null> {
  return apiGet<AiSettingView | null>('/api/ai/settings')
}

/** Contacts the provider, so call it only on an explicit user action. An empty key uses the stored one. */
export async function loadAiModels(provider: string, apiKey: string): Promise<AiModelView[]> {
  const models = await apiSend<AiModelView[]>('/api/ai/settings/models', {
    method: 'POST', body: { provider, apiKey }, retryOnCsrfFailure: false,
  })
  if (!Array.isArray(models) || !models.every(isModel) || new Set(models.map(model => model.id)).size !== models.length) {
    throw new ApiError(502, 'AI model list is incomplete.')
  }
  return models
}

function isModel(model: AiModelView | null | undefined): boolean {
  return typeof model?.id === 'string' && model.id.trim().length > 0 && model.id.length <= 128
    && (model.shutdownDate === null || isDate(model.shutdownDate))
}

function isDate(value: unknown): boolean {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === value
}

/** An empty key reuses the stored key of the same provider. */
export function saveAiSettings(setting: AiSettingInput, apiKey: string): Promise<AiSettingView> {
  return apiSend<AiSettingView>('/api/ai/settings', {
    method: 'PUT',
    body: { ...setting, apiKey },
  })
}

export function clearAiSettings(): Promise<AiSettingView> {
  return apiSend<AiSettingView>('/api/ai/settings', { method: 'DELETE' })
}
