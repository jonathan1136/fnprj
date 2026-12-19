import { useEffect, useState } from 'react';
import { Check, ExternalLink, GraduationCap, RefreshCw, UsersRound, X } from 'lucide-react';
import { api, json } from './api';
import type { Course } from './types';

type GoogleCourse={id:string;name:string;section?:string;courseState:string};
type GoogleStudent={googleUserId:string;name:string;email:string;photoUrl?:string};
type SyncResult={added:number;existing:number;removed:number;total:number;googleCourseId:string};

export default function ClassroomImport({token,course,notify,refresh}:{token:string;course:Course;notify:(text:string,type?:'success'|'error')=>void;refresh:()=>void}) {
  const [status,setStatus]=useState<{configured:boolean;connected:boolean}|null>(null);
  const [courses,setCourses]=useState<GoogleCourse[]>([]); const [selected,setSelected]=useState('');
  const [students,setStudents]=useState<GoogleStudent[]>([]); const [preview,setPreview]=useState(false);
  const [loading,setLoading]=useState(false); const [result,setResult]=useState<SyncResult|null>(null);
  const selectedCourse=courses.find(item=>item.id===selected);
  const loadStatus=async()=>{try{const r=await api<{data:{configured:boolean;connected:boolean}}>('/classroom/status',{},token);setStatus(r.data);if(r.data.connected)void loadCourses();}catch(e){notify(e instanceof Error?e.message:'ตรวจสอบ Google Classroom ไม่สำเร็จ','error')}};
  const loadCourses=async()=>{setLoading(true);try{const r=await api<{data:GoogleCourse[]}>('/classroom/courses',{},token);setCourses(r.data);if(r.data[0])setSelected(current=>current||r.data[0]!.id);}catch(e){notify(e instanceof Error?e.message:'โหลด Classroom ไม่สำเร็จ','error')}finally{setLoading(false)}};
  useEffect(()=>{void loadStatus()},[token]);
  const connect=async()=>{try{const r=await api<{data:{url:string}}>('/classroom/auth-url',{},token);window.location.href=r.data.url;}catch(e){notify(e instanceof Error?e.message:'เริ่มเชื่อมต่อ Google ไม่สำเร็จ','error')}};
  const showPreview=async()=>{if(!selected)return;setLoading(true);try{const r=await api<{data:GoogleStudent[]}>(`/classroom/courses/${encodeURIComponent(selected)}/students`,{},token);setStudents(r.data);setPreview(true);}catch(e){notify(e instanceof Error?e.message:'โหลดรายชื่อนักศึกษาไม่สำเร็จ','error')}finally{setLoading(false)}};
  const sync=async()=>{if(!selectedCourse)return;setLoading(true);try{const r=await api<{data:SyncResult}>('/classroom/import',json({secureExamCourseId:course.id,googleCourseId:selectedCourse.id,googleCourseName:selectedCourse.name}),token);setResult(r.data);notify('Sync รายชื่อนักศึกษาสำเร็จ');refresh();}catch(e){notify(e instanceof Error?e.message:'Sync รายชื่อไม่สำเร็จ','error')}finally{setLoading(false)}};
  return <section className="panel classroom-panel">
    <div className="classroom-heading"><div className="classroom-logo"><GraduationCap/></div><div><span className="eyebrow">GOOGLE CLASSROOM</span><h3>นำเข้ารายชื่อนักศึกษา</h3><p>เชื่อม Classroom เข้ากับรายวิชา {course.code} · {course.name}</p></div>{status?.connected?<span className="google-connected"><Check/>เชื่อมต่อแล้ว</span>:<button className="google-connect" disabled={!status?.configured} onClick={()=>void connect()}><ExternalLink/>เชื่อมต่อ Google Classroom</button>}</div>
    {status&&!status.configured&&<div className="google-setup-note"><strong>ยังไม่ได้ตั้งค่า Google OAuth</strong><span>เพิ่ม GOOGLE_CLIENT_ID และ GOOGLE_CLIENT_SECRET ใน Server แล้วเริ่ม Server ใหม่</span></div>}
    {status?.connected&&<div className="classroom-picker"><label>เลือก Classroom<select value={selected} onChange={e=>{setSelected(e.target.value);setStudents([]);setResult(null)}}>{courses.map(item=><option key={item.id} value={item.id}>{item.name}{item.section?` · ${item.section}`:''}</option>)}</select></label><button className="secondary" disabled={!selected||loading} onClick={()=>void showPreview()}><UsersRound/>Preview รายชื่อ</button><button className="primary" disabled={!selected||loading} onClick={()=>void sync()}><RefreshCw className={loading?'spin':''}/>{result?'Sync รายชื่ออีกครั้ง':'นำเข้ารายชื่อ'}</button></div>}
    {result&&<div className="classroom-result"><span><b>{result.added}</b>เพิ่มใหม่</span><span><b>{result.existing}</b>มีอยู่แล้ว</span><span><b>{result.removed}</b>นำออก</span><span><b>{result.total}</b>ทั้งหมด</span></div>}
    {preview&&<div className="classroom-modal"><div className="classroom-dialog"><header><div><span className="eyebrow">ROSTER PREVIEW</span><h3>{selectedCourse?.name}</h3><p>พบนักศึกษา {students.length} คน ก่อนนำเข้าสู่ {course.name}</p></div><button onClick={()=>setPreview(false)}><X/></button></header><div className="classroom-students">{students.map(student=><div key={student.googleUserId}>{student.photoUrl?<img src={student.photoUrl} alt="" referrerPolicy="no-referrer"/>:<i>{student.name[0]}</i>}<span><strong>{student.name}</strong><small>{student.email}</small></span></div>)}</div><footer><button className="ghost-btn" onClick={()=>setPreview(false)}>ยกเลิก</button><button className="primary" disabled={loading} onClick={()=>void sync()}><RefreshCw/>นำเข้าและ Sync {students.length} คน</button></footer></div></div>}
  </section>;
}
