import {fail} from './policy.js';
export const allowedModels=Object.freeze(['openai/gpt-5.6-terra','openai/gpt-5.6-luna']);
export const modelOptions=Object.freeze([{value:allowedModels[0],label:'Terra'},{value:allowedModels[1],label:'Luna'}]);
export const defaultModel=agentId=>['sales','vendors','operations'].includes(agentId)?allowedModels[1]:allowedModels[0];
export function requireModel(model){if(!allowedModels.includes(model))fail(400,'Choose Luna or Terra. Other models are disabled.');return model;}
export function agentModel(store,agentId){return requireModel(store.setting(`model:${agentId}`,defaultModel(agentId)));}
export function setAgentModel(store,agentId,model){requireModel(model);store.set(`model:${agentId}`,model);return model;}
