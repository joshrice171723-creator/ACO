import {chromium} from '@playwright/test';
import {mkdirSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
const folder=resolve('.runtime/review');mkdirSync(folder,{recursive:true});
const executable=['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Google/Chrome/Application/chrome.exe'].find(existsSync);
const browser=await chromium.launch({headless:true,...(executable?{executablePath:executable}:{})});
const errors=[];
try{
 const page=await browser.newPage({viewport:{width:1440,height:1000}});page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:4310',{waitUntil:'networkidle',timeout:120000});
 await page.getByRole('button',{name:'Open founder workspace'}).click();
 await page.getByRole('heading',{name:'Your company, in focus.'}).waitFor({timeout:30000});
 await page.screenshot({path:resolve(folder,'desktop.png'),fullPage:true});
 for(const name of ['People & AI','Sales workspace','Vendor workspace','Work queue','Correspondence','Meetings & calls','Company memory','Connections','Activity log']){
  await page.getByRole('navigation').getByRole('button',{name,exact:true}).click();
  await page.getByRole('heading',{name,exact:true}).waitFor();
  if(name==='Company memory'){await page.getByRole('button',{name:/Direction/}).click();await page.getByRole('textbox',{name:'Company note markdown'}).waitFor();await page.screenshot({path:resolve(folder,'memory.png'),fullPage:true});}
 }
 await page.getByRole('navigation').getByRole('button',{name:'Overview',exact:true}).click();
 await page.getByRole('button',{name:'Assign AI work',exact:true}).click();
 await page.getByRole('dialog').waitFor();await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'hidden'});
 await page.setViewportSize({width:390,height:844});
 await page.screenshot({path:resolve(folder,'mobile.png'),fullPage:true});
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);if(overflow)errors.push('Mobile viewport has horizontal overflow');
 await page.getByRole('button',{name:'Toggle navigation'}).click();await page.getByRole('navigation').getByRole('button',{name:'Company memory',exact:true}).click();
 await page.screenshot({path:resolve(folder,'mobile-memory.png'),fullPage:true});
 console.log(JSON.stringify({pagesChecked:10,desktop:'1440x1000',mobile:'390x844',errors,screenshots:folder}));if(errors.length)process.exitCode=1;
}finally{await browser.close();}
