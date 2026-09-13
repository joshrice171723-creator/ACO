import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {chromium} from '@playwright/test';
import {readFile} from 'node:fs/promises';

const bundle=await build({stdin:{contents:`import React from 'react';import {createRoot} from 'react-dom/client';import ClinicDiscovery from './src/ClinicDiscovery.jsx';const root=createRoot(document.getElementById('root'));const search={id:'stopped-search',jobId:'stopped-job',area:'60601',areaType:'zip',clinicTypes:['Primary care'],purpose:'pilot',limit:25,status:'blocked',createdAt:'2026-09-13T07:00:00Z'};const api=async path=>path==='/sales'?{searches:[search],candidates:[]}:path==='/sales/targeting'?{published:{types:[{name:'Primary care',category:'pilot'}]}}:Promise.reject(Error('Unexpected request '+path));window.calls=[];window.renderDiscovery=()=>root.render(<ClinicDiscovery api={(...args)=>{window.calls.push(args);return api(...args)}} preview={false} paused={false} founder={false} accounts={[]} onChange={async()=>{}} onOpenJob={job=>window.opened=job} onAccount={()=>{}} onDraft={()=>{}} onTargeting={()=>{}}/>);`,resolveDir:process.cwd(),loader:'jsx'},bundle:true,write:false,loader:{'.css':'empty'},format:'iife'});
const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHANNEL?{channel:process.env.PLAYWRIGHT_CHANNEL}:process.env.PLAYWRIGHT_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH}:{})});
try{
 const page=await browser.newPage({viewport:{width:390,height:844}});
 await page.setContent('<html><body><div id="root"></div></body></html>');
 await page.addScriptTag({content:bundle.outputFiles[0].text});
 await page.addStyleTag({content:(await readFile('src/sales.css','utf8'))+(await readFile('src/nova-workbook.css','utf8'))});
 await page.evaluate(()=>window.renderDiscovery());
 await page.getByRole('heading',{name:'Searches that need your attention',exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
 await page.getByRole('button',{name:'Review what happened',exact:true}).click();
 assert.equal(await page.evaluate(()=>window.opened),'stopped-job');
 await page.getByRole('button',{name:'Use these criteria',exact:true}).click();
 assert.equal(await page.getByRole('textbox',{name:'ZIP code',exact:true}).inputValue(),'60601');
 assert.equal(await page.getByLabel('Primary care').isChecked(),true);
 assert.equal(await page.getByRole('status').innerText(),'Search criteria copied. Check the area and clinic types, then choose Find clinics when you are ready.');
 assert.equal(await page.evaluate(()=>window.calls.filter(([path])=>path==='/sales/searches').length),0);
 console.log('Clinic discovery recovery browser checks passed: stopped search visible, job review, explicit criteria reuse, no automatic request, and mobile width.');
}finally{await browser.close();}
