// Direction is derived from paired observations, never from an agent's claim.
export function compareImprovementChecks(baseline,after){
 const comparable=Boolean(baseline&&after&&baseline.suite&&baseline.suite===after.suite&&!baseline.infrastructureFailure&&!after.infrastructureFailure&&typeof baseline.passed==='boolean'&&typeof after.passed==='boolean');
 return {
  version:1,baseline:baseline||null,after:after||null,comparable,
  direction:!comparable?'unavailable':baseline.passed&&!after.passed?'regressed':!baseline.passed&&after.passed?'checks_improved':'unchanged',
  usefulness:'unmeasured',
  note:'These are the same fixed repository checks before and after the change. Passing checks alone does not establish product usefulness, browser behavior or a performance improvement.'
 };
}

export function compareImprovementCases(baseline,after){
 const valid=value=>value&&typeof value.caseId==='string'&&typeof value.criteriaVersion==='string'&&Array.isArray(value.criteria)&&value.criteria.length>0&&value.criteria.every(c=>typeof c.id==='string'&&['pass','fail','unavailable'].includes(c.verdict))&&new Set(value.criteria.map(c=>c.id)).size===value.criteria.length;
 const same=valid(baseline)&&valid(after)&&baseline.caseId===after.caseId&&baseline.criteriaVersion===after.criteriaVersion&&baseline.criteria.length===after.criteria.length&&baseline.criteria.every(c=>after.criteria.some(a=>a.id===c.id));
 if(!same)return {comparable:false,direction:'unavailable',reason:'The same case and unchanged criteria are required.',improved:[],regressed:[],unavailable:[]};
 const improved=[],regressed=[],unavailable=[];
 for(const before of baseline.criteria){const next=after.criteria.find(c=>c.id===before.id);if(before.verdict==='unavailable'||next.verdict==='unavailable')unavailable.push(before.id);else if(before.verdict==='fail'&&next.verdict==='pass')improved.push(before.id);else if(before.verdict==='pass'&&next.verdict==='fail')regressed.push(before.id);}
 return {comparable:unavailable.length===0,direction:regressed.length?'regressed':unavailable.length?'unavailable':improved.length?'improved':'unchanged',improved,regressed,unavailable,credit:baseline.credit!==false&&after.credit!==false};
}
