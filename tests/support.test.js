import test from 'node:test';
import assert from 'node:assert/strict';
import {createSupport, failureKind} from '../server/support.js';

// Match the store's detached-record semantics without opening a database or files.
function memoryStore() {
  const records = new Map(), settings = new Map(), events = [];
  let sequence = 0;
  const copy = value => structuredClone(value);
  return {
    events,
    list(kind) { return copy([...(records.get(kind)?.values() || [])]); },
    get(kind, id) { return copy(records.get(kind)?.get(id) || null); },
    add(kind, data) {
      if (!records.has(kind)) records.set(kind, new Map());
      const record = {...copy(data), id: `synthetic-${++sequence}`, updatedAt: '2026-01-01T00:00:00.000Z', version: 1};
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
    log(actor, action, target) { events.push({actor, action, target}); },
  };
}

function fixture(t, {online = false, enabled = true, health, recover, checkPolicy} = {}) {
  const store = memoryStore();
  const calls = {health: 0, recover: 0, policy: 0};
  const service = createSupport({
    store, root: 'synthetic-unused-root', enabled,
    health: async () => { calls.health++; return health ? health() : {online, status: online ? 200 : 503}; },
    control: {recover: async () => { calls.recover++; return recover ? recover() : {status: 'starting', message: 'Synthetic launcher started'}; }},
    checkPolicy: () => { calls.policy++; if (checkPolicy) return checkPolicy(); },
  });
  t.after(() => service.stop());
  return {store, calls, service};
}

function job(store, changes = {}) {
  return store.add('jobs', {
    ownerId: 'synthetic-owner', agentId: 'sales', title: 'Synthetic assignment',
    status: 'blocked', error: 'Synthetic unknown failure', finishedAt: '2026-01-01T00:00:00.000Z',
    ...changes,
  });
}

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return {promise, resolve, reject};
}

// start() launches an async monitor without returning it. All injected work is
// immediate, so drain its microtasks without sleeping or waiting for a real timer.
const drainMonitor = () => new Promise(resolve => setImmediate(resolve));

test('offline diagnostics require no inference and preserve jobs and pause settings', async t => {
  const {store, calls, service} = fixture(t);
  store.set('paused', true);
  store.set('pauseReason', 'Synthetic manual pause');
  job(store, {error: 'Usage limit reached'});
  job(store, {status: 'queued'});
  const before = store.list('jobs');
  const report = await service.check();
  assert.deepEqual(report.gateway, {online: false, status: 503});
  assert.equal(report.policy.ok, true);
  assert.equal(report.queuePaused, true);
  assert.equal(report.pauseReason, 'Synthetic manual pause');
  assert.equal(report.incidents[0].kind, 'quota');
  assert.match(report.incidents[0].guidance, /Do not rotate accounts/);
  assert.deepEqual(store.setting('support:lastCheck'), report);
  assert.deepEqual(store.list('jobs'), before);
  assert.deepEqual(calls, {health: 1, recover: 0, policy: 1});
  assert.deepEqual(store.events, []);
});

test('failure classification preserves quota, access, auth, configuration and timeout boundaries', () => {
  for (const [error, expected] of [
    ['QUOTA exhausted', 'quota'], ['Usage limit reached', 'quota'], ['Rate limit reached', 'quota'],
    ['Permission denied', 'access'], ['Access changed', 'access'], ['Unauthorized', 'access'],
    ['401', 'authentication'], ['403', 'authentication'], ['Login required', 'authentication'],
    ['Authentication failed', 'authentication'], ['Model not allowed', 'configuration'],
    ['Allowlist rejected', 'configuration'], ['Fallback disallowed', 'configuration'],
    ['Credential policy rejected', 'configuration'], ['Subscription-only guard', 'configuration'],
    ['Timed out', 'timeout'], ['Timeout', 'timeout'], ['Stopped', 'timeout'],
    ['Synthetic failure', 'unknown'], [null, 'unknown'],
  ]) assert.equal(failureKind({error}), expected, String(error));
  assert.equal(failureKind({status: 'interrupted'}), 'interrupted');
  assert.equal(failureKind({status: 'interrupted', error: 'Quota exhausted'}), 'quota');
});

test('checks deduplicate one failure, record subsequent failures and resolve or cancel incidents', async t => {
  const {store, service} = fixture(t);
  const failed = job(store);
  const cancelled = job(store, {status: 'interrupted', error: null});
  job(store, {status: 'completed'});
  job(store, {status: 'running'});
  const first = await service.check();
  assert.equal(first.running, 1);
  assert.equal(first.incidents.length, 2);
  await service.check();
  assert.equal(store.list('supportIncidents').length, 2);
  store.put('jobs', {...failed, finishedAt: '2026-01-01T00:01:00.000Z'});
  await service.check();
  assert.equal(store.list('supportIncidents').length, 3);
  store.put('jobs', {...store.get('jobs', failed.id), status: 'completed'});
  store.put('jobs', {...cancelled, status: 'cancelled'});
  await service.check();
  for (const incident of store.list('supportIncidents')) {
    assert.ok(incident.jobId === cancelled.id ? incident.status === 'cancelled' : ['resolved','superseded'].includes(incident.status));
    assert.ok(Number.isFinite(Date.parse(incident.resolvedAt)));
  }
  const resolved = store.list('supportIncidents');
  await service.check();
  assert.deepEqual(store.list('supportIncidents'), resolved);
});

test('incident signatures use updatedAt when a failure has no finishedAt', async t => {
  const {store, service} = fixture(t);
  const failed = job(store, {finishedAt: null});
  await service.check();
  await service.check();
  assert.equal(store.list('supportIncidents').length, 1);
  store.put('jobs', {...failed, updatedAt: '2026-01-01T00:02:00.000Z'});
  await service.check();
  assert.equal(store.list('supportIncidents').length, 2);
});

test('concurrent diagnostic requests share a single health check', async t => {
  const pending = deferred();
  const {store, calls, service} = fixture(t, {health: () => pending.promise});
  job(store);
  const first = service.check(), second = service.check();
  assert.equal(calls.health, 1);
  pending.resolve({online: false, status: 503});
  assert.deepEqual(await first, await second);
  assert.equal(store.list('supportIncidents').length, 1);
  await service.check();
  assert.equal(calls.health, 2);
});

test('a failed health check releases the diagnostic lock for the next check', async t => {
  let failHealth = true;
  const {service} = fixture(t, {health: () => {
    if (failHealth) throw new Error('Synthetic health unavailable');
    return {online: false, status: 503};
  }});
  await assert.rejects(service.check(), /Synthetic health unavailable/);
  failHealth = false;
  assert.equal((await service.check()).gateway.online, false);
});

test('policy errors are sanitized and block recovery without consuming attempts', async t => {
  const marker = 'SYNTHETIC_PRIVATE_CONFIGURATION_DETAIL';
  const {store, calls, service} = fixture(t, {checkPolicy: () => { throw new Error(marker); }});
  const report = await service.check();
  assert.equal(report.policy.ok, false);
  assert.ok(!JSON.stringify(report).includes(marker));
  await assert.rejects(service.recover(), {status: 409});
  assert.equal(calls.recover, 0);
  assert.deepEqual(store.setting('support:recoveryAttempts', []), []);
});

test('a healthy gateway is never restarted or charged a recovery attempt', async t => {
  const {store, calls, service} = fixture(t, {online: true});
  assert.equal((await service.recover()).status, 'healthy');
  assert.equal(calls.recover, 0);
  assert.deepEqual(store.setting('support:recoveryAttempts', []), []);
  assert.deepEqual(store.events, []);
});

test('active runs prevent recovery and releasing the gate allows a later request', async t => {
  const {store, calls, service} = fixture(t);
  const running = job(store, {status: 'running'});
  await assert.rejects(service.recover(), {status: 409});
  assert.equal(calls.recover, 0);
  assert.deepEqual(store.setting('support:recoveryAttempts', []), []);
  store.put('jobs', {...running, status: 'completed'});
  assert.equal((await service.recover()).status, 'starting');
  assert.equal(calls.recover, 1);
});

test('recovery allows at most two attempts per hour and expires the exact hour boundary', async t => {
  let clock = Date.parse('2026-01-01T12:00:00.000Z');
  t.mock.method(Date, 'now', () => clock);
  const {store, calls, service} = fixture(t);
  await service.recover('synthetic-owner');
  await service.recover('synthetic-owner');
  await assert.rejects(service.recover(), {status: 429});
  assert.equal(calls.recover, 2);
  assert.equal(store.events.length, 2);
  assert.equal(store.events[0].actor, 'synthetic-owner');
  clock += 3599999;
  await assert.rejects(service.recover(), {status: 429});
  clock += 1;
  await service.recover();
  assert.equal(calls.recover, 3);
  assert.deepEqual(store.setting('support:recoveryAttempts'), [clock]);
});

test('concurrent recovery is rejected while health or the launcher is pending', async t => {
  const healthGate = deferred(), launcherGate = deferred();
  const {calls, service} = fixture(t, {health: () => healthGate.promise, recover: () => launcherGate.promise});
  const first = service.recover();
  await assert.rejects(service.recover(), {status: 409});
  assert.equal(calls.health, 1);
  healthGate.resolve({online: false, status: 503});
  await drainMonitor();
  assert.equal(calls.recover, 1);
  await assert.rejects(service.recover(), {status: 409});
  launcherGate.resolve({status: 'starting'});
  await first;
  await service.recover();
  assert.equal(calls.recover, 2);
});

test('failed launcher attempts remain bounded and do not expose unexpected error details', async t => {
  const marker = 'SYNTHETIC_INTERNAL_LAUNCHER_DETAIL';
  const {store, calls, service} = fixture(t, {recover: () => { throw new Error(marker); }});
  for (let attempt = 0; attempt < 2; attempt++) {
    await assert.rejects(service.recover(), error => error.status === 502 && !error.message.includes(marker));
  }
  await assert.rejects(service.recover(), {status: 429});
  assert.equal(calls.recover, 2);
  assert.equal(store.setting('support:lastRecovery').status, 'blocked');
  assert.ok(!JSON.stringify(store.setting('support:lastRecovery')).includes(marker));
});

test('expected launcher errors are recorded and release the recovery lock', async t => {
  const expected = Object.assign(new Error('Synthetic local launcher disabled'), {status: 403});
  const {store, calls, service} = fixture(t, {recover: () => { throw expected; }});
  await assert.rejects(service.recover(), expected);
  await assert.rejects(service.recover(), expected);
  assert.equal(calls.recover, 2);
  assert.equal(store.setting('support:lastRecovery').message, expected.message);
});

test('disabled local recovery forbids launcher and watchdog activity but retains diagnostics', async t => {
  const {store, calls, service} = fixture(t, {enabled: false});
  store.set('support:autoRecovery', true);
  job(store, {status: 'queued'});
  service.start();
  await drainMonitor();
  await assert.rejects(service.recover(), {status: 403});
  assert.deepEqual(calls, {health: 0, recover: 0, policy: 0});
  assert.equal((await service.check()).gateway.online, false);
  assert.equal(calls.recover, 0);
});

for (const boundary of ['opt-in disabled', 'paused queue', 'no queued work', 'active run', 'healthy gateway', 'policy failure', 'quota', 'authentication', 'access', 'configuration']) {
  test(`watchdog recovery respects ${boundary}`, async t => {
    const {store, calls, service} = fixture(t, {
      online: boundary === 'healthy gateway',
      checkPolicy: () => { if (boundary === 'policy failure') throw new Error('Synthetic policy failure'); },
    });
    store.set('support:autoRecovery', boundary !== 'opt-in disabled');
    store.set('paused', boundary === 'paused queue');
    store.set('pauseReason', 'Synthetic pause reason');
    if (boundary !== 'no queued work') job(store, {status: 'queued'});
    if (boundary === 'active run') job(store, {status: 'running'});
    const errors = {quota: 'Quota exhausted', authentication: 'Login required', access: 'Permission denied', configuration: 'Model allowlist rejected'};
    if (errors[boundary]) job(store, {error: errors[boundary]});
    const before = store.list('jobs');
    service.start();
    await drainMonitor();
    service.stop();
    assert.ok(calls.health > 0);
    assert.equal(calls.recover, 0);
    assert.deepEqual(store.list('jobs'), before);
    assert.equal(store.setting('paused'), boundary === 'paused queue');
    assert.equal(store.setting('pauseReason'), 'Synthetic pause reason');
    assert.deepEqual(store.setting('support:recoveryAttempts', []), []);
  });
}

test('opted-in watchdog recovery never retries failed jobs or modifies queue state', async t => {
  const {store, calls, service} = fixture(t);
  store.set('support:autoRecovery', true);
  store.set('paused', false);
  job(store, {status: 'queued'});
  job(store, {error: 'Synthetic timeout'});
  job(store, {status: 'interrupted', error: null});
  job(store, {error: 'Synthetic unknown failure'});
  const before = store.list('jobs');
  service.start();
  await drainMonitor();
  service.stop();
  assert.equal(calls.recover, 1);
  assert.deepEqual(store.list('jobs'), before);
  assert.equal(store.setting('paused'), false);
  assert.equal(store.setting('support:lastRecovery').status, 'starting');
});

test('watchdog honors blocking incidents beyond the 100-item display window', async t => {
  const {store, calls, service} = fixture(t);
  store.set('support:autoRecovery', true);
  job(store, {error: 'Quota exhausted'});
  for (let index = 0; index < 100; index++) job(store, {error: 'Synthetic timeout'});
  job(store, {status: 'queued'});
  const before = store.list('jobs');
  service.start();
  await drainMonitor();
  service.stop();
  assert.equal(store.list('supportIncidents').length, 101);
  assert.equal(calls.recover, 0, 'The display cap must not hide a quota recovery gate');
  assert.deepEqual(store.list('jobs'), before);
});
test('superseded failures stop blocking recovery without erasing current quota failures',async t=>{
 const {store,calls,service}=fixture(t);store.set('support:autoRecovery',true);
 const failed=job(store,{error:'Quota exhausted'});job(store,{status:'queued'});
 await service.monitor();assert.equal(calls.recover,0);
 store.put('jobs',{...failed,error:'Synthetic gateway offline',finishedAt:'2026-01-01T00:02:00.000Z'});
 await service.monitor();assert.equal(calls.recover,1);
 assert.equal(store.list('supportIncidents').find(i=>i.kind==='quota').status,'superseded');
 assert.equal(store.list('supportIncidents').find(i=>i.kind==='gateway').status,'open');
 store.set('paused',true);await service.monitor();assert.equal(calls.recover,1);
});

test('watchdog does not recover when every queued assignment belongs to a paused agent', async t => {
  const {store, calls, service} = fixture(t);
  store.set('support:autoRecovery', true);
  store.set('paused:sales', true);
  job(store, {status: 'queued', agentId: 'sales'});
  service.start();
  await drainMonitor();
  service.stop();
  assert.equal(calls.recover, 0, 'Agent-paused assignments are not runnable work');
  assert.equal(store.setting('paused:sales'), true);
});

test('manual gateway recovery preserves company pause, agent pause and quota failures', async t => {
  const {store, calls, service} = fixture(t);
  store.set('paused', true);
  store.set('paused:support', true);
  store.set('pauseReason', 'Synthetic quota pause');
  job(store, {error: 'Quota exhausted'});
  job(store, {status: 'queued'});
  const before = store.list('jobs');
  await service.recover();
  assert.equal(calls.recover, 1);
  assert.deepEqual(store.list('jobs'), before);
  assert.equal(store.setting('paused'), true);
  assert.equal(store.setting('paused:support'), true);
  assert.equal(store.setting('pauseReason'), 'Synthetic quota pause');
});

test('watchdog start is idempotent, verifies gateway health, and stop removes polling', async t => {
  t.mock.timers.enable({apis: ['setInterval']});
  const {store, calls, service} = fixture(t, {online: true});
  store.set('support:lastRecovery', {status: 'starting'});
  service.start();
  service.start();
  await drainMonitor();
  assert.equal(calls.health, 1);
  const verified = store.setting('support:lastRecovery');
  assert.equal(verified.status, 'healthy');
  assert.ok(Number.isFinite(Date.parse(verified.verifiedAt)));
  assert.match(verified.message, /Model output is not verified/);
  t.mock.timers.tick(30000);
  await drainMonitor();
  assert.equal(calls.health, 2);
  service.stop();
  t.mock.timers.tick(60000);
  await drainMonitor();
  assert.equal(calls.health, 2);
  assert.equal(calls.recover, 0);
});

for (const boundary of ['company pause', 'offline', 'policy failure', 'support pause', 'queued support job', 'running support job', 'disallowed model']) {
  test(`explain refuses ${boundary} without scheduling inference or recovery`, async t => {
    const {store, calls, service} = fixture(t, {
      online: boundary !== 'offline',
      checkPolicy: () => { if (boundary === 'policy failure') throw new Error('Synthetic policy failure'); },
    });
    if (boundary === 'company pause') store.set('paused', true);
    if (boundary === 'support pause') store.set('paused:support', true);
    if (boundary === 'queued support job') job(store, {agentId: 'support', status: 'queued'});
    if (boundary === 'running support job') job(store, {agentId: 'support', status: 'running'});
    if (boundary === 'disallowed model') store.set('model:support', 'openai/gpt-5.6-sol');
    const before = store.list('jobs');
    await assert.rejects(service.explain({id: 'synthetic-owner'}), {status: boundary === 'disallowed model' ? 400 : 409});
    assert.deepEqual(store.list('jobs'), before);
    assert.equal(calls.recover, 0);
    assert.deepEqual(store.events, []);
  });
}

test('explain queues one explicit planning job with sanitized evidence and rejects duplicates', async t => {
  const {store, calls, service} = fixture(t, {online: true});
  const marker = 'SYNTHETIC_UNTRUSTED_CONTENT';
  job(store, {title: marker, error: `${marker} quota`, prompt: marker, output: marker});
  job(store, {agentId: 'support', status: 'completed'});
  const before = store.list('jobs');
  const request = await service.explain({id: 'synthetic-requester'});
  assert.equal(request.ownerId, 'synthetic-requester');
  assert.equal(request.agentId, 'support');
  assert.equal(request.status, 'queued');
  assert.equal(request.workType, 'plan');
  assert.equal(request.output, '');
  assert.equal(request.error, null);
  assert.match(request.prompt, /No external actions/);
  assert.ok(!request.prompt.includes(marker));
  const evidence = JSON.parse(request.prompt.slice(request.prompt.indexOf('\n') + 1));
  assert.equal(evidence.incidents.length, 1);
  assert.deepEqual(Object.keys(evidence.incidents[0]).sort(), ['agentId', 'detectedAt', 'jobStatus', 'kind']);
  assert.equal(evidence.incidents[0].kind, 'quota');
  assert.deepEqual(store.list('jobs').filter(record => record.id !== request.id), before);
  assert.equal(store.events.length, 1);
  assert.equal(store.events[0].actor, 'synthetic-requester');
  assert.equal(store.events[0].target, request.id);
  await assert.rejects(service.explain({id: 'synthetic-requester'}), {status: 409});
  assert.equal(store.list('jobs').length, before.length + 1);
  assert.equal(calls.recover, 0);
});
