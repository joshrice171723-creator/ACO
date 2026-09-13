export function workspaceSections(role){
 const sales=role==='sales';
 if(sales)return [
  {id:'overview',label:'My day',pages:[['overview','My day']]},
  {id:'accounts',label:'My clinics',pages:[['accounts','My clinics'],['discover','Find clinics']]},
  {id:'work',label:'Calls & emails',pages:[['meetings','My calls'],['mail','My emails']]},
  {id:'team',label:'Help from Nova',pages:[['salesHelp','Ask Nova'],['work','My saved help'],['team','Meet Nova'],['improvements','Share an idea']]},
  {id:'memory',label:'Company guide',pages:[['memory','Company guide']]},
  {id:'connections',label:'My email setup',pages:[['connections','My email setup']]}
 ];
 return [
  {id:'overview',label:'Overview',pages:[['overview','Company overview'],...(role==='owner'?[['programs','Projects led by the CEO']]:[]),['improvements','Company improvements'],['usage','AI usage']]},
  {id:'team',label:sales?'My team':'People & AI',pages:[['team','Teammates'],...(sales?[['memory','Company memory']]:[])]},
  {id:'accounts',label:'Sales',pages:[['accounts','Accounts'],['discover','Find clinics'],['salesHelp','AI help']]},
  ...(['owner','manager'].includes(role)?[{id:'targeting',label:'Clinic targeting',pages:[['targeting','Clinic targeting']]}]:[]),
  ...(!sales?[{id:'vendors',label:'Vendors',pages:[['vendors','Vendor relationships']]}]:[]),
  {id:'work',label:'Work',pages:[['work','Assignments'],['mail','Email review'],['meetings','Meetings & calls'],['audit','Activity']]},
  ...(!sales?[{id:'memory',label:'Company memory',pages:[['memory','Company memory']]}]:[]),
  {id:'connections',label:'Settings',pages:[['connections','Connections & configuration']]}
 ];
}
export function sectionFor(page,role){return page==='support'?'team':page==='targeting'?(role==='sales'?'accounts':'targeting'):workspaceSections(role).find(section=>section.pages.some(([id])=>id===page))?.id||'overview';}
