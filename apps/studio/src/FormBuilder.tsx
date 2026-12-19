import { useEffect, useMemo, useState, type ClipboardEvent, type FormEvent, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BarChart3,
  Check,
  ChevronRight,
  Copy,
  Eye,
  FilePlus2,
  GripVertical,
  Layers3,
  ListPlus,
  Plus,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  RefreshCw,
  Settings2,
  Shuffle,
  Trash2,
  Square,
  X,
} from "lucide-react";
import { api, json, patchJson, putJson } from "./api";
import type { Bank, Exam, Session } from "./types";

type Notify = (text: string, type?: "success" | "error") => void;
type Props = {
  token: string;
  notify: Notify;
  refresh: () => void;
  banks: Bank[];
  exams: Exam[];
  selectedCourse: string;
};
type Option = { id: string; content: { text?: string; imageUrl?: string }; position: number };
type ExamItem = {
  questionId: string;
  position: number;
  points: string | number;
  question: {
    id: string;
    type: string;
    options: Option[];
    versions: Array<{
      version: number;
      content: { text?: string; imageUrl?: string };
      scoringConfig: Record<string, unknown>;
    }>;
  };
};
type Section = {
  id: string;
  title: string;
  description: string;
  startPosition: number;
};
type Detail = Exam & {
  settings: Record<string, unknown>;
  questions: ExamItem[];
};
type TrashedExam = Exam & { deletedAt: string };
type ProgressReport = {
  summary: { enrolled: number; started: number; submitted: number; inProgress: number; averageProgress: number; averageScore: number };
  exam: { maxScore: number; questionCount: number };
  students: Array<{ student: { id: string; displayName: string; email: string; username: string }; status: string; sessionStatus: string | null; answered: number; questionCount: number; progressPercent: number; score: number; maxScore: number; scorePercent: number; gradeStatus: string; startedAt: string | null; submittedAt: string | null }>;
};
type QuestionHistoryAction = { kind: "ADD" | "REMOVE"; questionId: string; points: number; position: number };

const typeLabels: Record<string, string> = {
  MULTIPLE_CHOICE: "ตัวเลือก",
  SHORT_ANSWER: "คำตอบสั้น",
  ESSAY: "คำตอบยาว",
  MATCHING: "จับคู่",
};

export default function FormBuilder({
  token,
  notify,
  refresh,
  banks,
  exams,
  selectedCourse,
}: Props) {
  const [examId, setExamId] = useState("");
  const [detail, setDetail] = useState<Detail | null>(null);
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState("แบบทดสอบใหม่");
  const [duration, setDuration] = useState(60);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const [questionType, setQuestionType] = useState("MULTIPLE_CHOICE");
  const [questionText, setQuestionText] = useState("");
  const [editingQuestionId, setEditingQuestionId] = useState("");
  const [questionImage, setQuestionImage] = useState("");
  const [options, setOptions] = useState(["ตัวเลือก 1", "ตัวเลือก 2"]);
  const [optionImages, setOptionImages] = useState(["", ""]);
  const [imageUploading, setImageUploading] = useState<string | null>(null);
  const [correct, setCorrect] = useState(0);
  const [points, setPoints] = useState(1);
  const [sectionTitle, setSectionTitle] = useState("");
  const [showTrash, setShowTrash] = useState(false);
  const [trashed, setTrashed] = useState<TrashedExam[]>([]);
  const [progress, setProgress] = useState<ProgressReport | null>(null);
  const [progressLoading, setProgressLoading] = useState(false);
  const [sessionHistoryOpen, setSessionHistoryOpen] = useState(false);
  const [undoStack, setUndoStack] = useState<QuestionHistoryAction[]>([]);
  const [redoStack, setRedoStack] = useState<QuestionHistoryAction[]>([]);

  const load = async (id: string) => {
    if (!id) return;
    const result = await api<{ data: Detail }>(`/exams/${id}`, {}, token);
    setDetail(result.data);
  };
  const loadTrash = async () => {
    const result = await api<{ data: TrashedExam[] }>(`/exams/trash?courseId=${selectedCourse}`, {}, token);
    setTrashed(result.data);
  };
  const loadProgress = async (id = detail?.id) => {
    if (!id) return;
    setProgressLoading(true);
    try { const result = await api<{ data: ProgressReport }>(`/exams/${id}/progress`, {}, token); setProgress(result.data); }
    catch (err) { notify(message(err), "error"); }
    finally { setProgressLoading(false); }
  };
  useEffect(() => {
    if (!detail || detail.status === "DRAFT") { setProgress(null); return; }
    void loadProgress(detail.id);
    const timer = window.setInterval(() => void loadProgress(detail.id), 15000);
    return () => window.clearInterval(timer);
  }, [detail?.id, detail?.status]);
  useEffect(() => {
    const currentStillExists = exams.some((exam) => exam.id === examId);
    const next = currentStillExists ? examId : exams[0]?.id || "";
    if (next) {
      if (next !== examId) {
        resetQuestionEditor();
        setUndoStack([]);
        setRedoStack([]);
        setSectionTitle("");
        setSessionHistoryOpen(false);
      }
      setExamId(next);
      void load(next);
    } else {
      setDetail(null);
      setCreating(true);
    }
  }, [exams]);
  const settings = (detail?.settings ?? {}) as {
    shuffleQuestions?: boolean;
    shuffleOptions?: boolean;
    description?: string;
    sections?: Section[];
  };
  const sections = settings.sections ?? [];
  const activeSession = detail?.sessions?.find((session) => ["SCHEDULED", "OPEN", "PAUSED"].includes(session.status));

  const createExam = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedCourse) return;
    setBusy(true);
    try {
      const result = await api<{ data: Exam }>(
        "/exams",
        json({
          courseId: selectedCourse,
          title: newTitle,
          durationMinutes: duration,
          settings: {
            shuffleQuestions: false,
            shuffleOptions: false,
            description: "",
            sections: [],
          },
        }),
        token,
      );
      setExamId(result.data.id);
      setCreating(false);
      resetQuestionEditor();
      setUndoStack([]);
      setRedoStack([]);
      setSectionTitle("");
      setPreview(false);
      notify("สร้างแบบทดสอบแล้ว เริ่มเพิ่มคำถามได้เลย");
      refresh();
      await load(result.data.id);
    } catch (err) {
      notify(message(err), "error");
    } finally {
      setBusy(false);
    }
  };
  const saveSettings = async (next: Record<string, unknown>) => {
    if (!detail) return;
    setBusy(true);
    try {
      await api(
        `/exams/${detail.id}`,
        patchJson({ settings: { ...settings, ...next } }),
        token,
      );
      setDetail({ ...detail, settings: { ...settings, ...next } });
      notify("บันทึกการตั้งค่าแล้ว");
    } catch (err) {
      notify(message(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const ensureBank = async () => {
    if (banks[0]) return banks[0].id;
    const result = await api<{ data: Bank }>(
      "/questions/banks",
      json({
        courseId: selectedCourse,
        name: `${detail?.title ?? "ข้อสอบ"} · คำถาม`,
      }),
      token,
    );
    refresh();
    return result.data.id;
  };
  const pasteImage = async (
    event: ClipboardEvent<HTMLElement>,
    target: "question" | number,
  ) => {
    const file = Array.from(event.clipboardData.items)
      .find((item) => item.type.startsWith("image/"))
      ?.getAsFile();
    if (!file) return;
    event.preventDefault();
    if (file.size > 5 * 1024 * 1024) {
      notify("รูปภาพต้องมีขนาดไม่เกิน 5 MB", "error");
      return;
    }
    const uploadKey = target === "question" ? "question" : `option-${target}`;
    setImageUploading(uploadKey);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("อ่านรูปภาพไม่สำเร็จ"));
        reader.readAsDataURL(file);
      });
      const result = await api<{ data: { url: string } }>(
        "/media/images",
        json({ dataUrl }),
        token,
      );
      if (target === "question") setQuestionImage(result.data.url);
      else setOptionImages((current) => current.map((url, index) => index === target ? result.data.url : url));
      notify("วางรูปภาพแล้ว");
    } catch (err) {
      notify(message(err), "error");
    } finally {
      setImageUploading(null);
    }
  };
  const resetQuestionEditor = () => {
    setEditingQuestionId("");
    setQuestionType("MULTIPLE_CHOICE");
    setQuestionText("");
    setQuestionImage("");
    setOptions(["ตัวเลือก 1", "ตัวเลือก 2"]);
    setOptionImages(["", ""]);
    setCorrect(0);
    setPoints(1);
  };
  const editQuestion = (row: ExamItem) => {
    const version = row.question.versions[0];
    const correctPositions = Array.isArray(version?.scoringConfig.correctPositions)
      ? version.scoringConfig.correctPositions as number[]
      : [0];
    setEditingQuestionId(row.questionId);
    setQuestionType(row.question.type);
    setQuestionText(version?.content.text ?? "");
    setQuestionImage(version?.content.imageUrl ?? "");
    setOptions(row.question.options.length ? row.question.options.map((option) => option.content.text ?? "") : ["ตัวเลือก 1", "ตัวเลือก 2"]);
    setOptionImages(row.question.options.length ? row.question.options.map((option) => option.content.imageUrl ?? "") : ["", ""]);
    setCorrect(correctPositions[0] ?? 0);
    setPoints(Number(row.points));
    window.setTimeout(() => document.getElementById("question-composer")?.scrollIntoView({ behavior: "smooth", block: "center" }), 0);
  };
  const addQuestion = async (e: FormEvent) => {
    e.preventDefault();
    if (!detail || (!questionText.trim() && !questionImage)) return;
    setBusy(true);
    try {
      let scoringConfig: Record<string, unknown> = { manualGrading: true };
      const populatedOptions = options
        .map((text, index) => ({ text: text.trim(), imageUrl: optionImages[index], originalIndex: index }))
        .filter((option) => option.text || option.imageUrl);
      if (questionType === "MULTIPLE_CHOICE")
        scoringConfig = { correctPositions: [Math.max(0, populatedOptions.findIndex((option) => option.originalIndex === correct))], multiple: false };
      if (questionType === "SHORT_ANSWER")
        scoringConfig = {
          acceptedAnswers: [],
          caseSensitive: false,
          manualReview: true,
        };
      const questionPayload = {
          type: questionType,
          content: { text: questionText.trim(), ...(questionImage ? { imageUrl: questionImage } : {}) },
          scoringConfig,
          options:
            questionType === "MULTIPLE_CHOICE"
              ? populatedOptions.map(({ text, imageUrl }) => ({ content: { text, ...(imageUrl ? { imageUrl } : {}) } }))
              : [],
      };
      if (editingQuestionId) {
        await api(`/exams/${detail.id}/questions/${editingQuestionId}`, patchJson({ ...questionPayload, points }), token);
        notify("บันทึกการแก้ไขคำถามแล้ว");
      } else {
        const bankId = await ensureBank();
        const created = await api<{ data: { id: string } }>(
          `/questions/banks/${bankId}/questions`,
          json({ ...questionPayload, tags: [] }),
          token,
        );
        await api(
          `/exams/${detail.id}/questions`,
          json({ questionId: created.data.id, points, position: detail.questions.length }),
          token,
        );
        setUndoStack((stack) => [...stack, { kind: "ADD", questionId: created.data.id, points, position: detail.questions.length }]);
        setRedoStack([]);
        notify("เพิ่มคำถามแล้ว");
      }
      resetQuestionEditor();
      await load(detail.id);
      refresh();
    } catch (err) {
      notify(message(err), "error");
    } finally {
      setBusy(false);
    }
  };
  const reorder = async (index: number, direction: -1 | 1) => {
    if (!detail) return;
    const target = index + direction;
    if (target < 0 || target >= detail.questions.length) return;
    const rows = [...detail.questions];
    [rows[index], rows[target]] = [rows[target]!, rows[index]!];
    setDetail({
      ...detail,
      questions: rows.map((row, position) => ({ ...row, position })),
    });
    try {
      await api(
        `/exams/${detail.id}/questions/order`,
        putJson({ questionIds: rows.map((row) => row.questionId) }),
        token,
      );
    } catch (err) {
      notify(message(err), "error");
      await load(detail.id);
    }
  };
  const remove = async (questionId: string) => {
    if (!detail || !confirm("นำคำถามนี้ออกจากชุดข้อสอบ?")) return;
    const removed = detail.questions.find((row) => row.questionId === questionId);
    if (!removed) return;
    try {
      await api(
        `/exams/${detail.id}/questions/${questionId}`,
        { method: "DELETE" },
        token,
      );
      setUndoStack((stack) => [...stack, { kind: "REMOVE", questionId, points: Number(removed.points), position: removed.position }]);
      setRedoStack([]);
      notify("นำคำถามออกแล้ว");
      await load(detail.id);
      refresh();
    } catch (err) {
      notify(message(err), "error");
    }
  };
  const restoreQuestionLink = async (action: QuestionHistoryAction) => {
    if (!detail) return;
    await api(`/exams/${detail.id}/questions`, json({ questionId: action.questionId, points: action.points, position: detail.questions.length }), token);
    const ids = detail.questions.map((row) => row.questionId);
    ids.splice(Math.min(action.position, ids.length), 0, action.questionId);
    if (ids.length > 1) await api(`/exams/${detail.id}/questions/order`, putJson({ questionIds: ids }), token);
  };
  const runHistoryAction = async (direction: "undo" | "redo") => {
    if (!detail || busy) return;
    const source = direction === "undo" ? undoStack : redoStack;
    const action = source[source.length - 1];
    if (!action) return;
    setBusy(true);
    try {
      const shouldRemove = direction === "undo" ? action.kind === "ADD" : action.kind === "REMOVE";
      if (shouldRemove) await api(`/exams/${detail.id}/questions/${action.questionId}`, { method: "DELETE" }, token);
      else await restoreQuestionLink(action);
      if (direction === "undo") {
        setUndoStack((stack) => stack.slice(0, -1));
        setRedoStack((stack) => [...stack, action]);
      } else {
        setRedoStack((stack) => stack.slice(0, -1));
        setUndoStack((stack) => [...stack, action]);
      }
      notify(`${direction === "undo" ? "ย้อนกลับ" : "ทำซ้ำ"}${action.kind === "ADD" ? "การเพิ่มคำถาม" : "การลบคำถาม"}แล้ว`);
      await load(detail.id);
      refresh();
    } catch (err) { notify(message(err), "error"); }
    finally { setBusy(false); }
  };
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.matches("input, textarea, select, [contenteditable='true']")) return;
      if (!(event.ctrlKey || event.metaKey)) return;
      const isUndo = event.key.toLowerCase() === "z" && !event.shiftKey;
      const isRedo = event.key.toLowerCase() === "y" || (event.key.toLowerCase() === "z" && event.shiftKey);
      if (!isUndo && !isRedo) return;
      event.preventDefault();
      void runHistoryAction(isUndo ? "undo" : "redo");
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [detail, busy, undoStack, redoStack]);
  const addSection = async () => {
    if (!detail || !sectionTitle.trim()) return;
    const next = [
      ...sections,
      {
        id: crypto.randomUUID(),
        title: sectionTitle,
        description: "",
        startPosition: detail.questions.length,
      },
    ];
    setSectionTitle("");
    await saveSettings({ sections: next });
  };
  const publish = async () => {
    if (!detail) return;
    try {
      await api(`/exams/${detail.id}/publish`, json({}), token);
      notify("เผยแพร่ข้อสอบแล้ว");
      await load(detail.id);
      refresh();
    } catch (err) {
      notify(message(err), "error");
    }
  };
  const unpublish = async () => {
    if (!detail || !confirm(`หยุดเผยแพร่ “${detail.title}”? นักศึกษาจะไม่สามารถเปิดห้องสอบใหม่ได้จนกว่าจะเผยแพร่อีกครั้ง`)) return;
    try {
      await api(`/exams/${detail.id}/unpublish`, json({}), token);
      notify("หยุดเผยแพร่ข้อสอบแล้ว สามารถกลับไปแก้ไขได้");
      await load(detail.id);
      refresh();
    } catch (err) { notify(message(err), "error"); }
  };
  const moveToTrash = async () => {
    if (!detail || !confirm(`ย้าย “${detail.title}” ไปถังขยะ?`)) return;
    try { await api(`/exams/${detail.id}`, { method: "DELETE" }, token); setDetail(null); setExamId(""); notify("ย้ายข้อสอบไปถังขยะแล้ว"); refresh(); }
    catch (err) { notify(message(err), "error"); }
  };
  const restore = async (id: string) => {
    try { await api(`/exams/${id}/restore`, json({}), token); notify("กู้คืนข้อสอบแล้ว"); await loadTrash(); refresh(); }
    catch (err) { notify(message(err), "error"); }
  };
  const permanentDelete = async (exam: TrashedExam) => {
    if (!confirm(`ลบ “${exam.title}” ถาวร? การกระทำนี้กู้คืนไม่ได้`)) return;
    try { await api(`/exams/trash/${exam.id}`, { method: "DELETE" }, token); notify("ลบข้อสอบถาวรแล้ว"); await loadTrash(); }
    catch (err) { notify(message(err), "error"); }
  };
  const setSessionStatus = async (sessionId: string, status: "OPEN" | "PAUSED" | "CLOSED") => {
    if (!detail) return;
    try { await api(`/exams/sessions/${sessionId}/status`, patchJson({ status }), token); notify(status === "PAUSED" ? "หยุดการสอบชั่วคราวแล้ว" : status === "OPEN" ? "เปิดการสอบต่อแล้ว" : "ปิดการสอบแล้ว"); await load(detail.id); refresh(); }
    catch (err) { notify(message(err), "error"); }
  };
  const createSession = async () => {
    if (!detail) return;
    const now = new Date();
    try {
      const result = await api<{ data: Session }>(`/exams/${detail.id}/sessions`, json({ startsAt: new Date(now.getTime() - 60000).toISOString(), endsAt: new Date(now.getTime() + detail.durationMinutes * 60000 + 3600000).toISOString() }), token);
      await api(`/exams/sessions/${result.data.id}/status`, patchJson({ status: "OPEN" }), token);
      notify(`เปิดห้องสอบแล้ว รหัส ${result.data.accessCode}`); await load(detail.id); refresh();
    } catch (err) { notify(message(err), "error"); }
  };

  if (!selectedCourse)
    return (
      <div className="builder-empty">
        <FilePlus2 />
        <h2>เลือกรายวิชาก่อน</h2>
        <p>เลือกหรือสร้างรายวิชาจากหน้า “ภาพรวม” แล้วกลับมาสร้างข้อสอบ</p>
      </div>
    );
  return (
    <div className="form-builder">
      <aside className="forms-list">
        <button className="new-form" onClick={() => { setShowTrash(false); setCreating(true); setExamId(""); setDetail(null); resetQuestionEditor(); setUndoStack([]); setRedoStack([]); setSectionTitle(""); setPreview(false); }}>
          <Plus />
          สร้างข้อสอบใหม่
        </button>
        <button className={`trash-toggle ${showTrash ? "active" : ""}`} onClick={() => { const next = !showTrash; setShowTrash(next); if (next) void loadTrash(); }}><Trash2/>ถังขยะ</button>
        <span className="mini-label">ข้อสอบในรายวิชา</span>
        {exams.map((exam) => (
          <button
            className={`form-list-item ${examId === exam.id && !creating ? "active" : ""}`}
            key={exam.id}
            onClick={() => {
              setShowTrash(false);
              setCreating(false);
              resetQuestionEditor();
              setUndoStack([]);
              setRedoStack([]);
              setSectionTitle("");
              setPreview(false);
              setSessionHistoryOpen(false);
              setExamId(exam.id);
              void load(exam.id);
            }}
          >
            <span className="form-doc">
              <ListPlus />
            </span>
            <span>
              <strong>{exam.title}</strong>
              <small>
                {exam._count.questions} คำถาม · {exam.status}
              </small>
            </span>
            <ChevronRight />
          </button>
        ))}
      </aside>
      <section className="builder-workspace">
        {showTrash ? (
          <div className="trash-workspace"><div className="trash-heading"><div><span className="eyebrow">RECYCLE BIN</span><h2>ถังขยะข้อสอบ</h2><p>กู้คืนข้อสอบ หรือลบออกจากระบบอย่างถาวร</p></div><Trash2/></div>{trashed.length ? <div className="trash-list">{trashed.map(exam => <article key={exam.id}><span className="form-doc"><ListPlus/></span><div><strong>{exam.title}</strong><small>{exam._count.questions} คำถาม · ลบเมื่อ {new Date(exam.deletedAt).toLocaleString("th-TH")}</small></div><button className="restore-btn" onClick={() => void restore(exam.id)}><RotateCcw/>กู้คืน</button><button className="delete-forever" onClick={() => void permanentDelete(exam)}><Trash2/>ลบถาวร</button></article>)}</div> : <div className="empty-trash"><Trash2/><h3>ถังขยะว่าง</h3><p>ข้อสอบที่ลบจะมาอยู่ที่นี่</p></div>}</div>
        ) : creating ? (
          <form className="new-exam-card" onSubmit={createExam}>
            <div className="new-exam-icon">
              <FilePlus2 />
            </div>
            <span className="eyebrow">NEW FORM</span>
            <h2>สร้างข้อสอบใหม่</h2>
            <p>ตั้งชื่อก่อน แล้วเพิ่มคำถามได้ทันทีในหน้าเดียว</p>
            <label>
              ชื่อข้อสอบ
              <input
                autoFocus
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
              />
            </label>
            <label>
              ระยะเวลาสอบ (นาที)
              <input
                type="number"
                min="1"
                max="1440"
                value={duration}
                onChange={(e) => setDuration(Number(e.target.value))}
              />
            </label>
            <button className="primary large" disabled={busy}>
              สร้างและเริ่มเขียนข้อสอบ <ArrowRight />
            </button>
          </form>
        ) : (
          detail && (
            <>
              <div className="builder-topbar">
                <div className="save-state">
                  <span />
                  <span>บันทึกแล้ว</span>
                </div>
                <div className="builder-actions">
                  {detail.status === "DRAFT" && <div className="history-actions"><button disabled={!undoStack.length || busy} onClick={() => void runHistoryAction("undo")} title="ย้อนกลับ (Ctrl+Z)"><RotateCcw/></button><button className="redo" disabled={!redoStack.length || busy} onClick={() => void runHistoryAction("redo")} title="ทำซ้ำ (Ctrl+Y หรือ Ctrl+Shift+Z)"><RotateCcw/></button></div>}
                  <button className="danger-ghost" onClick={() => void moveToTrash()}><Trash2/>ลบข้อสอบ</button>
                  <button
                    className="ghost-btn"
                    onClick={() => setPreview(true)}
                  >
                    <Eye />
                    ทดลอง Preview
                  </button>
                  {detail.status === "DRAFT" ? (
                    <button
                      className="publish-btn"
                      disabled={!detail.questions.length}
                      onClick={publish}
                    >
                      <Check />
                      เผยแพร่
                    </button>
                  ) : (
                    <button className="unpublish-btn" onClick={() => void unpublish()}>
                      <Pause />
                      หยุดเผยแพร่
                    </button>
                  )}
                </div>
              </div>
              {detail.status !== "DRAFT" && <div className="session-control">
                <div className="session-control-head"><div><span className="eyebrow">EXAM ROOM CONTROL</span><h3>ควบคุมห้องสอบ</h3></div>{!activeSession&&<button className="primary" onClick={() => void createSession()}><Play/>{detail.sessions?.length ? "เปิดสอบรอบใหม่" : "เปิดห้องสอบ"}</button>}</div>
                {activeSession ? <div className="live-session"><span className={`session-dot ${activeSession.status.toLowerCase()}`}/><div><strong>{activeSession.status === "OPEN" ? "กำลังเปิดสอบ" : activeSession.status === "PAUSED" ? "หยุดสอบชั่วคราว" : "รอเปิดสอบ"}</strong><small>เริ่ม {new Date(activeSession.startsAt).toLocaleString("th-TH")}</small></div><div className="session-buttons">{activeSession.status === "OPEN"&&<button className="pause-btn" onClick={()=>void setSessionStatus(activeSession.id,"PAUSED")}><Pause/>หยุดชั่วคราว</button>}{activeSession.status === "PAUSED"&&<button className="resume-btn" onClick={()=>void setSessionStatus(activeSession.id,"OPEN")}><Play/>เปิดต่อ</button>}<button className="close-session" onClick={()=>void setSessionStatus(activeSession.id,"CLOSED")}><Square/>ปิดการสอบ</button></div></div> : <p className="no-sessions">ไม่มีห้องสอบที่กำลังเปิด สามารถเปิดสอบรอบใหม่ได้</p>}
                {!!detail.sessions?.length && <div className={`session-history ${sessionHistoryOpen ? "open" : ""}`}><button type="button" className="session-history-title" aria-expanded={sessionHistoryOpen} onClick={()=>setSessionHistoryOpen(!sessionHistoryOpen)}><ListPlus/><strong>ประวัติการเปิดสอบ</strong><span>{detail.sessions.length} รอบ</span><ChevronRight/></button>{sessionHistoryOpen&&<div className="session-history-rows">{detail.sessions.map((session,index)=><div className="session-history-row" key={session.id}><b>รอบที่ {detail.sessions.length-index}</b><span><small>เปิด</small>{new Date(session.startsAt).toLocaleString("th-TH")}</span><span><small>{session.status === "CLOSED" ? "ปิด" : "กำหนดปิด"}</small>{new Date(session.endsAt).toLocaleString("th-TH")}</span><em className={`history-status ${session.status.toLowerCase()}`}>{session.status === "OPEN" ? "กำลังสอบ" : session.status === "PAUSED" ? "หยุดชั่วคราว" : session.status === "CLOSED" ? "ปิดแล้ว" : "รอเปิด"}</em></div>)}</div>}</div>}
              </div>}
              <div className="form-canvas">
                <header className="form-cover">
                  <div className="cover-strip" />
                  <input
                    className="title-input"
                    value={detail.title}
                    disabled={detail.status !== "DRAFT"}
                    onBlur={(e) => {
                      if (e.target.value !== detail.title)
                        void api(
                          `/exams/${detail.id}`,
                          patchJson({ title: e.target.value }),
                          token,
                        ).then(() => load(detail.id));
                    }}
                    onChange={(e) =>
                      setDetail({ ...detail, title: e.target.value })
                    }
                  />
                  <textarea
                    placeholder="คำอธิบายแบบทดสอบ (ไม่บังคับ)"
                    value={settings.description ?? ""}
                    disabled={detail.status !== "DRAFT"}
                    onChange={(e) =>
                      setDetail({
                        ...detail,
                        settings: { ...settings, description: e.target.value },
                      })
                    }
                    onBlur={(e) =>
                      void saveSettings({ description: e.target.value })
                    }
                  />
                  <div className="cover-meta">
                    <span>{detail.questions.length} คำถาม</span>
                    <span>·</span>
                    <span>{detail.durationMinutes} นาที</span>
                  </div>
                </header>
                <div className="form-settings">
                  <span>
                    <Settings2 />
                    การตั้งค่า
                  </span>
                  <Toggle
                    label="สลับลำดับคำถาม"
                    icon={<Shuffle />}
                    checked={!!settings.shuffleQuestions}
                    disabled={detail.status !== "DRAFT"}
                    onChange={(value) =>
                      void saveSettings({ shuffleQuestions: value })
                    }
                  />
                  <Toggle
                    label="สลับตัวเลือก"
                    icon={<Shuffle />}
                    checked={!!settings.shuffleOptions}
                    disabled={detail.status !== "DRAFT"}
                    onChange={(value) =>
                      void saveSettings({ shuffleOptions: value })
                    }
                  />
                </div>
                {detail.questions.map((row, index) => (
                  <div key={row.questionId}>
                    {sections
                      .filter((s) => s.startPosition === index)
                      .map((section) => (
                        <SectionCard
                          key={section.id}
                          section={section}
                          index={sections.indexOf(section) + 1}
                        />
                      ))}
                    <QuestionCard
                      row={row}
                      index={index}
                      editable={detail.status === "DRAFT"}
                      onUp={() => void reorder(index, -1)}
                      onDown={() => void reorder(index, 1)}
                      onEdit={() => editQuestion(row)}
                      onRemove={() => void remove(row.questionId)}
                    />
                  </div>
                ))}
                {sections
                  .filter((s) => s.startPosition >= detail.questions.length)
                  .map((section) => (
                    <SectionCard
                      key={section.id}
                      section={section}
                      index={sections.indexOf(section) + 1}
                    />
                  ))}
                {detail.status === "DRAFT" && (
                  <form id="question-composer" className="question-composer" onSubmit={addQuestion}>
                    <div className="composer-head">
                      <div>
                        {editingQuestionId ? <Pencil /> : <Plus />}
                        <strong>{editingQuestionId ? "แก้ไขคำถาม" : "เพิ่มคำถาม"}</strong>
                      </div>
                      <select
                        value={questionType}
                        onChange={(e) => setQuestionType(e.target.value)}
                      >
                        {Object.entries(typeLabels).map(([value, label]) => (
                          <option value={value} key={value}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <textarea
                      className="question-input"
                      rows={2}
                      placeholder="พิมพ์คำถาม หรือวางรูปด้วย Ctrl+V ที่นี่…"
                      value={questionText}
                      onChange={(e) => setQuestionText(e.target.value)}
                      onPaste={(e) => void pasteImage(e, "question")}
                    />
                    <ImagePastePreview
                      imageUrl={questionImage}
                      loading={imageUploading === "question"}
                      label="รูปประกอบคำถาม"
                      onRemove={() => setQuestionImage("")}
                    />
                    {questionType === "MULTIPLE_CHOICE" && (
                      <div className="option-editor">
                        {options.map((option, index) => (
                          <div className="option-edit-block" key={index}>
                          <div className="option-edit-row">
                            <button
                              type="button"
                              className={`correct-dot ${correct === index ? "selected" : ""}`}
                              title="เลือกเป็นคำตอบที่ถูก"
                              onClick={() => setCorrect(index)}
                            >
                              {correct === index && <Check />}
                            </button>
                            <input
                              value={option}
                              placeholder="พิมพ์ตัวเลือก หรือวางรูปด้วย Ctrl+V"
                              onChange={(e) =>
                                setOptions(
                                  options.map((value, i) =>
                                    i === index ? e.target.value : value,
                                  ),
                                )
                              }
                              onPaste={(e) => void pasteImage(e, index)}
                            />
                            {options.length > 2 && (
                              <button
                                type="button"
                                className="tiny-icon"
                                onClick={() => {
                                  setOptions(options.filter((_, i) => i !== index));
                                  setOptionImages(optionImages.filter((_, i) => i !== index));
                                  if (correct === index) setCorrect(0);
                                  else if (correct > index) setCorrect(correct - 1);
                                }}
                              >
                                <X />
                              </button>
                            )}
                          </div>
                          <ImagePastePreview
                            imageUrl={optionImages[index] ?? ""}
                            loading={imageUploading === `option-${index}`}
                            label={`รูปตัวเลือก ${index + 1}`}
                            compact
                            onRemove={() => setOptionImages((current) => current.map((url, i) => i === index ? "" : url))}
                          />
                          </div>
                        ))}
                        <button
                          type="button"
                          className="add-option"
                          onClick={() => {
                            setOptions([
                              ...options,
                              `ตัวเลือก ${options.length + 1}`,
                            ]);
                            setOptionImages([...optionImages, ""]);
                          }}
                        >
                          <Plus />
                          เพิ่มตัวเลือก
                        </button>
                      </div>
                    )}
                    <div className="composer-foot">
                      {editingQuestionId && (
                        <button type="button" className="ghost-btn" onClick={resetQuestionEditor}>ยกเลิก</button>
                      )}
                      <label>
                        คะแนน
                        <input
                          type="number"
                          min="0.25"
                          step="0.25"
                          value={points}
                          onChange={(e) => setPoints(Number(e.target.value))}
                        />
                      </label>
                      <button
                        className="primary"
                        disabled={busy || imageUploading !== null || (!questionText.trim() && !questionImage)}
                      >
                        {editingQuestionId ? <Check /> : <Plus />}
                        {editingQuestionId ? "บันทึกการแก้ไข" : "เพิ่มคำถาม"}
                      </button>
                    </div>
                  </form>
                )}
                {detail.status === "DRAFT" && (
                  <div className="section-adder">
                    <div>
                      <Layers3 />
                      <span>
                        <strong>แบ่งหน้าข้อสอบ</strong>
                        <small>เพิ่ม Section เพื่อแยกข้อสอบเป็นหลายหน้า</small>
                      </span>
                    </div>
                    <input
                      placeholder="ชื่อ Section เช่น ตอนที่ 2"
                      value={sectionTitle}
                      onChange={(e) => setSectionTitle(e.target.value)}
                    />
                    <button
                      className="secondary"
                      disabled={!sectionTitle.trim()}
                      onClick={() => void addSection()}
                    >
                      <Plus />
                      เพิ่ม Section
                    </button>
                  </div>
                )}
              </div>
            </>
          )
        )}
      </section>
      {preview && detail && (
        <Preview detail={detail} onClose={() => setPreview(false)} />
      )}
    </div>
  );
}

function ProgressDashboard({ report, loading, onRefresh }: { report: ProgressReport | null; loading: boolean; onRefresh: () => void }) {
  const [query, setQuery] = useState("");
  const rows = (report?.students ?? []).filter((row) => `${row.student.displayName} ${row.student.email} ${row.student.username}`.toLowerCase().includes(query.toLowerCase()));
  const statusLabel: Record<string, string> = { NOT_STARTED: "ยังไม่เริ่ม", IN_PROGRESS: "กำลังทำ", SUBMITTED: "ส่งแล้ว", EXPIRED: "หมดเวลา", INVALIDATED: "ยกเลิก" };
  return <section className="progress-dashboard">
    <div className="progress-heading"><div><span className="eyebrow">STUDENT PROGRESS & SCORES</span><h3>คะแนนและความคืบหน้าของนักศึกษา</h3></div><button className="ghost-btn" onClick={onRefresh}><RefreshCw className={loading ? "spin" : ""}/>รีเฟรช</button></div>
    {report ? <><div className="progress-metrics"><article><UsersIcon/><span><b>{report.summary.enrolled}</b><small>ลงทะเบียน</small></span></article><article><Play/><span><b>{report.summary.inProgress}</b><small>กำลังทำ</small></span></article><article><Check/><span><b>{report.summary.submitted}</b><small>ส่งแล้ว</small></span></article><article><BarChart3/><span><b>{report.summary.averageScore}%</b><small>คะแนนเฉลี่ย</small></span></article></div>
    <input className="progress-search" placeholder="ค้นหาชื่อ อีเมล หรือ username..." value={query} onChange={e=>setQuery(e.target.value)}/>
    <div className="progress-table"><div className="progress-row head"><span>นักศึกษา</span><span>สถานะ</span><span>ความคืบหน้า</span><span>คะแนน</span><span>การตรวจ</span></div>{rows.map(row=><div className="progress-row" key={row.student.id}><span className="student-cell"><i>{row.student.displayName[0]}</i><span><strong>{row.student.displayName}</strong><small>{row.student.email}</small></span></span><span><em className={`attempt-state ${row.status.toLowerCase()}`}>{statusLabel[row.status] ?? row.status}</em>{row.sessionStatus === "PAUSED" && <small className="paused-note">ห้องสอบหยุดชั่วคราว</small>}</span><span><span className="progress-bar"><i style={{width:`${row.progressPercent}%`}}/></span><small>{row.answered}/{row.questionCount} ข้อ · {row.progressPercent}%</small></span><span><strong>{row.score}/{row.maxScore}</strong><small>{row.scorePercent}%</small></span><span><em className={`grade-state ${row.gradeStatus.toLowerCase()}`}>{row.gradeStatus}</em></span></div>)}</div></> : <div className="report-loading"><BarChart3/><p>{loading ? "กำลังโหลดข้อมูลผลสอบ…" : "ยังไม่มีข้อมูลผลสอบ"}</p></div>}
  </section>;
}

function UsersIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>; }

function QuestionCard({
  row,
  index,
  editable,
  onUp,
  onDown,
  onEdit,
  onRemove,
}: {
  row: ExamItem;
  index: number;
  editable: boolean;
  onUp: () => void;
  onDown: () => void;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const version = row.question.versions.find(
    (v) => v.version === row.question.versions[0]?.version,
  );
  return (
    <article className="builder-question">
      <div className="drag-handle">
        <GripVertical />
      </div>
      <div className="q-order">{index + 1}</div>
      <div className="q-content">
        <div className="q-card-head">
          <span>{typeLabels[row.question.type] ?? row.question.type}</span>
          <b>{row.points} คะแนน</b>
        </div>
        {version?.content.text && <h3>{version.content.text}</h3>}
        {!version?.content.text && !version?.content.imageUrl && <h3>ไม่มีข้อความคำถาม</h3>}
        {version?.content.imageUrl && <img className="question-media" src={version.content.imageUrl} alt="รูปประกอบคำถาม" />}
        {row.question.type === "MULTIPLE_CHOICE" && (
          <div className="q-options">
            {row.question.options.map((option, i) => (
              <div key={option.id}>
                <span>{String.fromCharCode(65 + i)}</span>
                <span className="option-content">
                  {option.content.text && <span>{option.content.text}</span>}
                  {option.content.imageUrl && <img src={option.content.imageUrl} alt={`รูปตัวเลือก ${i + 1}`} />}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
      {editable && (
        <div className="q-tools">
          <button onClick={onEdit} title="แก้ไขคำถาม">
            <Pencil />
          </button>
          <button onClick={onUp} title="เลื่อนขึ้น">
            <ArrowUp />
          </button>
          <button onClick={onDown} title="เลื่อนลง">
            <ArrowDown />
          </button>
          <button onClick={onRemove} title="ลบ">
            <Trash2 />
          </button>
        </div>
      )}
    </article>
  );
}
function ImagePastePreview({
  imageUrl,
  loading,
  label,
  compact = false,
  onRemove,
}: {
  imageUrl: string;
  loading: boolean;
  label: string;
  compact?: boolean;
  onRemove: () => void;
}) {
  if (!imageUrl && !loading) return null;
  return (
    <div className={`pasted-image ${compact ? "compact" : ""}`}>
      {loading ? <span className="image-uploading">กำลังอัปโหลดรูป…</span> : <img src={imageUrl} alt={label} />}
      {imageUrl && <button type="button" onClick={onRemove} title={`ลบ${label}`}><X /></button>}
    </div>
  );
}
function SectionCard({ section, index }: { section: Section; index: number }) {
  return (
    <div className="section-card">
      <div>
        <Layers3 />
        <span>SECTION {index}</span>
      </div>
      <h3>{section.title}</h3>
      <p>{section.description || "เริ่มหน้าใหม่จากส่วนนี้"}</p>
    </div>
  );
}
function Toggle({
  label,
  icon,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  icon: ReactNode;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled: boolean;
}) {
  return (
    <label className="toggle-row">
      {icon}
      <span>{label}</span>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <i />
    </label>
  );
}

function Preview({ detail, onClose }: { detail: Detail; onClose: () => void }) {
  const settings = detail.settings as {
    sections?: Section[];
    description?: string;
    shuffleQuestions?: boolean;
    shuffleOptions?: boolean;
  };
  const sections = settings.sections ?? [];
  const pages = useMemo(() => {
    const starts = [0, ...sections.map((s) => s.startPosition)]
      .filter((v, i, a) => a.indexOf(v) === i)
      .sort((a, b) => a - b);
    return starts.map((start, index) => {
      const rows = detail.questions.slice(
        start,
        starts[index + 1] ?? detail.questions.length,
      );
      return {
        start,
        end: starts[index + 1] ?? detail.questions.length,
        title:
          sections.find((s) => s.startPosition === start)?.title ?? detail.title,
        questions: settings.shuffleQuestions ? [...rows].reverse() : rows,
      };
    });
  }, [detail, sections]);
  const [page, setPage] = useState(0);
  const current = pages[page] ?? { title: detail.title, questions: [] };
  return (
    <div className="preview-overlay">
      <div className="preview-window">
        <header>
          <div>
            <span className="eyebrow">LIVE PREVIEW</span>
            <strong>มุมมองผู้เข้าสอบ</strong>
          </div>
          <button onClick={onClose}>
            <X />
          </button>
        </header>
        <div className="preview-progress">
          <span
            style={{
              width: `${((page + 1) / Math.max(1, pages.length)) * 100}%`,
            }}
          />
        </div>
        <main className="preview-body">
          <div className="preview-title">
            <span>
              ส่วนที่ {page + 1} จาก {pages.length}
            </span>
            <h1>{current.title}</h1>
            {page === 0 && <p>{settings.description}</p>}
          </div>
          {current.questions.map((row, index) => (
            <div className="preview-question" key={row.questionId}>
              <span>{current.start + index + 1}</span>
              <div>
                <h3>{row.question.versions[0]?.content.text}</h3>
                {row.question.versions[0]?.content.imageUrl && (
                  <img className="question-media" src={row.question.versions[0].content.imageUrl} alt="รูปประกอบคำถาม" />
                )}
                {row.question.type === "MULTIPLE_CHOICE" ? (
                  <div className="preview-options">
                    {(settings.shuffleOptions
                      ? [...row.question.options].reverse()
                      : row.question.options
                    ).map((option) => (
                      <label key={option.id}>
                        <input type="radio" name={row.questionId} />
                        <i />
                        <span className="option-content">
                          {option.content.text && <span>{option.content.text}</span>}
                          {option.content.imageUrl && <img src={option.content.imageUrl} alt="รูปตัวเลือก" />}
                        </span>
                      </label>
                    ))}
                  </div>
                ) : (
                  <textarea
                    rows={row.question.type === "ESSAY" ? 5 : 2}
                    placeholder="พิมพ์คำตอบของคุณ…"
                  />
                )}
              </div>
              <b>{row.points} คะแนน</b>
            </div>
          ))}
        </main>
        <footer>
          <button
            className="ghost-btn"
            disabled={page === 0}
            onClick={() => setPage(page - 1)}
          >
            <ArrowLeft />
            ก่อนหน้า
          </button>
          <span>
            {page + 1} / {pages.length}
          </span>
          {page < pages.length - 1 ? (
            <button className="primary" onClick={() => setPage(page + 1)}>
              ถัดไป
              <ArrowRight />
            </button>
          ) : (
            <button className="preview-submit">
              <Check />
              ส่งข้อสอบ
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}
function message(error: unknown) {
  return error instanceof Error ? error.message : "เกิดข้อผิดพลาด";
}
