export function agentActivity(jobs, agentId, {companyPaused=false, agentPaused=false, available=true}={}) {
  const mine=(jobs||[]).filter(job=>job.agentId===agentId);
  const running=mine.filter(job=>job.status==='running');
  const queued=mine.filter(job=>job.status==='queued');
  const status=!available?'Status unavailable':running.length?'Running':companyPaused?'Company queue paused':agentPaused?'Agent queue paused':queued.length?'Queued':'Idle';
  return {status,running,queued};
}

// A slow earlier response must never overwrite a newer status snapshot.
export function latestSnapshot(load, onSuccess, onFailure) {
  let revision=0;
  return {
    async refresh() {
      const request=++revision;
      try { const result=await load();if(request===revision)onSuccess(result);return result; }
      catch(error) { if(request===revision)onFailure(error);throw error; }
    },
    invalidate(){revision++;},
  };
}
