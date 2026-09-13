import test from 'node:test';
import assert from 'node:assert/strict';
import {enrichClinicContact,inquiryForm,verifyPublishedClinicEmail} from '../server/clinic-enrichment.js';
import {applyVerifiedSalesEmails} from '../server/sales.js';

const clinic={name:'Fictional Harbor Primary Care',address:'100 Harbor Street, Sample City, IL, 60601',phone:'202-555-0100',contactName:'Avery Leader',website:'https://harbor.example/',sources:[]};
const identity='<h1>Fictional Harbor Primary Care</h1><p>100 Harbor Street, Sample City, IL 60601 | 202-555-0100</p>';
const resolver=async()=>[{address:'93.184.216.34',family:4}];
const response=html=>new Response(html,{headers:{'Content-Type':'text/html'}});
const inquiry='<input type="email" name="email"><textarea name="message"></textarea><button>Send message</button>';

test('homepage and anchor inquiry forms are detected by fields, independent of path',()=>{
 for(const url of ['https://harbor.example/','https://harbor.example/hello','https://harbor.example/#contact']){
  assert.deepEqual(inquiryForm(`<form id="contact">${inquiry}</form>`,url),{url:'https://harbor.example'+new URL(url).pathname+'#contact',purpose:'general_inquiry'});
 }
});
test('search, login, newsletter and empty forms on contact pages are not inquiry routes',()=>{
 for(const body of ['<input type="search">','<input type="password"><input type="email">','<input type="email"><button>Subscribe</button>','', '<input type="hidden" name="message"><input type="email">'])assert.equal(inquiryForm(`<form>${body}</form>`,'https://harbor.example/contact'),null);
});
test('patient and business inquiry purposes remain distinct',()=>{
 assert.equal(inquiryForm(`<form><h2>Patient appointment request</h2>${inquiry}</form>`,'https://harbor.example/').purpose,'patient_inquiry');
 assert.equal(inquiryForm(`<form><h2>Business partnerships</h2>${inquiry}</form>`,'https://harbor.example/').purpose,'business_inquiry');
});
test('verified supplied site still returns an email while public search is unavailable',async()=>{
 let searches=0;const result=await enrichClinicContact(clinic,{resolver,fetcher:async()=>response(identity+'<p>office@harbor.example</p>'),publicSearch:async()=>{searches++;throw Error('Search unavailable');}});
 assert.equal(result.email,'office@harbor.example');assert.equal(searches,0);
});
test('explicit public entity, mailto percent, bracket and Cloudflare obfuscation are decoded',async()=>{
 const addr='office@harbor.example',cf='21'+[...addr].map(c=>(c.charCodeAt(0)^33).toString(16).padStart(2,'0')).join('');
 for(const published of ['office&#64;harbor&#46;example','<a href="mailto:office%40harbor.example">Office</a>','office [at] harbor [dot] example',`<a data-cfemail="${cf}">Protected email</a>`]){
  const result=await enrichClinicContact(clinic,{resolver,fetcher:async()=>response(identity+published)});assert.equal(result.email,addr,published);
 }
});
test('a domain-targeted second search opens a deeper public email page',async()=>{
 const queries=[];const result=await enrichClinicContact(clinic,{resolver,publicSearch:async query=>{queries.push(query);return query.startsWith('site:')?['https://harbor.example/leadership/office']:[];},fetcher:async url=>response(identity+(new URL(url).pathname==='/leadership/office'?'<p>business@harbor.example</p>':''))});
 assert.equal(result.email,'business@harbor.example');assert.equal(queries.length,1);assert.match(result.researchTrace.find(item=>item.kind==='search').query,/site:harbor.example/);assert.ok(result.sources.some(s=>s.url.endsWith('/leadership/office')));
});
test('deeper linked contact pages are visited beyond the former two-link cap',async()=>{
 const result=await enrichClinicContact(clinic,{resolver,fetcher:async url=>{const path=new URL(url).pathname;return response(identity+(path==='/'?'<a href="/contact">Contact</a><a href="/staff">Staff</a><a href="/about">About</a><a href="/locations">Locations</a>':path==='/locations'?'<p>hello@harbor.example</p>':''));}});
 assert.equal(result.email,'hello@harbor.example');
});
test('clinical pressure and management service links do not crowd out accessibility contact evidence',async()=>{
 const calls=[],fetcher=async url=>{const path=new URL(url).pathname;calls.push(path);return response(identity+(path==='/'?Array.from({length:8},(_,i)=>`<a href="/services/pressure-management-${i}">Service</a>`).join('')+'<a href="/accessibility/">Accessibility</a>':path==='/accessibility/'?'<p>office@harbor.example</p>':''));};
 const result=await enrichClinicContact(clinic,{resolver,fetcher});assert.equal(result.email,'office@harbor.example');assert.deepEqual(calls,['/','/accessibility/']);
});
test('source verification accepts hosted business mailbox published on the matching clinic page',async()=>{
 const result=await verifyPublishedClinicEmail(clinic,'harboroffice@gmail.com',[{url:clinic.website}],{resolver,fetcher:async()=>response(identity+'<p>harboroffice@gmail.com</p>')});assert.equal(result.email,'harboroffice@gmail.com');
});
test('source verification rejects another entity even when the exact requested mailbox is present',async()=>{
 assert.equal(await verifyPublishedClinicEmail(clinic,'office@other.example',[{url:'https://other.example/'}],{resolver,fetcher:async()=>response('<h1>Another clinic</h1><p>office@other.example</p>')}),null);
});
test('a clinic mention does not attribute a publisher footer or unrelated sponsor mailbox',async()=>{
 const fetcher=async()=>response('<h1>Community sports story</h1><p>Thanks to Fictional Harbor Primary Care for sponsoring our team.</p><p>Other sponsor: sponsor@other.example</p><footer>Press: press@publisher.example</footer>');
 for(const email of ['press@publisher.example','sponsor@other.example'])assert.equal(await verifyPublishedClinicEmail(clinic,email,[{url:'https://publisher.example/article'}],{resolver,fetcher}),null);
});
test('later agent email preserves publishing evidence when ten existing sources are full',async()=>{
 const known={...clinic,email:'',sources:Array.from({length:10},(_,i)=>({url:`https://harbor.example/source${i}`,label:'Clinic source'}))};
 const result=await applyVerifiedSalesEmails({clinics:[known]},JSON.stringify({clinics:[{...clinic,email:'office@harbor.example',sources:[{url:'https://harbor.example/contact'}]}]}),{resolver,fetcher:async()=>response(identity+'<p>office@harbor.example</p>')});
 assert.equal(result.clinics[0].email,'office@harbor.example');assert.equal(result.clinics[0].sources.length,10);assert.ok(result.clinics[0].sources.some(s=>s.url.endsWith('/contact')));
});
