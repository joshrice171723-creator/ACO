import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {chromium} from '@playwright/test';
import {readFile} from 'node:fs/promises';

const bundle=await build({stdin:{contents:`import React from 'react';import {createRoot} from 'react-dom/client';import NovaWorkbook from './src/NovaWorkbook.jsx';const root=createRoot(document.getElementById('root'));window.renderWorkbook=(searches)=>root.render(<NovaWorkbook searches={searches} candidates={[]} selectedId="" onSelect={id=>window.selected=id} onOpenJob={()=>{}}/>);`,resolveDir:process.cwd(),loader:'jsx'},bundle:true,write:false,loader:{'.css':'empty'},format:'iife'});
const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHANNEL?{channel:process.env.PLAYWRIGHT_CHANNEL}:{})});
try{
 const page=await browser.newPage();
 await page.setContent('<html><body><div id="root"></div></body></html>');
 await page.addScriptTag({content:bundle.outputFiles[0].text});
 await page.addStyleTag({content:await readFile('src/nova-workbook.css','utf8')});
 const fixture={id:'synthetic-search',area:'Synthetic City',createdAt:'2026-09-13T07:00:00Z',clinicTypes:['Synthetic clinic'],status:'running'};
 await page.evaluate(s=>window.renderWorkbook([s]),fixture);
 await page.getByRole('heading',{name:'Looking for clinics',exact:true}).waitFor();
 assert.equal(await page.locator('dialog:modal').count(),0);
 await page.emulateMedia({reducedMotion:'reduce'});
 assert.equal(await page.locator('.nova-pencil').evaluate(el=>getComputedStyle(el).animationName),'none');
 await page.setViewportSize({width:390,height:844});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
 await page.evaluate(s=>window.renderWorkbook([{...s,status:'completed',summary:'CMS directory seed for ZIP 73401: taxonomy matches may be approximate.'}]),fixture);
 await page.getByRole('dialog').waitFor();
 assert.match(await page.getByRole('dialog').innerText(),/did not find a clinic this time/i);
 assert.doesNotMatch(await page.getByRole('dialog').innerText(),/CMS directory|taxonomy/i);
 await page.getByRole('dialog').getByRole('button',{name:'Review clinics',exact:true}).click();
 assert.equal(await page.evaluate(()=>window.selected),fixture.id);
 assert.equal(await page.locator('dialog:modal').count(),0);
 await page.evaluate(s=>window.renderWorkbook([{...s,status:'completed'}]),fixture);
 await page.waitForTimeout(100);
 assert.equal(await page.locator('dialog:modal').count(),0);
 await page.evaluate(s=>window.renderWorkbook([{...s,id:'second',status:'running'},{...s,status:'completed'}]),fixture);
 await page.getByRole('heading',{name:'Looking for clinics',exact:true}).waitFor();
 await page.evaluate(s=>window.renderWorkbook([{...s,id:'second',status:'completed'},{...s,status:'completed'}]),fixture);
 await page.getByRole('dialog').waitFor();
 await page.keyboard.press('Escape');
 assert.equal(await page.locator('dialog:modal').count(),0);
 assert.equal(await page.locator('.nova-history').count(),0);
 console.log('Nova workbook browser checks passed: simple status copy, hidden technical notes, empty results, selection, repeated polls, no history, and Escape dismissal.');
}finally{await browser.close();}
