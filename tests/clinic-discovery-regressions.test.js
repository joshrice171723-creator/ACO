import test from 'node:test';
import assert from 'node:assert/strict';
import {enrichClinicContact,verifyPublishedClinicEmail} from '../server/clinic-enrichment.js';
import {lookupClinics} from '../server/clinic-directory.js';

const resolver=async()=>[{address:'93.184.216.34',family:4}];
const response=body=>new Response(body,{headers:{'Content-Type':'text/html'}});
const json=value=>new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}});
const clinic={name:'Fictional Harbor Health LLC',organizationAliases:['Harbor Urgent Care'],address:'100 Harbor Way, Sample City, IL, 60601',phone:'202-555-0100',contactName:'Avery Leader',contactPhone:'202-555-0199',website:'',sources:[]};

test('OpenNPI and WebMD publisher pages cannot verify a legacy supplied website or publisher mailbox',async()=>{
 for(const [url,mailbox] of [['https://opennpi.com/provider/1234567890','help@opennpi.com'],['https://doctor.webmd.com/doctor/avery-leader','support@webmd.com']]){
  const page=`<title>Fictional Harbor Health LLC</title><h1>Fictional Harbor Health LLC</h1><p>100 Harbor Way, Sample City, IL 60601 · 202-555-0100</p><p>${mailbox}</p>`;
  const result=await enrichClinicContact({...clinic,website:url,websiteStatus:'verified'},{resolver,fetcher:async()=>response(page),publicSearch:async()=>[]});
  assert.equal(result.website,'',url);assert.equal(result.websiteStatus,'not_found',url);assert.equal(result.email,'',url);
  assert.equal(await verifyPublishedClinicEmail({...clinic,website:url,websiteStatus:'verified'},mailbox,[{url}],{resolver,fetcher:async()=>response(page)}),null,url);
 }
});

test('a clinic mailbox visibly published beside the identity on OpenNPI or WebMD remains third-party evidence',async()=>{
 for(const url of ['https://opennpi.com/provider/1234567890','https://doctor.webmd.com/doctor/avery-leader']){
  const page='<h1>Fictional Harbor Health LLC</h1><p>100 Harbor Way, Sample City, IL 60601 · 202-555-0100</p><p>office@harborurgentcare.example</p>';
  const result=await verifyPublishedClinicEmail(clinic,'office@harborurgentcare.example',[{url}],{resolver,fetcher:async()=>response(page)});
  assert.equal(result?.email,'office@harborurgentcare.example',url);assert.equal(result?.emailStatus,'third_party_published',url);
 }
});

test('a trading-name contact query recovers an official clinic email after the legal-name query only finds a directory',async()=>{
 const searched=[];
 const result=await enrichClinicContact(clinic,{resolver,publicSearch:async query=>{
  searched.push(query);
  if(query.includes('Fictional Harbor Health LLC')&&!query.includes('Harbor Urgent Care'))return ['https://opennpi.com/provider/1234567890'];
  if(query.includes('Harbor Urgent Care')&&/contact|email/i.test(query))return ['https://harborurgentcare.example/contact'];
  return [];
 },fetcher:async url=>{
  if(new URL(url).hostname==='opennpi.com')return response('<h1>Fictional Harbor Health LLC</h1><p>100 Harbor Way, Sample City, IL 60601 · 202-555-0100</p>');
  return response('<title>Harbor Urgent Care</title><h1>Harbor Urgent Care</h1><p>100 Harbor Way, Sample City, IL 60601 · 202-555-0100</p><p>contact@harborurgentcare.example</p>');
 }});
 assert.equal(result.website,'https://harborurgentcare.example/');assert.equal(result.email,'contact@harborurgentcare.example');
 assert.ok(searched.some(query=>query.includes('Harbor Urgent Care')&&/contact|email/i.test(query)),searched.join('\n'));
});

test('an unavailable recheck retains a previously verified non-directory website',async()=>{
 const website='https://harborurgentcare.example/';
 const result=await enrichClinicContact({...clinic,website,websiteStatus:'verified'},{resolver,publicSearch:async()=>[],fetcher:async()=>{throw Error('Temporary public site failure');}});
 assert.equal(result.website,website);assert.equal(result.websiteStatus,'verified');assert.equal(result.enrichmentStatus,'research_unavailable');
});

const npi=(number,name,{zip='60601',enumeration='NPI-2'}={})=>({number,enumeration_type:enumeration,basic:{organization_name:name,status:'A'},addresses:[{address_purpose:'LOCATION',country_code:'US',address_1:'100 Example Street',city:'Sample City',state:'IL',postal_code:zip,telephone_number:'2025550100'}],taxonomies:[{primary:true,desc:'Primary Care'}]});

test('primary-care lookup includes family medicine organizations and keeps a bounded, deduplicated matching-location result set',async()=>{
 const requests=[];
 const result=await lookupClinics({area:'60601',areaType:'zip',clinicTypes:['Primary care'],purpose:'pilot',limit:2},{enricher:async clinics=>clinics,fetcher:async url=>{
  const query=new URL(url);requests.push(query);
  const family=query.searchParams.get('taxonomy_description')==='Family Medicine';
  return json({results:family?[
   npi('1111111111','Duplicate Primary Care'),npi('4444444444','Family Medicine Clinic')
  ]:[
   npi('1111111111','Duplicate Primary Care'),npi('2222222222','Wrong ZIP',{zip:'60602'}),npi('3333333333','Individual Record',{enumeration:'NPI-1'})
  ]});
 }});
 assert.ok(requests.some(query=>query.searchParams.get('taxonomy_description')==='Family Medicine'));
 assert.deepEqual(result.clinics.map(item=>item.npi),['1111111111','4444444444']);assert.equal(result.clinics.length,2);
});

test('mixed primary-care and mental-health lookup gives each selected clinic type a turn before primary expansions fill the limit',async()=>{
 const result=await lookupClinics({area:'60601',areaType:'zip',clinicTypes:['Primary care','Mental health'],purpose:'pilot',limit:2},{enricher:async clinics=>clinics,fetcher:async url=>{
  const taxonomy=new URL(url).searchParams.get('taxonomy_description');
  const names={
   'Primary Care':'Primary Care Clinic',
   'Family Medicine':'Family Medicine Clinic',
   'Internal Medicine':'Internal Medicine Clinic',
   'Mental Health':'Mental Health Clinic'
  };
  return json({results:names[taxonomy]?[npi(String(1000000000+Object.keys(names).indexOf(taxonomy)),names[taxonomy])]:[]});
 }});
 assert.equal(result.clinics.length,2);assert.deepEqual(new Set(result.clinics.map(item=>item.name)),new Set(['Primary Care Clinic','Mental Health Clinic']));
});

test('ten selected clinic types issue at most ten registry queries and give every initial taxonomy a first query before expansions',async()=>{
 const selected=['Primary care','Urgent care','Infusion','Mental health','Weight management','Women’s health','Med spa','Pain management','Physical therapy','Custom clinic type'];
 const expected=['Primary Care','Urgent Care','Infusion Therapy','Mental Health','Health Service','Women','Clinic/Center','Pain','Physical Therapy','Custom clinic type'];
 const requests=[];
 await lookupClinics({area:'60601',areaType:'zip',clinicTypes:selected,purpose:'pilot',limit:10},{enricher:async clinics=>clinics,fetcher:async url=>{
  requests.push(new URL(url));return json({results:[]});
 }});
 assert.ok(requests.length<=10,`expected at most 10 registry queries, received ${requests.length}`);
 assert.deepEqual(requests.map(query=>query.searchParams.get('taxonomy_description')).sort(),expected.sort());
});
