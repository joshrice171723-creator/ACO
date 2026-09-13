import test from 'node:test';
import assert from 'node:assert/strict';
import {enrichClinicContact} from '../server/clinic-enrichment.js';
import {clinicFromNpi,lookupClinics} from '../server/clinic-directory.js';

const response=(body,status=200,headers={'Content-Type':'text/html'})=>new Response(body,{status,headers});
const resolver=async()=>[{address:'93.184.216.34',family:4}];
const clinic={name:'Synthetic Care Partners LLC',organizationAliases:['Synthetic Care'],clinicType:'Primary Care',address:'100 Example Street, Sample City, IL, 60601',website:'',phone:'202-555-0100',email:'',contactName:'Avery Leader',contactRole:'Chief Executive Officer',contactPhone:'202-555-0199',sources:[{url:'https://npiregistry.cms.hhs.gov/provider-view/1234567890',label:'CMS record'}],notes:'Synthetic fixture.'};

test('contact enrichment verifies an official site and ranks a published named email',async()=>{
 const calls=[];const fetcher=async url=>{
  const value=String(url);calls.push(value);
  if(value.startsWith('https://html.duckduckgo.com/html/'))return response('<a href="https://directory.example/item" class="result__a">Directory</a><a class="result__a" href="https://syntheticclinic.example/">Official</a>');
  if(value==='https://directory.example/item')return response('<h1>Another business</h1><p>900 Elsewhere Road, Other City</p>');
  if(value==='https://syntheticclinic.example/')return response('<h1>Synthetic Care Partners LLC</h1><p>100 Example Street, Sample City, IL 60601 · (202) 555-0100</p><a href="/contact">Contact us</a>');
  if(value==='https://syntheticclinic.example/contact')return response('<h1>Contact Synthetic Care</h1><a href="mailto:avery.leader@syntheticclinic.example">Email Avery</a><form action="/request"></form>');
  throw Error('Unexpected URL '+value);
 };
 const result=await enrichClinicContact(clinic,{fetcher,resolver});
 assert.equal(result.website,'https://syntheticclinic.example/');
 assert.equal(result.websiteStatus,'verified');
 assert.equal(result.email,'avery.leader@syntheticclinic.example');
 assert.equal(result.emailStatus,'published_named');
 assert.equal(result.contactRoute,'published_named');
 assert.equal(result.contactFormUrl,'https://syntheticclinic.example/contact');
 assert.ok(result.sources.some(source=>source.label==='Published business email'));
 assert.ok(calls.length<=5);
});

test('unmatched search results are rejected and retain the authorized-official phone fallback',async()=>{
 const fetcher=async url=>String(url).startsWith('https://html.duckduckgo.com/html/')?response('<a class="result__a" href="https://unrelated.example/">Unrelated</a>'):response('<h1>Unrelated organization</h1><p>55 Wrong Way, Elsewhere</p>');
 const result=await enrichClinicContact(clinic,{fetcher,resolver});
 assert.equal(result.website,'');
 assert.equal(result.email,'');
 assert.equal(result.enrichmentStatus,'no_verified_website');
 assert.equal(result.contactRoute,'authorized_official_phone');
});

test('an exact email published on a matching public LinkedIn page is accepted as third-party evidence',async()=>{
 const fetcher=async url=>String(url).startsWith('https://html.duckduckgo.com/html/')?response('<a class="result__a" href="https://www.linkedin.com/in/avery-leader">Profile</a>'):response('<h1>Avery Leader</h1><p>Chief Executive Officer at Synthetic Care Partners LLC in Sample City</p><p>avery.leader@syntheticclinic.example</p>');
 const result=await enrichClinicContact(clinic,{fetcher,resolver});
 assert.equal(result.website,'');assert.equal(result.email,'avery.leader@syntheticclinic.example');assert.equal(result.emailStatus,'third_party_published');assert.equal(result.contactRoute,'third_party_published');assert.ok(result.sources.some(source=>source.url.includes('linkedin.com')&&source.label.includes('Third-party')));
});

test('a directory website own support email is never mistaken for the clinic email',async()=>{
 const fetcher=async url=>String(url).startsWith('https://html.duckduckgo.com/html/')?response('<a class="result__a" href="https://npino.com/synthetic-care">Directory</a>'):response('<h1>Synthetic Care Partners LLC</h1><p>100 Example Street, Sample City, IL 60601</p><p>Questions about this directory? info@npino.com</p>');
 const result=await enrichClinicContact(clinic,{fetcher,resolver});
 assert.equal(result.website,'');assert.equal(result.email,'');assert.equal(result.emailStatus,'not_found');assert.equal(result.contactRoute,'authorized_official_phone');
});

test('contact enrichment propagates cancellation instead of importing partial evidence',async()=>{
 const controller=new AbortController(),fetcher=async()=>{controller.abort();throw new DOMException('Stopped','AbortError');};
 await assert.rejects(()=>enrichClinicContact(clinic,{fetcher,resolver,signal:controller.signal}),error=>error.name==='AbortError');
});

test('contact enrichment refuses search or website hosts that resolve privately',async()=>{
 let fetched=false;const fetcher=async()=>{fetched=true;return response('unexpected');},privateResolver=async()=>[{address:'127.0.0.1',family:4}];
 const result=await enrichClinicContact(clinic,{fetcher,resolver:privateResolver});
 assert.equal(fetched,false);assert.equal(result.enrichmentStatus,'research_unavailable');assert.equal(result.contactRoute,'authorized_official_phone');
});

test('NPPES organization rows retain authorized-official details without inventing an email',()=>{
 const row={number:'1234567890',basic:{organization_name:'Synthetic Clinic LLC',status:'A',authorized_official_first_name:'Avery',authorized_official_last_name:'Leader',authorized_official_title_or_position:'CEO',authorized_official_telephone_number:'2025550199'},addresses:[{address_purpose:'LOCATION',country_code:'US',address_1:'100 Example Street',city:'Sample City',state:'IL',postal_code:'60601',telephone_number:'2025550100'}],taxonomies:[{primary:true,desc:'Primary Care'}],other_names:[{organization_name:'Synthetic Clinic'}]};
 const result=clinicFromNpi(row,'Primary Care');
 assert.equal(result.contactName,'Avery Leader');
 assert.equal(result.contactRole,'CEO');
 assert.equal(result.contactPhone,'2025550199');
 assert.equal(result.contactRoute,'authorized_official_phone');
 assert.equal(result.email,'');
 assert.deepEqual(result.organizationAliases,['Synthetic Clinic']);
});

test('directory lookup runs bounded enrichment after the CMS organization seed',async()=>{
 const row={number:'1234567890',enumeration_type:'NPI-2',basic:{organization_name:'Synthetic Clinic LLC',status:'A',authorized_official_first_name:'Avery',authorized_official_last_name:'Leader',authorized_official_title_or_position:'CEO',authorized_official_telephone_number:'2025550199'},addresses:[{address_purpose:'LOCATION',country_code:'US',address_1:'100 Example Street',city:'CHICAGO',state:'IL',postal_code:'60601',telephone_number:'2025550100'}],taxonomies:[{primary:true,desc:'Primary Care'}]};
 let enriched=false;const fetcher=async()=>response(JSON.stringify({result_count:1,results:[row]}),200,{'Content-Type':'application/json'});
 const enricher=async clinics=>{enriched=true;assert.equal(clinics[0].contactName,'Avery Leader');return clinics.map(item=>({...item,website:'https://syntheticclinic.example/',websiteStatus:'verified',enrichmentStatus:'completed'}));};
 const result=await lookupClinics({area:'60601',areaType:'zip',clinicTypes:['Primary care'],purpose:'pilot',limit:10},{fetcher,enricher});
 assert.equal(enriched,true);assert.equal(result.clinics[0].websiteStatus,'verified');assert.match(result.summary,/contact research/i);
});
