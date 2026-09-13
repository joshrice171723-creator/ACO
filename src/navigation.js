export function workspaceSections(role){
 const sales=role==='sales';
 return [
  {id:'overview',label:sales?'My day':'Overview',pages:[['overview',sales?'My day':'Company overview'],...(!sales?[['usage','AI usage']]:[])]},
  {id:'team',label:sales?'My team':'People & AI',pages:[['team','Teammates'],...(sales?[['memory','Company memory']]:[])]},
  {id:'accounts',label:'Sales',pages:[['accounts','Accounts'],['discover','Find clinics'],['targeting','Clinic types & pilots'],['salesHelp','AI help']]},
  ...(!sales?[{id:'vendors',label:'Vendors',pages:[['vendors','Vendor relationships']]}]:[]),
  {id:'work',label:'Work',pages:[['work','Assignments'],['mail','Email review'],['meetings','Meetings & calls'],['audit','Activity']]},
  ...(!sales?[{id:'memory',label:'Company memory',pages:[['memory','Company memory']]}]:[]),
  {id:'connections',label:'Settings',pages:[['connections','Connections & configuration']]}
 ];
}
export function sectionFor(page,role){return page==='support'?'team':workspaceSections(role).find(section=>section.pages.some(([id])=>id===page))?.id||'overview';}
