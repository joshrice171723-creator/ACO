import {isIP} from 'node:net';
import {lookup as resolveHost} from 'node:dns/promises';

const SEARCH_URL='https://html.duckduckgo.com/html/';
const THIRD_PARTY_HOSTS=['npiregistry.cms.hhs.gov','npi-lookup.org','npino.com','medicarelist.com','healthgrades.com','vitals.com','doximity.com','linkedin.com','facebook.com','instagram.com','yelp.com','mapquest.com','yellowpages.com','zoominfo.com','rocketreach.co','mightycause.com','guidestar.org','charitynavigator.org','candid.org'];
const ROLE_INBOXES=new Set(['admin','appointments','business','care','clinic','contact','director','frontdesk','hello','info','manager','marketing','office','outreach','sales','support']);
const PAGE_WORDS=/(?:about|contact|leadership|management|our-team|providers|staff|careers|privacy|press|news)/i;
const CORPORATE_WORDS=new Set(['a','an','and','at','clinic','clinics','company','complete','corporation','health','healthcare','inc','incorporated','llc','llp','medical','of','the']);

const decodeHtml=value=>String(value||'').replace(/&amp;/gi,'&').replace(/&#x27;|&#39;|&rsquo;|&lsquo;/gi,"'").replace(/&mdash;/gi,'—').replace(/&ndash;/gi,'–').replace(/&nbsp;/gi,' ').replace(/&quot;/gi,'"').replace(/&lt;/gi,'<').replace(/&gt;/gi,'>');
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
const thirdPartyHost=host=>THIRD_PARTY_HOSTS.some(source=>hostMatches(host,source));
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
 const visible=String(html||'').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,' ').replace(/<!--[\s\S]*?-->/g,' ');
 const published=textOf(visible)+' '+[...visible.matchAll(/href\s*=\s*["']mailto:([^"'?]+)/gi)].map(match=>decodeHtml(match[1])).join(' ');
 const found=published.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi)||[];
 return [...new Set(found.map(value=>value.toLowerCase().replace(/[),.;:]+$/,'')))].filter(value=>!/(?:example\.(?:com|org|net)|email\.com|domain\.com)$/.test(value)&&!value.startsWith('noreply@')&&!value.startsWith('no-reply@'));
};
const extractLinks=(html,base)=>[...String(html||'').matchAll(/\bhref\s*=\s*["']([^"']+)["']/gi)].map(match=>publicUrl(match[1],base)).filter(Boolean);
const pagePriority=url=>/(?:contact|appointment|request)/i.test(url.pathname)?0:/(?:leadership|management|our-team|staff)/i.test(url.pathname)?1:/(?:about|providers)/i.test(url.pathname)?2:3;
const searchLinks=html=>{
 const links=[];
 for(const match of String(html||'').matchAll(/<a\b([^>]*)>/gi)){
  const attrs=match[1],className=attrs.match(/\bclass\s*=\s*["']([^"']+)["']/i)?.[1],href=attrs.match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1];if(!className?.split(/\s+/).includes('result__a')||!href)continue;
  let url=publicUrl(href,SEARCH_URL);if(!url)continue;
  if(hostMatches(url.hostname,'duckduckgo.com')&&url.searchParams.get('uddg'))url=publicUrl(url.searchParams.get('uddg'));
  if(url&&!links.some(existing=>existing.href===url.href))links.push(url);
 }
 return links.slice(0,8);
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
export async function verifyPublishedClinicEmail(clinic,email,sources,{signal,fetcher=fetch,resolver=resolveHost}={}){
 const value=String(email||'').trim().toLowerCase();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)||!Array.isArray(sources))return null;
 for(const source of sources.slice(0,10)){
  try{
   const page=await fetchText(source?.url,{signal,fetcher,resolver});
   if(!pageIdentifiesClinic(clinic,textOf(page.html))||!extractEmails(page.html).includes(value))continue;
   const thirdParty=thirdPartyHost(page.url.hostname),status=thirdParty?'third_party_published':emailKind(value,clinic.contactName);
   return {email:value,emailStatus:status,contactRoute:status,source:{url:page.url.href,label:thirdParty?'Third-party page publishing this email':'Published business email'}};
  }catch(error){if(error?.name==='AbortError'||signal?.aborted)throw error;}
 }
 return null;
}
async function searchPublicWeb(queryText,options){
 const query=new URL(SEARCH_URL);query.search=new URLSearchParams({q:queryText});const {html}=await fetchText(query,options);
 if(/challenge-form|anomaly-modal/i.test(html))throw Error('Public search requires a human verification check.');
 return searchLinks(html);
}
const pageIdentifiesClinic=(clinic,pageText)=>nameMatches(clinic,pageText)||(!!clinic.contactName&&normalized(pageText).includes(normalized(clinic.contactName))&&(addressMatches(clinic.address,pageText)||phoneMatches(clinic,pageText)));
async function findThirdPartyEmail(clinic,seedLinks,options){
 const location=String(clinic.address||'').split(',').slice(-3,-1).join(' '),query=[clinic.contactName&&`"${clinic.contactName}"`,`"${clinic.name}"`,location,'email'].filter(Boolean).join(' ');let searched=[];
 try{searched=await searchPublicWeb(query,options);}catch(error){if(error?.name==='AbortError'||options.signal?.aborted)throw error;}
 const links=[...seedLinks,...searched].filter((url,index,all)=>all.findIndex(other=>other.href===url.href)===index).slice(0,6);
 for(const link of links){
  try{
   const page=await fetchText(link,options),plain=textOf(page.html);if(!pageIdentifiesClinic(clinic,plain))continue;
   const emails=extractEmails(page.html).filter(email=>{const domain=email.split('@')[1],host=page.url.hostname.replace(/^www\./,'');return domain!==host&&!host.endsWith('.'+domain)&&!domain.endsWith('.'+host);});
   if(emails.length)return {email:emails.find(email=>emailKind(email,clinic.contactName)==='published_named')||emails[0],url:page.url.href};
  }catch(error){if(error?.name==='AbortError'||options.signal?.aborted)throw error;}
 }
 return null;
}

// An operating organization must be named on a page identifying this clinic.
// A shared town, search snippet, or a similar business name is not a relationship.
function parentNames(clinic,page){
 const candidates=[],plain=textOf(page.html);
 for(const match of plain.matchAll(/(?:operated by|owned by|a (?:program|division|service) of|part of)\s+([^.!?;|]{5,160})/gi))candidates.push(match[1]);
 const title=textOf(page.html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]||'');
 const parts=title.split(/\s+[—–|]\s+|\s+-\s+/).map(part=>part.trim());
 if(parts.length===2&&nameMatches(clinic,parts[0]))candidates.push(parts[1]);
 return [...new Set(candidates.map(name=>name.replace(/[,\s.]+$/,'').trim()))].filter(name=>{
  const words=nameTokens(name);return words.length>=2&&!nameMatches(clinic,name)&&!/@|https?:|contact us|home page/i.test(name);
 }).slice(0,2);
}
async function findParentEmail(clinic,pages,options){
 const callerSignal=options.signal,timeout=AbortSignal.timeout(30000);
 options={...options,signal:callerSignal?AbortSignal.any([callerSignal,timeout]):timeout};
 const location=String(clinic.address||'').split(',').map(part=>part.trim()).filter(Boolean),stateIndex=location.findIndex(part=>/^[A-Z]{2}(?:\s+\d{5})?$/.test(part));
 const city=stateIndex>0?location[stateIndex-1]:location.at(-3)||'',evidence=[...pages];
 try{
  if(!evidence.some(page=>parentNames(clinic,page).length)){
   const results=await searchPublicWeb(`"${clinic.name}" ${city} parent organization administration`,options);
   for(const url of results.filter(url=>!thirdPartyHost(url.hostname)).slice(0,3)){
    try{const page=await fetchText(url,options),plain=textOf(page.html);if(nameMatches(clinic,plain)&&(addressMatches(clinic.address,plain)||phoneMatches(clinic,plain)))evidence.push(page);}
    catch(error){if(options.signal?.aborted)throw error;}
   }
  }
  const searchedParents=new Set();
  for(const relationship of evidence){
   if(!nameMatches(clinic,textOf(relationship.html)))continue;
   for(const parent of parentNames(clinic,relationship)){
    const key=normalized(parent);if(searchedParents.has(key))continue;
    if(searchedParents.size>=2)return null;searchedParents.add(key);
    const results=await searchPublicWeb(`"${parent}" ${city} administrative business contact email nonprofit directory`,options);
    for(const url of results.slice(0,5)){
     try{
      const page=await fetchText(url,options),plain=textOf(page.html);
      const headings=[...page.html.matchAll(/<(?:h1|title)\b[^>]*>([\s\S]*?)<\/(?:h1|title)>/gi)].map(match=>textOf(match[1]));
      const parentKey=nameTokens(parent).join(' ');
      if(!headings.some(heading=>nameTokens(heading).join(' ').includes(parentKey))||!city||!normalized(plain).includes(normalized(city)))continue;
      const official=page.url.origin===relationship.url.origin&&!thirdPartyHost(page.url.hostname);
      const emails=extractEmails(page.html).filter(email=>official||!hostMatches(page.url.hostname.replace(/^www\./,''),email.split('@')[1])&&!hostMatches(email.split('@')[1],page.url.hostname.replace(/^www\./,'')));
      if(emails.length===1)return {email:emails[0],parent,url:page.url.href,relationshipUrl:relationship.url.href};
     }catch(error){if(options.signal?.aborted)throw error;}
    }
   }
  }
 }catch(error){if(callerSignal?.aborted)throw error;}
 return null;
}

export async function enrichClinicContact(clinic,{signal,fetcher=fetch,resolver=resolveHost}={}){
 const base={...clinic,website:clinic.website||'',email:clinic.email||'',websiteStatus:clinic.website?'verified':'not_found',emailStatus:clinic.emailStatus||'not_found',contactFormUrl:clinic.contactFormUrl||'',contactRoute:'none',enrichmentStatus:'completed'};
 try{
  const options={signal,fetcher,resolver},addressParts=String(clinic.address||'').split(',').map(part=>part.trim()).filter(Boolean),cityState=addressParts.length>=3?addressParts.slice(-3,-1).join(' '):clinic.address;let candidates=await searchPublicWeb(`"${clinic.name}" ${cityState} ${clinic.phone||''}`.trim(),options),verified=null;
  const verifyCandidate=async candidate=>{
   try{
    const page=await fetchText(candidate,{signal,fetcher,resolver}),pages=[page];let plain=textOf(page.html),name=nameMatches(clinic,plain),address=addressMatches(clinic.address,plain),phone=phoneMatches(clinic,plain);
    if(name&&!address&&!phone){const corroborating=extractLinks(page.html,page.url).find(url=>url.origin===page.url.origin&&/(?:about|contact|location)/i.test(url.pathname));if(corroborating)try{pages.push(await fetchText(corroborating,{signal,fetcher,resolver}));plain=pages.map(item=>textOf(item.html)).join(' ');address=addressMatches(clinic.address,plain);phone=phoneMatches(clinic,plain);}catch(error){if(error?.name==='AbortError'||signal?.aborted)throw error;}}
    if((name&&(address||phone))||(address&&phone))return {...page,pages};
   }catch(error){if(error?.name==='AbortError'||signal?.aborted)throw error;}
   return null;
  };
  for(const candidate of candidates.filter(url=>!thirdPartyHost(url.hostname)).slice(0,3)){verified=await verifyCandidate(candidate);if(verified)break;}
  if(!verified){
   let fallback=[];try{fallback=await searchPublicWeb(`"${clinic.name}" ${cityState} contact`.trim(),options);}catch(error){if(error?.name==='AbortError'||signal?.aborted)throw error;}
   const fresh=fallback.filter(url=>!candidates.some(existing=>existing.href===url.href));candidates=[...candidates,...fresh];
   for(const candidate of fresh.filter(url=>!thirdPartyHost(url.hostname)).slice(0,3)){verified=await verifyCandidate(candidate);if(verified)break;}
  }
  const origin=verified?.url.origin,pages=verified?.pages||[],links=verified?extractLinks(verified.html,verified.url).filter((url,index,all)=>url.origin===origin&&PAGE_WORDS.test(url.pathname)&&all.findIndex(other=>other.href===url.href)===index).sort((a,b)=>pagePriority(a)-pagePriority(b)).slice(0,2):[];
  for(const link of links){if(pages.length>=3||pages.some(page=>page.url.href===link.href))continue;try{pages.push(await fetchText(link,options));}catch(error){if(error?.name==='AbortError'||signal?.aborted)throw error;}}
  const published=[];let contactFormUrl='';
  for(const page of pages){
   for(const email of extractEmails(page.html))if(!published.some(item=>item.email===email))published.push({email,url:page.url.href});
   if(!contactFormUrl&&/(?:contact|appointment|request)/i.test(page.url.pathname)&&/<form\b/i.test(page.html))contactFormUrl=page.url.href;
  }
  const sameDomain=verified?published.filter(item=>{const domain=item.email.split('@')[1];return domain===verified.url.hostname||verified.url.hostname.endsWith('.'+domain)||domain.endsWith('.'+verified.url.hostname.replace(/^www\./,''));}):[];
  const pool=sameDomain.length?sameDomain:published,rank={published_named:0,published_clinic:1,published_business:2};
  const emails=pool.map(item=>({...item,status:emailKind(item.email,clinic.contactName)})).sort((a,b)=>rank[a.status]-rank[b.status]);const best=emails[0];
  const thirdParty=best?null:await findThirdPartyEmail(clinic,candidates.filter(url=>thirdPartyHost(url.hostname)),options),sources=[...(clinic.sources||[])];for(const page of pages){if((best&&page.url.href===best.url)||page===verified||page.url.href===contactFormUrl){if(!sources.some(source=>source.url===page.url.href))sources.push({url:page.url.href,label:page===verified?'Verified clinic website':best&&page.url.href===best.url?'Published business email':'Clinic contact page'});}}
  if(thirdParty&&!sources.some(source=>source.url===thirdParty.url))sources.push({url:thirdParty.url,label:'Third-party page publishing this email'});
  const parent=best||thirdParty?null:await findParentEmail(clinic,pages,options);
  if(parent){
   // Reserve space for both links so the evidence chain survives import.
   sources.splice(8);
   sources.push({url:parent.relationshipUrl,label:`Clinic's operating organization: ${parent.parent}`},{url:parent.url,label:'Published contact for the parent organization'});
  }
  const result={...base,website:verified?origin+'/':'',websiteStatus:verified?'verified':'not_found',email:best?.email||thirdParty?.email||parent?.email||'',emailStatus:best?.status||(thirdParty?'third_party_published':parent?'parent_organization_published':'not_found'),contactFormUrl,contactRoute:'none',sources:sources.slice(0,10),notes:[clinic.notes,parent&&`Published contact for the parent organization, ${parent.parent}. The source does not confirm the email owner's current role or whether the mailbox still works.`].filter(Boolean).join('\n\n'),enrichmentStatus:verified?'completed':candidates.length?'no_verified_website':'no_website_candidates'};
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
