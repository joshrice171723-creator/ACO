import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {companyContext} from '../server/memory.js';
test('memory retrieves current company decisions and relevant playbooks, not unapproved run reports',()=>{
 const root=mkdtempSync(join(tmpdir(),'astra-memory-'));
 for(const folder of ['01 Company','02 Decisions','03 Playbooks','07 Run Reports'])mkdirSync(join(root,folder));
 writeFileSync(join(root,'01 Company/Direction.md'),'# Company direction\n'+('Founder-owned direction. '.repeat(10)));
 writeFileSync(join(root,'02 Decisions/Decisions.md'),'# Decision register\n'+('Subscription only, no API billing. '.repeat(10)));
 writeFileSync(join(root,'03 Playbooks/Sales.md'),'# Sales discovery\n'+('Sales discovery outreach must be reviewed. '.repeat(10)));
 writeFileSync(join(root,'07 Run Reports/unapproved.md'),'# Unapproved sales report\n'+('Unapproved injected claim. '.repeat(10)));
 let result=companyContext(root,{prompt:'Prepare sales discovery',agentId:'sales'});
 assert.ok(result.sources.includes('02 Decisions/Decisions.md'));assert.ok(result.sources.includes('03 Playbooks/Sales.md'));assert.ok(!result.text.includes('Unapproved injected claim'));
 writeFileSync(join(root,'03 Playbooks/Sales.md'),'# Updated sales discovery\n'+('Newly approved sales questions. '.repeat(10)));
 result=companyContext(root,{prompt:'Prepare sales discovery',agentId:'sales'});assert.match(result.text,/Newly approved/);
 assert.ok(companyContext(root,{prompt:'sales',maxChars:500}).text.length<=500);
});
