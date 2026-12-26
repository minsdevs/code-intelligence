import { ApiError, apiGet, apiSend } from './client'

export type AiBudgetView = {
  available: boolean
  state: 'OFF' | 'READY' | 'RECOVERY_REQUIRED'
  policyRevision: string
  activationToken: string | null
  dailyTokenLimit: string
  monthlyTokenLimit: string
  heldTokens: string
  dailyUsedTokens: string
  monthlyUsedTokens: string
}

export type AiBudgetLimits = {
  expectedRevision: string
  dailyTokenLimit: string
  monthlyTokenLimit: string
}

const MAX_LONG = 9_223_372_036_854_775_807n
export const AI_BUDGET_QUERY_KEY = ['ai-budget'] as const
export const AI_BUDGET_MUTATION_KEY = ['ai-budget-change'] as const

/** Call only with a successfully read view; key/provider configuration is independent of readiness. */
export function budgetAllowsRequests(view: AiBudgetView | undefined, desktop: boolean): boolean {
  return Boolean(view && (view.available ? view.state === 'READY' : !desktop))
}

/** Aggregate amounts can exceed one database bigint; keep every digit on the wire. */
export function isCanonicalUnsigned(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 128 && /^(0|[1-9][0-9]*)$/.test(value)
}

export function isBudgetInteger(value: unknown): value is string {
  return isCanonicalUnsigned(value) && value.length <= 19 && BigInt(value) <= MAX_LONG
}

function isActivationToken(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 512
    && [...value].every(character => character.charCodeAt(0) > 32 && character.charCodeAt(0) < 127)
}

/** Whole tokens, plain or grouped by thousands. No sign, decimal, exponent, or implicit nonzero default. */
export function parseTokens(value: string): string | null {
  if (!/^(0|[1-9][0-9]*|[1-9][0-9]{0,2}(,[0-9]{3})+)$/.test(value)) return null
  const tokens = value.replaceAll(',', '')
  return isBudgetInteger(tokens) ? tokens : null
}

export function formatTokens(value: string): string {
  if (!isCanonicalUnsigned(value)) throw new Error('Invalid token amount.')
  return BigInt(value).toLocaleString('en-US')
}

function validateBudget(value: AiBudgetView): AiBudgetView {
  if (!value || typeof value.available !== 'boolean'
    || !['OFF', 'READY', 'RECOVERY_REQUIRED'].includes(value.state)
    || !isBudgetInteger(value.policyRevision) || !isBudgetInteger(value.dailyTokenLimit)
    || !isBudgetInteger(value.monthlyTokenLimit)
    || (value.activationToken !== null && !isActivationToken(value.activationToken))
    || !isCanonicalUnsigned(value.heldTokens) || !isCanonicalUnsigned(value.dailyUsedTokens)
    || !isCanonicalUnsigned(value.monthlyUsedTokens)
    || (!value.available && (value.state !== 'OFF' || value.activationToken !== null))) {
    throw new ApiError(502, 'AI budget status is incomplete.')
  }
  return value
}

export async function getAiBudget(): Promise<AiBudgetView> {
  return validateBudget(await apiGet<AiBudgetView>('/api/ai/budget'))
}

export async function saveAiBudget(input: AiBudgetLimits): Promise<AiBudgetView> {
  if (!isBudgetInteger(input.expectedRevision) || !isBudgetInteger(input.dailyTokenLimit)
    || !isBudgetInteger(input.monthlyTokenLimit)) throw new ApiError(400, 'Invalid AI budget limits.')
  const view = validateBudget(await apiSend<AiBudgetView>('/api/ai/budget', {
    method: 'PUT', body: input, retryOnCsrfFailure: false,
  }))
  // Saving limits never grants activation; inconsistent acknowledgments require a fresh read.
  if (!view.available || view.state === 'READY' || BigInt(view.policyRevision) <= BigInt(input.expectedRevision)
    || view.dailyTokenLimit !== input.dailyTokenLimit || view.monthlyTokenLimit !== input.monthlyTokenLimit) {
    throw new ApiError(502, 'AI budget change could not be confirmed.')
  }
  return view
}

export async function activateAiBudget(expectedRevision: string, activationToken: string): Promise<AiBudgetView> {
  if (!isBudgetInteger(expectedRevision) || !isActivationToken(activationToken)) throw new ApiError(400, 'Invalid AI budget approval.')
  const view = validateBudget(await apiSend<AiBudgetView>('/api/ai/budget/activate', {
    method: 'POST', body: { expectedRevision, activationToken }, retryOnCsrfFailure: false,
  }))
  if (!view.available || view.policyRevision !== expectedRevision) {
    throw new ApiError(502, 'AI budget activation could not be confirmed.')
  }
  return view
}
