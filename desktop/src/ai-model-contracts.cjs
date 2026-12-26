'use strict';

const crypto = require('node:crypto');

// Only the gateway may load the egress core, so the unit is repeated here. The core refuses any other one.
const TOKEN_UNIT = 'token-count-v1';

// No model, price or context size is built in. The user picks a model from the provider's own list and
// requests are limited by token counts, which every chat completion reports.
// https://developers.openai.com/api/reference/resources/models/methods/list
// https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create
const MODEL_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const REASONING_EFFORTS = Object.freeze(['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']);
const OUTPUT_TOKEN_LIMIT = 128000;
// Every token covers at least one UTF-8 byte of the prompt, so the serialized body bounds the prompt tokens.
// The allowance covers message framing and instructions the provider adds for JSON output.
const FRAMING_ALLOWANCE = 1024;
const INPUT_TOKEN_LIMIT = 1024 * 1024 + FRAMING_ALLOWANCE;
const MAX_LISTED_MODELS = 5000;
// The list endpoint does not describe capabilities. Hide only ids that name a non-text product; anything
// unknown stays visible and the provider's own refusal is reported when it is not a chat model.
const NOT_CHAT = /embedding|whisper|tts|transcribe|dall-e|image|moderation|sora|realtime|audio|babbage|davinci|-instruct/i;
const sha = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
function object(value, required, optional = []) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && required.every(key => Object.hasOwn(value, key))
    && Object.keys(value).every(key => required.includes(key) || optional.includes(key));
}
function record(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function count(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('AI usage unavailable');
  return value;
}
function validateBody(body, contract) {
  return object(body, ['model', 'messages', 'max_completion_tokens', 'response_format', 'stream', 'n', 'store', 'service_tier'],
    ['reasoning_effort'])
    && typeof body.model === 'string' && MODEL_ID.test(body.model) && body.model === contract.model && contract.operation === 'CHAT'
    && Number.isInteger(body.max_completion_tokens) && body.max_completion_tokens >= 1
    && body.max_completion_tokens <= OUTPUT_TOKEN_LIMIT && String(body.max_completion_tokens) === contract.outputTokenMax
    && (!Object.hasOwn(body, 'reasoning_effort') || REASONING_EFFORTS.includes(body.reasoning_effort))
    && body.stream === false && body.n === 1 && body.store === false && body.service_tier === 'default'
    && object(body.response_format, ['type']) && body.response_format.type === 'json_object'
    && Array.isArray(body.messages) && body.messages.length === 2
    && body.messages.every((message, index) => object(message, ['role', 'content'])
      && message.role === (index === 0 ? 'system' : 'user') && typeof message.content === 'string');
}
function inputBound(body) {
  return Object.freeze({ inputTokens: String(Buffer.byteLength(JSON.stringify(body), 'utf8') + FRAMING_ALLOWANCE),
    embeddingInputTokens: '0' });
}
// Prompt and completion totals already contain cached, reasoning and any later sub-dimension, so details are
// only checked for consistency. The answered model name is not compared: an alias answers with its snapshot.
function readUsage(response) {
  const usage = response?.usage;
  if (!record(usage)) throw new Error('AI usage unavailable');
  const input = count(usage.prompt_tokens); const output = count(usage.completion_tokens);
  if (count(usage.total_tokens) !== input + output) throw new Error('AI usage unavailable');
  const detail = (group, name) => {
    if (usage[group] === undefined || usage[group] === null) return 0;
    if (!record(usage[group])) throw new Error('AI usage unavailable');
    return usage[group][name] === undefined ? 0 : count(usage[group][name]);
  };
  const cached = detail('prompt_tokens_details', 'cached_tokens');
  const reasoning = detail('completion_tokens_details', 'reasoning_tokens');
  if (cached > input || reasoning > output) throw new Error('AI usage unavailable');
  return Object.freeze({ inputTokens: String(input), cachedInputTokens: String(cached), outputTokens: String(output),
    reasoningTokens: String(reasoning), embeddingInputTokens: '0' });
}
// A structured 4xx answer means the provider refused the request before generating anything. Only a fixed
// category leaves this function; the provider's message can quote the request and is never returned.
function readRejection(statusCode, response) {
  const error = response?.error;
  if (!record(error) || Object.hasOwn(response, 'usage') || Object.hasOwn(response, 'choices'))
    throw new Error('AI refusal unavailable');
  const text = value => typeof value === 'string' ? value.toLowerCase() : '';
  const code = text(error.code); const param = text(error.param); const message = text(error.message);
  const about = expression => expression.test(param) || (!param && expression.test(message));
  if (code === 'model_not_found' || param === 'model' || statusCode === 404) return 'MODEL';
  if (statusCode === 401 || statusCode === 403) return 'KEY';
  if (statusCode === 429) return 'RATE_LIMIT';
  if (code === 'context_length_exceeded' || statusCode === 413) return 'INPUT_TOO_LONG';
  if (about(/reasoning[_.]effort/)) return 'REASONING_EFFORT';
  if (about(/max_(completion_)?tokens/)) return 'OUTPUT_LIMIT';
  return 'OTHER';
}
const schema = Object.freeze({ provider: 'openai', operation: 'CHAT', endpointId: 'openai.chat',
  adapterVersion: 'openai-chat-text-v2', tokenizerId: 'utf8-byte-bound', tokenizerVersion: 'bytes-plus-1024-v1',
  priceVersion: TOKEN_UNIT, inputTokenLimit: String(INPUT_TOKEN_LIMIT), embeddingTokenLimit: '0',
  outputTokenLimit: String(OUTPUT_TOKEN_LIMIT) });
const unitSha256 = sha({ unit: TOKEN_UNIT, amount: 'prompt_tokens+completion_tokens' });
function contractCatalog({ provider, model, operation }) {
  if (provider !== 'openai' || operation !== 'CHAT' || typeof model !== 'string' || !MODEL_ID.test(model)) return null;
  const metadata = { ...schema, model };
  return Object.freeze({ ...metadata, priceSha256: unitSha256,
    costContractSha256: sha({ ...metadata, schema: 'text-only-token-count-v1' }),
    validateBody, inputBound, readUsage, readRejection });
}
function readModelList(response) {
  if (!record(response) || !Array.isArray(response.data) || response.data.length > MAX_LISTED_MODELS)
    throw new Error('AI model list unavailable');
  const models = new Map();
  for (const item of response.data) {
    if (!record(item) || typeof item.id !== 'string') throw new Error('AI model list unavailable');
    if (!MODEL_ID.test(item.id) || NOT_CHAT.test(item.id) || models.has(item.id)) continue;
    const day = typeof item.shutdown_date === 'string' ? /^\d{4}-\d{2}-\d{2}(?=$|T)/.exec(item.shutdown_date)?.[0] : null;
    models.set(item.id, { id: item.id, created: Number.isSafeInteger(item.created) ? item.created : 0, shutdownDate: day ?? null });
  }
  return [...models.values()].sort((a, b) => b.created - a.created || (a.id < b.id ? -1 : 1))
    .map(({ id, shutdownDate }) => Object.freeze({ id, shutdownDate }));
}
module.exports = Object.freeze({ contractCatalog, readModelList, readRejection, REASONING_EFFORTS, OUTPUT_TOKEN_LIMIT });
