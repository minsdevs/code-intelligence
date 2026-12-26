import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getMe } from '../../api/auth'
import GithubConnectControl from './GithubConnectControl'
import { getAiStatus } from '../../api/ai'
import { AI_BUDGET_MUTATION_KEY, AI_BUDGET_QUERY_KEY, budgetAllowsRequests, getAiBudget, parseTokens } from '../../api/aiBudget'
import {
  clearAiSettings, getAiSettings, isReasoningEffort, loadAiModels, MAX_OUTPUT_TOKENS, MIN_OUTPUT_TOKENS, REASONING_EFFORTS, saveAiSettings,
  type AiSettingInput,
} from '../../api/aiSettings'
import { ApiError, UnauthorizedError } from '../../api/client'
import type { AiStatus } from '../../api/types'
import { disconnectGithub, getGithubConnection } from '../../api/desktopAuth'
import { LANGS } from '../../lib/i18n-core'
import { useI18n } from '../../lib/i18n'
import { queryError } from '../code/codeLocation'
import AiBudgetSettings from './AiBudgetSettings'

const PROVIDERS = ['openai', 'gemini'] as const
type AiSettingsAction =
  | { action: 'save'; setting: AiSettingInput }
  | { action: 'clear' }

const MODELS_ERROR_KEYS = new Map([
  ['AI_MODELS_KEY_REQUIRED', 'settings.modelsKeyRequired'],
  ['AI_MODELS_KEY_REJECTED', 'settings.modelsKeyRejected'],
])

/** Provider/transport errors may echo request content; do not cache their detail/cause. */
function withoutDetail(error: unknown, message: string): Error {
  if (error instanceof UnauthorizedError) return new UnauthorizedError(message)
  if (!(error instanceof ApiError)) return new Error(message)
  return new ApiError(error.status, message, MODELS_ERROR_KEYS.has(error.code ?? '') ? error.code : undefined)
}

export default function SettingsPage() {
  const { t, lang, setLang } = useI18n()
  const queryClient = useQueryClient()
  const desktop = typeof window === 'undefined' ? undefined : window.codeIntelligenceDesktop

  const [providerOverride, setProviderOverride] = useState<'openai' | 'gemini' | null>(null)
  const [modelOverride, setModelOverride] = useState<string | null>(null)
  const [effortOverride, setEffortOverride] = useState<string | null>(null)
  const [outputTokensOverride, setOutputTokensOverride] = useState<string | null>(null)
  const [apiKey, setApiKey] = useState('')
  const [disconnectConfirm, setDisconnectConfirm] = useState(false)
  const [switchAccount, setSwitchAccount] = useState(false)
  const [restoreConfirm, setRestoreConfirm] = useState(false)
  const [backupPath, setBackupPath] = useState<string | null>(null)
  const [recoveryBackupPath, setRecoveryBackupPath] = useState<string | null>(null)
  const [restoreIncompatible, setRestoreIncompatible] = useState(false)
  const settingsActionInProgress = useRef(false)
  const submittedApiKey = useRef<string | null>(null)
  const modelsApiKey = useRef<string | null>(null)
  useEffect(() => () => { submittedApiKey.current = null; modelsApiKey.current = null }, [])
  const modelsMutation = useMutation({
    mutationFn: async (requestedProvider: 'openai' | 'gemini') => {
      // Same private transfer as a save: the key never enters variables, data or errors.
      const key = modelsApiKey.current
      modelsApiKey.current = null
      try {
        if (key === null) throw new Error('No pending AI model list request.')
        return await loadAiModels(requestedProvider, key)
      } catch (error) {
        throw withoutDetail(error, 'AI model list request failed.')
      }
    },
    retry: false,
  })
  // A list and an unsaved choice from it belong to one provider and key.
  const dropModels = () => {
    modelsApiKey.current = null
    modelsMutation.reset()
    setModelOverride(null)
  }
  const settingsMutation = useMutation({
    mutationFn: async (input: AiSettingsAction) => {
      // Mutation records outlive their observer. Transfer the key privately, never through
      // variables/context/data, and clear the component ref before awaiting the request.
      const key = submittedApiKey.current
      submittedApiKey.current = null
      try {
        if (input.action === 'clear') return await clearAiSettings()
        if (key === null) throw new Error('No pending AI key submission.')
        return await saveAiSettings(input.setting, key)
      } catch (error) {
        throw withoutDetail(error, 'AI settings request failed.')
      } finally {
        submittedApiKey.current = null
      }
    },
    retry: false,
    onMutate: () => Promise.all([
      queryClient.cancelQueries({ queryKey: ['ai-settings'] }),
      queryClient.cancelQueries({ queryKey: ['ai-status'] }),
      queryClient.cancelQueries({ queryKey: AI_BUDGET_QUERY_KEY }),
    ]),
    onSuccess: async (view) => {
      queryClient.setQueryData(['ai-settings'], view)
      setApiKey('')
      setProviderOverride(view.provider)
      setModelOverride(null)
      setEffortOverride(null)
      setOutputTokensOverride(null)
      if (view.state !== 'ENABLED') {
        queryClient.setQueryData<AiStatus>(['ai-status'], (previous) => previous
          ? { ...previous, configured: false }
          : undefined)
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['ai-status'] }),
        queryClient.invalidateQueries({ queryKey: AI_BUDGET_QUERY_KEY }),
      ])
    },
    onError: () => {
      dropModels()
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: ['ai-settings'] }),
        queryClient.invalidateQueries({ queryKey: ['ai-status'] }),
        queryClient.invalidateQueries({ queryKey: AI_BUDGET_QUERY_KEY }),
      ])
    },
    onSettled: () => {
      submittedApiKey.current = null
      setApiKey('')
      settingsActionInProgress.current = false
    },
  })
  const settingsPending = settingsMutation.isPending
  const budgetPending = useIsMutating({ mutationKey: AI_BUDGET_MUTATION_KEY }) > 0
  const budgetQuery = useQuery({
    queryKey: AI_BUDGET_QUERY_KEY, queryFn: getAiBudget,
    enabled: !settingsPending && !budgetPending, retry: false,
  })
  const desktopBudget = Boolean(desktop) || budgetQuery.data?.available === true

  const statusQuery = useQuery({
    queryKey: ['ai-status'],
    queryFn: getAiStatus,
    enabled: !settingsPending,
    retry: false,
  })
  const settingsQuery = useQuery({
    queryKey: ['ai-settings'],
    queryFn: getAiSettings,
    enabled: !settingsPending,
    retry: false,
  })
  const saved = settingsQuery.data
  const provider = providerOverride ?? saved?.provider ?? 'openai'
  const providers = desktopBudget ? (['openai'] as const) : PROVIDERS
  const githubQuery = useQuery({
    queryKey: ['github-connection'],
    queryFn: getGithubConnection,
    retry: false,
  })
  const accountQuery = useQuery({
    queryKey: ['account-profile'], queryFn: getMe, retry: false,
    enabled: githubQuery.data?.identityType === 'GITHUB' && githubQuery.data.githubId != null,
  })
  const refreshGithub = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['github-connection'] }),
      queryClient.invalidateQueries({ queryKey: ['account-profile'] }),
    ])
  }
  const runtimeQuery = useQuery({
    queryKey: ['desktop-runtime'],
    queryFn: () => desktop!.runtimeStatus(),
    enabled: Boolean(desktop),
    retry: false,
  })
  const error = queryError(statusQuery.error)
  const modelsError = modelsMutation.error
    ? t(MODELS_ERROR_KEYS.get((modelsMutation.error instanceof ApiError && modelsMutation.error.code) || '') ?? 'settings.modelsUnavailable')
    : null
  const status = statusQuery.data
  const desktopAiUnavailable = status?.blockedReason === 'DESKTOP_AI_SAFETY_UNAVAILABLE'
  const budgetReadReady = budgetQuery.isSuccess && !budgetQuery.isFetching && !budgetPending
  const aiAvailable = statusQuery.isSuccess && !statusQuery.isFetching && status?.configured === true
    && !desktopAiUnavailable && budgetReadReady && budgetAllowsRequests(budgetQuery.data, Boolean(desktop))
  const availabilityLabel = saved?.state === 'OFF' ? 'settings.off'
    : desktopAiUnavailable ? 'settings.disabled'
      : saved?.state === 'RECONNECT_REQUIRED' ? 'settings.reconnectRequired'
        : !status?.configured ? 'settings.disabled'
          : !statusQuery.isSuccess || statusQuery.isFetching || !budgetReadReady ? 'settings.availabilityUnknown'
            : budgetQuery.data?.available && budgetQuery.data.state === 'OFF' ? 'settings.off'
              : budgetQuery.data?.available && budgetQuery.data.state === 'RECOVERY_REQUIRED' ? 'settings.budgetRecovery'
                : aiAvailable ? 'settings.available' : 'settings.disabled'
  const models = modelsMutation.data
  const model = modelOverride ?? (saved?.provider === provider ? saved.model : null) ?? ''
  const effort = effortOverride ?? saved?.reasoningEffort ?? ''
  const outputTokensInput = outputTokensOverride ?? String(saved?.maxOutputTokens ?? 4096)
  const outputTokens = Number(parseTokens(outputTokensInput) ?? NaN)
  const outputTokensValid = outputTokens >= MIN_OUTPUT_TOKENS && outputTokens <= MAX_OUTPUT_TOKENS
  const settingsUnavailable = settingsPending || budgetPending || settingsQuery.isPending || settingsQuery.isFetching || settingsQuery.isError
  const editingUnavailable = settingsUnavailable || !statusQuery.isSuccess || statusQuery.isFetching || desktopAiUnavailable
  const canReuseKey = saved?.state === 'ENABLED' && saved.keySet && saved.provider === provider
  const hasKey = Boolean(apiKey.trim() || canReuseKey)
  const canLoadModels = !editingUnavailable && !modelsMutation.isPending && hasKey
  const listedModel = models?.find((entry) => entry.id === model)
  // A saved model may be saved again without a list; a loaded list must contain the model.
  const canSave = !editingUnavailable && model !== '' && (!models || Boolean(listedModel)) && outputTokensValid && hasKey
  const blockedState = saved?.state === 'OFF' || saved?.state === 'RECONNECT_REQUIRED'
  const previousRequests = saved && Number.isSafeInteger(saved.activeRequests) && saved.activeRequests > 0
    ? saved.activeRequests
    : 0
  const disconnectMutation = useMutation({
    mutationFn: disconnectGithub,
    onSuccess: async (connection) => {
      setDisconnectConfirm(false)
      queryClient.setQueryData(['github-connection'], connection)
      queryClient.removeQueries({ queryKey: ['account-profile'] })
      await refreshGithub()
    },
  })
  const restartMutation = useMutation({
    mutationFn: () => desktop!.restartRuntime(),
    retry: false,
    onMutate: () => setRestoreIncompatible(false),
    onSuccess: (status) => queryClient.setQueryData(['desktop-runtime'], status),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['desktop-runtime'] }),
  })
  const backupMutation = useMutation({
    mutationFn: () => desktop!.backup(),
    retry: false,
    onMutate: () => setRestoreIncompatible(false),
    onSuccess: (path) => setBackupPath(path),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['desktop-runtime'] }),
  })
  const restoreMutation = useMutation({
    mutationFn: () => desktop!.restore(),
    retry: false,
    onMutate: () => {
      setRestoreIncompatible(false)
      setRecoveryBackupPath(null)
    },
    onSuccess: (result) => {
      setRestoreConfirm(false)
      setRestoreIncompatible(result?.restored === false && result.code === 'BACKUP_INCOMPATIBLE')
      setRecoveryBackupPath(result?.restored === true ? result.recoveryBackup : null)
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['desktop-runtime'] }),
  })
  // A known recovery requirement outranks availability, including during a failed
  // status refresh. Do not infer build support or data preservation from a false flag.
  const recoveryRequired = runtimeQuery.data?.recoveryOnly === true
  const runtimePending = restartMutation.isPending || backupMutation.isPending || restoreMutation.isPending
  const runtimeStatusKnown = runtimeQuery.isSuccess && !runtimeQuery.isFetching
  const runtimeControlsReady = runtimeStatusKnown && !runtimePending && !recoveryRequired
    && runtimeQuery.data.ready === true && runtimeQuery.data.error === null
  const backupDisabled = !runtimeControlsReady || runtimeQuery.data?.backupSupported === false
    || runtimeQuery.data?.backupAvailable === false
  const restoreDisabled = !runtimeControlsReady || runtimeQuery.data?.backupSupported === false
    || runtimeQuery.data?.restoreAvailable === false
  const restartDisabled = !runtimeStatusKnown || runtimePending || recoveryRequired
  const runtimeNotice = recoveryRequired ? 'settings.backupRecoveryRequired'
    : runtimePending ? 'settings.backupBusy'
      : runtimeQuery.isError ? 'settings.runtimeUnknown'
        : !runtimeStatusKnown ? null
          : runtimeQuery.data.backupSupported === false ? 'settings.backupUnsupported'
            : !runtimeQuery.data.ready || runtimeQuery.data.error !== null
              || runtimeQuery.data.backupAvailable === false || runtimeQuery.data.restoreAvailable === false
              ? 'settings.backupUnavailable' : null

  const saveError = settingsMutation.error
    ? t(settingsMutation.error instanceof ApiError && settingsMutation.error.status === 409
      ? 'settings.changeConflict'
      : 'settings.changeFailed')
    : queryError(settingsQuery.error)
  const githubError = queryError(githubQuery.error) ?? queryError(disconnectMutation.error)
  const runtimeError = queryError(runtimeQuery.error)
    ?? queryError(restartMutation.error)
    ?? queryError(backupMutation.error)
    ?? (restoreMutation.error ? t('common.requestFailed') : null)

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (settingsActionInProgress.current || !canSave) return
    settingsActionInProgress.current = true
    submittedApiKey.current = apiKey
    setApiKey('')
    settingsMutation.mutate({
      action: 'save',
      setting: { provider, model, reasoningEffort: isReasoningEffort(effort) ? effort : null, maxOutputTokens: outputTokens },
    })
  }

  function onLoadModels() {
    if (!canLoadModels || modelsApiKey.current !== null) return
    modelsApiKey.current = apiKey
    modelsMutation.mutate(provider)
  }

  function onClear() {
    if (settingsActionInProgress.current || settingsUnavailable || saved?.state === 'OFF') return
    settingsActionInProgress.current = true
    submittedApiKey.current = null
    setApiKey('')
    dropModels()
    settingsMutation.mutate({ action: 'clear' })
  }

  return (
    <div className="mx-auto max-w-xl px-6 py-10">
      <h1 className="text-[16px] font-semibold text-ink">{t('settings.title')}</h1>

      <section id="github-account" className="mt-6 rounded-md border border-line bg-surface-1 px-4 py-3" aria-label={t('settings.github')}>
        <h2 className="text-[13px] font-semibold text-ink">{t('settings.github')}</h2>
        <p className="mt-1 text-[12px] text-ink-muted">{t('settings.githubDesc')}</p>
        {githubError && <p className="mt-2 text-[12px] text-danger" role="alert">{githubError}</p>}
        {githubQuery.isLoading && <p className="mt-2 text-[13px] text-ink-muted">{t('settings.githubLoading')}</p>}
        {githubQuery.data && (
          <>
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[13px]">
              <dt className="text-ink-muted">{t('settings.identity')}</dt>
              <dd className="font-mono text-ink">{githubQuery.data.identityType}</dd>
              <dt className="text-ink-muted">{t('settings.githubStatus')}</dt>
              <dd className="text-ink">{githubQuery.data.connected ? t('settings.githubConnected')
                : githubQuery.data.reauthenticationReason === 'REFRESH_IN_PROGRESS' ? t('settings.githubRefreshing')
                  : githubQuery.data.reauthenticationReason ? t('settings.githubReauthNeeded') : t('settings.githubLocalMode')}</dd>
              {githubQuery.data.githubId != null && <>
                <dt className="text-ink-muted">{t('settings.githubAccount')}</dt>
                <dd className="break-all text-ink">{githubQuery.data.identityType === 'GITHUB' && accountQuery.data?.login ? `@${accountQuery.data.login}` : `GitHub ID ${githubQuery.data.githubId ?? t('settings.githubIdChecking')}`}</dd>
              </>}
            </dl>
            {githubQuery.data.reauthenticationReason && <p role="status" className="mt-3 text-[12px] text-ink-muted">
              {t(githubQuery.data.reauthenticationReason === 'REFRESH_IN_PROGRESS' ? 'settings.githubRefreshPending'
                : githubQuery.data.reauthenticationReason === 'REFRESH_UNCERTAIN' ? 'settings.githubRefreshUncertain'
                  : githubQuery.data.reauthenticationReason === 'TOKEN_REJECTED' ? 'settings.githubRejected'
                    : githubQuery.data.reauthenticationReason === 'TOKEN_EXPIRED' ? 'settings.githubExpired'
                      : 'settings.githubReconnect')}
            </p>}
            <p className="mt-3 text-[11px] text-ink-faint">{t('settings.githubRefreshPolicy')}</p>
            {!githubQuery.data.connected && (
              <div className="mt-4">
                {switchAccount && <p role="status" className="mb-3 text-[12px] text-ink-muted">{t('settings.switchDisconnected')}</p>}
                <GithubConnectControl oauthAvailable={githubQuery.data.oauthAvailable} onConnected={async () => { setSwitchAccount(false); await refreshGithub() }} />
              </div>
            )}
            {githubQuery.data.githubId != null && (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {!disconnectConfirm ? (
                  <>
                  <button type="button" onClick={() => { setSwitchAccount(true); setDisconnectConfirm(true) }} className="rounded-md border border-line px-3 py-1.5 text-[13px] text-ink hover:bg-surface-2">{t('settings.switchAccount')}</button>
                  <button
                    type="button"
                    onClick={() => { setSwitchAccount(false); setDisconnectConfirm(true) }}
                    className="rounded-md border border-line px-3 py-1.5 text-[13px] text-danger hover:bg-surface-2"
                  >
                    {t('settings.unlinkGithub')}
                  </button>
                  </>
                ) : (
                  <div className="flex flex-wrap items-center gap-2" role="alert">
                    <span className="text-[12px] text-danger">{switchAccount ? t('settings.switchConfirm') : t('settings.unlinkConfirm')}</span>
                    <button
                      type="button"
                      onClick={() => disconnectMutation.mutate()}
                      disabled={disconnectMutation.isPending}
                      className="rounded-md bg-danger px-3 py-1.5 text-[13px] font-medium text-surface-0 disabled:opacity-50"
                    >
                      {disconnectMutation.isPending ? t('settings.unlinking') : t('settings.confirmUnlink')}
                    </button>
                    <button
                      type="button"
                      onClick={() => { setDisconnectConfirm(false); setSwitchAccount(false) }}
                      className="rounded-md border border-line px-3 py-1.5 text-[13px] text-ink-muted hover:bg-surface-2"
                    >
                      {t('settings.cancel')}
                    </button>
                  </div>
                )}
                {githubQuery.data.githubRevocationUrl && (
                  <button
                    type="button"
                    disabled={!desktop}
                    onClick={() => {
                      if (desktop && githubQuery.data?.githubRevocationUrl) {
                        void desktop.openExternal(githubQuery.data.githubRevocationUrl)
                      }
                    }}
                    className="rounded-md border border-line px-3 py-1.5 text-[13px] text-ink-muted hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {t('settings.revokeGithub')}
                  </button>
                )}
              </div>
            )}
            <p className="mt-3 text-[11px] leading-relaxed text-ink-faint">{t('settings.localNoLogin')} {t('settings.unlinkHint')}</p>
          </>
        )}
      </section>

      <section className="mt-6 rounded-md border border-line bg-surface-1 px-4 py-3" aria-label={t('settings.language')}>
        <h2 className="text-[13px] font-semibold text-ink">{t('settings.language')}</h2>
        <p className="mt-1 text-[12px] text-ink-muted">{t('settings.languageDesc')}</p>
        <div className="mt-3 flex gap-2">
          {LANGS.map((entry) => {
            const active = entry.id === lang
            return (
              <button
                key={entry.id}
                type="button"
                lang={entry.id}
                onClick={() => setLang(entry.id)}
                aria-pressed={active}
                className={`rounded-md border px-3 py-1.5 text-[13px] transition-colors ${
                  active
                    ? 'border-accent bg-surface-3 font-medium text-ink'
                    : 'border-line text-ink-muted hover:bg-surface-2 hover:text-ink'
                }`}
              >
                {entry.labelNative}
              </button>
            )
          })}
        </div>
      </section>

      <section className="mt-6 rounded-md border border-line bg-surface-1 px-4 py-3" aria-label={t('settings.aiProvider')}>
        <h2 className="text-[13px] font-semibold text-ink">{t('settings.aiProvider')}</h2>
        <p className="mt-1 text-[12px] text-ink-muted">{t(desktopAiUnavailable ? 'ai.desktopUnavailable' : 'settings.aiDesc')}</p>
        {error && (
          <p role="alert" className="mt-2 text-[12px] text-danger">
            {error}
          </p>
        )}
        {statusQuery.isLoading && <p className="mt-2 text-[13px] text-ink-muted">{t('settings.statusLoading')}</p>}
        {status && (
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[13px]">
            <dt className="text-ink-muted">{t('settings.status')}</dt>
            <dd className="text-ink">{t(availabilityLabel)}</dd>
            <dt className="text-ink-muted">{t('settings.provider')}</dt>
            <dd className="font-mono text-ink">{saved?.provider ?? status.provider ?? '—'}</dd>
            <dt className="text-ink-muted">{t('settings.model')}</dt>
            <dd className="font-mono text-ink">{saved?.model ?? status.model ?? '—'}</dd>
            <dt className="text-ink-muted">{t('settings.storedKey')}</dt>
            <dd className="font-mono text-ink">{saved?.state === 'ENABLED' && saved.keySet ? saved.keyMasked ?? '—' : '—'}</dd>
          </dl>
        )}

        {!desktopAiUnavailable && saved?.state === 'RECONNECT_REQUIRED' && (
          <p className="mt-3 text-[12px] text-ink-muted" role="status">{t('settings.reconnectHint')}</p>
        )}
        {!desktopAiUnavailable && saved?.state === 'OFF' && (
          <p className="mt-3 text-[12px] text-ink-muted" role="status">{t(desktopBudget ? 'settings.desktopOffHint' : 'settings.offHint')}</p>
        )}
        {blockedState && previousRequests > 0 && (
          <p className="mt-2 text-[12px] text-ink-muted" role="status">
            {t('settings.previousRequests').replace('{count}', String(previousRequests))}
          </p>
        )}

        <form onSubmit={onSubmit} className="mt-4" aria-busy={settingsPending}>
          <fieldset disabled={settingsUnavailable} className="min-w-0 space-y-3 border-0 p-0">
            <label className="block text-[12px] text-ink-muted">
              {t('settings.provider')}
              <select
                value={provider}
                disabled={editingUnavailable}
                onChange={(event) => {
                  setProviderOverride(event.target.value as 'openai' | 'gemini')
                  dropModels()
                }}
                className="mt-1 w-full rounded-md border border-line bg-surface-2 px-2 py-1.5 font-mono text-[13px] text-ink"
              >
                {providers.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
                {desktopBudget && provider !== 'openai' && <option value={provider} disabled>{provider}</option>}
              </select>
            </label>
            <label className="block text-[12px] text-ink-muted">
              {t('settings.apiKey')}
              <input
                type="password"
                autoComplete="off"
                maxLength={4096}
                value={apiKey}
                disabled={editingUnavailable}
                onChange={(event) => { setApiKey(event.target.value); dropModels() }}
                placeholder={t('settings.apiKeyPlaceholder')}
                aria-label={t('settings.apiKey')}
                className="mt-1 w-full rounded-md border border-line bg-surface-2 px-2 py-1.5 font-mono text-[13px] text-ink placeholder:text-ink-faint"
              />
            </label>
            <div className="text-[12px] text-ink-muted">
              <button
                type="button"
                onClick={onLoadModels}
                disabled={!canLoadModels}
                className="rounded-md border border-line-strong px-3 py-1.5 text-[13px] text-ink hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {t(modelsMutation.isPending ? 'settings.modelsLoading' : 'settings.loadModels')}
              </button>
              <p className="mt-1 text-[11px] leading-relaxed text-ink-faint">{t('settings.loadModelsHint')}</p>
              {modelsError && <p role="alert" className="mt-1 text-danger">{modelsError}</p>}
              {models?.length === 0 && <p role="status" className="mt-1">{t('settings.modelsEmpty')}</p>}
            </div>
            <label className="block text-[12px] text-ink-muted">
              {t('settings.model')}
              <select
                value={model}
                onChange={(event) => setModelOverride(event.target.value)}
                disabled={editingUnavailable}
                className="mt-1 w-full rounded-md border border-line bg-surface-2 px-2 py-1.5 font-mono text-[13px] text-ink disabled:opacity-60"
              >
                {!model && <option value="" disabled>{t('settings.modelPlaceholder')}</option>}
                {models?.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.shutdownDate
                      ? `${entry.id} (${t('settings.modelShutdown').replace('{date}', entry.shutdownDate)})`
                      : entry.id}
                  </option>
                ))}
                {model && !listedModel && <option value={model} disabled={Boolean(models)}>{model}</option>}
              </select>
            </label>
            {model && models && !listedModel && (
              <p role="status" className="text-[12px] text-ink-muted">{t('settings.modelUnavailable')}</p>
            )}
            {listedModel?.shutdownDate && (
              <p role="status" className="text-[12px] text-warn">
                {t('settings.modelShutdownNote').replace('{date}', listedModel.shutdownDate)}
              </p>
            )}
            <div>
              <label className="block text-[12px] text-ink-muted">
                {t('settings.reasoningEffort')}
                <select
                  value={effort}
                  onChange={(event) => setEffortOverride(event.target.value)}
                  disabled={editingUnavailable}
                  aria-describedby="ai-reasoning-hint"
                  className="mt-1 w-full rounded-md border border-line bg-surface-2 px-2 py-1.5 font-mono text-[13px] text-ink disabled:opacity-60"
                >
                  <option value="">{t('settings.reasoningDefault')}</option>
                  {REASONING_EFFORTS.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </label>
              <p id="ai-reasoning-hint" className="mt-1 text-[11px] leading-relaxed text-ink-faint">{t('settings.reasoningHint')}</p>
            </div>
            <div>
              <label className="block text-[12px] text-ink-muted">
                {t('settings.maxOutputTokens')}
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={7}
                  value={outputTokensInput}
                  disabled={editingUnavailable}
                  onChange={(event) => setOutputTokensOverride(event.target.value)}
                  aria-describedby="ai-output-hint"
                  className="mt-1 w-full rounded-md border border-line bg-surface-2 px-2 py-1.5 font-mono text-[13px] text-ink"
                />
              </label>
              <p id="ai-output-hint" className="mt-1 text-[11px] leading-relaxed text-ink-faint">{t('settings.maxOutputTokensHint')}</p>
              {!outputTokensValid && <p role="alert" className="mt-1 text-[12px] text-danger">{t('settings.maxOutputTokensInvalid')}</p>}
            </div>
            {saveError && (
              <p role="alert" className="text-[12px] text-danger">
                {saveError}
              </p>
            )}
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={!canSave}
                className="rounded-md bg-accent px-3 py-1.5 text-[13px] font-medium text-surface-0 transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {settingsPending && settingsMutation.variables?.action === 'save' ? t('settings.saving') : t('settings.save')}
              </button>
              <button
                type="button"
                onClick={onClear}
                disabled={settingsUnavailable || saved?.state === 'OFF'}
                className="rounded-md border border-line px-3 py-1.5 text-[13px] text-danger hover:bg-surface-2 disabled:opacity-50"
              >
                {settingsPending && settingsMutation.variables?.action === 'clear' ? t('settings.clearing') : t('settings.clearKey')}
              </button>
            </div>
          </fieldset>
        </form>
        {!desktopAiUnavailable && budgetReadReady && <p className="mt-3 text-[11px] leading-relaxed text-ink-faint">{t(desktopBudget ? 'settings.desktopKeyHint' : 'settings.keyHint')}</p>}
        <AiBudgetSettings disabled={settingsPending} />
      </section>

      {desktop && (
        <section className="mt-6 rounded-md border border-line bg-surface-1 px-4 py-3" aria-label={t('settings.desktopRuntime')}>
          <h2 className="text-[13px] font-semibold text-ink">{t('settings.desktopRuntime')}</h2>
          <p className="mt-1 text-[12px] text-ink-muted">{t('settings.desktopRuntimeDesc')}</p>
          {runtimeError && <p className="mt-2 text-[12px] text-danger" role="alert">{runtimeError}</p>}
          {restoreIncompatible && runtimeControlsReady && <p className="mt-2 text-[12px] text-danger" role="alert">{t('settings.restoreIncompatible')}</p>}
          {runtimeQuery.isLoading && <p className="mt-2 text-[13px] text-ink-muted">{t('settings.runtimeLoading')}</p>}
          {runtimeNotice && <p data-testid="runtime-guidance" className="mt-2 text-[12px] text-ink-muted" role={recoveryRequired ? 'alert' : 'status'}>{t(runtimeNotice)}</p>}
          {runtimeQuery.data && (
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[13px]">
              <dt className="text-ink-muted">{t('settings.runtimeReady')}</dt>
              <dd className="text-ink">{runtimeQuery.data.ready ? t('settings.ready') : t('settings.notReady')}</dd>
              <dt className="text-ink-muted">{t('settings.runtimeError')}</dt>
              <dd className="break-words text-danger">{runtimeQuery.data.error ?? '—'}</dd>
              <dt className="text-ink-muted">{t('settings.services')}</dt>
              <dd className="font-mono text-ink">{runtimeQuery.data.services.join(', ') || '—'}</dd>
            </dl>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => { if (!restartDisabled) restartMutation.mutate() }}
              disabled={restartDisabled}
              className="rounded-md border border-line px-3 py-1.5 text-[13px] text-ink hover:bg-surface-2 disabled:opacity-50"
            >
              {restartMutation.isPending ? t('settings.restarting') : t('settings.restartRuntime')}
            </button>
            <button
              type="button"
              onClick={() => { if (!backupDisabled) backupMutation.mutate() }}
              disabled={backupDisabled}
              className="rounded-md border border-line px-3 py-1.5 text-[13px] text-ink hover:bg-surface-2 disabled:opacity-50"
            >
              {backupMutation.isPending ? t('settings.backingUp') : t('settings.backup')}
            </button>
            <button
              type="button"
              onClick={() => { if (!restoreDisabled) setRestoreConfirm(true) }}
              disabled={restoreDisabled}
              className="rounded-md border border-line px-3 py-1.5 text-[13px] text-danger hover:bg-surface-2 disabled:opacity-50"
            >
              {restoreMutation.isPending ? t('settings.restoring') : t('settings.restore')}
            </button>
          </div>
          {restoreConfirm && (
            <div className="mt-3 rounded-md border border-danger/40 bg-surface-2 p-3" role="alert">
              <p className="text-[12px] text-danger">{t('settings.restoreConfirm')}</p>
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => { if (!restoreDisabled) restoreMutation.mutate() }}
                  disabled={restoreDisabled}
                  className="rounded-md bg-danger px-3 py-1.5 text-[13px] font-medium text-surface-0 disabled:opacity-50"
                >
                  {t('settings.confirmRestore')}
                </button>
                <button
                  type="button"
                  onClick={() => setRestoreConfirm(false)}
                  className="rounded-md border border-line px-3 py-1.5 text-[13px] text-ink-muted hover:bg-surface-3"
                >
                  {t('settings.cancel')}
                </button>
              </div>
            </div>
          )}
          {(backupPath || recoveryBackupPath) && (
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[12px]">
              {backupPath && <><dt className="text-ink-muted">{t('settings.backupPath')}</dt><dd className="break-all font-mono text-ink">{backupPath}</dd></>}
              {recoveryBackupPath && <><dt className="text-ink-muted">{t('settings.recoveryPath')}</dt><dd className="break-all font-mono text-ink">{recoveryBackupPath}</dd></>}
            </dl>
          )}
        </section>
      )}
    </div>
  )
}
