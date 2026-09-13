import {normalizeTokens} from './usage.js';

export const DEFAULT_USAGE_BUDGET={enabled:true,capTokens:2000000,maxRuns:80,windowMs:86400000};
const SETTINGS_KEY='usageBudget';
const ACTIVATED_KEY='usageBudgetActivatedAt';
const HOLD_KEY='usageBudgetHold';

const validInteger=(value,min,max)=>Number.isSafeInteger(value)&&value>=min&&value<=max;
const dateValue=value=>Number.isFinite(Date.parse(value))?Date.parse(value):null;
const tokensForRun=run=>Number.isSafeInteger(run?.tokens?.total)&&run.tokens.total>=0?run.tokens:normalizeTokens(run?.tokens);
const observedTokensForRun=run=>tokensForRun(run).total===null&&run?.usageObservation?.coverage==='partial_lower_bound'&&Number.isSafeInteger(run.usageObservation.tokens?.total)&&run.usageObservation.tokens.total>=0?run.usageObservation.tokens.total:0;

// Server-side accounting only: receipts do not become company activity or outcomes.
// No agent response or browser route can create these records.
export function recordExternalUsage(store,{sourceRunId,source,startedAt,totalTokens}){
 sourceRunId=typeof sourceRunId==='string'?sourceRunId.trim():sourceRunId;
 source=typeof source==='string'?source.trim():source;
 if(typeof sourceRunId!=='string'||!sourceRunId.trim()||sourceRunId.length>200||typeof source!=='string'||!source.trim()||source.length>200||dateValue(startedAt)===null||Date.parse(startedAt)>Date.now()||!Number.isSafeInteger(totalTokens)||totalTokens<0)throw Error('A reported run ID, source, start time and nonnegative token total are required.');
 const receipt={sourceRunId,source,startedAt:new Date(startedAt).toISOString(),tokens:{total:totalTokens},status:'completed'};
 if(store.list('aiRuns').some(run=>run.id===sourceRunId))throw Error('This run is already counted as company activity.');
 const existing=store.list('externalUsage').find(run=>run.sourceRunId===sourceRunId);
 if(existing){if(existing.startedAt!==receipt.startedAt||existing.tokens?.total!==totalTokens)throw Error('The saved usage receipt conflicts with this run.');return existing;}
 return store.add('externalUsage',receipt);
}

export function usageBudgetSettings(store){
 const saved=store.setting(SETTINGS_KEY,{});
 return {...DEFAULT_USAGE_BUDGET,...saved,windowMs:DEFAULT_USAGE_BUDGET.windowMs};
}

export function updateUsageBudget(store,input){
 const current=usageBudgetSettings(store);
 if(typeof input?.enabled!=='boolean')throw Object.assign(Error('Choose whether the usage budget is enabled.'),{status:400});
 if(input.enabled===false){
  if(typeof input.reason!=='string'||!input.reason.trim())throw Object.assign(Error('Explain why the founder is disabling the usage budget.'),{status:400});
  const next={...current,enabled:false,disabledReason:input.reason.trim().slice(0,500)};store.set(SETTINGS_KEY,next);store.set(HOLD_KEY,null);return next;
 }
 if(!validInteger(input.capTokens,10000,10000000))throw Object.assign(Error('Set a token cap from 10,000 to 10,000,000.'),{status:400});
 if(!validInteger(input.maxRuns,1,240))throw Object.assign(Error('Set a run cap from 1 to 240.'),{status:400});
 const next={enabled:true,capTokens:input.capTokens,maxRuns:input.maxRuns,windowMs:DEFAULT_USAGE_BUDGET.windowMs};store.set(SETTINGS_KEY,next);return next;
}

function activeWindow(store,at){
 let activatedAt=dateValue(store.setting(ACTIVATED_KEY,null));
 if(activatedAt===null){activatedAt=at;store.set(ACTIVATED_KEY,new Date(at).toISOString());}
 return Math.max(activatedAt,at-DEFAULT_USAGE_BUDGET.windowMs);
}

export function usageBudgetSnapshot(store,{at=Date.now(),activate=true}={}){
 const settings=usageBudgetSettings(store);
 const activatedAt=dateValue(store.setting(ACTIVATED_KEY,null));
 const windowStart=activate?activeWindow(store,at):activatedAt===null?null:Math.max(activatedAt,at-settings.windowMs);
 const inWindow=run=>{
  const started=dateValue(run.startedAt);return started!==null&&started>=windowStart&&started<=at;
 };
 const companyRuns=windowStart===null?[]:store.list('aiRuns').filter(inWindow);
 const companyIds=new Set(store.list('aiRuns').map(run=>run.id));
 const externalRuns=windowStart===null?[]:store.list('externalUsage').filter(run=>!companyIds.has(run.sourceRunId)&&inWindow(run));
 const runs=[...companyRuns,...externalRuns];
 const reported=runs.filter(run=>tokensForRun(run).total!==null);
 const completeTokens=reported.reduce((sum,run)=>sum+tokensForRun(run).total,0),partialRuns=runs.filter(run=>tokensForRun(run).total===null&&observedTokensForRun(run)>0),partialObservedTokens=partialRuns.reduce((sum,run)=>sum+observedTokensForRun(run),0),tokens=completeTokens+partialObservedTokens;
 const unknown=runs.filter(run=>run.status!=='running'&&tokensForRun(run).total===null);
 const nextChangeAt=runs.length?new Date(Math.min(...runs.map(run=>dateValue(run.startedAt)+settings.windowMs))).toISOString():null;
 const overTokens=tokens>=settings.capTokens;
 const overRuns=runs.length>=settings.maxRuns;
 const reason=!settings.enabled?null:overTokens?`The 24-hour reported-token budget of ${settings.capTokens.toLocaleString()} has been reached.`:overRuns?`The 24-hour run budget of ${settings.maxRuns} has been reached.`:null;
 const externalReportedTokens=externalRuns.reduce((sum,run)=>sum+(tokensForRun(run).total??0),0);
 const remaining=settings.enabled?Math.max(0,settings.capTokens-tokens):null,telemetryWarning=unknown.length?(partialRuns.length?`At least ${partialObservedTokens.toLocaleString()} tokens were observed across ${unknown.length} incomplete run${unknown.length===1?'':'s'}. Final provider usage was not reported, so the remaining ${remaining===null?'token estimate':remaining.toLocaleString()+' tokens'} is an upper bound.`:`${unknown.length} incomplete run${unknown.length===1?'':'s'} has no final provider usage or observed transcript total. The remaining ${remaining===null?'token estimate':remaining.toLocaleString()+' tokens'} is an upper bound.`):null;
 return {settings,activatedAt:windowStart===null?null:new Date(dateValue(store.setting(ACTIVATED_KEY,null))).toISOString(),windowStart:windowStart===null?null:new Date(windowStart).toISOString(),nextChangeAt,runs:runs.length,reportedRuns:reported.length,completeReportedTokens:completeTokens,partialRuns:partialRuns.length,partialObservedTokens,unknownRuns:unknown.length,reportedTokens:tokens,companyReportedTokens:tokens-externalReportedTokens,externalReportedTokens,externalRuns:externalRuns.length,externalSources:[...new Set(externalRuns.map(run=>run.source))],remainingTokens:remaining,remainingTokensIsUpperBound:unknown.length>0,remainingRuns:settings.enabled?Math.max(0,settings.maxRuns-runs.length):null,allowed:!settings.enabled||!reason,reason,usageWarnings:telemetryWarning?[telemetryWarning]:[],mayOvershoot:telemetryWarning||'A single response can exceed the remaining token budget; Astra stops before the next queued job.'};
}

export function checkUsageBudget(store,options={}){
 const snapshot=usageBudgetSnapshot(store,options);
 if(snapshot.allowed){if(store.setting(HOLD_KEY,null)!==null)store.set(HOLD_KEY,null);return snapshot;}
 const previous=store.setting(HOLD_KEY,null),hold={reason:snapshot.reason,nextChangeAt:snapshot.nextChangeAt};
 if(previous?.reason!==hold.reason||previous?.nextChangeAt!==hold.nextChangeAt)store.set(HOLD_KEY,{...hold,updatedAt:new Date(options.at||Date.now()).toISOString()});
 return {...snapshot,hold:store.setting(HOLD_KEY,hold)};
}

export function recordUsageBudget(store,options={}){return checkUsageBudget(store,options);}
