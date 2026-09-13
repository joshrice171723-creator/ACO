import express from 'express';
import {fail} from './policy.js';
import {usageBudgetSnapshot,updateUsageBudget} from './usage-budget.js';

export function usageBudgetRouter({store}){
 const router=express.Router();
 const founder=req=>{const fresh=store.get('users',req.user?.id);if(req.actingAs||!fresh||fresh.disabled||fresh.role!=='owner')fail(403,'Founder access required.');return fresh;};
 router.get('/',(req,res)=>{founder(req);res.json(usageBudgetSnapshot(store));});
 router.post('/settings',(req,res)=>{const user=founder(req),settings=updateUsageBudget(store,req.body);store.log(user.id,settings.enabled?'Changed AI usage budget':'Disabled AI usage budget',String(settings.capTokens));res.json(usageBudgetSnapshot(store));});
 return router;
}
