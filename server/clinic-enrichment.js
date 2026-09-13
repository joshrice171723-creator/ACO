import {isIP} from 'node:net';
import {lookup as resolveHost} from 'node:dns/promises';

const SEARCH_URL='https://html.duckduckgo.com/html/';
const THIRD_PARTY_HOSTS=['npiregistry.cms.hhs.gov','npi-lookup.org','npino.com','npiprofile.com','opennpi.com','npidb.org','npir.org','npirecord.com','nationalprovider.org','medicarelist.com','webmd.com','healthgrades.com','vitals.com','doximity.com','linkedin.com','facebook.com','instagram.com','yelp.com','mapquest.com','yellowpages.com','zoominfo.com','rocketreach.co','mightycause.com','guidestar.org','charitynavigator.org','candid.org'];
const ROLE_INBOXES=new Set(['admin','appointments','business','care','clinic','contact','director','frontdesk','hello','info','manager','marketing','office','outreach','sales','support']);
const PAGE_WORDS=/(?:^|\/)(?:about(?:-us)?|contact(?:-us)?|connect|reach-us|inquir(?:y|ies)|leadership|management|(?:our-|meet-our-)?(?:team|providers?)|staff|careers|privacy(?:-policy)?|accessibility|press|news|locations?)(?:\/|\.|$)/i;
const CORPORATE_WORDS=new Set(['a','an','and','at','clinic','clinics','company','complete','corporation','health','healthcare','inc','incorporated','llc','llp','pllc','medical','of','the']);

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
const decodePublished=value=>decodeHtml(value).replace(/&#(x[0-9a-f]+|\d+);?/gi,(_,code)=>{const n=code[0].toLowerCase()==='x'?parseInt(code.slice(1),16):Number(code);return n>0&&n<=0x10ffff?String.fromCodePoint(n):'';});
const extractEmails=html=>{
 const visible=String(html||'').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,' ').replace(/<!--[\s\S]*?-->/g,' ');
 const decoded=decodePublished(visible),protectedEmails=[...decoded.matchAll(/data-cfemail\s*=\s*["']([a-f0-9]+)["']/gi)].map(([,hex])=>{if(hex.length<4||hex.length%2)return '';const key=parseInt(hex.slice(0,2),16);return hex.slice(2).match(/../g).map(pair=>String.fromCharCode(parseInt(pair,16)^key)).join('');});
 const mailtos=[...decoded.matchAll(/href\s*=\s*["']mailto:([^"'?]+)/gi)].map(match=>{try{return decodeURIComponent(match[1]);}catch{return match[1];}});
 // Decode only complete, explicitly published addresses. Never manufacture a mailbox from a name/domain pattern.
 const published=(textOf(decoded)+' '+mailtos.join(' ')+' '+protectedEmails.join(' ')).replace(/([a-z0-9._%+-]+)\s*(?:\[at\]|\(at\))\s*([a-z0-9.-]+)\s*(?:\[dot\]|\(dot\))\s*([a-z]{2,})/gi,'$1@$2.$3');
 const found=published.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi)||[];
 return [...new Set(found.map(value=>value.toLowerCase().replace(/[),.;:]+$/,'')))].filter(value=>!/(?:example\.(?:com|org|net)|email\.com|domain\.com)$/.test(value)&&!value.startsWith('noreply@')&&!value.startsWith('no-reply@'));
};
const extractLinks=(html,base)=>[...String(html||'').matchAll(/\bhref\s*=\s*["']([^"']+)["']/gi)].map(match=>publicUrl(match[1],base)).filter(Boolean);
export function inquiryForm(html,url){
 const clean=String(html||'').replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script>/gi,' ');
 for(const match of clean.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/gi)){
  const form=match[0],attrs=match[1],body=match[2];
  if(/type\s*=\s*["']?(?:password|search)\b|\b(?:role|id)\s*=\s*["'][^"']*(?:search|login|newsletter|subscribe)/i.test(form))continue;
  const fields=[...body.matchAll(/<(?:input|textarea|select)\b[^>]*>/gi)].map(item=>item[0]).filter(field=>! /type\s*=\s*["']?hidden/i.test(field)).join(' ');
  const message=/<textarea\b/i.test(fields)||/(?:name|id|aria-label|placeholder)\s*=\s*["'][^"']*(?:message|inquir|question|comments)/i.test(fields);
  const reply=/(?:type|name|id|aria-label|placeholder)\s*=\s*["'][^"']*(?:email|phone|telephone)/i.test(fields);
  if(!message||!reply)continue;
  const context=textOf(body)+' '+attrs, purpose=/appointment|patient|medical|symptom/i.test(context)?'patient_inquiry':/business|vendor|partnership|media|press/i.test(context)?'business_inquiry':'general_inquiry';
  const id=attrs.match(/\bid\s*=\s*["']([^"']+)["']/i)?.[1];
  return {url:String(url).split('#')[0]+(id?'#'+encodeURIComponent(id):''),purpose};
 }
 return null;
}
const pagePriority=url=>/(?:^|\/)(?:contact|connect|inquir|reach)/i.test(url.pathname)?0:/(?:^|\/)(?:accessibility|privacy|leadership|management|our-team|staff)/i.test(url.pathname)?1:/(?:^|\/)(?:about|providers)/i.test(url.pathname)?2:3;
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
   const official=officialClinicPage(clinic,page);
   if(!(official?extractEmails(page.html):attributedThirdPartyEmails(clinic,page)).includes(value))continue;
   const thirdParty=!official,status=thirdParty?'third_party_published':emailKind(value,clinic.contactName);
   return {email:value,emailStatus:status,contactRoute:status,source:{url:page.url.href,label:thirdParty?'Third-party page publishing this email':'Published business email'}};
  }catch(error){if(error?.name==='AbortError'||signal?.aborted)throw error;}
 }
 return null;
}
async function searchPublicWeb(queryText,options){
 if(options.publicSearch){const results=await options.publicSearch(queryText,{signal:options.signal});if(!Array.isArray(results))throw Error('Public research returned no source list.');return results.map(item=>publicUrl(typeof item==='string'?item:item?.url)).filter(Boolean).slice(0,8);}
 const query=new URL(SEARCH_URL);query.search=new URLSearchParams({q:queryText});const {html}=await fetchText(query,options);
 if(/challenge-form|anomaly-modal/i.test(html))throw Error('Public search requires a human verification check.');
 return searchLinks(html);
}
const pageIdentifiesClinic=(clinic,pageText)=>nameMatches(clinic,pageText)||(!!clinic.contactName&&normalized(pageText).includes(normalized(clinic.contactName))&&(addressMatches(clinic.address,pageText)||phoneMatches(clinic,pageText)));
function officialClinicPage(clinic,page){
 const known=publicUrl(clinic.website),host=page.url.hostname.replace(/^www\./,''),plain=textOf(page.html);
 if(thirdPartyHost(page.url.hostname))return false;
 if(known&&clinic.websiteStatus==='verified'&&host===known.hostname.replace(/^www\./,''))return true;
 const title=textOf(page.html.match(/<(?:title|h1)\b[^>]*>([\s\S]*?)<\/(?:title|h1)>/i)?.[1]||'');
 return nameMatches(clinic,title)&&(addressMatches(clinic.address,plain)||phoneMatches(clinic,plain));
}
function attributedThirdPartyEmails(clinic,page){
 // A sponsor mention is not ownership of the publisher's footer/contact mailbox.
 const body=page.html.replace(/<(?:footer|header|nav)\b[^>]*>[\s\S]*?<\/(?:footer|header|nav)>/gi,' '),plain=textOf(decodePublished(body)),host=page.url.hostname.replace(/^www\./,'');
 const parts=String(clinic.address||'').split(',').map(normalized).filter(Boolean),city=parts.length>=4?parts.at(-3):'';
 return extractEmails(body).filter(email=>{
  const domain=email.split('@')[1];if(hostMatches(host,domain)||hostMatches(domain,host))return false;
  const position=plain.toLowerCase().indexOf(email);if(position<0)return false;
  const nearby=plain.slice(Math.max(0,position-350),position+email.length+100),location=addressMatches(clinic.address,nearby)||phoneMatches(clinic,nearby)||(city&&normalized(nearby).includes(city));
  const person=clinic.contactName&&normalized(nearby).includes(normalized(clinic.contactName))&&emailKind(email,clinic.contactName)==='published_named';
  return nameMatches(clinic,nearby)&&!!(location||person);
 });
}
async function findThirdPartyEmail(clinic,seedLinks,options){
 const location=String(clinic.address||'').split(',').slice(-3,-1).join(' '),query=[clinic.contactName&&`"${clinic.contactName}"`,`"${clinic.name}"`,location,'email'].filter(Boolean).join(' ');let searched=[];
 try{searched=await searchPublicWeb(query,options);}catch(error){if(error?.name==='AbortError'||options.signal?.aborted)throw error;}
 const links=[...seedLinks,...searched].filter((url,index,all)=>all.findIndex(other=>other.href===url.href)===index).slice(0,6);
 for(const link of links){
  try{
   const page=await fetchText(link,options),plain=textOf(page.html);if(!pageIdentifiesClinic(clinic,plain))continue;
   const emails=attributedThirdPartyEmails(clinic,page);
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

export async function enrichClinicContact(clinic,{signal,fetcher=fetch,resolver=resolveHost,publicSearch}={}){
 const priorWebsite=publicUrl(clinic.website),keepPrior=clinic.websiteStatus==='verified'&&priorWebsite&&!thirdPartyHost(priorWebsite.hostname);
 const base={...clinic,website:keepPrior?clinic.website:'',email:clinic.email||'',websiteStatus:keepPrior?'verified':'not_found',emailStatus:clinic.emailStatus||'not_found',contactFormUrl:clinic.contactFormUrl||'',contactRoute:'none',enrichmentStatus:'completed'};
 const researchTrace=[];
 try{
  const options={signal,fetcher,resolver,publicSearch},addressParts=String(clinic.address||'').split(',').map(part=>part.trim()).filter(Boolean),cityState=addressParts.length>=3?addressParts.slice(-3,-1).join(' '):clinic.address;
  const search=async query=>{try{const urls=await searchPublicWeb(query,options);researchTrace.push({kind:'search',query,provider:publicSearch?'configured_public_research':'duckduckgo_html',status:'completed',urls:urls.map(url=>url.href)});return urls;}catch(error){if(signal?.aborted)throw error;researchTrace.push({kind:'search',query,status:'unavailable',error:String(error.message).slice(0,300)});return [];}};
  let candidates=[],verified=null;
  const verifyCandidate=async candidate=>{
   try{
    const page=await fetchText(candidate,{signal,fetcher,resolver}),pages=[page];let plain=textOf(page.html),name=nameMatches(clinic,plain),address=addressMatches(clinic.address,plain),phone=phoneMatches(clinic,plain);
    if(thirdPartyHost(page.url.hostname)){researchTrace.push({kind:'identity',url:page.url.href,status:'third_party',reason:'A directory profile is not the clinic website.'});return null;}
    if(name&&!address&&!phone){const corroborating=extractLinks(page.html,page.url).find(url=>url.origin===page.url.origin&&/(?:about|contact|location)/i.test(url.pathname));if(corroborating)try{pages.push(await fetchText(corroborating,{signal,fetcher,resolver}));plain=pages.map(item=>textOf(item.html)).join(' ');address=addressMatches(clinic.address,plain);phone=phoneMatches(clinic,plain);}catch(error){if(error?.name==='AbortError'||signal?.aborted)throw error;}}
    if((name&&(address||phone))||(address&&phone)){researchTrace.push({kind:'identity',url:page.url.href,status:'verified',nameMatch:name,addressMatch:address,phoneMatch:phone});return {...page,pages};}
   }catch(error){if(signal?.aborted)throw error;researchTrace.push({kind:'page',url:String(candidate),status:'unavailable',error:String(error.message).slice(0,300)});}
   return null;
  };
  const supplied=publicUrl(clinic.website);if(supplied&&!thirdPartyHost(supplied.hostname))verified=await verifyCandidate(supplied);
  if(!verified)candidates=await search(`"${clinic.name}" ${cityState} ${clinic.phone||''}`.trim());
  for(const candidate of candidates.filter(url=>!thirdPartyHost(url.hostname)).slice(0,3)){verified=await verifyCandidate(candidate);if(verified)break;}
  if(!verified){
   const tradingName=clinic.organizationAliases?.find(name=>normalized(name)!==normalized(clinic.name))||clinic.name.replace(/(?:,?\s+)(?:PLLC|LLC|LLP|INC\.?|PC|P\.?A\.?)$/i,'').trim();
   const fallback=await search(`"${tradingName}" ${cityState} contact email`.trim());
   const fresh=fallback.filter(url=>!candidates.some(existing=>existing.href===url.href));candidates=[...candidates,...fresh];
   for(const candidate of fresh.filter(url=>!thirdPartyHost(url.hostname)).slice(0,3)){verified=await verifyCandidate(candidate);if(verified)break;}
  }
  const origin=verified?.url.origin,pages=verified?.pages||[],links=verified?extractLinks(verified.html,verified.url).filter((url,index,all)=>url.origin===origin&&PAGE_WORDS.test(url.pathname)&&all.findIndex(other=>other.href===url.href)===index).sort((a,b)=>pagePriority(a)-pagePriority(b)).slice(0,5):[];
  const visit=async link=>{if(pages.length>=7||pages.some(page=>page.url.href===link.href))return;try{const page=await fetchText(link,options);if(page.url.origin===origin){pages.push(page);researchTrace.push({kind:'page',url:page.url.href,status:'completed'});}}catch(error){if(signal?.aborted)throw error;researchTrace.push({kind:'page',url:link.href,status:'unavailable',error:String(error.message).slice(0,300)});}};
  for(const link of links)await visit(link);
  if(verified&&!pages.some(page=>extractEmails(page.html).length)){
   const emailLinks=await search(`site:${verified.url.hostname} "${clinic.name}" email contact`);
   for(const link of emailLinks.filter(url=>url.origin===origin))await visit(link);
  }
  const published=[];let contactFormUrl='',contactFormPurpose='';
  for(const page of pages){
   for(const email of extractEmails(page.html))if(!published.some(item=>item.email===email))published.push({email,url:page.url.href});
   const form=inquiryForm(page.html,page.url.href);if(form&&!contactFormUrl){contactFormUrl=form.url;contactFormPurpose=form.purpose;}
  }
  const sameDomain=verified?published.filter(item=>{const domain=item.email.split('@')[1];return domain===verified.url.hostname||verified.url.hostname.endsWith('.'+domain)||domain.endsWith('.'+verified.url.hostname.replace(/^www\./,''));}):[];
  const pool=sameDomain.length?sameDomain:published,rank={published_named:0,published_clinic:1,published_business:2};
  const emails=pool.map(item=>({...item,status:emailKind(item.email,clinic.contactName)})).sort((a,b)=>rank[a.status]-rank[b.status]);const best=emails[0];
  const thirdParty=best?null:await findThirdPartyEmail(clinic,candidates.filter(url=>thirdPartyHost(url.hostname)),options),sources=[...(clinic.sources||[])];for(const page of pages){if((best&&page.url.href===best.url)||page.url.href===verified?.url.href||page.url.href===contactFormUrl.split('#')[0]){if(!sources.some(source=>source.url===page.url.href))sources.push({url:page.url.href,label:best&&page.url.href===best.url?'Published business email':page.url.href===verified?.url.href?'Verified clinic website':'Clinic contact page'});}}
  if(thirdParty&&!sources.some(source=>source.url===thirdParty.url))sources.push({url:thirdParty.url,label:'Third-party page publishing this email'});
  const parent=best||thirdParty?null:await findParentEmail(clinic,pages,options);
  if(parent){
   // Reserve space for both links so the evidence chain survives import.
   sources.splice(8);
   sources.push({url:parent.relationshipUrl,label:`Clinic's operating organization: ${parent.parent}`},{url:parent.url,label:'Published contact for the parent organization'});
  }
  const result={...base,website:verified?origin+'/':'',websiteStatus:verified?'verified':'not_found',email:best?.email||thirdParty?.email||parent?.email||'',emailStatus:best?.status||(thirdParty?'third_party_published':parent?'parent_organization_published':'not_found'),contactFormUrl,contactFormPurpose,researchTrace,contactRoute:'none',sources:sources.slice(0,10),notes:[clinic.notes,contactFormUrl&&`Published ${contactFormPurpose.replaceAll('_',' ')} form; suitability for vendor outreach is not confirmed.`,parent&&`Published contact for the parent organization, ${parent.parent}. The source does not confirm the email owner's current role or whether the mailbox still works.`].filter(Boolean).join('\n\n'),enrichmentStatus:verified?'completed':researchTrace.some(item=>item.status==='unavailable')?'research_unavailable':candidates.length?'no_verified_website':'no_website_candidates'};
  if(!verified&&keepPrior&&result.enrichmentStatus==='research_unavailable'){
   result.website=base.website;result.websiteStatus=base.websiteStatus;
   result.notes=[result.notes,'Previously verified website kept; it could not be checked again this time.'].filter(Boolean).join('\n\n');
  }
  result.contactRoute=contactRoute(result);return result;
 }catch(error){
  if(error?.name==='AbortError'||signal?.aborted)throw error;
  return {...base,researchTrace,contactRoute:contactRoute(base),enrichmentStatus:'research_unavailable'};
 }
}

export async function enrichClinicContacts(clinics,{signal,fetcher=fetch,resolver=resolveHost,publicSearch,concurrency=3}={}){
 const results=new Array(clinics.length),workers=Array.from({length:Math.min(concurrency,clinics.length)},async(_,worker)=>{
  for(let index=worker;index<clinics.length;index+=Math.min(concurrency,clinics.length))results[index]=await enrichClinicContact(clinics[index],{signal,fetcher,resolver,publicSearch});
 });
 await Promise.all(workers);return results;
}
