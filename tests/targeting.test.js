import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {openStore} from '../server/store.js';
import {targetingRouter, ingestTargetingOutput, validateTargetingSearch} from '../server/targeting.js';

test('only an actual owner can unlock a completed source-approved type with a linked business pilot outcome', async () => {
  const store = openStore(':memory:');
  const founder = store.add('users', {role:'owner'});
  const sales = store.add('users', {role:'sales'});
  const manager = store.add('users', {role:'manager'});
  const account = store.add('accounts', {kind:'prospect', ownerId:sales.id, name:'Synthetic pilot clinic'});
  store.set('targeting:published', {version:1, approvedAt:'2026-01-01T00:00:00Z', types:[{id:'synthetic-type', name:'Synthetic clinic', pilotPlan:'Verify business workflow', category:'pilot', pilot:{status:'not_started'}}]});
  store.add('targetingReviews', {ownerId:founder.id, jobId:'synthetic-job', sources:[], output:'private proposal'});
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => { req.user = {id:req.headers['x-test-user'], role:'owner'}; next(); });
  app.use('/api/sales/targeting', targetingRouter({store}));
  app.use((error, req, res, next) => res.status(error.status || 500).json({error:error.message}));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const url = `http://127.0.0.1:${server.address().port}/api/sales/targeting`;
  const request = (user, path, body) => fetch(url + path, {method:body ? 'POST' : 'GET', headers:{'x-test-user':user.id, 'content-type':'application/json'}, ...(body ? {body:JSON.stringify(body)} : {})});
  try {
    const body = {version:1, status:'completed', accountId:account.id, evidence:'Synthetic business workflow outcome; no patient information.', unlockSales:true};
    assert.equal(validateTargetingSearch(store, {purpose:'pilot', clinicTypes:['Synthetic clinic']})[0].id, 'synthetic-type');
    assert.throws(() => validateTargetingSearch(store, {purpose:'sales', clinicTypes:['Synthetic clinic']}), /no longer approved/);
    assert.throws(() => validateTargetingSearch(store, {purpose:'pilot', clinicTypes:['Unapproved clinic']}), /no longer approved/);
    for (const user of [sales, manager]) assert.equal((await request(user, '/types/synthetic-type/pilot', body)).status, 403);
    assert.equal((await request(manager, '/request', {})).status, 403);
    assert.equal((await request(founder, '/types/synthetic-type/pilot', {...body, evidence:''})).status, 400);
    assert.equal((await request(founder, '/types/synthetic-type/pilot', {...body, accountId:'missing'})).status, 400);
    assert.equal(store.setting('targeting:published').version, 1);
    const unlocked = await request(founder, '/types/synthetic-type/pilot', body);
    assert.equal(unlocked.status, 200);
    assert.equal((await unlocked.json()).published.types[0].category, 'sales');
    assert.equal(validateTargetingSearch(store, {purpose:'sales', clinicTypes:['Synthetic clinic']})[0].category, 'sales');
    assert.equal((await request(founder, '/types/synthetic-type/pilot', body)).status, 409);
    assert.equal((await request(sales, '')).status, 200);
    assert.deepEqual((await (await request(sales, '')).json()).reviews, []);
    const locked = await request(founder, '/types/synthetic-type/pilot', {version:2, status:'active'});
    assert.equal((await locked.json()).published.types[0].category, 'pilot');
    assert.throws(() => validateTargetingSearch(store, {purpose:'sales', clinicTypes:['Synthetic clinic']}), /no longer approved/);
    const review = store.add('targetingReviews', {ownerId:founder.id, sources:[], jobId:null});
    const job = store.add('jobs', {ownerId:founder.id, agentId:'ceo', targetingReviewId:review.id, status:'running'});
    store.put('targetingReviews', {...review, jobId:job.id});
    assert.throws(() => ingestTargetingOutput(store, job, 'malformed synthetic output'), /Targeting output rejected/);
    const rejected = store.get('targetingReviews', review.id);
    assert.equal(rejected.output, 'malformed synthetic output');
    assert.ok(rejected.error);
    assert.throws(() => ingestTargetingOutput(store, job, 'malformed synthetic output'), /Targeting output rejected/);
    assert.equal(store.get('targetingReviews', review.id).version, rejected.version);
    assert.equal(store.setting('targeting:published').types[0].category, 'pilot');
  } finally {
    await new Promise(resolve => server.close(resolve));
    store.db.close();
  }
});
