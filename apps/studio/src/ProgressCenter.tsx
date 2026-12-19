import { useEffect, useState } from 'react';
import { BarChart3, Check, ChevronLeft, ChevronRight, Play, RefreshCw, UsersRound } from 'lucide-react';
import { api } from './api';
import type { Exam } from './types';

type Report = { summary: { enrolled:number;started:number;submitted:number;inProgress:number;averageProgress:number;averageScore:number }; exam:{id:string;title:string;maxScore:number;questionCount:number}; students:Array<{student:{id:string;displayName:string;email:string;username:string};status:string;sessionStatus:string|null;answered:number;questionCount:number;progressPercent:number;score:number;maxScore:number;scorePercent:number;gradeStatus:string}> };
type Meta = { page:number;limit:number;total:number;pages:number };

export default function ProgressCenter({token,exams,notify}:{token:string;exams:Exam[];notify:(text:string,type?:'success'|'error')=>void}) {
  const available=exams.filter(e=>e.status!=='DRAFT');
  const [examId,setExamId]=useState('');
  const [report,setReport]=useState<Report|null>(null);
  const [meta,setMeta]=useState<Meta>({page:1,limit:20,total:0,pages:1});
  const [page,setPage]=useState(1); const [search,setSearch]=useState(''); const [input,setInput]=useState(''); const [loading,setLoading]=useState(false);
  const selected=examId||available[0]?.id||'';
  const load=async(id=selected,nextPage=page,q=search)=>{if(!id)return;setLoading(true);try{const r=await api<{data:Report;meta:Meta}>(`/exams/${id}/progress?page=${nextPage}&limit=20&search=${encodeURIComponent(q)}`,{},token);setReport(r.data);setMeta(r.meta);}catch(e){notify(e instanceof Error?e.message:'โหลดผลสอบไม่สำเร็จ','error');}finally{setLoading(false);}};
  useEffect(()=>{if(!examId&&available[0])setExamId(available[0].id);},[available.map(e=>e.id).join(',')]);
  useEffect(()=>{if(selected){setPage(1);void load(selected,1,search);const timer=window.setInterval(()=>void load(selected,page,search),15000);return()=>window.clearInterval(timer);}},[selected,search,page]);
  const labels:Record<string,string>={NOT_STARTED:'ยังไม่เริ่ม',IN_PROGRESS:'กำลังทำ',SUBMITTED:'ส่งแล้ว',EXPIRED:'หมดเวลา',INVALIDATED:'ยกเลิก'};
  const sessionLabels:Record<string,string>={OPEN:'กำลังเปิดสอบ',PAUSED:'หยุดชั่วคราว',CLOSED:'ปิดห้องแล้ว',SCHEDULED:'รอเปิดสอบ'};
  if(!available.length)return <div className="builder-empty"><BarChart3/><h2>ยังไม่มีข้อสอบที่เผยแพร่</h2><p>เผยแพร่ข้อสอบก่อน แล้วข้อมูลนักศึกษาจะปรากฏที่นี่</p></div>;
  return <div className="results-page">
    <header className="results-hero"><div><span className="eyebrow">RESULTS & LIVE PROGRESS</span><h2>คะแนนและความคืบหน้า</h2><p>อาจารย์เปิดข้อสอบ {available.length} ชุด · เลือกชุดเพื่อดูรายชื่อนักศึกษาและผลสอบ</p></div><select value={selected} onChange={e=>{setExamId(e.target.value);setPage(1)}}>{available.map(e=><option key={e.id} value={e.id}>{e.title}</option>)}</select></header>
    <div className="opened-exam-list">{available.map(exam=>{const session=exam.sessions?.[0];return <button key={exam.id} className={selected===exam.id?'active':''} onClick={()=>{setExamId(exam.id);setPage(1)}}><span className="form-doc"><BarChart3/></span><span><strong>{exam.title}</strong><small>{exam._count.questions} ข้อ · {session?sessionLabels[session.status]??session.status:'ยังไม่เปิดห้องสอบ'}</small></span>{session&&<i className={`exam-session-state ${session.status.toLowerCase()}`}/>}</button>})}</div>
    {report&&<>
      <div className="progress-metrics results-metrics"><article><UsersRound/><span><b>{report.summary.enrolled}</b><small>ลงทะเบียน</small></span></article><article><Play/><span><b>{report.summary.inProgress}</b><small>กำลังทำ</small></span></article><article><Check/><span><b>{report.summary.submitted}</b><small>ส่งแล้ว</small></span></article><article><BarChart3/><span><b>{report.summary.averageScore}%</b><small>คะแนนเฉลี่ย</small></span></article></div>
      <section className="panel results-table-panel">
        <div className="selected-exam-context"><small>กำลังแสดงผลของชุดข้อสอบ</small><strong>{report.exam.title}</strong><span>{report.exam.questionCount} ข้อ · คะแนนเต็ม {report.exam.maxScore}</span></div>
        <div className="results-toolbar"><form onSubmit={e=>{e.preventDefault();setPage(1);setSearch(input)}}><input placeholder="ค้นหาชื่อ อีเมล หรือ username..." value={input} onChange={e=>setInput(e.target.value)}/><button>ค้นหา</button></form><button className="ghost-btn" onClick={()=>void load()}><RefreshCw className={loading?'spin':''}/>รีเฟรช</button></div>
        <div className="progress-table"><div className="progress-row results-row head"><span>ชุดข้อสอบ</span><span>นักศึกษา</span><span>สถานะ</span><span>ความคืบหน้า</span><span>คะแนน</span><span>การตรวจ</span></div>{report.students.map(row=><div className="progress-row results-row" key={row.student.id}><span className="exam-name-cell"><strong>{report.exam.title}</strong><small>{report.exam.questionCount} ข้อ</small></span><span className="student-cell"><i>{row.student.displayName[0]}</i><span><strong>{row.student.displayName}</strong><small>{row.student.email}</small></span></span><span><em className={`attempt-state ${row.status.toLowerCase()}`}>{labels[row.status]??row.status}</em>{row.sessionStatus==='PAUSED'&&<small className="paused-note">ห้องสอบหยุดชั่วคราว</small>}</span><span><span className="progress-bar"><i style={{width:`${row.progressPercent}%`}}/></span><small>{row.answered}/{row.questionCount} ข้อ · {row.progressPercent}%</small></span><span><strong>{row.score}/{row.maxScore}</strong><small>{row.scorePercent}%</small></span><span><em className={`grade-state ${row.gradeStatus.toLowerCase()}`}>{row.gradeStatus}</em></span></div>)}</div>
        {!report.students.length&&<div className="no-results">ไม่พบรายชื่อนักศึกษาในชุดข้อสอบนี้</div>}
        <footer className="results-pagination"><span>แสดง {report.students.length} จาก {meta.total} คน</span><div><button disabled={page<=1} onClick={()=>setPage(page-1)}><ChevronLeft/></button><b>หน้า {meta.page} / {meta.pages}</b><button disabled={page>=meta.pages} onClick={()=>setPage(page+1)}><ChevronRight/></button></div></footer>
      </section>
    </>}
  </div>;
}
