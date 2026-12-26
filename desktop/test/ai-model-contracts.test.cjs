'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { contractCatalog, readModelList, readRejection, REASONING_EFFORTS } = require('../src/ai-model-contracts.cjs');
const { TOKEN_UNIT } = require('../src/ai-egress.cjs');
const MODEL = 'synthetic-model-1';

const contract = () => contractCatalog({ provider: 'openai', model: MODEL, operation: 'CHAT' });
const approval = (outputTokenMax = '2048') => ({ model: MODEL, operation: 'CHAT', outputTokenMax });
function body() {
  return { model: MODEL,
    messages: [{ role: 'system', content: 'Synthetic instructions.' }, { role: 'user', content: 'Synthetic question.' }],
    max_completion_tokens: 2048, response_format: { type: 'json_object' }, stream: false, n: 1,
    store: false, service_tier: 'default' };
}
function response() {
  return { model: MODEL, service_tier: 'default',
    usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120,
      prompt_tokens_details: { cached_tokens: 40 } } };
}
function unavailable(error) {
  assert.equal(error.message, 'AI usage unavailable');
  assert.equal(error.cause, undefined);
  return true;
}

// No model is built in and no test performs a network call.
// https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create
test('any valid model id gets the same token-count contract, without prices or an expiry date', () => {
  for (const model of [MODEL, 'gpt-6-luna', 'ft:gpt-6-luna:org::id1', 'o9']) {
    const value = contractCatalog({ provider: 'openai', model, operation: 'CHAT' });
    assert.equal(value.model, model); assert.equal(value.endpointId, 'openai.chat'); assert.equal(value.priceVersion, 'token-count-v1');
    assert.equal(value.inputTokenLimit, '1049600'); assert.equal(value.outputTokenLimit, '128000'); assert.equal(value.embeddingTokenLimit, '0');
    for (const removed of ['rates', 'verifiedAtEpochMs']) assert.equal(Object.hasOwn(value, removed), false);
    assert.equal(Object.isFrozen(value), true); assert.throws(() => { value.model = 'other'; }, TypeError);
    assert.match(value.priceSha256, /^[a-f0-9]{64}$/); assert.match(value.costContractSha256, /^[a-f0-9]{64}$/);
  }
  assert.equal(contract().priceSha256, contractCatalog({ provider: 'openai', model: 'o9', operation: 'CHAT' }).priceSha256);
  assert.notEqual(contract().costContractSha256, contractCatalog({ provider: 'openai', model: 'o9', operation: 'CHAT' }).costContractSha256);
});

for (const [label, query] of [
  ['empty model', { provider: 'openai', model: '', operation: 'CHAT' }],
  ['model with a path', { provider: 'openai', model: '../files', operation: 'CHAT' }],
  ['model with a newline', { provider: 'openai', model: 'gpt\n', operation: 'CHAT' }],
  ['oversized model', { provider: 'openai', model: 'a'.repeat(129), operation: 'CHAT' }],
  ['null model', { provider: 'openai', model: null, operation: 'CHAT' }],
  ['Gemini', { provider: 'gemini', model: 'gemini-flash', operation: 'CHAT' }],
  ['different provider with same model', { provider: 'gemini', model: MODEL, operation: 'CHAT' }],
  ['embedding', { provider: 'openai', model: MODEL, operation: 'EMBED' }],
  ['lowercase operation', { provider: 'openai', model: MODEL, operation: 'chat' }],
  ['provider case variant', { provider: 'OpenAI', model: MODEL, operation: 'CHAT' }],
  ['missing fields', {}],
]) test(`catalog fails closed for ${label}`, () => assert.equal(contractCatalog(query), null));

test('input bound is the UTF-8 size of the exact body plus a fixed allowance, so it is never below the token count', () => {
  const value = contract();
  for (const prompt of ['', 'small', 'x'.repeat(200000), '한국어 질문 😀']) {
    const request = body(); request.messages[1].content = prompt;
    const bound = value.inputBound(request);
    assert.deepEqual(bound, { inputTokens: String(Buffer.byteLength(JSON.stringify(request)) + 1024), embeddingInputTokens: '0' });
    assert.equal(Object.isFrozen(bound), true);
  }
});

test('only the approved plain-text body and exact output cap are accepted', () => {
  assert.equal(contract().validateBody(body(), approval()), true);
  for (const limit of [1, 128000]) {
    const request = body(); request.max_completion_tokens = limit;
    assert.equal(contract().validateBody(request, approval(String(limit))), true);
  }
});

test('reasoning effort is optional and limited to the documented values', () => {
  assert.deepEqual(REASONING_EFFORTS, ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']);
  for (const effort of REASONING_EFFORTS) assert.equal(contract().validateBody({ ...body(), reasoning_effort: effort }, approval()), true);
  for (const effort of [null, '', 'HIGH', 'ultra', 1, ['low']]) {
    assert.equal(contract().validateBody({ ...body(), reasoning_effort: effort }, approval()), false);
  }
});

for (const key of ['model', 'messages', 'max_completion_tokens', 'response_format', 'stream', 'n', 'store', 'service_tier']) {
  test(`body rejects missing required ${key}`, () => {
    const request = body(); delete request[key];
    assert.equal(contract().validateBody(request, approval()), false);
  });
}

for (const [label, mutate] of [
  ['tool definitions', request => { request.tools = []; }],
  ['tool choice', request => { request.tool_choice = 'none'; }],
  ['audio options', request => { request.audio = { voice: 'alloy', format: 'wav' }; }],
  ['audio modality', request => { request.modalities = ['text', 'audio']; }],
  ['prediction', request => { request.prediction = { type: 'content', content: 'prediction' }; }],
  ['legacy token cap', request => { request.max_tokens = 2048; }],
  ['streaming', request => { request.stream = true; }],
  ['storage', request => { request.store = true; }],
  ['multiple completions', request => { request.n = 2; }],
  ['priority tier', request => { request.service_tier = 'priority'; }],
  ['automatic tier', request => { request.service_tier = 'auto'; }],
  ['another model', request => { request.model = 'synthetic-model-2'; }],
  ['nested reasoning options', request => { request.reasoning = { effort: 'low' }; }],
  ['JSON schema output', request => { request.response_format = { type: 'json_schema' }; }],
  ['extra format property', request => { request.response_format.extra = true; }],
  ['developer role', request => { request.messages[0].role = 'developer'; }],
  ['reversed roles', request => { request.messages.reverse(); }],
  ['extra conversation turn', request => { request.messages.push({ role: 'assistant', content: 'extra' }); }],
  ['missing system turn', request => { request.messages.shift(); }],
  ['multimodal content', request => { request.messages[1].content = [{ type: 'text', text: 'hello' }]; }],
  ['null content', request => { request.messages[1].content = null; }],
  ['message metadata', request => { request.messages[1].name = 'caller'; }],
]) test(`body rejects ${label}`, () => {
  const request = body(); mutate(request);
  assert.equal(contract().validateBody(request, approval()), false);
});

for (const limit of [0, -1, 128001, 1.5, '2048', null, Number.MAX_SAFE_INTEGER + 1]) {
  test(`body rejects invalid output cap ${JSON.stringify(limit)}`, () => {
    const request = body(); request.max_completion_tokens = limit;
    assert.equal(contract().validateBody(request, approval(String(limit))), false);
  });
}
for (const [label, approved] of [
  ['different output cap', approval('2049')], ['noncanonical output cap', approval('02048')],
  ['different operation', { ...approval(), operation: 'EMBED' }],
  ['different model', { ...approval(), model: 'synthetic-model-2' }],
]) test(`body rejects ${label} in the approval contract`, () => {
  assert.equal(contract().validateBody(body(), approved), false);
});

test('usage reports totals with cached and reasoning tokens as subsets, never double counted', () => {
  const value = response(); value.usage.completion_tokens_details = { reasoning_tokens: 15 };
  const usage = contract().readUsage(value);
  assert.deepEqual(usage, { inputTokens: '100', cachedInputTokens: '40', outputTokens: '20', reasoningTokens: '15', embeddingInputTokens: '0' });
  assert.equal(Object.isFrozen(usage), true);
});
test('explicit all-zero usage is available while missing usage is not', () => {
  const value = response();
  value.usage = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };
  assert.deepEqual(contract().readUsage(value), { inputTokens: '0', cachedInputTokens: '0', outputTokens: '0', reasoningTokens: '0', embeddingInputTokens: '0' });
  delete value.usage;
  assert.throws(() => contract().readUsage(value), unavailable);
});
for (const [label, mutate] of [
  ['a snapshot answering for its alias', value => { value.model = 'synthetic-model-1-2026-12-01'; }],
  ['a missing service tier', value => { delete value.service_tier; }],
  ['missing details', value => { delete value.usage.prompt_tokens_details; }],
  ['null details', value => { value.usage.prompt_tokens_details = null; value.usage.completion_tokens_details = null; }],
  ['later usage dimensions', value => { value.usage.later_tokens = 3; value.usage.prompt_tokens_details.later_tokens = 1;
    value.usage.completion_tokens_details = { audio_tokens: 0, later_tokens: 2 }; }],
]) test(`usage accepts ${label} because the totals already count every token`, () => {
  const value = response(); mutate(value); const usage = contract().readUsage(value);
  assert.equal(usage.inputTokens, '100'); assert.equal(usage.outputTokens, '20');
});
for (const key of ['prompt_tokens', 'completion_tokens', 'total_tokens']) {
  test(`usage rejects missing ${key} instead of assuming zero`, () => {
    const value = response(); delete value.usage[key];
    assert.throws(() => contract().readUsage(value), unavailable);
  });
}
for (const [label, mutate] of [
  ['null usage', value => { value.usage = null; }],
  ['array usage', value => { value.usage = []; }],
  ['array prompt details', value => { value.usage.prompt_tokens_details = []; }],
  ['array completion details', value => { value.usage.completion_tokens_details = []; }],
  ['inconsistent total', value => { value.usage.total_tokens = 119; }],
  ['cache above input', value => { value.usage.prompt_tokens_details.cached_tokens = 101; }],
  ['reasoning above output', value => { value.usage.completion_tokens_details = { reasoning_tokens: 21 }; }],
]) test(`usage rejects ${label}`, () => {
  const value = response(); mutate(value);
  assert.throws(() => contract().readUsage(value), unavailable);
});
for (const [label, invalid] of [['negative', -1], ['fractional', 0.5], ['unsafe integer', Number.MAX_SAFE_INTEGER + 1],
  ['numeric string', '0'], ['null', null], ['boolean', false], ['nonfinite', Infinity]]) {
  test(`usage rejects ${label} in every numeric dimension it reads`, () => {
    for (const key of ['prompt_tokens', 'completion_tokens', 'total_tokens', 'cached_tokens', 'reasoning_tokens']) {
      const value = response();
      if (key === 'cached_tokens') value.usage.prompt_tokens_details[key] = invalid;
      else if (key === 'reasoning_tokens') value.usage.completion_tokens_details = { [key]: invalid };
      else value.usage[key] = invalid;
      assert.throws(() => contract().readUsage(value), unavailable, key);
    }
  });
}

for (const [status, error, expected] of [
  [400, { code: 'unsupported_value', param: 'reasoning_effort' }, 'REASONING_EFFORT'],
  [400, { code: null, param: null, message: "Unsupported parameter: 'reasoning_effort'" }, 'REASONING_EFFORT'],
  [400, { code: 'invalid_value', param: 'max_completion_tokens' }, 'OUTPUT_LIMIT'],
  [400, { code: 'context_length_exceeded', param: 'messages' }, 'INPUT_TOO_LONG'],
  [413, { message: 'Too large' }, 'INPUT_TOO_LONG'],
  [404, { code: 'model_not_found', param: null }, 'MODEL'],
  [403, { code: 'model_not_found' }, 'MODEL'],
  [404, { message: 'This is not a chat model' }, 'MODEL'],
  [401, { code: 'invalid_api_key' }, 'KEY'],
  [403, { code: 'unsupported_country_region_territory' }, 'KEY'],
  [429, { code: 'insufficient_quota' }, 'RATE_LIMIT'],
  [400, { code: 'invalid_prompt', param: 'messages', message: 'private prompt about reasoning_effort' }, 'OTHER'],
  [422, { code: 7, param: {}, message: [] }, 'OTHER'],
]) test(`refusal ${status} ${JSON.stringify(error).slice(0, 60)} becomes only ${expected}`, () => {
  assert.equal(readRejection(status, { error }), expected);
});
for (const [label, value] of [['no error object', {}], ['a string error', { error: 'x' }], ['null', null],
  ['usage beside the error', { error: {}, usage: {} }], ['choices beside the error', { error: {}, choices: [] }]]) {
  test(`refusal with ${label} is not treated as unused`, () => assert.throws(() => readRejection(400, value), /AI refusal unavailable/));
}

test('model list keeps ids and shutdown dates, newest first, without products that cannot chat', () => {
  const list = readModelList({ object: 'list', data: [
    { id: 'gpt-4o-mini-2024-07-18', created: 10, shutdown_date: '2027-01-14' }, { id: 'gpt-6-luna', created: 30, shutdown_date: null },
    { id: 'b-same-day', created: 20 }, { id: 'a-same-day', created: 20, shutdown_date: '2027-03-01T00:00:00Z' }, { id: 'gpt-6-luna', created: 1 },
    { id: 'text-embedding-3-small', created: 99 }, { id: 'gpt-image-2', created: 99 }, { id: 'whisper-1', created: 99 },
    { id: 'gpt-realtime', created: 99 }, { id: 'omni-moderation-latest', created: 99 }, { id: '../files', created: 99 },
    { id: 'odd-date', created: 'x', shutdown_date: 'soon' }] });
  assert.deepEqual(list, [{ id: 'gpt-6-luna', shutdownDate: null }, { id: 'a-same-day', shutdownDate: '2027-03-01' },
    { id: 'b-same-day', shutdownDate: null }, { id: 'gpt-4o-mini-2024-07-18', shutdownDate: '2027-01-14' }, { id: 'odd-date', shutdownDate: null }]);
  assert.deepEqual(readModelList({ data: [] }), []);
  for (const value of [null, {}, { data: {} }, { data: [null] }, { data: [{ id: 1 }] }, { data: Array(5001).fill({ id: 'a' }) }]) {
    assert.throws(() => readModelList(value), /AI model list unavailable/);
  }
});
