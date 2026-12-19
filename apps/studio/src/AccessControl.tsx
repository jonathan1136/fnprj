import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Ban, Check, KeyRound, Plus, Save, Shield, Trash2, UserCog, UsersRound } from 'lucide-react';
import { api, ApiError, json, patchJson, putJson } from './api';
import type { User } from './types';

type Role = { id: string; name: string; description?: string; permissions: string[]; userCount: number };
type Permission = { id: string; code: string; description?: string };
type Acl = { id: string; userId: string; user: { displayName: string; username: string }; permission: string; resourceType: string; resourceId: string; effect: 'ALLOW' | 'DENY' };
type Tab = 'users' | 'roles' | 'permissions' | 'acl';

export default function AccessControl({ token, notify, refresh, users }: { token: string; notify: (text: string, type?: 'success' | 'error') => void; refresh: () => void; users: User[] }) {
  const [tab, setTab] = useState<Tab>('users');
  const [roles, setRoles] = useState<Role[]>([]);
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [acl, setAcl] = useState<Acl[]>([]);
  const [selectedUser, setSelectedUser] = useState('');
  const [selectedRole, setSelectedRole] = useState('');
  const [busy, setBusy] = useState(false);
  const load = async () => {
    const [r, p, a] = await Promise.all([
      api<{ data: Role[] }>('/access/roles', {}, token),
      api<{ data: Permission[] }>('/access/permissions', {}, token),
      api<{ data: Acl[] }>('/access/acl', {}, token),
    ]);
    setRoles(r.data); setPermissions(p.data); setAcl(a.data);
    setSelectedUser((value) => value || users[0]?.id || '');
    setSelectedRole((value) => value || r.data[0]?.id || '');
  };
  useEffect(() => { void load().catch((e) => notify(e instanceof Error ? e.message : 'โหลดสิทธิ์ไม่สำเร็จ', 'error')); }, [token]);
  const done = async (work: () => Promise<unknown>, message: string) => {
    setBusy(true);
    try { await work(); await load(); refresh(); notify(message); }
    catch (e) { notify(e instanceof ApiError && e.code === 'USE_CHANGE_PASSWORD' ? 'หากเป็นบัญชีของคุณเอง ให้กดชื่อบัญชีมุมล่างซ้ายและยืนยันรหัสผ่านเดิม' : e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ', 'error'); }
    finally { setBusy(false); }
  };
  return <div className="access-center">
    <section className="access-hero">
      <div><span className="eyebrow">ACCESS CONTROL CENTER</span><h2>ผู้ใช้งานและสิทธิ์การเข้าถึง</h2><p>กำหนดบทบาท สิทธิ์ และข้อยกเว้น ACL จากจุดเดียว</p></div>
      <div className="access-stats"><b>{users.length}<small>ผู้ใช้งาน</small></b><b>{roles.length}<small>บทบาท</small></b><b>{permissions.length}<small>สิทธิ์</small></b></div>
    </section>
    <div className="access-tabs">
      <TabButton active={tab === 'users'} onClick={() => setTab('users')} icon={<UsersRound/>} label="ผู้ใช้งาน" />
      <TabButton active={tab === 'roles'} onClick={() => setTab('roles')} icon={<Shield/>} label="Role" />
      <TabButton active={tab === 'permissions'} onClick={() => setTab('permissions')} icon={<KeyRound/>} label="Permission" />
      <TabButton active={tab === 'acl'} onClick={() => setTab('acl')} icon={<UserCog/>} label="ACL" />
    </div>
    {tab === 'users' && <UsersPanel users={users} roles={roles} selected={selectedUser} setSelected={setSelectedUser} busy={busy} save={(id: string, value: unknown) => done(() => api(`/users/${id}/access`, patchJson(value), token), 'อัปเดตสิทธิ์ผู้ใช้แล้ว')} resetPassword={(id: string, password: string) => done(() => api(`/users/${id}/password`, patchJson({ password }), token), 'ตั้งรหัสผ่านใหม่แล้ว ผู้ใช้ต้องเข้าสู่ระบบอีกครั้ง')} create={(value: unknown) => done(() => api('/users', json(value), token), 'สร้างบัญชีแล้ว')} />}
    {tab === 'roles' && <RolesPanel roles={roles} permissions={permissions} selected={selectedRole} setSelected={setSelectedRole} busy={busy} save={(role: Role, value: unknown) => done(() => api(`/access/roles/${role.id}`, putJson(value), token), 'บันทึก Role แล้ว')} create={(value: unknown) => done(() => api('/access/roles', json(value), token), 'สร้าง Role แล้ว')} />}
    {tab === 'permissions' && <PermissionsPanel permissions={permissions} busy={busy} create={(value: unknown) => done(() => api('/access/permissions', json(value), token), 'เพิ่ม Permission แล้ว')} />}
    {tab === 'acl' && <AclPanel users={users} permissions={permissions} entries={acl} busy={busy} create={(value: unknown) => done(() => api('/access/acl', json(value), token), 'บันทึก ACL แล้ว')} remove={(id: string) => done(() => api(`/access/acl/${id}`, { method: 'DELETE' }, token), 'ลบ ACL แล้ว')} />}
  </div>;
}

function TabButton({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: ReactNode; label: string }) { return <button className={active ? 'active' : ''} onClick={onClick}>{icon}{label}</button>; }

function UsersPanel({ users, roles, selected, setSelected, save, resetPassword, create, busy }: any) {
  const user = users.find((u: User) => u.id === selected) ?? users[0];
  const [status, setStatus] = useState('ACTIVE'); const [chosen, setChosen] = useState<string[]>([]); const [newPassword, setNewPassword] = useState('');
  useEffect(() => { if (user) { setStatus(user.status || 'ACTIVE'); setChosen(user.roles); } }, [user?.id, user?.status, user?.roles?.join(',')]);
  const [form, setForm] = useState({ displayName: '', username: '', email: '', password: '', roles: ['STUDENT'] });
  return <div className="access-grid"><section className="panel access-list"><h3>บัญชีทั้งหมด</h3>{users.map((u: User) => <button key={u.id} className={u.id === user?.id ? 'selected' : ''} onClick={() => setSelected(u.id)}><span className="avatar">{u.displayName[0]}</span><span><strong>{u.displayName}</strong><small>{u.email}</small></span><em className={`state ${u.status?.toLowerCase()}`}>{u.status || 'ACTIVE'}</em></button>)}</section>
    <section className="panel access-editor">{user ? <><div className="editor-heading"><div><span className="eyebrow">USER ACCESS</span><h3>{user.displayName}</h3><p>@{user.username} · {user.email}</p></div><UserCog/></div><label>สถานะบัญชี<select value={status} onChange={e => setStatus(e.target.value)}><option>ACTIVE</option><option>DISABLED</option><option>LOCKED</option></select></label><h4>บทบาทที่ได้รับ</h4><div className="check-grid">{roles.map((r: Role) => <label key={r.id} className={chosen.includes(r.name) ? 'checked' : ''}><input type="checkbox" checked={chosen.includes(r.name)} onChange={() => setChosen(chosen.includes(r.name) ? chosen.filter(x => x !== r.name) : [...chosen, r.name])}/><span><b>{r.name}</b><small>{r.description || `${r.permissions.length} permissions`}</small></span></label>)}</div><button disabled={busy || !chosen.length} className="primary" onClick={() => save(user.id, { status, roles: chosen })}><Save/>บันทึกสิทธิ์</button><div className="password-reset"><div><KeyRound/><span><b>ตั้งรหัสผ่านใหม่</b><small>Session เดิมของผู้ใช้จะถูกยกเลิกทันที</small></span></div><form onSubmit={(e)=>{e.preventDefault();if(newPassword.length>=12){resetPassword(user.id,newPassword);setNewPassword('');}}}><input type="password" minLength={12} required placeholder="อย่างน้อย 12 ตัวอักษร" value={newPassword} onChange={e=>setNewPassword(e.target.value)}/><button disabled={busy||newPassword.length<12}>เปลี่ยนรหัสผ่าน</button></form></div></> : <p>ยังไม่มีผู้ใช้</p>}</section>
    <section className="panel access-create"><h3><Plus/>สร้างบัญชี</h3><form onSubmit={(e) => {e.preventDefault(); create(form);}} className="form-grid"><label>ชื่อที่แสดง<input required value={form.displayName} onChange={e=>setForm({...form,displayName:e.target.value})}/></label><label>ชื่อผู้ใช้<input required value={form.username} onChange={e=>setForm({...form,username:e.target.value})}/></label><label className="full">อีเมล<input type="email" required value={form.email} onChange={e=>setForm({...form,email:e.target.value})}/></label><label>รหัสผ่าน<input type="password" minLength={12} required value={form.password} onChange={e=>setForm({...form,password:e.target.value})}/></label><label>Role<select value={form.roles[0]} onChange={e=>setForm({...form,roles:[e.target.value]})}>{roles.map((r: Role)=><option key={r.id}>{r.name}</option>)}</select></label><button className="secondary full" disabled={busy}><Plus/>สร้างบัญชี</button></form></section></div>;
}

function RolesPanel({ roles, permissions, selected, setSelected, save, create, busy }: any) {
  const role = roles.find((r: Role) => r.id === selected) ?? roles[0]; const [codes, setCodes] = useState<string[]>([]); const [name, setName] = useState(''); const [description, setDescription] = useState('');
  useEffect(() => { if(role){setCodes(role.permissions); setName(role.name); setDescription(role.description || '');} }, [role?.id, role?.permissions?.join(',')]);
  const groups = useMemo(() => Object.entries((permissions as Permission[]).reduce<Record<string, Permission[]>>((all, p) => { const key = p.code.split('.')[0]; (all[key] ??= []).push(p); return all; }, {})), [permissions]);
  const [newRole,setNewRole]=useState({name:'',description:''});
  return <div className="access-grid role-layout"><section className="panel access-list"><h3>Roles</h3>{roles.map((r: Role)=><button key={r.id} className={r.id===role?.id?'selected':''} onClick={()=>setSelected(r.id)}><Shield/><span><strong>{r.name}</strong><small>{r.userCount} users · {r.permissions.length} permissions</small></span></button>)}<form className="mini-create" onSubmit={e=>{e.preventDefault();create({...newRole,permissionCodes:[]});}}><input placeholder="NEW_ROLE" value={newRole.name} onChange={e=>setNewRole({...newRole,name:e.target.value.toUpperCase()})}/><input placeholder="คำอธิบาย" value={newRole.description} onChange={e=>setNewRole({...newRole,description:e.target.value})}/><button disabled={busy}><Plus/> เพิ่ม Role</button></form></section><section className="panel access-editor">{role&&<><div className="editor-heading"><div><span className="eyebrow">ROLE POLICY</span><input className="role-name" value={name} onChange={e=>setName(e.target.value.toUpperCase())}/><input value={description} onChange={e=>setDescription(e.target.value)} placeholder="คำอธิบาย Role"/></div><Shield/></div>{groups.map(([group,items])=><div className="permission-group" key={group}><h4>{group}</h4>{items!.map((p: Permission)=><label key={p.id}><input type="checkbox" checked={codes.includes(p.code)} onChange={()=>setCodes(codes.includes(p.code)?codes.filter(x=>x!==p.code):[...codes,p.code])}/><span><b>{p.code}</b><small>{p.description||'ไม่มีคำอธิบาย'}</small></span></label>)}</div>)}<button className="primary" disabled={busy} onClick={()=>save(role,{name,description,permissionCodes:codes})}><Save/>บันทึก Role</button></>}</section></div>;
}

function PermissionsPanel({ permissions, create, busy }: any) { const [q,setQ]=useState(''); const [form,setForm]=useState({code:'',description:''}); const shown=(permissions as Permission[]).filter(p=>(p.code+' '+p.description).toLowerCase().includes(q.toLowerCase())); return <div className="access-grid permission-layout"><section className="panel"><div className="editor-heading"><div><span className="eyebrow">PERMISSION CATALOG</span><h3>สิทธิ์ทั้งหมด</h3></div><KeyRound/></div><input className="search" placeholder="ค้นหา permission..." value={q} onChange={e=>setQ(e.target.value)}/><div className="permission-cards">{shown.map(p=><article key={p.id}><KeyRound/><div><b>{p.code}</b><p>{p.description||'ไม่มีคำอธิบาย'}</p></div></article>)}</div></section><section className="panel access-create"><h3><Plus/>เพิ่ม Permission</h3><form onSubmit={(e)=>{e.preventDefault();create(form);}}><label>Permission code<input placeholder="reports.export" required value={form.code} onChange={e=>setForm({...form,code:e.target.value.toLowerCase()})}/></label><label>คำอธิบาย<textarea value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/></label><button className="primary" disabled={busy}><Plus/>เพิ่มสิทธิ์</button></form></section></div>; }

function AclPanel({ users, permissions, entries, create, remove, busy }: any) { const [form,setForm]=useState({userId:'',permissionCode:'',resourceType:'*',resourceId:'*',effect:'ALLOW'}); useEffect(()=>setForm((f:any)=>({...f,userId:f.userId||users[0]?.id||'',permissionCode:f.permissionCode||permissions[0]?.code||''})),[users,permissions]); return <div className="access-grid acl-layout"><section className="panel"><div className="editor-heading"><div><span className="eyebrow">ACCESS CONTROL LIST</span><h3>ข้อยกเว้นรายผู้ใช้</h3><p>DENY มีลำดับเหนือ ALLOW และ Role เสมอ</p></div><Ban/></div><div className="acl-table">{entries.map((e: Acl)=><div key={e.id}><span><strong>{e.user.displayName}</strong><small>@{e.user.username}</small></span><code>{e.permission}</code><span><b>{e.resourceType}</b><small>{e.resourceId}</small></span><em className={e.effect.toLowerCase()}>{e.effect==='ALLOW'?<Check/>:<Ban/>}{e.effect}</em><button title="ลบ" onClick={()=>remove(e.id)}><Trash2/></button></div>)}</div></section><section className="panel access-create"><h3><Plus/>เพิ่ม ACL</h3><form onSubmit={e=>{e.preventDefault();create(form);}}><label>ผู้ใช้<select value={form.userId} onChange={e=>setForm({...form,userId:e.target.value})}>{users.map((u:User)=><option key={u.id} value={u.id}>{u.displayName}</option>)}</select></label><label>Permission<select value={form.permissionCode} onChange={e=>setForm({...form,permissionCode:e.target.value})}>{permissions.map((p:Permission)=><option key={p.id}>{p.code}</option>)}</select></label><label>Resource type<input value={form.resourceType} onChange={e=>setForm({...form,resourceType:e.target.value})}/></label><label>Resource ID<input value={form.resourceId} onChange={e=>setForm({...form,resourceId:e.target.value})}/></label><label>ผลลัพธ์<select value={form.effect} onChange={e=>setForm({...form,effect:e.target.value})}><option>ALLOW</option><option>DENY</option></select></label><button className="primary" disabled={busy}><Save/>บันทึก ACL</button></form></section></div>; }
