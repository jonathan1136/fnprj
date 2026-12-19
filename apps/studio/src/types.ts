export type User = { id: string; email: string; username: string; displayName: string; status: 'ACTIVE' | 'DISABLED' | 'LOCKED'; roles: string[] };
export type Course = { id: string; code: string; name: string; _count?: { enrollments: number; exams: number; questionBanks: number } };
export type Bank = { id: string; courseId: string; name: string; _count?: { questions: number } };
export type Question = { id: string; type: string; options: Array<{ id: string; content: { text?: string; imageUrl?: string }; position: number }>; versions: Array<{ content: { text?: string; imageUrl?: string } }> };
export type Exam = { id: string; courseId: string; title: string; status: string; durationMinutes: number; _count: { questions: number; sessions: number }; sessions: Session[] };
export type Session = { id: string; startsAt: string; endsAt: string; status: string; accessCode?: string };

