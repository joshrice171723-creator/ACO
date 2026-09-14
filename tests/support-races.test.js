import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {createSupport, failureKind} from '../server/support.js';
import {createWorker} from '../server/worker.js';

function memoryStore() {
  const records = new Map(), settings = new Map();
  let sequence = 0;
  const copy = value => structuredClone(value);
  return {
    list(kind) { return copy([...(records.get(kind)?.values() || [])]); },
    get(kind, id) { return copy(records.get(kind)?.get(id) || null); },
    add(kind, data) {
      if (!records.has(kind)) records.set(kind, new Map());
      const record = {...copy(data), id: `synthetic-race-${++sequence}`, updatedAt: '2026-01-01T00:00:00.000Z', version: 1};
      records.get(kind).set(record.id, record);
      return copy(record);
    },
    put(kind, record) {
      const next = {...copy(record), version: (record.version || 0) + 1};
      records.get(kind).set(record.id, next);
      return copy(next);
    },
    setting(key, fallback = null) { return copy(settings.has(key) ? settings.get(key) : fallback); },
    set(key, value) { settings.set(key, copy(value)); },
    log() {},
  };
}

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return {promise, resolve};
}

const drainMonitor = () => new Promise(resolve => setImmediate(resolve));
const offline = {online: false, status: 'Gateway offline'};

function supportFixture(t, {store = memoryStore(), health, recover} = {}) {
  const calls = {health: 0, control: 0};
  store.set('support:autoRecovery', true);
  store.add('jobs', {ownerId: 'synthetic-owner', agentId: 'sales', status: 'queued', title: 'Synthetic queued work'});
  const service = createSupport({
    store,
    root: 'synthetic-unused-root',
    checkPolicy: () => true,
    health: async () => { calls.health++; return health ? health(calls.health) : offline; },
    control: {recover: async options => {
      calls.control++;
      return recover ? recover(options) : {status: 'starting', message: 'Synthetic recovery'};
    }},
  });
  t.after(() => service.stop());
  return {store, calls, service};
}

async function workerFailure(t, status) {
  const root = mkdtempSync(join(tmpdir(), 'astra-support-races-'));
  t.after(() => {
    assert.equal(dirname(root), resolve(tmpdir()));
    assert.ok(root.startsWith(join(resolve(tmpdir()), 'astra-support-races-')));
    rmSync(root, {recursive: true, force: true});
  });
  mkdirSync(join(root, '.runtime/openclaw'), {recursive: true});
  mkdirSync(join(root, 'Company Vault'));
  writeFileSync(join(root, '.runtime/openclaw/openclaw.json'), JSON.stringify({
    agents: {defaults: {
      model: {primary: 'openai/gpt-5.6-terra', fallbacks: []},
      modelPolicy: {allow: ['openai/gpt-5.6-terra', 'openai/gpt-5.6-luna']},
    }},
  }));
  const store = memoryStore();
  const owner = store.add('users', {role: 'owner'});
  const job = store.add('jobs', {
    ownerId: owner.id, agentId: 'sales', status: 'queued',
    title: 'Synthetic HTTP failure', prompt: 'Independently created test fixture',
  });
  const fetchMock = t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (String(url).endsWith('/v1/models')) return new Response('{}', {status: 200});
    assert.equal(url, 'http://127.0.0.1:18879/v1/chat/completions');
    assert.equal(options.method, 'POST');
    return new Response('Synthetic upstream failure', {status});
  });
  const worker = createWorker({store, root, secrets: {gateway: 'synthetic-test-only'}, gatewayUrl: 'http://127.0.0.1:18879'});
  try { await worker.tick(); } finally { worker.stop(); }
  assert.equal(fetchMock.mock.callCount(), 2, 'One preflight and one mocked provider attempt, with no fallback request');
  const failed = store.get('jobs', job.id);
  assert.equal(failed.status, 'blocked');
  return {store, failed};
}

for (const status of [401, 403, 400, 500, 502, 503, 504, 429]) {
  test(`worker HTTP ${status} preserves its support failure category without billing fallback`, async t => {
    const {store, failed} = await workerFailure(t, status);
    if ([401, 403].includes(status)) {
      assert.match(failed.error, /login|authentication/i);
      assert.equal(failureKind(failed), 'authentication');
    } else if (status === 429) {
      assert.equal(failureKind(failed), 'quota');
      assert.equal(store.setting('paused'), true);
      assert.match(failed.error, /no API billing fallback/i);
    } else {
      assert.doesNotMatch(failed.error, /login|authentication/i);
      assert.notEqual(failureKind(failed), 'authentication');
      if ([502, 503, 504].includes(status)) assert.equal(failureKind(failed), 'gateway');
    }
    if (status !== 429) assert.equal(store.setting('paused', false), false);
  });
}

test('a worker 503 incident permits bounded gateway recovery without retrying the failed job', async t => {
  const {store, failed} = await workerFailure(t, 503);
  const {calls, service} = supportFixture(t, {store});
  const before = store.list('jobs');
  service.start();
  await drainMonitor();
  service.stop();
  assert.equal(store.list('supportIncidents').find(i => i.jobId === failed.id)?.kind, 'gateway');
  assert.equal(calls.control, 1);
  assert.deepEqual(store.list('jobs'), before);
});

test('founder pause during the second health check prevents automatic control invocation', async t => {
  const secondHealth = deferred();
  const {store, calls, service} = supportFixture(t, {
    health: call => call === 2 ? secondHealth.promise : offline,
  });
  const before = store.list('jobs');
  service.start();
  try {
    await drainMonitor();
    assert.equal(calls.health, 2, 'The watchdog reached recovery eligibility revalidation');
    assert.equal(calls.control, 0);
    store.set('paused', true);
    store.set('pauseReason', 'Paused by the founder');
  } finally {
    secondHealth.resolve(offline);
    await drainMonitor();
    service.stop();
  }
  assert.equal(calls.control, 0, 'A pause received while awaiting health must prevent recovery');
  assert.deepEqual(store.setting('support:recoveryAttempts', []), []);
  assert.equal(store.setting('paused'), true);
  assert.equal(store.setting('pauseReason'), 'Paused by the founder');
  assert.deepEqual(store.list('jobs'), before);
});

test('automatic recovery passes a live mayProceed callback that observes a late founder pause', async t => {
  const privilegedStep = deferred();
  let mayProceed, eligibleAtEntry, eligibleBeforeStep, privilegedSteps = 0;
  const {store, calls, service} = supportFixture(t, {
    recover: async options => {
      mayProceed = options?.mayProceed;
      eligibleAtEntry = typeof mayProceed === 'function' ? await mayProceed() : undefined;
      await privilegedStep.promise;
      eligibleBeforeStep = typeof mayProceed === 'function' ? await mayProceed() : undefined;
      if (eligibleBeforeStep) privilegedSteps++;
      return {status: eligibleBeforeStep ? 'starting' : 'blocked', message: 'Synthetic guarded step'};
    },
  });
  const before = store.list('jobs');
  service.start();
  try {
    await drainMonitor();
    assert.equal(calls.control, 1);
    assert.equal(typeof mayProceed, 'function');
    assert.equal(eligibleAtEntry, true);
    store.set('paused', true);
    store.set('pauseReason', 'Paused by the founder');
  } finally {
    privilegedStep.resolve();
    await drainMonitor();
    service.stop();
  }
  assert.equal(eligibleBeforeStep, false, 'The callback must read live state, not its initial snapshot');
  assert.equal(privilegedSteps, 0);
  assert.equal(store.setting('paused'), true);
  assert.equal(store.setting('pauseReason'), 'Paused by the founder');
  assert.deepEqual(store.list('jobs'), before);
});
