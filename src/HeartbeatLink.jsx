import React from 'react';
import {Heart} from 'lucide-react';
import {Link} from 'react-router';
import './agent-heartbeat.css';
export default function HeartbeatLink({agent,available=true}){
 const active=available&&agent.heartbeat?.active===true;
 const status=!available?'Status unavailable':agent.heartbeat?.status||'Not configured';
 return <Link className={'heartbeat-link'+(active?' is-active':'')} to={'/team?agent='+encodeURIComponent(agent.id)+'&tab=Heartbeat'} onClick={e=>e.stopPropagation()} aria-label={agent.name+' Heartbeat: '+status}><Heart size={19} aria-hidden="true" fill={active?'currentColor':'none'}/><span>Heartbeat</span><small>{active?'Active':status}</small></Link>;
}
