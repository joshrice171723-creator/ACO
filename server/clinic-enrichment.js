import {isIP} from 'node:net';
import {lookup as resolveHost} from 'node:dns/promises';

const SEARCH_URL='https://html.duckduckgo.com/html/';
const BLOCKED_HOSTS=['npiregistry.cms.hhs.gov','npi-lookup.org','healthgrades.com','vitals.com','doximity.com','linkedin.com','facebook.com','instagram.com','yelp.com','mapquest.com','yellowpages.com','zoominfo.com','rocketreach.co'];
const ROLE_INBOXES=new Set(['admin','appointments','business','care','clinic','contact','director','frontdesk','hello','info','manager','marketing','office','outreach','sales','support']);
const PAGE_WORDS=/(?:about|contact|leadership|management|our-team|providers|staff|careers|privacy|press|news)/i;
const CORPORATE_WORDS=new Set(['a','an','and','at','clinic','clinics','company','complete','corporation','health','healthcare','inc','incorporated','llc','llp','medical','of','the']);

const decodeHtml=value=>String(value||'').replace(/&amp;/gi,'&').replace(/&#x27;/gi,"'").replace(/&#39;/g,"'").replace(/&quot;/gi,'"').replace(/&lt;/gi,'<').replace(/&gt;/gi,'>');
const textOf=html=>decodeHtml(String(html||'').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,' ').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ')).trim();
const normalized=value=>String(value||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const digits=value=>String(value||'').replace(/\D/g,'').slice(-10);
const hostMatches=(host,blocked)=>host===blocked||host.endsWith('.'+blocked);
const publicUrl=(value,base)=>{
 try{
  const url=new URL(decodeHtml(value),base);const host=url.hostname.toLowerCase().replace(/\.$/,'');
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||isIP(host)||host.includes(':')||!host.includes('.')||/(?:^|\.)(?:localhost|local|internal|lan|test|invalid)$/.test(host))return null;
  url.hash='';return url;
 }catch{return null;}
};
const excludedHost=host=>BLOCKED_HOSTS.some(blocked=>hostMatches(host,blocked));
const privateAddress=value=>{
 const address=String(value||'').toLowerCase();if(isIP(address)===4){const [a,b]=address.split('.').map(Number);return a===0||a===10||a===127||a>=224||(a===100&&b>=64&&b<=127)||(a===169&&b===254)||(a===172&&b>=16&&b<=31)||(a===192&&b===168)||(a===198&&[18,19].includes(b));}
 if(isIP(address)===6)return address==='::'||address==='::1'||address.startsWith('fc')||address.startsWith('fd')||/^fe[89ab]/.test(address)||address.startsWith('::ffff:')&&privateAddress(address.slice(7));
 return true;
};
async function assertPublicHost(host,resolver){const records=await resolver(host,{all:true,verbatim:true});if(!Array.isArray(records)||!records.length||records.some(record=>privateAddress(record.address)))throw Error('Public website resolved to a private or unavailable address.');}
const nameTokens=value=>normalized(value).split(' ').filter(token=>token.length>1&&!CORPORATE_WORDS.has(token));
const nameMatches=(clinic,pageText)=>{
 const hay=normalized(pageText),names=[clinic.name,...(clinic.organizationAliases||[])].filter(Boolean);
 return names.some(name=>{const exact=normalized(name);if(exact.length>5&&hay.includes(exact))return true;const tokens=nameTokens(name);if(!tokens.length)return false;const hits=tokens.filter(token=>hay.includes(token)).length;return hits>=Math.min(2,tokens.length)&&hits/tokens.length>=0.6;});
};
const addressMatches=(address,pageText)=>{
 const hay=normalized(pageText),value=normalized(address),street=value.match(/^\d+[a-z]?/)?.[0],zip=String(address||'').match(/\b\d{5}(?:-\d{4})?\b/)?.[0]?.slice(0,5);
 const parts=String(address||'').split(',').map(normalized).filter(Boolean),city=parts.length>=4?parts.at(-3):'';
 return !!street&&hay.includes(street)&&((zip&&hay.includes(zip))||(city&&hay.includes(city)));
};
const phoneMatches=(clinic,pageText)=>{
 const found=(String(pageText||'').match(/(?:\+?1[\s.()-]*)?(?:\d[\s.()-]*){10}/g)||[]).map(digits),phones=[clinic.phone,clinic.contactPhone].map(digits).filter(x=>x.length===10);
 return phones.some(phone=>found.includes(phone));
};
const emailKind=(email,contactName)=>{
 const local=email.split('@')[0].toLowerCase().replace(/[^a-z0-9]/g,'');const names=nameTokens(contactName);
 if(names.length>=2&&local.includes(names.at(-1))&&(local.includes(names[0])||local.startsWith(names[0][0])))return 'published_named';
 if(ROLE_INBOXES.has(email.split('@')[0].toLowerCase().replace(/[^a-z]/g,'')))return 'published_clinic';
 return 'published_business';
};
const extractEmails=html=>{
 const decoded=decodeHtml(html),found=decoded.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi)||[];
 return [...new Set(found.map(value=>value.toLowerCase().replace(/[),.;:]+$/,'')))].filter(value=>!/(?:example\.(?:com|org|net)|email\.com)$/.test(value)&&!value.startsWith('noreply@')&&!value.startsWith('no-reply@'));
};
const extractLinks=(html,base)=>[...String(html||'').matchAll(/\bhref\s*=\s*["']([^"']+)["']/gi)].map(match=>publicUrl(match[1],base)).filter(Boolean);
const pagePriority=url=>/(?:contact|appointment|request)/i.test(url.pathname)?0:/(?:leadership|management|our-team|staff)/i.test(url.pathname)?1:/(?:about|providers)/i.test(url.pathname)?2:3;
const searchLinks=html=>{
 const links=[];
 for(const match of String(html||'').matchAll(/<a\b([^>]*)>/gi)){
  const attrs=match[1],className=attrs.match(/\bclass\s*=\s*["']([^"']+)["']/i)?.[1],href=attrs.match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1];if(!className?.split(/\s+/).includes('result__a')||!href)continue;
  let url=publicUrl(href,SEARCH_URL);if(!url)continue;
  if(hostMatches(url.hostname,'duckduckgo.com')&&url.searchParams.get('uddg'))url=publicUrl(url.searchParams.get('uddg'));
  if(url&&!excludedHost(url.hostname)&&!links.some(existing=>existing.origin===url.origin))links.push(url);
 }
 return links.slice(0,4);
};
async function fetchText(url,{signal,fetcher,resolver}){
 let current=publicUrl(url);if(!current)throw Error('Unsafe public URL.');
 for(let redirects=0;redirects<4;redirects++){
  await assertPublicHost(current.hostname,resolver);
  const timeout=AbortSignal.timeout(6000),combined=signal?AbortSignal.any([signal,timeout]):timeout;
  const response=await fetcher(current,{redirect:'manual',signal:combined,headers:{Accept:'text/html,application/xhtml+xml','User-Agent':'AstraCompanyOS/0.1 public-business-contact-research'}});
  if(response.status>=300&&response.status<400&&response.headers.get('location')){current=publicUrl(response.headers.get('location'),current);if(!current)throw Error('Unsafe redirect.');continue;}
  if(!response.ok)throw Error(`Public page unavailable (${response.status}).`);
  const type=(response.headers.get('content-type')||'text/html').toLowerCase();if(!type.includes('text/html')&&!type.includes('application/xhtml+xml'))throw Error('Public page was not HTML.');
  const declared=Number(response.headers.get('content-length')||0);if(declared>750000)throw Error('Public page exceeded the safe size limit.');
  const bytes=new Uint8Array(await response.arrayBuffer());if(bytes.byteLength>750000)throw Error('Public page exceeded the safe size limit.');
  return {url:current,html:new TextDecoder().decode(bytes)};
 }
 throw Error('Too many public-page redirects.');
}
const contactRoute=clinic=>clinic.email?clinic.emailStatus:clinic.contactFormUrl?'official_contact_form':clinic.contactPhone?'authorized_official_phone':clinic.phone?'clinic_phone':'none';

export async function enrichClinicContact(clinic,{signal,fetcher=fetch,resolver=resolveHost}={}){
 const base={...clinic,website:clinic.website||'',email:clinic.email||'',websiteStatus:clinic.website?'verified':'not_found',emailStatus:clinic.emailStatus||'not_found',contactFormUrl:clinic.contactFormUrl||'',contactRoute:'none',enrichmentStatus:'completed'};
 try{
  const addressParts=String(clinic.address||'').split(',').map(part=>part.trim()).filter(Boolean),cityState=addressParts.length>=3?addressParts.slice(-3,-1).join(' '):clinic.address,query=new URL(SEARCH_URL);
  query.search=new URLSearchParams({q:`"${clinic.name}" ${cityState} ${clinic.phone||''}`.trim()});
  const search=await fetchText(query,{signal,fetcher,resolver}),candidates=searchLinks(search.html);let verified=null;
  for(const candidate of candidates.slice(0,3)){
   try{
    const page=await fetchText(candidate,{signal,fetcher,resolver}),pages=[page];let plain=textOf(page.html),name=nameMatches(clinic,plain),address=addressMatches(clinic.address,plain),phone=phoneMatches(clinic,plain);
    if(name&&!address&&!phone){const corroborating=extractLinks(page.html,page.url).find(url=>url.origin===page.url.origin&&/(?:about|contact|location)/i.test(url.pathname));if(corroborating)try{pages.push(await fetchText(corroborating,{signal,fetcher,resolver}));plain=pages.map(item=>textOf(item.html)).join(' ');address=addressMatches(clinic.address,plain);phone=phoneMatches(clinic,plain);}catch(error){if(error?.name==='AbortError'||signal?.aborted)throw error;}}
    if((name&&(address||phone))||(address&&phone)){verified={...page,pages};break;}
   }catch(error){if(error?.name==='AbortError'||signal?.aborted)throw error;}
  }
  if(!verified)return {...base,contactRoute:contactRoute(base),enrichmentStatus:candidates.length?'no_verified_website':'no_website_candidates'};
  const origin=verified.url.origin,pages=verified.pages||[verified],links=extractLinks(verified.html,verified.url).filter((url,index,all)=>url.origin===origin&&PAGE_WORDS.test(url.pathname)&&all.findIndex(other=>other.href===url.href)===index).sort((a,b)=>pagePriority(a)-pagePriority(b)).slice(0,2);
  for(const link of links){if(pages.length>=3||pages.some(page=>page.url.href===link.href))continue;try{pages.push(await fetchText(link,{signal,fetcher,resolver}));}catch(error){if(error?.name==='AbortError'||signal?.aborted)throw error;}}
  const published=[];let contactFormUrl='';
  for(const page of pages){
   for(const email of extractEmails(page.html))if(!published.some(item=>item.email===email))published.push({email,url:page.url.href});
   if(!contactFormUrl&&/(?:contact|appointment|request)/i.test(page.url.pathname)&&/<form\b/i.test(page.html))contactFormUrl=page.url.href;
  }
  const sameDomain=published.filter(item=>{const domain=item.email.split('@')[1];return domain===verified.url.hostname||verified.url.hostname.endsWith('.'+domain)||domain.endsWith('.'+verified.url.hostname.replace(/^www\./,''));});
  const pool=sameDomain.length?sameDomain:published,rank={published_named:0,published_clinic:1,published_business:2};
  const emails=pool.map(item=>({...item,status:emailKind(item.email,clinic.contactName)})).sort((a,b)=>rank[a.status]-rank[b.status]);const best=emails[0];
  const sources=[...(clinic.sources||[])];for(const page of pages){if((best&&page.url.href===best.url)||page===verified||page.url.href===contactFormUrl){if(!sources.some(source=>source.url===page.url.href))sources.push({url:page.url.href,label:page===verified?'Verified clinic website':best&&page.url.href===best.url?'Published business email':'Clinic contact page'});}}
  const result={...base,website:origin+'/',websiteStatus:'verified',email:best?.email||'',emailStatus:best?.status||'not_found',contactFormUrl,contactRoute:'none',sources:sources.slice(0,10),enrichmentStatus:'completed'};
  result.contactRoute=contactRoute(result);return result;
 }catch(error){
  if(error?.name==='AbortError'||signal?.aborted)throw error;
  return {...base,contactRoute:contactRoute(base),enrichmentStatus:'research_unavailable'};
 }
}

export async function enrichClinicContacts(clinics,{signal,fetcher=fetch,resolver=resolveHost,concurrency=3}={}){
 const results=new Array(clinics.length),workers=Array.from({length:Math.min(concurrency,clinics.length)},async(_,worker)=>{
  for(let index=worker;index<clinics.length;index+=Math.min(concurrency,clinics.length))results[index]=await enrichClinicContact(clinics[index],{signal,fetcher,resolver});
 });
 await Promise.all(workers);return results;
}
