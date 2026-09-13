// Public organizational NPI directory; no key, billing account, or individual-provider records.
const states='AL:Alabama|AK:Alaska|AZ:Arizona|AR:Arkansas|CA:California|CO:Colorado|CT:Connecticut|DE:Delaware|DC:District of Columbia|FL:Florida|GA:Georgia|HI:Hawaii|ID:Idaho|IL:Illinois|IN:Indiana|IA:Iowa|KS:Kansas|KY:Kentucky|LA:Louisiana|ME:Maine|MD:Maryland|MA:Massachusetts|MI:Michigan|MN:Minnesota|MS:Mississippi|MO:Missouri|MT:Montana|NE:Nebraska|NV:Nevada|NH:New Hampshire|NJ:New Jersey|NM:New Mexico|NY:New York|NC:North Carolina|ND:North Dakota|OH:Ohio|OK:Oklahoma|OR:Oregon|PA:Pennsylvania|RI:Rhode Island|SC:South Carolina|SD:South Dakota|TN:Tennessee|TX:Texas|UT:Utah|VT:Vermont|VA:Virginia|WA:Washington|WV:West Virginia|WI:Wisconsin|WY:Wyoming|PR:Puerto Rico'.split('|').map(s=>s.split(':'));
const taxonomy={'Primary care':'Primary Care','Urgent care':'Urgent Care','Direct primary care':'Primary Care','Infusion':'Infusion Therapy','Mental health':'Mental Health','Weight management':'Health Service','Women’s health':'Women','Med spa':'Clinic/Center','Pain management':'Pain','Physical therapy':'Physical Therapy'};
const stateCode=s=>states.find(([code,name])=>[code.toLowerCase(),name.toLowerCase()].includes(s.trim().toLowerCase()))?.[0];
export function directoryArea(input){
 if(input.areaType==='zip'&&/^\d{5}$/.test(input.area))return {postal_code:input.area};
 if(input.areaType==='state'){const state=stateCode(input.area);if(state)return {state};throw Error('Enter a U.S. state name or two-letter abbreviation.');}
 if(input.areaType==='city'){const parts=input.area.split(',');const state=stateCode(parts.at(-1));if(parts.length===2&&parts[0].trim()&&state)return {city:parts[0].trim(),state};throw Error('Enter the city followed by its state, for example Austin, TX.');}
 throw Error('This public directory supports ZIP code, city and state searches. Choose a city or state instead of a county.');
}
export async function lookupClinics(input,{signal}={}){
 const location=directoryArea(input),clinics=[],seen=new Set(),queries=[];
 const searches=[...new Set(input.clinicTypes.map(t=>taxonomy[t]||t))].slice(0,10);
 const warnings=[];
 for(const description of searches){
  if(clinics.length>=input.limit)break;
  const query=new URL('https://npiregistry.cms.hhs.gov/api/');
  query.search=new URLSearchParams({version:'2.1',enumeration_type:'NPI-2',country_code:'US',address_purpose:'LOCATION',taxonomy_description:description,limit:String(Math.max(1,Math.ceil(input.limit/searches.length))),...location});
  const response=await fetch(query,{signal:signal?AbortSignal.any([signal,AbortSignal.timeout(15000)]):AbortSignal.timeout(15000),redirect:'error',headers:{Accept:'application/json'}});
  if(!response.ok)throw Error(`Public clinic directory unavailable (${response.status}). Try again later; no paid search fallback is used.`);
  const raw=await response.text();if(raw.length>2000000)throw Error('Directory response exceeded the safe size limit. Narrow the search.');
  let result;try{result=JSON.parse(raw);}catch{throw Error('The public directory returned an unreadable response. Try again later.');}
  if(result.Errors)throw Error('The directory could not match this search. Try a different clinic type or narrower area.');
  queries.push(query.href);
  for(const row of result.results||[]){
   if(row.enumeration_type!=='NPI-2'||row.basic?.status!=='A'||!/^[0-9]{10}$/.test(String(row.number)))continue;
   const address=row.addresses?.find(a=>a.address_purpose==='LOCATION'&&a.country_code==='US');if(!address||!row.basic.organization_name||seen.has(row.number))continue;
   if(location.postal_code&&!address.postal_code?.startsWith(location.postal_code)||location.state&&address.state!==location.state||location.city&&address.city?.toLowerCase()!==location.city.toLowerCase())continue;
   seen.add(row.number);
   clinics.push({name:row.basic.organization_name.slice(0,200),clinicType:(row.taxonomies?.find(t=>t.primary)?.desc||description).slice(0,100),address:[address.address_1,address.address_2,address.city,address.state,address.postal_code].filter(Boolean).join(',').slice(0,500),website:'',phone:(address.telephone_number||'').slice(0,80),email:'',contactName:'',contactRole:'',sources:[{url:`https://npiregistry.cms.hhs.gov/provider-view/${row.number}`,label:'CMS public organization record'}],notes:'Organization and practice phone from the CMS NPI registry. Registry taxonomy may only be an approximate specialty match. Website, buyer contact and email have not been verified.'});
   if(clinics.length>=input.limit)break;
  }
 }
 if(input.areaType==='zip'&&input.radiusMiles)warnings.push('Only the exact ZIP was searched; the requested radius is not supported by this source.');
 return {clinics,queries,summary:`Public CMS organization-directory seed: ${clinics.length} records. ZIP searches cover the exact ZIP; city/state searches cover the named area. This is a bounded, incomplete list, not every clinic. Registry taxonomy does not establish an exact service match; med spas and cash-only clinics may be missing. Emails are not supplied by this source. ${warnings.join(' ')}`};
}
