import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openStore} from '../server/store.js';
import {assignMetaClinicWorkstream,coordinateMetaClinicPortfolio,ensureMetaClinicPortfolio,updateMetaClinicWorkstream} from '../server/meta-clinic-portfolio.js';

function fixture(t){const directory=mkdtempSync(join(tmpdir(),'astra-meta-portfolio-')),store=openStore(join(directory,'state.sqlite')),user=store.add('users',{name:'Synthetic Founder',role:'owner',disabled:false});t.after(()=>store.db.close());return {store,user};}

test('the Meta Clinic launch snapshot is backend-owned, complete, and preserves the readiness boundary',t=>{
 const {store}=fixture(t),portfolio=ensureMetaClinicPortfolio(store),same=ensureMetaClinicPortfolio(store);
 assert.equal(same.id,portfolio.id);
 assert.equal(store.list('productPortfolios').length,1);
 assert.equal(portfolio.vendors.length,16);
 assert.equal(portfolio.decisions.length,6);
 assert.equal(portfolio.milestones.length,7);
 assert.equal(portfolio.outreach.length,5);
 assert.equal(portfolio.outreachDrafts.length,4);
 assert.equal(portfolio.quoteQuestions.length,23);
 assert.equal(portfolio.companySetup.length,8);
 assert.equal(portfolio.setupChecklists.length,6);
 assert.equal(portfolio.operations.length,6);
 assert.equal(portfolio.workstreams.length,8);
 assert.equal(portfolio.facts.preRevenue,true);
 assert.equal(portfolio.facts.activePilot,false);
 assert.equal(portfolio.facts.signedClinic,false);
 assert.equal(portfolio.facts.containsPatientData,false);
 assert.match(portfolio.facts.readinessBoundary,/No live integration/);
});

test('founder updates use optimistic concurrency and keep source records in the database',t=>{
 const {store,user}=fixture(t),portfolio=ensureMetaClinicPortfolio(store);
 const saved=updateMetaClinicWorkstream(store,user,portfolio.id,'labs',{version:portfolio.version,status:'Researching',due:'2026-10-03',nextAction:'Confirm the synthetic quote fixture.',note:'No patient information.'});
 const labs=saved.workstreams.find(item=>item.id==='labs');
 assert.equal(labs.status,'Researching');
 assert.equal(labs.due,'2026-10-03');
 assert.match(labs.note,/No patient/);
 assert.throws(()=>updateMetaClinicWorkstream(store,user,portfolio.id,'labs',{version:portfolio.version,status:'Complete',nextAction:'Stale'}),/changed/);
 assert.throws(()=>updateMetaClinicWorkstream(store,user,saved.id,'labs',{version:saved.version,status:'Invented',nextAction:'Invalid'}),/valid workstream status/);
});

test('assignments receive bounded live context and code access remains agent-scoped',t=>{
 const {store,user}=fixture(t),portfolio=ensureMetaClinicPortfolio(store);
 const job=assignMetaClinicWorkstream(store,user,portfolio.id,'labs',{agentId:'vendors',projectId:'',instruction:'Compare the supplied laboratory routes and identify the exact missing quote evidence.'});
 assert.equal(job.portfolioId,portfolio.id);
 assert.equal(job.portfolioWorkstreamId,'labs');
 assert.equal(job.projectId,null);
 assert.match(job.prompt,/pre-revenue/);
 assert.match(job.prompt,/no patient records/i);
 assert.match(job.prompt,/Quest Diagnostics/);
 assert.doesNotMatch(job.prompt,/McGuff supplier account/);
 assert.throws(()=>assignMetaClinicWorkstream(store,user,portfolio.id,'labs',{agentId:'vendors',projectId:'astra',instruction:'Change the company operating system.'}),/project access/);
 const build=assignMetaClinicWorkstream(store,user,portfolio.id,'delivery',{agentId:'builder',projectId:'astra',instruction:'Inspect the Company OS source and propose the smallest verified change that improves this portfolio.'});
 assert.equal(build.projectId,'astra');
});

test('Atlas coordination is idempotent and carries the full portfolio with both authorized code targets',t=>{
 const {store,user}=fixture(t),portfolio=ensureMetaClinicPortfolio(store),program=coordinateMetaClinicPortfolio(store,user,portfolio.id),same=coordinateMetaClinicPortfolio(store,user,portfolio.id);
 assert.equal(same.id,program.id);
 assert.equal(store.list('programs').length,1);
 assert.equal(program.sourcePortfolioId,portfolio.id);
 assert.equal(program.codeProjectId,'all');
 assert.match(program.brief,/16/);
 assert.match(program.brief,/Quest Diagnostics/);
 assert.match(program.brief,/no signed clinic/i);
 assert.ok(program.brief.length<100000);
});
