import {Router} from 'express';
import {owned,fail} from './policy.js';
import {mailboxReadiness,reconcileMailbox} from './mailbox-evidence.js';

export function mailboxRouter({store,google}){
 const router=Router();
 router.get('/emails/:id/mailbox-readiness',(req,res)=>{const draft=owned(req.user,store.get('emails',req.params.id));if(draft.senderId!==req.user.id)fail(403,'Only the sender can review mailbox history.');res.json({...mailboxReadiness(store,draft),draft});});
 router.post('/emails/:id/reconcile',async(req,res)=>{const draft=owned(req.user,store.get('emails',req.params.id));if(req.body.version!==draft.version)fail(409,'Draft changed. Refresh first.');const saved=await reconcileMailbox(store,google,req.user,draft.id);res.json({draft:saved,readiness:mailboxReadiness(store,saved)});});
 return router;
}
