'use strict';

const http = require('node:http');
const https = require('node:https');
const dns = require('node:dns');
const net = require('node:net');

function publicAddress(address, family) {
  if (typeof address !== 'string' || address.includes('%') || net.isIP(address) !== family) return false;
  if (family === 4) {
    const [a, b, c] = address.split('.').map(Number);
    return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127)
      || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && ((b === 0 && (c === 0 || c === 2)) || (b === 88 && c === 99) || b === 168
        || (b === 31 && c === 196) || (b === 52 && c === 193) || (b === 175 && c === 48)))
      || (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) || (a === 203 && b === 0 && c === 113));
  }
  if (family !== 6 || address.includes('.')) return false;
  const pieces = address.toLowerCase().split('::');
  const left = pieces[0] ? pieces[0].split(':') : [];
  const right = pieces[1] ? pieces[1].split(':') : [];
  const words = (pieces.length === 2 ? [...left, ...Array(8 - left.length - right.length).fill('0'), ...right] : left)
    .map(value => parseInt(value, 16));
  const [a, b, c] = words;
  // Conservatively exclude special-purpose assignments inside global unicast as well as all
  // mapped, translation, tunnel, local, multicast, documentation and unspecified ranges.
  return a >= 0x2000 && a <= 0x3fff && a !== 0x2002
    && !(a === 0x2001 && (b <= 0x01ff || b === 0x0db8))
    && !(a === 0x3fff && b <= 0x0fff) && !(a === 0x2620 && b === 0x004f && c === 0x8000);
}

function restrictedLookup(resolve, hostname, options, callback) {
  if (hostname !== 'api.openai.com') { callback(unavailable()); return; }
  try {
    resolve(hostname, { all: true, verbatim: true }, (error, addresses) => {
      if (error || !Array.isArray(addresses) || !addresses.length || addresses.length > 64
          || addresses.some(value => !value || !publicAddress(value.address, value.family))) { callback(unavailable()); return; }
      const family = typeof options === 'number' ? options : options?.family;
      const selected = family === 4 || family === 6 ? addresses.filter(value => value.family === family) : addresses;
      if (!selected.length) { callback(unavailable()); return; }
      if (options?.all) callback(null, selected.map(({ address, family: af }) => ({ address, family: af })));
      else callback(null, selected[0].address, selected[0].family);
    });
  } catch { callback(unavailable()); }
}

function unavailable() { return new Error('AI provider response unavailable'); }

// Validation candidates only (PK-08): a build-time loopback origin for a local fake provider replaces the
// fixed provider host. It is read from the packaged package.json (inside the integrity-checked app.asar), so
// no environment variable, renderer, file or user setting can supply it, and any other build refuses it.
const VALIDATION_PACKAGE_NAME = 'code-intelligence-validation';
const VALIDATION_PROVIDER_KEY = 'validationAiProviderOrigin';
function validationProviderTarget(metadata) {
  if (!metadata || typeof metadata !== 'object' || !Object.hasOwn(metadata, VALIDATION_PROVIDER_KEY)) return null;
  const value = metadata[VALIDATION_PROVIDER_KEY];
  const match = metadata.name === VALIDATION_PACKAGE_NAME && typeof value === 'string'
    && /^http:\/\/(127\.0\.0\.1|\[::1\]):([1-9][0-9]{3,4})$/.exec(value);
  if (!match || Number(match[2]) > 65535) throw new Error('AI provider build variant refused');
  return Object.freeze({ hostname: match[1] === '[::1]' ? '::1' : '127.0.0.1', family: match[1] === '[::1]' ? 6 : 4,
    port: Number(match[2]) });
}

const CHAT = Object.freeze({ method: 'POST', path: '/v1/chat/completions' });
const MODELS = Object.freeze({ method: 'GET', path: '/v1/models' });
// Refusals the provider explains in JSON. They are returned so the caller can settle and classify them;
// every other non-2xx status, including redirects and 5xx, stays an unavailable response.
const REFUSED = new Set([400, 401, 403, 404, 413, 422, 429]);
const LIST_TIMEOUT_MS = 20000;
const MAX_RESPONSE = 2 * 1024 * 1024;
const BEARER = /^Bearer [^\x00-\x20\x7f]{1,4096}$/;

function loopbackOpener(target, endpoint) {
  return (headers, onResponse) => http.request({ protocol: 'http:', hostname: target.hostname,
    family: target.family, port: target.port, path: endpoint.path, method: endpoint.method, agent: false,
    lookup: (hostname, options, callback) => callback(unavailable()), headers }, onResponse);
}
function httpsOpener(endpoint, requestImpl, lookupImpl) {
  return (headers, onResponse) => requestImpl({ protocol: 'https:', hostname: 'api.openai.com', port: 443,
    path: endpoint.path, method: endpoint.method, agent: false, rejectUnauthorized: true,
    servername: 'api.openai.com', lookup: (hostname, options, callback) => restrictedLookup(lookupImpl, hostname, options, callback),
    minVersion: 'TLSv1.2', headers }, onResponse);
}
function createProviderTransport(metadata) {
  const target = validationProviderTarget(metadata);
  return target ? createTransport(loopbackOpener(target, CHAT)) : createHttpsTransport();
}
function createHttpsTransport(requestImpl = https.request, lookupImpl = dns.lookup) {
  return createTransport(httpsOpener(CHAT, requestImpl, lookupImpl));
}
// Same fixed host, address, TLS, redirect and retry rules as the chat request; only the key is sent.
function createProviderModelList(metadata) {
  const target = validationProviderTarget(metadata);
  return target ? createModelList(loopbackOpener(target, MODELS)) : createHttpsModelList();
}
function createHttpsModelList(requestImpl = https.request, lookupImpl = dns.lookup) {
  return createModelList(httpsOpener(MODELS, requestImpl, lookupImpl));
}
function createModelList(open) {
  return function listModels(credential, signal) {
    const authorization = `Bearer ${credential}`;
    if (typeof credential !== 'string' || !BEARER.test(authorization)) return Promise.reject(unavailable());
    return exchange(open, { Accept: 'application/json', Authorization: authorization, 'Accept-Encoding': 'identity' },
      null, LIST_TIMEOUT_MS, MAX_RESPONSE, signal);
  };
}

function createTransport(open) {
  return function transport(request) {
    const headers = request?.headers;
    // Defense in depth: this transport has no caller-selected host, TLS settings, proxy, or redirects.
    if (request?.origin !== 'https://api.openai.com' || request.path !== CHAT.path
        || request.method !== CHAT.method || request.retries !== 0 || request.redirects !== 0
        || request.timeoutMs !== 60000 || request.maxResponseBytes !== MAX_RESPONSE
        || !Buffer.isBuffer(request.body) || !request.body.length || request.body.length > 1024 * 1024
        || !headers || Object.keys(headers).sort().join(',') !== 'Accept,Authorization,Content-Type'
        || headers.Accept !== 'application/json' || headers['Content-Type'] !== 'application/json'
        || typeof headers.Authorization !== 'string' || !BEARER.test(headers.Authorization))
      return Promise.reject(unavailable());
    return exchange(open, { ...headers, 'Content-Length': String(request.body.length), 'Accept-Encoding': 'identity' },
      Buffer.from(request.body), request.timeoutMs, request.maxResponseBytes);
  };
}

function exchange(open, headers, body, timeoutMs, maxResponseBytes, signal) {
  return new Promise((resolve, reject) => {
    let client; let response; let done = false; let received = 0;
    const chunks = [];
    const aborted = () => finish(unavailable());
    const finish = (error, value) => {
      if (done) return;
      done = true; clearTimeout(timer); signal?.removeEventListener('abort', aborted); body?.fill(0);
      for (const chunk of chunks) chunk.fill(0);
      if (error) { response?.destroy(); client?.destroy(); reject(unavailable()); }
      else resolve(value);
    };
    // Total deadline includes DNS, TLS, upload, headers and body; socket idle timeout is insufficient.
    const timer = setTimeout(() => finish(unavailable()), timeoutMs);
    if (signal?.aborted) { finish(unavailable()); return; }
    signal?.addEventListener('abort', aborted, { once: true });
    try {
      client = open(headers, incoming => {
        response = incoming;
        if (done) { incoming.destroy(); return; }
        const encoding = incoming.headers['content-encoding'];
        const status = incoming.statusCode;
        if (!Number.isInteger(status) || ((status < 200 || status > 299) && !REFUSED.has(status))
            || (encoding && encoding !== 'identity')
            || typeof incoming.headers['content-type'] !== 'string'
            || !/^application\/json(?:\s*;.*)?$/i.test(incoming.headers['content-type'])) { finish(unavailable()); return; }
        incoming.on('error', () => finish(unavailable()));
        incoming.on('aborted', () => finish(unavailable()));
        incoming.on('data', chunk => {
          if (done) return;
          received += chunk.length;
          if (received > maxResponseBytes) { finish(unavailable()); return; }
          chunks.push(Buffer.from(chunk));
        });
        incoming.on('end', () => {
          if (done) return;
          if (!incoming.complete || !received) { finish(unavailable()); return; }
          const id = incoming.headers['x-request-id'];
          if (id !== undefined && (typeof id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(id))) {
            finish(unavailable()); return;
          }
          finish(null, { statusCode: status, body: Buffer.concat(chunks), providerRequestId: id ?? null });
        });
      });
      client.on('error', () => finish(unavailable()));
      if (body) client.end(body); else client.end();
    } catch { finish(unavailable()); }
  });
}
module.exports = Object.freeze({ createHttpsTransport, createProviderTransport, createHttpsModelList, createProviderModelList,
  validationProviderTarget });
