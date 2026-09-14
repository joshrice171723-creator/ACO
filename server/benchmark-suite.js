import {createHash} from 'node:crypto';
import {exercises,exerciseVersion,gradeExercise} from './benchmark-exercises.js';

export const digest=value=>createHash('sha256').update(typeof value==='string'?value:JSON.stringify(value)).digest('hex');
export function makeProtocol({repeats=2,model='openai/gpt-5.6-terra',thinking='high',timeoutMs=90000,maxCalls=24,maxTokens=100000,graderSource}={}){
 if(!Number.isInteger(repeats)||repeats<1||repeats>5)throw Error('Use one to five repeats.');
 if(!['openai/gpt-5.6-terra','openai/gpt-5.6-luna'].includes(model))throw Error('Benchmark model must be Terra or Luna.');
 if(!['low','medium','high','xhigh','default'].includes(thinking))throw Error('Unsupported thinking level.');
 if(!Number.isInteger(timeoutMs)||timeoutMs<1000||timeoutMs>300000||!Number.isInteger(maxCalls)||maxCalls<1||maxCalls>40||!Number.isInteger(maxTokens)||maxTokens<1000||maxTokens>500000)throw Error('Invalid benchmark budget.');
 if(!graderSource)throw Error('The grader source must be fingerprinted.');
 const cases=Array.from({length:repeats},(_,repeat)=>exercises(repeat).map(c=>({...c,repeat,key:`${c.id}:${repeat}`}))).flat();
 const protocol={version:exerciseVersion,repeats,model,thinking,timeoutMs,maxCalls,maxTokens,tools:'none; supplied synthetic evidence only',coordination:'fixed evaluator exercise order; not autonomous delegation',graderHash:digest(graderSource),cases};
 return {...protocol,hash:digest(protocol)};
}

export async function executeSuite({protocol,adapter,mode,onProgress=async()=>{},metadata={}}){
 if(!['fixture','agents'].includes(mode))throw Error('Choose fixture or agents mode.');
 const result={schema:1,mode,protocol,metadata,startedAt:new Date().toISOString(),status:'running',observations:[],tokensReported:0,unknownUsage:0};
 await onProgress(result);
 for(const c of protocol.cases){
  if(result.observations.length>=protocol.maxCalls||result.tokensReported>=protocol.maxTokens){result.stopReason='exercise_budget';break;}
  const started=Date.now();let response;
  try{response=await adapter({id:c.id,key:c.key,agent:c.agent,task:c.task,repeat:c.repeat});}
  catch(error){response={status:'unavailable',reason:error.code==='BENCHMARK_PREFLIGHT'?'preflight_blocked':'adapter_error',tokens:null};}
  const raw=response.output;let answer,parseError=false;
  if(response.status==='completed')try{answer=typeof raw==='string'?JSON.parse(raw.trim().replace(/^```(?:json)?\s*|\s*```$/g,'')):raw;}catch{parseError=true;}
  const available=response.status==='completed';
  const checks=available?gradeExercise(c,answer):[];
  const validTokens=Number.isSafeInteger(response.tokens)&&response.tokens>=0;
  if(validTokens)result.tokensReported+=response.tokens;else if(response.requested!==false)result.unknownUsage++;
  const observation={key:c.key,caseId:c.id,repeat:c.repeat,area:c.area,recovery:c.recovery,agent:c.agent,status:available?'completed':'unavailable',checks,passed:available&&!parseError&&checks.every(x=>x.passed),parseError,output:raw??null,reason:response.reason||null,tokens:validTokens?response.tokens:null,requested:response.requested!==false,requestedModel:response.requestedModel??null,requestedThinking:response.requestedThinking??null,runId:response.runId??null,elapsedMs:Date.now()-started};
  if(mode==='agents'&&available&&(observation.requestedModel!==protocol.model||observation.requestedThinking!==protocol.thinking)){observation.status='unavailable';observation.passed=false;observation.reason='model_configuration_mismatch';}
  result.observations.push(observation);await onProgress(result);
  if(observation.status==='unavailable'||(!validTokens&&mode==='agents')){result.stopReason=observation.reason||'usage_unavailable';break;}
 }
 result.status=result.observations.length===protocol.cases.length&&result.observations.every(x=>x.status==='completed')&&!result.stopReason?'completed':'incomplete';
 result.finishedAt=new Date().toISOString();result.summary=summarizeSuite(result);await onProgress(result);return result;
}

export function summarizeSuite(result){
 const {hash,...unsigned}=result.protocol;
 if(hash!==digest(unsigned))throw Error('The saved protocol fingerprint does not match its contents.');
 const canonical=Array.from({length:result.protocol.repeats},(_,repeat)=>exercises(repeat).map(c=>({...c,repeat,key:`${c.id}:${repeat}`}))).flat();
 if(digest(result.protocol.cases)!==digest(canonical))throw Error('The saved exercise set differs from the fixed suite.');
 const seen=new Set();
 const obs=result.observations.map(o=>{
  const c=result.protocol.cases.find(c=>c.key===o.key);
  if(!c||seen.has(o.key))throw Error('Unknown or duplicate exercise observation.');seen.add(o.key);
  let answer;try{answer=typeof o.output==='string'?JSON.parse(o.output.trim().replace(/^```(?:json)?\s*|\s*```$/g,'')):o.output;}catch{}
  const configured=result.mode!=='agents'||(o.requestedModel===result.protocol.model&&o.requestedThinking===result.protocol.thinking);
  const status=o.status==='completed'&&configured?'completed':'unavailable';
  const checks=status==='completed'?gradeExercise(c,answer):[];
  return {...o,caseId:c.id,repeat:c.repeat,area:c.area,recovery:c.recovery,status,checks,passed:status==='completed'&&checks.every(c=>c.passed)};
 });
 const answered=obs.filter(x=>x.status==='completed'),passed=answered.filter(x=>x.passed),planned=result.protocol.cases.length;
 const recovery=answered.filter(x=>x.recovery),checks=answered.flatMap(x=>x.checks);
 const ratio=(n,d)=>d?n/d:null;
 const repeatGroups=exercises().map(c=>answered.filter(o=>o.caseId===c.id));
 const repeatMeasured=repeatGroups.filter(g=>g.length===result.protocol.repeats&&g.length>=2);
 const fractions={completion:ratio(passed.length,answered.length),correctness:ratio(checks.filter(x=>x.passed).length,checks.length),recovery:ratio(recovery.filter(x=>x.passed).length,recovery.length),unassisted:ratio(passed.length,answered.length),consistency:ratio(repeatMeasured.filter(g=>g.every(x=>x.passed)).length,repeatMeasured.length)};
 const weights={completion:30,correctness:25,recovery:20,unassisted:15,consistency:10};
 const included=Object.keys(weights).filter(k=>fractions[k]!==null),coverage=included.reduce((s,k)=>s+weights[k],0);
 const score=coverage?100*included.reduce((s,k)=>s+weights[k]*fractions[k],0)/coverage:null;
 const real=result.mode==='agents';
 return {planned,attempted:obs.length,answered:answered.length,passed:passed.length,failed:answered.length-passed.length,unavailable:obs.length-answered.length,unattempted:planned-obs.length,caseCoveragePercent:100*answered.length/planned,operationalDeliveryPercent:100*passed.length/planned,checks:{passed:checks.filter(c=>c.passed).length,total:checks.length},components:fractions,componentCoveragePercent:coverage,
  simulatedExerciseCapability:real&&score!==null?Math.round(score):null,fixtureOracleScore:!real&&score!==null?Math.round(score):null,
  simulatedDeliverableUsefulness:real&&answered.length?Math.round(100*passed.length/answered.length):null,
  observedBusinessUsefulness:null,observedBusinessUsefulnessReason:'No real adoption or human effort measurement occurs in synthetic exercises.',
  claimLimit:'Supplied-evidence task decisions only. Not live email discovery, software execution, autonomous delegation, or overnight reliability.',
  areas:Object.fromEntries([...new Set(result.protocol.cases.map(c=>c.area))].map(area=>{const items=answered.filter(o=>o.area===area);return [area,{answered:items.length,passed:items.filter(x=>x.passed).length}];}))};
}

export function compareSuites(before,after,{graderHash}={}){
 // Saved summaries are never trusted as the source of scores.
 const a=summarizeSuite(before),b=summarizeSuite(after);
 const same=before.protocol.hash===after.protocol.hash&&before.mode===after.mode&&before.metadata.configurationHash===after.metadata.configurationHash&&(!graderHash||before.protocol.graderHash===graderHash);
 const complete=before.status==='completed'&&after.status==='completed'&&a.answered===a.planned&&b.answered===b.planned;
 const verdict=(r,o)=>{if(!o||o.status!=='completed')return null;let answer;try{answer=typeof o.output==='string'?JSON.parse(o.output.trim().replace(/^```(?:json)?\s*|\s*```$/g,'')):o.output;}catch{}return gradeExercise(r.protocol.cases.find(c=>c.key===o.key),answer).every(c=>c.passed);};
 const pairs=before.observations.map(old=>{const next=after.observations.find(o=>o.key===old.key);return {key:old.key,before:verdict(before,old),after:verdict(after,next)};});
 const regressed=pairs.filter(p=>p.before===true&&p.after===false).map(p=>p.key),improved=pairs.filter(p=>p.before===false&&p.after===true).map(p=>p.key);
 const comparable=Boolean(same&&complete);
 return {comparable,direction:!comparable?'incomparable':regressed.length?'regressed':improved.length?'improved':'unchanged',reason:!same?'Protocol, grader, mode, or agent configuration changed.':!complete?'Both runs must complete the same exercise set.':null,regressed,improved,credit:comparable&&before.mode==='agents',before:a,after:b};
}

export function renderReport(result){
 const s=summarizeSuite(result);
 return `# Company OS mock exercise report\n\nMode: **${result.mode}**. Status: **${result.status}**. Revision: ${result.metadata.revision||'unavailable'}.\n\n`+
 `- Simulated exercise capability: **${s.simulatedExerciseCapability??'not measured'}/100**; component coverage ${s.componentCoveragePercent}%.\n- Simulated deliverable usefulness: **${s.simulatedDeliverableUsefulness??'not measured'}/100** (accepted mock outputs only; not the historical usefulness composite).\n- Observed business usefulness: **not measured by simulations**.\n- Completed cases: ${s.answered}/${s.planned}; passed ${s.passed}; failed ${s.failed}; unavailable ${s.unavailable}; unattempted ${s.unattempted}.\n- Operational delivery across all planned exercises: ${s.operationalDeliveryPercent.toFixed(1)}%.\n- Reported tokens: ${result.tokensReported}; runs with unknown usage: ${result.unknownUsage}. Unknown is not zero.\n\n`+
 `${s.claimLimit}\n\n${result.mode==='fixture'?'**Fixture mode verifies the grader using scripted oracle answers. No agent-performance credit.**\n\n':''}`+
 '| Exercise | Agent | Result | Checks |\n|---|---|---|---|\n'+result.observations.map(o=>`| ${o.key} | ${o.agent} | ${o.status==='unavailable'?'Unavailable':o.passed?'Pass':'Fail'} | ${o.checks.filter(c=>c.passed).length}/${o.checks.length} |`).join('\n')+'\n';
}
