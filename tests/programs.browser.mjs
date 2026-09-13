import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdirSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';

const fixture=spawn(process.execPath,['scripts/program-review-fixture.js'],{cwd:process.cwd(),windowsHide:true,stdio:['ignore','pipe','pipe']});
let browser;
try{
 const url=await new Promise((resolve,reject)=>{let output='';const timer=setTimeout(()=>reject(Error('Fixture startup timed out')),30000);fixture.stdout.on('data',chunk=>{output+=chunk;const match=output.match(/SYNTHETIC PROJECT FIXTURE (http:\/\/\S+)/);if(match){clearTimeout(timer);resolve(match[1]);}});fixture.once('exit',code=>reject(Error('Fixture exited '+code)));});
 const executable=['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
 browser=await chromium.launch({headless:true,...(executable?{executablePath:executable}:{})});const page=await browser.newPage({viewport:{width:1365,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 page.on('response',async response=>{if(response.url().includes('/fixture/programs')&&!response.ok())console.error('Fixture response',response.status(),await response.text());});
 page.on('console',message=>{if(message.type()==='error')console.error('Browser:',message.text());});
 await page.goto(url);await page.getByLabel('Project name').fill('Synthetic launch checklist');
 await page.getByLabel('Where may the team change code?').selectOption('all');assert.equal(await page.getByLabel('Where may the team change code?').inputValue(),'all');
 await page.locator('input[type=file]').setInputFiles({name:'synthetic-checklist.html',mimeType:'text/html',buffer:Buffer.from('<h1>Compare vendors</h1><p>Choose a route after comparing startup access.</p><script>window.UNTRUSTED_EXECUTED=true;</script>')});
 await page.getByText('Tracker imported.',{exact:false}).waitFor();assert.equal(await page.evaluate(()=>window.UNTRUSTED_EXECUTED),undefined);
 await page.getByRole('button',{name:'Let Atlas lead this project'}).click();await page.getByRole('heading',{name:'Synthetic launch checklist'}).waitFor();
 const step=()=>page.evaluate(async()=>{const response=await fetch('/fixture/step',{method:'POST'});if(!response.ok)throw Error(await response.text());});
 await step();await page.reload();await page.getByText('Compare synthetic vendor access',{exact:true}).waitFor();
 const comparison=page.locator('details.project-task').filter({has:page.getByText('Compare synthetic vendor access',{exact:true})});await comparison.locator('summary').click();
 const attachment=JSON.stringify({note:'Synthetic task evidence '.repeat(700),sentHistory:'not available'});
 await comparison.getByLabel('Attach task evidence').setInputFiles({name:'synthetic-evidence.json',mimeType:'application/json',buffer:Buffer.from(attachment)});
 await comparison.getByRole('button',{name:'Send guidance & continue'}).click();
 const saved=await page.evaluate(async()=>await(await fetch('/fixture/programs')).json());assert.ok(saved.programs[0].tasks[0].feedback.endsWith(attachment));assert.ok(saved.programs[0].tasks[0].feedback.length>8000);
 await page.getByRole('button',{name:'Pause',exact:true}).click();await page.getByRole('button',{name:'Resume',exact:true}).waitFor();await page.getByRole('button',{name:'Resume',exact:true}).click();
 for(let i=0;i<4;i++)await step();await page.reload();
 const decision=page.locator('details.project-task').filter({has:page.getByText('Choose the synthetic vendor route',{exact:true})});await decision.locator('summary').click();
 await decision.getByLabel('Give the team what it needs').fill('Selected synthetic route A for the fixture demo.');await decision.getByRole('button',{name:'Record my decision'}).click();await step();await page.reload();await page.getByText('OUTCOME REACHED',{exact:true}).waitFor();
 const output=resolve('.runtime/program-review');mkdirSync(output,{recursive:true});await page.screenshot({path:resolve(output,'desktop.png'),fullPage:true});
 await page.setViewportSize({width:390,height:844});await page.screenshot({path:resolve(output,'mobile.png'),fullPage:true});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth),false);assert.deepEqual(errors,[]);
 console.log('PASS: HTML import is inert; create, pause, resume, dependency handoff, peer review, founder decision, completion, and mobile layout.');console.log('Screenshots: '+output);
}finally{await browser?.close();fixture.kill();}
