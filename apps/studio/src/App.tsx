import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  Activity,
  ArrowRight,
  BookOpen,
  Check,
  ChevronRight,
  CircleUserRound,
  Clock3,
  FileQuestion,
  BarChart3,
  GraduationCap,
  KeyRound,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Plus,
  RefreshCw,
  Server,
  ShieldCheck,
  Sparkles,
  UsersRound,
  Wifi,
  X,
} from "lucide-react";
import { api, ApiError, json, patchJson, putJson } from "./api";
import FormBuilder from "./FormBuilder";
import AccessControl from "./AccessControl";
import ProgressCenter from "./ProgressCenter";
import ClassroomImport from "./ClassroomImport";
import type { Bank, Course, Exam, Question, Session, User } from "./types";

type View = "dashboard" | "people" | "exams" | "progress";
type Notice = { type: "success" | "error"; text: string } | null;

function App() {
  const [token, setToken] = useState(
    () => sessionStorage.getItem("secureexam-token") ?? "",
  );
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [view, setView] = useState<View>("dashboard");
  const [notice, setNotice] = useState<Notice>(null);
  const [loading, setLoading] = useState(false);
  const [courses, setCourses] = useState<Course[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [banks, setBanks] = useState<Bank[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [selectedCourse, setSelectedCourse] = useState("");
  const [lastSession, setLastSession] = useState<Session | null>(null);
  const [accountOpen, setAccountOpen] = useState(false);

  const notify = (
    text: string,
    type: Notice extends infer _ ? "success" | "error" : never = "success",
  ) => {
    setNotice({ text, type });
    window.setTimeout(() => setNotice(null), 4500);
  };

  const refresh = useCallback(
    async (activeToken = token) => {
      if (!activeToken) return;
      setLoading(true);
      try {
        const [me, courseData] = await Promise.all([
          api<{ data: User }>("/auth/me", {}, activeToken),
          api<{ data: Course[] }>("/courses", {}, activeToken),
        ]);
        setCurrentUser(me.data);
        setCourses(courseData.data);
        const courseId = selectedCourse || courseData.data[0]?.id || "";
        if (courseId) {
          setSelectedCourse(courseId);
          const [bankData, examData] = await Promise.all([
            api<{ data: Bank[] }>(
              `/questions/banks?courseId=${courseId}`,
              {},
              activeToken,
            ),
            api<{ data: Exam[] }>(
              `/exams?courseId=${courseId}`,
              {},
              activeToken,
            ),
          ]);
          setBanks(bankData.data);
          setExams(examData.data);
        } else {
          setBanks([]);
          setExams([]);
        }
        if (me.data.roles.includes("SYSTEM_ADMIN")) {
          const userData = await api<{ data: User[] }>(
            "/users?limit=100",
            {},
            activeToken,
          );
          setUsers(userData.data);
        }
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) logout();
        else
          notify(
            error instanceof Error ? error.message : "โหลดข้อมูลไม่สำเร็จ",
            "error",
          );
      } finally {
        setLoading(false);
      }
    },
    [token, selectedCourse],
  );

  useEffect(() => {
    if (token) void refresh(token);
  }, [token]);

  const login = async (identifier: string, password: string) => {
    const result = await api<{ data: { accessToken: string; user: User } }>(
      "/auth/login",
      json({ identifier, password }),
    );
    sessionStorage.setItem("secureexam-token", result.data.accessToken);
    setToken(result.data.accessToken);
    setCurrentUser(result.data.user);
    notify("เข้าสู่ระบบแล้ว");
  };
  const logout = () => {
    sessionStorage.removeItem("secureexam-token");
    setToken("");
    setCurrentUser(null);
  };
  const changeOwnPassword = async (currentPassword: string, newPassword: string) => {
    const result = await api<{ data: { accessToken: string } }>("/auth/change-password", json({ currentPassword, newPassword }), token);
    sessionStorage.setItem("secureexam-token", result.data.accessToken);
    setToken(result.data.accessToken);
    notify("เปลี่ยนรหัสผ่านแล้ว");
  };
  const changeCourse = async (courseId: string) => {
    setSelectedCourse(courseId);
    setLoading(true);
    try {
      const [b, e] = await Promise.all([
        api<{ data: Bank[] }>(
          `/questions/banks?courseId=${courseId}`,
          {},
          token,
        ),
        api<{ data: Exam[] }>(`/exams?courseId=${courseId}`, {}, token),
      ]);
      setBanks(b.data);
      setExams(e.data);
    } finally {
      setLoading(false);
    }
  };

  if (!token) return <Login onLogin={login} />;
  const selected = courses.find((course) => course.id === selectedCourse);
  const props = {
    token,
    notify,
    refresh: () => refresh(),
    courses,
    users,
    banks,
    exams,
    selectedCourse,
    onCourseChange: changeCourse,
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <ShieldCheck size={24} />
          </div>
          <div>
            <strong>SecureExam</strong>
            <span>Studio</span>
          </div>
        </div>
        <nav>
          <Nav
            icon={<LayoutDashboard />}
            label="ภาพรวม"
            active={view === "dashboard"}
            onClick={() => setView("dashboard")}
          />
          <Nav
            icon={<UsersRound />}
            label="ผู้ใช้งาน"
            active={view === "people"}
            onClick={() => setView("people")}
          />
          <Nav
            icon={<ListChecks />}
            label="จัดชุดข้อสอบ"
            active={view === "exams"}
            onClick={() => setView("exams")}
          />
          <Nav icon={<BarChart3/>} label="ผลสอบและความคืบหน้า" active={view === "progress"} onClick={() => setView("progress")} />
        </nav>
        <div className="sidebar-status">
          <span className="pulse" />
          <div>
            <strong>API connected</strong>
            <small>localhost:4000</small>
          </div>
        </div>
        <button className="profile" onClick={() => setAccountOpen(true)}>
          <CircleUserRound />
          <span>
            <strong>{currentUser?.displayName ?? "Loading"}</strong>
            <small>{currentUser?.roles?.[0]}</small>
          </span>
          <KeyRound size={16} />
        </button>
        <button className="sidebar-logout" onClick={logout}><LogOut size={15}/>ออกจากระบบ</button>
      </aside>
      <main>
        <header className="topbar">
          <div>
            <span className="eyebrow">พื้นที่ทำงาน</span>
            <h1>
              {
                (
                  {
                    dashboard: "ภาพรวมระบบ",
                    people: "ผู้ใช้งานและผู้เรียน",
                    exams: "จัดชุดข้อสอบ",
                    progress: "ผลสอบและความคืบหน้า",
                  } as Record<View, string>
                )[view]
              }
            </h1>
          </div>
          <div className="top-actions">
            <select
              value={selectedCourse}
              onChange={(e) => void changeCourse(e.target.value)}
            >
              <option value="">เลือกรายวิชา</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} · {c.name}
                </option>
              ))}
            </select>
            <button
              className="icon-btn"
              title="รีเฟรช"
              onClick={() => void refresh()}
            >
              <RefreshCw className={loading ? "spin" : ""} />
            </button>
          </div>
        </header>
        <div className="content">
          {view === "dashboard" && <Dashboard {...props} selected={selected} />}
          {view === "people" && <People {...props} />}
          {view === "exams" && (
            <FormBuilder
              token={token}
              notify={notify}
              refresh={() => refresh()}
              banks={banks}
              exams={exams}
              selectedCourse={selectedCourse}
            />
          )}
          {view === "progress" && <ProgressCenter token={token} exams={exams} notify={notify}/>} 
        </div>
      </main>
      {notice && (
        <div className={`toast ${notice.type}`}>
          {notice.type === "success" ? <Check /> : <Activity />}
          {notice.text}
        </div>
      )}
      {accountOpen && currentUser && <AccountPasswordDialog user={currentUser} onClose={() => setAccountOpen(false)} onSubmit={changeOwnPassword}/>} 
    </div>
  );
}

function AccountPasswordDialog({ user, onClose, onSubmit }: { user: User; onClose: () => void; onSubmit: (currentPassword: string, newPassword: string) => Promise<void> }) {
  const [currentPassword,setCurrentPassword]=useState(""); const [newPassword,setNewPassword]=useState(""); const [confirmPassword,setConfirmPassword]=useState(""); const [error,setError]=useState(""); const [busy,setBusy]=useState(false); const [success,setSuccess]=useState(false);
  const submit=async(e:FormEvent)=>{e.preventDefault();setError("");if(!currentPassword){setError("กรุณากรอกรหัสผ่านปัจจุบัน");return;}if(newPassword.length<12){setError("รหัสผ่านใหม่ต้องมีอย่างน้อย 12 ตัวอักษร");return;}if(newPassword!==confirmPassword){setError("รหัสผ่านใหม่และการยืนยันไม่ตรงกัน");return;}setBusy(true);try{await onSubmit(currentPassword,newPassword);setSuccess(true);setCurrentPassword("");setNewPassword("");setConfirmPassword("");}catch(err){if(err instanceof ApiError&&err.code==="CURRENT_PASSWORD_INVALID")setError("รหัสผ่านปัจจุบันไม่ถูกต้อง");else setError(err instanceof Error?err.message:"เปลี่ยนรหัสผ่านไม่สำเร็จ");}finally{setBusy(false);}};
  return <div className="account-overlay"><section className="account-dialog"><header><div><span className="eyebrow">MY ACCOUNT</span><h2>เปลี่ยนรหัสผ่าน</h2><p>{user.displayName} · {user.email}</p></div><button onClick={onClose}><X/></button></header>{success?<div className="password-success"><span><Check/></span><h3>เปลี่ยนรหัสผ่านสำเร็จ</h3><p>รหัสผ่านใหม่ถูกบันทึกแล้ว และ Session เดิมทั้งหมดถูกยกเลิกเรียบร้อย</p><button className="primary" onClick={onClose}>ปิดและใช้งานต่อ</button></div>:<form onSubmit={submit} noValidate><label>รหัสผ่านปัจจุบัน<input type="password" autoFocus value={currentPassword} onChange={e=>setCurrentPassword(e.target.value)} autoComplete="current-password"/></label><label>รหัสผ่านใหม่<input type="password" value={newPassword} onChange={e=>setNewPassword(e.target.value)} autoComplete="new-password"/><small>อย่างน้อย 12 ตัวอักษร และต้องต่างจากรหัสเดิม</small></label><label>ยืนยันรหัสผ่านใหม่<input type="password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} autoComplete="new-password"/></label>{confirmPassword&&newPassword!==confirmPassword&&<div className="account-warning">รหัสผ่านใหม่ยังไม่ตรงกัน</div>}{error&&<div className="account-error">{error}</div>}<footer><button type="button" className="ghost-btn" onClick={onClose}>ยกเลิก</button><button className="primary" disabled={busy}>{busy?"กำลังตรวจสอบและบันทึก…":"เปลี่ยนรหัสผ่าน"}</button></footer></form>}</section></div>;
}

function Login({
  onLogin,
}: {
  onLogin: (email: string, password: string) => Promise<void>;
}) {
  const [email, setEmail] = useState("admin@secureexam.local");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await onLogin(email, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : "เข้าสู่ระบบไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="login-page">
      <div className="login-art">
        <div className="grid-lines" />
        <div className="login-copy">
          <div className="secure-pill">
            <Wifi size={15} /> ON-PREMISE SECURE
          </div>
          <h1>
            พื้นที่สอบที่
            <br />
            <em>ควบคุมได้จริง</em>
          </h1>
          <p>
            สร้างข้อสอบ เปิดห้องสอบ และติดตามทุก session
            จากระบบกลางภายในสถานศึกษา
          </p>
          <div className="trust-row">
            <span>
              <ShieldCheck />
              RBAC
            </span>
            <span>
              <Server />
              Local server
            </span>
            <span>
              <KeyRound />
              Argon2id
            </span>
          </div>
        </div>
      </div>
      <div className="login-panel">
        <form onSubmit={submit}>
          <div className="login-logo">
            <ShieldCheck />
            <span>SecureExam Studio</span>
          </div>
          <span className="eyebrow">ยินดีต้อนรับ</span>
          <h2>เข้าสู่ระบบผู้ดูแล</h2>
          <p>ใช้บัญชีที่สร้างจากขั้นตอน seed</p>
          <label>
            อีเมลหรือชื่อผู้ใช้
            <input
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label>
            รหัสผ่าน
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
            />
          </label>
          {error && <div className="form-error">{error}</div>}
          <button className="primary large" disabled={busy}>
            {busy ? (
              "กำลังตรวจสอบ…"
            ) : (
              <>
                เข้าสู่ Studio <ArrowRight />
              </>
            )}
          </button>
          <small className="login-hint">
            API: http://localhost:4000 · Studio: http://localhost:5173
          </small>
        </form>
      </div>
    </div>
  );
}

type Shared = {
  token: string;
  notify: (t: string, type?: "success" | "error") => void;
  refresh: () => void;
  courses: Course[];
  users: User[];
  banks: Bank[];
  exams: Exam[];
  selectedCourse: string;
  onCourseChange: (id: string) => Promise<void>;
};

function Dashboard({
  token,
  notify,
  refresh,
  onCourseChange,
  courses,
  users,
  banks,
  exams,
  selected,
}: Shared & { selected?: Course }) {
  const [courseCode, setCourseCode] = useState("");
  const [courseName, setCourseName] = useState("");
  const activeSessions = exams
    .flatMap((e) => e.sessions)
    .filter((s) => s.status === "OPEN").length;
  const createCourse = async (event: FormEvent) => {
    event.preventDefault();
    try {
      const result = await api<{ data: Course }>(
        "/courses",
        json({ code: courseCode, name: courseName }),
        token,
      );
      setCourseCode("");
      setCourseName("");
      notify("สร้างรายวิชาแล้ว");
      await onCourseChange(result.data.id);
      refresh();
    } catch (error) {
      notify(error instanceof Error ? error.message : "สร้างรายวิชาไม่สำเร็จ", "error");
    }
  };
  return (
    <>
      <section className="hero-card">
        <div>
          <span className="eyebrow light">SECUREEXAM CONTROL ROOM</span>
          <h2>{selected ? selected.name : "เริ่มต้นสร้างพื้นที่สอบ"}</h2>
          <p>
            {selected
              ? `รายวิชา ${selected.code} พร้อมสำหรับการจัดชุดข้อสอบและเปิด session`
              : "สร้างรายวิชาแรกเพื่อเริ่มใช้งานระบบ"}
          </p>
        </div>
        <div className="hero-orbit">
          <ShieldCheck />
          <span>
            SERVER
            <br />
            VERIFIED
          </span>
        </div>
      </section>
      {selected && <ClassroomImport token={token} course={selected} notify={notify} refresh={refresh}/>} 
      {!courses.length && (
        <section className="panel quick-create">
          <div>
            <span className="eyebrow">FIRST STEP</span>
            <h3>สร้างรายวิชาแรก</h3>
            <p>รายวิชาเป็นพื้นที่รวมผู้เรียน คลังคำถาม และชุดข้อสอบ</p>
          </div>
          <form onSubmit={createCourse}>
            <input required value={courseCode} onChange={(e) => setCourseCode(e.target.value)} placeholder="รหัสวิชา เช่น CS101" />
            <input required value={courseName} onChange={(e) => setCourseName(e.target.value)} placeholder="ชื่อรายวิชา" />
            <button className="primary"><Plus />สร้างรายวิชา</button>
          </form>
        </section>
      )}
      <div className="metrics">
        <Metric
          icon={<BookOpen />}
          value={courses.length}
          label="รายวิชา"
          tone="blue"
        />
        <Metric
          icon={<UsersRound />}
          value={users.length}
          label="ผู้ใช้งาน"
          tone="violet"
        />
        <Metric
          icon={<FileQuestion />}
          value={banks.reduce((n, b) => n + (b._count?.questions ?? 0), 0)}
          label="คำถาม"
          tone="amber"
        />
        <Metric
          icon={<Activity />}
          value={activeSessions}
          label="Session ที่เปิด"
          tone="green"
        />
      </div>
      <div className="two-col">
        <section className="panel">
          <PanelTitle title="ข้อสอบล่าสุด" subtitle="สถานะการจัดเตรียมข้อสอบ" />
          <div className="list">
            {exams.length ? (
              exams.slice(0, 5).map((e) => (
                <div className="list-row" key={e.id}>
                  <div className="file-icon">
                    <ListChecks />
                  </div>
                  <div>
                    <strong>{e.title}</strong>
                    <small>
                      {e._count.questions} ข้อ · {e.durationMinutes} นาที
                    </small>
                  </div>
                  <Status value={e.status} />
                  <ChevronRight />
                </div>
              ))
            ) : (
              <Empty text="ยังไม่มีข้อสอบในรายวิชานี้" />
            )}
          </div>
        </section>
        <section className="panel activity-panel">
          <PanelTitle title="ความพร้อมระบบ" subtitle="ตรวจสอบองค์ประกอบสำคัญ" />
          <Readiness done={courses.length > 0} text="สร้างรายวิชา" />
          <Readiness done={banks.length > 0} text="สร้างคลังคำถาม" />
          <Readiness
            done={exams.some((e) => e.status !== "DRAFT")}
            text="เผยแพร่ข้อสอบ"
          />
          <Readiness
            done={exams.some((e) => e.sessions.length > 0)}
            text="สร้างห้องสอบ"
          />
        </section>
      </div>
    </>
  );
}

function LegacyPeople({
  token,
  notify,
  refresh,
  users,
  courses,
  selectedCourse,
}: Shared) {
  const [form, setForm] = useState({
    email: "",
    username: "",
    displayName: "",
    password: "",
    role: "STUDENT",
  });
  const [enrollUser, setEnrollUser] = useState("");
  const create = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api("/users", json({ ...form, roles: [form.role] }), token);
      notify("สร้างบัญชีผู้ใช้แล้ว");
      setForm({
        email: "",
        username: "",
        displayName: "",
        password: "",
        role: "STUDENT",
      });
      refresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : "เกิดข้อผิดพลาด", "error");
    }
  };
  const enroll = async () => {
    if (!selectedCourse || !enrollUser) return;
    try {
      await api(
        `/courses/${selectedCourse}/enrollments`,
        json({ userId: enrollUser }),
        token,
      );
      notify("เพิ่มนักเรียนเข้ารายวิชาแล้ว");
      refresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : "เกิดข้อผิดพลาด", "error");
    }
  };
  return (
    <div className="two-col wide-left">
      <section className="panel">
        <PanelTitle title="บัญชีในระบบ" subtitle={`${users.length} บัญชี`} />
        <div className="table">
          <div className="table-head">
            <span>ผู้ใช้</span>
            <span>บทบาท</span>
            <span>ชื่อผู้ใช้</span>
          </div>
          {users.map((u) => (
            <div className="table-row" key={u.id}>
              <span className="user-cell">
                <b>{u.displayName.slice(0, 1).toUpperCase()}</b>
                <span>
                  <strong>{u.displayName}</strong>
                  <small>{u.email}</small>
                </span>
              </span>
              <span>
                <Status value={u.roles[0]} />
              </span>
              <span>{u.username}</span>
            </div>
          ))}
        </div>
      </section>
      <div className="stack">
        <section className="panel form-panel">
          <PanelTitle title="สร้างบัญชี" subtitle="เพิ่มผู้เรียนหรือบุคลากร" />
          <form onSubmit={create} className="form-grid">
            <label>
              ชื่อที่แสดง
              <input
                required
                value={form.displayName}
                onChange={(e) =>
                  setForm({ ...form, displayName: e.target.value })
                }
              />
            </label>
            <label>
              ชื่อผู้ใช้
              <input
                required
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })}
              />
            </label>
            <label className="full">
              อีเมล
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </label>
            <label>
              รหัสผ่าน
              <input
                type="password"
                required
                minLength={12}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
              />
            </label>
            <label>
              บทบาท
              <select
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
              >
                <option>STUDENT</option>
                <option>INSTRUCTOR</option>
                <option>PROCTOR</option>
              </select>
            </label>
            <button className="primary full">
              <Plus />
              สร้างบัญชี
            </button>
          </form>
        </section>
        <section className="panel form-panel">
          <PanelTitle
            title="ลงทะเบียนเรียน"
            subtitle={
              courses.find((c) => c.id === selectedCourse)?.name ??
              "เลือกรายวิชาด้านบน"
            }
          />
          <select
            value={enrollUser}
            onChange={(e) => setEnrollUser(e.target.value)}
          >
            <option value="">เลือกนักเรียน</option>
            {users
              .filter((u) => u.roles.includes("STUDENT"))
              .map((u) => (
                <option key={u.id} value={u.id}>
                  {u.displayName} · {u.email}
                </option>
              ))}
          </select>
          <button
            className="secondary full-width"
            disabled={!enrollUser || !selectedCourse}
            onClick={enroll}
          >
            <GraduationCap />
            เพิ่มเข้ารายวิชา
          </button>
        </section>
      </div>
    </div>
  );
}

function People(props: Shared) {
  return <AccessControl token={props.token} notify={props.notify} refresh={props.refresh} users={props.users} />;
}

function Author({ token, notify, refresh, banks, selectedCourse }: Shared) {
  const [bankName, setBankName] = useState("");
  const [bankId, setBankId] = useState("");
  const [type, setType] = useState("MULTIPLE_CHOICE");
  const [text, setText] = useState("");
  const [options, setOptions] = useState(
    "ตัวเลือก A\nตัวเลือก B\nตัวเลือก C\nตัวเลือก D",
  );
  const [correct, setCorrect] = useState("1");
  useEffect(() => {
    if (!bankId && banks[0]) setBankId(banks[0].id);
  }, [banks]);
  const createBank = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const result = await api<{ data: Bank }>(
        "/questions/banks",
        json({ courseId: selectedCourse, name: bankName }),
        token,
      );
      setBankName("");
      setBankId(result.data.id);
      notify("สร้างคลังคำถามแล้ว");
      refresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : "เกิดข้อผิดพลาด", "error");
    }
  };
  const createQuestion = async (e: FormEvent) => {
    e.preventDefault();
    const optionRows = options
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    let scoringConfig: Record<string, unknown> = { manualGrading: true };
    if (type === "MULTIPLE_CHOICE")
      scoringConfig = { correctPositions: [Math.max(0, Number(correct) - 1)] };
    if (type === "SHORT_ANSWER")
      scoringConfig = {
        acceptedAnswers: correct.split(",").map((s) => s.trim()),
        caseSensitive: false,
      };
    try {
      await api(
        `/questions/banks/${bankId}/questions`,
        json({
          type,
          tags: [],
          content: { text },
          scoringConfig,
          options:
            type === "MULTIPLE_CHOICE"
              ? optionRows.map((v) => ({ content: { text: v } }))
              : [],
        }),
        token,
      );
      setText("");
      notify("บันทึกคำถามแล้ว");
      refresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : "เกิดข้อผิดพลาด", "error");
    }
  };
  return (
    <div className="two-col">
      <div className="stack">
        <section className="panel form-panel">
          <PanelTitle
            title="คลังคำถาม"
            subtitle="แยกคำถามตามหัวข้อหรือบทเรียน"
          />
          <form onSubmit={createBank} className="inline-form">
            <input
              required
              placeholder="เช่น บทที่ 1: พื้นฐาน"
              value={bankName}
              onChange={(e) => setBankName(e.target.value)}
            />
            <button className="secondary" disabled={!selectedCourse}>
              <Plus />
              สร้างคลัง
            </button>
          </form>
          <div className="bank-list">
            {banks.map((b) => (
              <button
                key={b.id}
                className={bankId === b.id ? "active" : ""}
                onClick={() => setBankId(b.id)}
              >
                <FileQuestion />
                <span>
                  <strong>{b.name}</strong>
                  <small>{b._count?.questions ?? 0} คำถาม</small>
                </span>
                <ChevronRight />
              </button>
            ))}
          </div>
        </section>
      </div>
      <section className="panel form-panel question-editor">
        <PanelTitle
          title="เขียนคำถามใหม่"
          subtitle="ข้อมูลเฉลยจะไม่ถูกส่งไปยังเครื่องสอบ"
        />
        <form onSubmit={createQuestion} className="form-grid">
          <label>
            ประเภท
            <select value={type} onChange={(e) => setType(e.target.value)}>
              <option value="MULTIPLE_CHOICE">Multiple choice</option>
              <option value="SHORT_ANSWER">Short answer</option>
              <option value="ESSAY">Essay</option>
              <option value="MATCHING">Matching</option>
            </select>
          </label>
          <label>
            คลัง
            <select
              required
              value={bankId}
              onChange={(e) => setBankId(e.target.value)}
            >
              {banks.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          <label className="full">
            คำถาม
            <textarea
              required
              rows={4}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="พิมพ์โจทย์คำถาม…"
            />
          </label>
          {type === "MULTIPLE_CHOICE" && (
            <label className="full">
              ตัวเลือก (หนึ่งบรรทัดต่อข้อ)
              <textarea
                rows={5}
                value={options}
                onChange={(e) => setOptions(e.target.value)}
              />
            </label>
          )}
          {type !== "ESSAY" && (
            <label className="full">
              {type === "MULTIPLE_CHOICE"
                ? "หมายเลขตัวเลือกที่ถูก (เริ่มที่ 1)"
                : "คำตอบที่ยอมรับ (คั่นด้วย comma)"}
              <input
                value={correct}
                onChange={(e) => setCorrect(e.target.value)}
              />
            </label>
          )}
          <div className="info-box full">
            <ShieldCheck />
            เฉลยเก็บใน scoringConfig ฝั่ง Server และถูกกรองออกจาก Student API
          </div>
          <button className="primary full" disabled={!bankId}>
            <Sparkles />
            บันทึกคำถาม
          </button>
        </form>
      </section>
    </div>
  );
}

function ExamBuilder({
  token,
  notify,
  refresh,
  banks,
  exams,
  selectedCourse,
  onSession,
}: Shared & { onSession: (s: Session) => void }) {
  const [title, setTitle] = useState("");
  const [duration, setDuration] = useState(60);
  const [examId, setExamId] = useState("");
  const [bankDetails, setBankDetails] = useState<Record<string, Question[]>>(
    {},
  );
  const [questionId, setQuestionId] = useState("");
  const selectedExam = exams.find((e) => e.id === examId);
  useEffect(() => {
    if (!examId && exams[0]) setExamId(exams[0].id);
  }, [exams]);
  useEffect(() => {
    (async () => {
      const all: Record<string, Question[]> = {};
      for (const bank of banks) {
        const r = await api<{ data: { questions: Question[] } }>(
          `/questions/banks/${bank.id}`,
          {},
          token,
        );
        all[bank.id] = r.data.questions;
      }
      setBankDetails(all);
    })().catch(() => {});
  }, [banks, token]);
  const questions = Object.entries(bankDetails).flatMap(([bankId, qs]) =>
    qs.map((q) => ({ ...q, bankId })),
  );
  const create = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const r = await api<{ data: Exam }>(
        "/exams",
        json({
          courseId: selectedCourse,
          title,
          durationMinutes: duration,
          settings: { allowBacktrack: true, shuffleQuestions: false },
        }),
        token,
      );
      setTitle("");
      setExamId(r.data.id);
      notify("สร้างข้อสอบ Draft แล้ว");
      refresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : "เกิดข้อผิดพลาด", "error");
    }
  };
  const add = async () => {
    if (!examId || !questionId) return;
    try {
      await api(
        `/exams/${examId}/questions`,
        json({
          questionId,
          points: 1,
          position: selectedExam?._count.questions ?? 0,
        }),
        token,
      );
      notify("เพิ่มคำถามเข้าชุดข้อสอบแล้ว");
      refresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : "เกิดข้อผิดพลาด", "error");
    }
  };
  const publish = async () => {
    try {
      await api(`/exams/${examId}/publish`, json({}), token);
      notify("เผยแพร่ข้อสอบแล้ว");
      refresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : "เกิดข้อผิดพลาด", "error");
    }
  };
  const session = async () => {
    try {
      const now = new Date();
      const r = await api<{ data: Session }>(
        `/exams/${examId}/sessions`,
        json({
          startsAt: new Date(now.getTime() - 60000).toISOString(),
          endsAt: new Date(now.getTime() + 2 * 3600000).toISOString(),
        }),
        token,
      );
      await api(
        `/exams/sessions/${r.data.id}/status`,
        patchJson({ status: "OPEN" }),
        token,
      );
      const opened = { ...r.data, status: "OPEN" };
      onSession(opened);
      notify(`เปิดห้องสอบแล้ว รหัส ${r.data.accessCode}`);
      refresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : "เกิดข้อผิดพลาด", "error");
    }
  };
  return (
    <div className="two-col">
      <div className="stack">
        <section className="panel form-panel">
          <PanelTitle
            title="สร้างชุดข้อสอบ"
            subtitle="เริ่มจาก Draft ก่อนเผยแพร่"
          />
          <form onSubmit={create} className="form-grid">
            <label className="full">
              ชื่อข้อสอบ
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="เช่น สอบกลางภาค 1/2569"
              />
            </label>
            <label className="full">
              ระยะเวลา (นาที)
              <input
                type="number"
                min="1"
                max="1440"
                value={duration}
                onChange={(e) => setDuration(Number(e.target.value))}
              />
            </label>
            <button className="primary full" disabled={!selectedCourse}>
              <Plus />
              สร้าง Draft
            </button>
          </form>
        </section>
        <section className="panel">
          <PanelTitle
            title="ชุดข้อสอบทั้งหมด"
            subtitle={`${exams.length} รายการ`}
          />
          <div className="bank-list">
            {exams.map((e) => (
              <button
                key={e.id}
                className={examId === e.id ? "active" : ""}
                onClick={() => setExamId(e.id)}
              >
                <ListChecks />
                <span>
                  <strong>{e.title}</strong>
                  <small>
                    {e._count.questions} ข้อ · {e.durationMinutes} นาที
                  </small>
                </span>
                <Status value={e.status} />
              </button>
            ))}
          </div>
        </section>
      </div>
      <section className="panel form-panel">
        <PanelTitle
          title={selectedExam?.title ?? "เลือกข้อสอบ"}
          subtitle={
            selectedExam
              ? `สถานะ ${selectedExam.status}`
              : "สร้างหรือเลือกข้อสอบด้านซ้าย"
          }
        />
        {selectedExam && (
          <>
            <div className="exam-summary">
              <div>
                <span>คำถาม</span>
                <strong>{selectedExam._count.questions}</strong>
              </div>
              <div>
                <span>เวลา</span>
                <strong>
                  {selectedExam.durationMinutes}
                  <small> นาที</small>
                </strong>
              </div>
              <div>
                <span>Sessions</span>
                <strong>{selectedExam._count.sessions}</strong>
              </div>
            </div>
            {selectedExam.status === "DRAFT" ? (
              <>
                <label>
                  เลือกคำถาม
                  <select
                    value={questionId}
                    onChange={(e) => setQuestionId(e.target.value)}
                  >
                    <option value="">เลือกจากคลังคำถาม</option>
                    {questions.map((q) => (
                      <option key={q.id} value={q.id}>
                        {q.versions[0]?.content.text ?? q.id} · {q.type}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  className="secondary full-width"
                  disabled={!questionId}
                  onClick={add}
                >
                  <Plus />
                  เพิ่มคำถามเข้าชุด
                </button>
                <div className="divider" />
                <button
                  className="primary full-width"
                  disabled={!selectedExam._count.questions}
                  onClick={publish}
                >
                  <ShieldCheck />
                  เผยแพร่ข้อสอบ
                </button>
              </>
            ) : (
              <>
                <div className="published-box">
                  <Check />
                  ข้อสอบถูก freeze แล้ว การแก้คำถามภายหลังจะไม่เปลี่ยนชุดนี้
                </div>
                <button className="primary full-width" onClick={session}>
                  <Activity />
                  เปิดห้องสอบทดสอบ 2 ชั่วโมง
                </button>
                {selectedExam.sessions.map((s) => (
                  <div className="session-row" key={s.id}>
                    <span className="pulse" />
                    <div>
                      <strong>{s.status}</strong>
                      <small>
                        {new Date(s.startsAt).toLocaleString("th-TH")}
                      </small>
                    </div>
                    <code>{s.id.slice(0, 8)}</code>
                  </div>
                ))}
              </>
            )}
          </>
        )}
      </section>
    </div>
  );
}

function StudentLab({
  token: adminToken,
  notify,
  lastSession,
}: {
  token: string;
  notify: (t: string, type?: "success" | "error") => void;
  lastSession: Session | null;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [sessionId, setSessionId] = useState(lastSession?.id ?? "");
  const [code, setCode] = useState(lastSession?.accessCode ?? "");
  const [studentToken, setStudentToken] = useState("");
  const [attempt, setAttempt] = useState<any>(null);
  const [paper, setPaper] = useState<any>(null);
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [seq, setSeq] = useState(0);
  useEffect(() => {
    if (lastSession) {
      setSessionId(lastSession.id);
      setCode(lastSession.accessCode ?? "");
    }
  }, [lastSession]);
  const join = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const auth = await api<{ data: { accessToken: string } }>(
        "/auth/login",
        json({ identifier: email, password }),
      );
      setStudentToken(auth.data.accessToken);
      const joined = await api<{ data: any }>(
        "/attempts/join",
        json({ sessionId, accessCode: code }),
        auth.data.accessToken,
      );
      setAttempt(joined.data);
      const p = await api<{ data: any }>(
        `/attempts/${joined.data.id}/paper`,
        {},
        auth.data.accessToken,
      );
      setPaper(p.data);
      notify("เข้าสู่ห้องสอบสำเร็จ");
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "เข้าห้องสอบไม่สำเร็จ",
        "error",
      );
    }
  };
  const save = async (qid: string, value: unknown) => {
    const next = seq + 1;
    setAnswers((v) => ({ ...v, [qid]: value }));
    try {
      await api(
        `/attempts/${attempt.id}/answers/${qid}`,
        putJson({
          sequence: next,
          idempotencyKey: crypto.randomUUID(),
          payload: value,
        }),
        studentToken,
      );
      setSeq(next);
      notify("บันทึกคำตอบแล้ว");
    } catch (err) {
      notify(err instanceof Error ? err.message : "บันทึกไม่สำเร็จ", "error");
    }
  };
  const submit = async () => {
    if (!confirm("ยืนยันส่งข้อสอบ? หลังส่งแล้วจะแก้ไขไม่ได้")) return;
    try {
      await api(`/attempts/${attempt.id}/submit`, json({}), studentToken);
      setAttempt({ ...attempt, status: "SUBMITTED" });
      notify("ส่งข้อสอบเรียบร้อย");
    } catch (err) {
      notify(err instanceof Error ? err.message : "ส่งไม่สำเร็จ", "error");
    }
  };
  if (paper)
    return (
      <section className="exam-paper">
        <div className="paper-head">
          <div>
            <span className="eyebrow">STUDENT PREVIEW</span>
            <h2>{paper.exam.title}</h2>
            <p>
              {paper.exam.questions.length} ข้อ · Attempt {attempt.status}
            </p>
          </div>
          <div className="timer">
            <Clock3 />
            เวลาถึง{" "}
            {new Date(paper.attempt.deadlineAt).toLocaleTimeString("th-TH", {
              hour: "2-digit",
              minute: "2-digit",
            })}
          </div>
        </div>
        {paper.exam.questions.map((q: any, i: number) => (
          <article className="question-card" key={q.id}>
            <div className="question-number">
              {String(i + 1).padStart(2, "0")}
            </div>
            <div className="question-body">
              <span className="question-type">
                {q.type.replaceAll("_", " ")}
              </span>
              <h3>{q.content?.text}</h3>
              {q.content?.imageUrl && (
                <img className="question-media" src={q.content.imageUrl} alt={`รูปประกอบคำถามข้อ ${i + 1}`} />
              )}
              {q.type === "MULTIPLE_CHOICE" ? (
                <div className="choices">
                  {q.options.map((o: any) => (
                    <label
                      key={o.id}
                      className={
                        (answers[q.id] as any)?.selectedOptionIds?.includes(
                          o.id,
                        )
                          ? "checked"
                          : ""
                      }
                    >
                      <input
                        type="radio"
                        name={q.id}
                        disabled={attempt.status === "SUBMITTED"}
                        onChange={() =>
                          void save(q.id, { selectedOptionIds: [o.id] })
                        }
                      />
                      <span className="option-content">
                        {o.content?.text && <span>{o.content.text}</span>}
                        {o.content?.imageUrl && <img src={o.content.imageUrl} alt="รูปตัวเลือก" />}
                      </span>
                    </label>
                  ))}
                </div>
              ) : (
                <textarea
                  disabled={attempt.status === "SUBMITTED"}
                  rows={5}
                  placeholder="พิมพ์คำตอบ…"
                  onBlur={(e) => void save(q.id, { text: e.target.value })}
                />
              )}
            </div>
            <span className="points">{q.points} คะแนน</span>
          </article>
        ))}
        <button
          className="submit-exam"
          disabled={attempt.status === "SUBMITTED"}
          onClick={submit}
        >
          {attempt.status === "SUBMITTED" ? (
            <>
              <Check />
              ส่งข้อสอบแล้ว
            </>
          ) : (
            <>
              ส่งข้อสอบทั้งหมด <ArrowRight />
            </>
          )}
        </button>
      </section>
    );
  return (
    <div className="student-lab">
      <section>
        <span className="secure-pill">
          <GraduationCap size={15} /> STUDENT SIMULATOR
        </span>
        <h2>ทดลอง flow ผู้เข้าสอบ</h2>
        <p>
          ใช้บัญชี Student ที่สร้างและลงทะเบียนในรายวิชาแล้ว
          ระบบจะโหลดเฉพาะโจทย์และไม่ส่ง scoring key มาที่หน้านี้
        </p>
        <div className="lab-steps">
          <Readiness done={!!lastSession} text="สร้างและเปิด Session" />
          <Readiness done={!!studentToken} text="ยืนยันตัวตนนักเรียน" />
          <Readiness done={!!attempt} text="เริ่ม Attempt" />
        </div>
      </section>
      <form className="panel form-panel" onSubmit={join}>
        <PanelTitle
          title="เข้าห้องสอบ"
          subtitle="กรอกบัญชีนักเรียนและรหัสห้อง"
        />
        <label>
          อีเมลนักเรียน
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label>
          รหัสผ่าน
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <label>
          Session ID
          <input
            required
            value={sessionId}
            onChange={(e) => setSessionId(e.target.value)}
          />
        </label>
        <label>
          Access code
          <input
            required
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        </label>
        <button className="primary large">
          เริ่มทำข้อสอบ <ArrowRight />
        </button>
      </form>
    </div>
  );
}

function Nav({
  icon,
  label,
  active,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button className={active ? "active" : ""} onClick={onClick}>
      {icon}
      <span>{label}</span>
      {active && <i />}
    </button>
  );
}
function Metric({
  icon,
  value,
  label,
  tone,
}: {
  icon: ReactNode;
  value: number;
  label: string;
  tone: string;
}) {
  return (
    <div className="metric">
      <div className={`metric-icon ${tone}`}>{icon}</div>
      <div>
        <strong>{value}</strong>
        <span>{label}</span>
      </div>
    </div>
  );
}
function PanelTitle({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="panel-title">
      <div>
        <h3>{title}</h3>
        <p>{subtitle}</p>
      </div>
    </div>
  );
}
function Status({ value }: { value?: string }) {
  return (
    <span className={`status ${(value ?? "").toLowerCase()}`}>
      {(value ?? "—").replaceAll("_", " ")}
    </span>
  );
}
function Empty({ text }: { text: string }) {
  return (
    <div className="empty">
      <FileQuestion />
      <span>{text}</span>
    </div>
  );
}
function Readiness({ done, text }: { done: boolean; text: string }) {
  return (
    <div className={`readiness ${done ? "done" : ""}`}>
      <span>{done ? <Check /> : <Clock3 />}</span>
      <strong>{text}</strong>
      <small>{done ? "พร้อม" : "รอดำเนินการ"}</small>
    </div>
  );
}

export default App;
