import {chromium} from '@playwright/test';
import {mkdirSync} from 'node:fs';
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{
 const page=await browser.newPage({viewport:{width:1440,height:1000}});
 await page.addInitScript(()=>history.replaceState(null,'','/discover'));
 await page.goto(process.argv[2],{waitUntil:'networkidle'});
 const link=page.getByRole('button',{name:'Find clinics',exact:true}).first();
 if(await link.count())await link.click();
 await page.waitForTimeout(800);
 mkdirSync('.runtime/review',{recursive:true});
 await page.screenshot({path:'.runtime/review/contrast-discovery.png',fullPage:true});
 const report=await page.evaluate(()=>{
  const rgb=s=>(s.match(/[\d.]+/g)||[]).map(Number);
  const lum=c=>c.slice(0,3).map(x=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4}).reduce((s,x,i)=>s+x*[.2126,.7152,.0722][i],0);
  const findings=[];let checked=0;
  for(const el of document.querySelectorAll('body *')){
   if(![...el.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())||!el.getClientRects().length)continue;
   const style=getComputedStyle(el);if(style.visibility==='hidden')continue;
   let p=el,bg;
   while(p){const c=rgb(getComputedStyle(p).backgroundColor);if(c.length===3||c[3]===1){bg=c;break;}p=p.parentElement;}
   if(!bg)bg=[30,30,30];
   const a=lum(rgb(style.color)),b=lum(bg),ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);checked++;
   if(ratio<4.5)findings.push({text:el.textContent.trim().slice(0,65),ratio:Number(ratio.toFixed(2)),selector:el.className});
  }
  return {checked,findings};
 });
 console.log(JSON.stringify(report));if(report.findings.length)process.exitCode=1;
}finally{await browser.close();}
