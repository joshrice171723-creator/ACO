import React,{useEffect,useState} from 'react';

export default function DevUserSwitcher({api,actualUser,selected,onSwitch}){
 const [users,setUsers]=useState([]),[error,setError]=useState('');
 useEffect(()=>{let alive=true;api('/dev/users').then(r=>{if(alive)setUsers(r.users);}).catch(e=>{if(alive)setError(e.message);});return()=>{alive=false;};},[api]);
 return <div className="dev-user-switcher"><label htmlFor="dev-user-select">View as user</label><select id="dev-user-select" value={selected||''} onChange={e=>onSwitch(e.target.value)}><option value="">My founder workspace</option>{users.filter(u=>u.id!==actualUser.id&&!u.disabled).map(u=><option value={u.id} key={u.id}>{u.name} · {u.title||u.role}</option>)}</select>{error&&<p role="alert">{error}</p>}</div>;
}
