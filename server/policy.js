import {canManage,canOwn} from './team.js';
import {assertMailboxReady,draftFingerprint} from './mailbox-evidence.js';
export function fail(status,message){const e=new Error(message);e.status=status;throw e;}
export function text(value,max=1000){if(typeof value!=='string')fail(400,'A text value is required.');if(value.length>max)fail(400,`Text exceeds ${max} characters.`);return value.trim();}
export function email(value){const s=text(value,254).toLowerCase();if(!/^[^\s@<>\r\n]+@[^\s@<>\r\n]+\.[^\s@<>\r\n]+$/.test(s))fail(400,'Enter one valid email address.');return s;}
export function owned(user,record){if(!record)fail(404,'Record not found.');if(!canOwn(user,record))fail(403,'This record belongs to another employee.');return record;}
export function manager(user){if(!canManage(user))fail(403,'Manager access required.');}
export function owner(user){if(user.role!=='owner')fail(403,'Founder access required.');}
export function sendable(record,user,store,connection){owned(user,record);if(record.status!=='approved')fail(409,'Approve this exact draft before sending.');if(record.senderId!==user.id)fail(403,'Only the connected sender can send this email.');if(store.suppressed(record.to))fail(409,'This recipient is on the do-not-contact list.');
 if(record.programId){const p=store.get('programs',record.programId),task=p?.tasks.find(t=>t.key===record.programTaskKey),draft=task?.result?.emailDraft;
  if(p?.status!=='active'||p.ownerId!==user.id||task?.status!=='waiting_external'||task.emailId!==record.id||task.revision!==record.programTaskRevision||!task.review?.approved||!draft||['to','subject','body'].some(k=>record[k]!==draft[k]))fail(409,'Project or draft changed. Update this task in Projects led by Atlas before sending.');
 }
 if(record.approvalFingerprint!==draftFingerprint(record))fail(409,'Draft changed. Approve its current content before sending.');
 assertMailboxReady(store,record,{connection});
}
export function editEmail(record,changes){if(['sending','sent','delivery_unknown'].includes(record.status))fail(409,'This email cannot be edited after a send attempt.');return {...record,...changes,status:'draft',approvedBy:null,approvedAt:null,approvalFingerprint:null,mailboxEvidenceId:null,mailboxReadiness:null,outreachIntent:null,continuityEvidenceId:null};}
