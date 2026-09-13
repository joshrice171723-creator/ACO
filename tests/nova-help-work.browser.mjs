import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {chromium} from '@playwright/test';
import {readFile} from 'node:fs/promises';

const bundle=await build({stdin:{contents:`import React from 'react';import {createRoot} from 'react-dom/client';import SalesActions from './src/SalesActions.jsx';const root=createRoot(document.getElementById('root'));window.renderHelp=jobs=>root.render(<SalesActions api={async()=>[]} data={{jobs,accounts:[],meetings:[],paused:false}} preset={{action:'custom'}} onOpenJob={job=>window.opened=job.id}/>);`,resolveDir:process.cwd(),loader:'jsx'},bundle:true,write:false,loader:{'.css':'empty'},format:'iife'});
const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHANNEL?{channel:process.env.PLAYWRIGHT_CHANNEL}:{})});
try{
 const page=await browser.newPage();
 await page.setContent('<html><body><div id="root"></div></body></html>');
 await page.addScriptTag({content:bundle.outputFiles[0].text});
 await page.addStyleTag({content:(await readFile('src/nova-activity-book.css','utf8'))+(await readFile('src/nova-help-work.css','utf8'))});
 const work={id:'synthetic-help',agentId:'sales',salesAction:{action:'custom'},title:'Prepare custom sales work',createdAt:'2026-09-13T07:00:00Z',status:'running'};
 await page.evaluate(job=>window.renderHelp([job]),work);
 await page.getByRole('heading',{name:'Working now',exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Find clinics',exact:true}).count(),0);
 assert.equal(await page.locator('.nova-activity-book.is-working').count(),1);
 await page.setViewportSize({width:390,height:844});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
 await page.evaluate(job=>window.renderHelp([{...job,status:'completed'}]),work);
 await page.getByRole('dialog').waitFor();
 assert.match(await page.getByRole('dialog').innerText(),/Nova has a reply for you/i);
 await page.getByRole('dialog').getByRole('button',{name:'Read Nova’s reply',exact:true}).click();
 assert.equal(await page.evaluate(()=>window.opened),'synthetic-help');
 assert.equal(await page.locator('dialog:modal').count(),0);
 console.log('Nova help browser checks passed: current work, history, completion modal, mobile width, and clinic-search removal.');
}finally{await browser.close();}
