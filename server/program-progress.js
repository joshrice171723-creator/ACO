const active = ['queued', 'running'];

// Derive operational facts from owned records; never infer execution from a project label.
export function programProgress(store, program, clock = Date.now()) {
 const improvements = store.list('improvements');
 const tasks = (program.tasks || []).map(task => {
  const improvement = task.improvementId && store.get('improvements', task.improvementId);
  const jobId = ['working','reviewing','recovering'].includes(task.status) ? task.jobId : improvement?.jobId || task.jobId;
  const job = jobId && store.get('jobs', jobId);
  let state = task.status === 'completed' ? 'completed' : active.includes(job?.status) ? job.status : task.status === 'recovering' ? 'recovering' : ['needs_input', 'waiting_external'].includes(task.status) ? 'blocked' : 'idle';
  let reason = task.error || improvement?.error || (['blocked','interrupted','cancelled'].includes(job?.status) ? job.error : null);
  let blocker = null;
  if (state === 'idle' && task.status === 'pending' && task.dependsOn.every(key => program.tasks.find(t => t.key === key)?.status === 'completed') && ['build', 'self_improvement'].includes(task.kind)) {
   const target = task.projectId || (task.kind === 'self_improvement' ? 'astra' : program.codeProjectId);
   const holder = improvements.find(c => c.id !== improvement?.id && (c.projectId || 'astra') === target && (['ready', 'merging'].includes(c.status) || (c.jobId && active.includes(store.get('jobs', c.jobId)?.status))));
   if (holder) { state = 'waiting_capacity'; blocker = holder.ownerId === program.ownerId ? {id: holder.id, title: holder.title} : {title: 'Another authorized project'}; reason = 'Waiting for the active code change to finish.'; }
  }
  const stoppedImprovement = ['needs_attention','rejected'].includes(improvement?.status);
  if (state === 'idle' && (stoppedImprovement || ['blocked','interrupted','cancelled'].includes(job?.status))) state = 'blocked';
  if (state === 'blocked' && stoppedImprovement) reason = improvement.error || improvement.history?.at(-1)?.summary || reason || 'The code change needs attention before work can continue.';
  const recovery = task.recovery || improvement?.recovery;
  return {key: task.key, state, jobId: jobId || null, blocker, reason, recoveryOwner: recovery?.ownerAgentId || null, recoveryStatus: recovery?.status || null, completedAt: task.completedAt || null};
 });
 const counts = Object.fromEntries(['completed','running','queued','recovering','blocked','waiting_capacity','idle'].map(state => [state, tasks.filter(task => task.state === state).length]));
 const planJob = program.planJobId && store.get('jobs', program.planJobId);
 const state = ['paused','cancelled','completed'].includes(program.status) ? program.status : counts.running || planJob?.status === 'running' && program.phase === 'planning' ? 'running' : counts.queued || planJob?.status === 'queued' && program.phase === 'planning' ? 'queued' : counts.recovering ? 'recovering' : counts.blocked ? 'blocked' : counts.waiting_capacity ? 'waiting_capacity' : 'idle';
 const lastProgressAt = tasks.map(t => t.completedAt).filter(value => value && Number.isFinite(Date.parse(value))).sort((a,b)=>Date.parse(a)-Date.parse(b)).at(-1) || null;
 const note = state === 'idle' ? 'No assignment is currently running or queued.' : null;
 const reason = tasks.find(task => task.state === state && task.reason)?.reason || note;
 return {state, counts, tasks, reason, lastProgressAt, lastProgressAgeMs: lastProgressAt ? Math.max(0, clock - Date.parse(lastProgressAt)) : null, acceptedOutcomes: counts.completed, note};
}
