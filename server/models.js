import {fail} from './policy.js';
export const allowedModels=Object.freeze(['openai/gpt-5.6-terra','openai/gpt-5.6-luna']);
export const solModel='openai/gpt-5.6-sol';
export const allModels=Object.freeze([...allowedModels,solModel]);
// ceo-advisory is CEO's isolated employee-facing execution lane, not another teammate.
export const allowedModelsFor=id=>['ceo','ceo-advisory','builder'].includes(id)?allModels:allowedModels;
export const modelOptionsFor=id=>allowedModelsFor(id).map(value=>({value,label:value===solModel?'Sol':value===allowedModels[0]?'Terra':'Luna'}));
export const modelOptions=Object.freeze([{value:allowedModels[0],label:'Terra'},{value:allowedModels[1],label:'Luna'}]);
export const defaultModel=agentId=>['sales','vendors','operations'].includes(agentId)?allowedModels[1]:allowedModels[0];
export function requireModel(model,agentId){if(!allowedModelsFor(agentId).includes(model))fail(400,'This model is not enabled for this agent.');return model;}
export function agentModel(store,agentId){return requireModel(store.setting(`model:${agentId}`,defaultModel(agentId)),agentId);}
export function setAgentModel(store,agentId,model){requireModel(model,agentId);store.set(`model:${agentId}`,model);return model;}
export const thinkingOptions=Object.freeze([
 {value:'default',label:'Model default'},
 {value:'low',label:'Low'},
 {value:'medium',label:'Medium'},
 {value:'high',label:'High'},
 {value:'xhigh',label:'Extra high'}
]);
function requireThinking(value){if(!thinkingOptions.some(option=>option.value===value))fail(400,'Choose a supported thinking level.');return value;}
export function agentThinking(store,agentId){return requireThinking(store.setting(`thinking:${agentId}`,'default'));}
export function setAgentThinking(store,agentId,value){requireThinking(value);store.set(`thinking:${agentId}`,value);return value;}
