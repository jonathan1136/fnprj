import argon2 from 'argon2';
import { randomBytes } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { ApiError } from '../errors.js';
import { authenticate, authorize } from '../middleware/auth.js';

export const examsRouter = Router();
examsRouter.use(authenticate);
const id = z.string().uuid();
const jsonObject = z.record(z.string(), z.unknown());

async function editableExam(examId: string, userId: string, isAdmin: boolean) {
  const exam = await prisma.exam.findUnique({ where: { id: examId }, include: { course: true } });
  if (!exam) throw new ApiError(404, 'EXAM_NOT_FOUND', 'Exam not found');
  if (exam.deletedAt) throw new ApiError(410, 'EXAM_IN_TRASH', 'Exam is in trash');
  if (exam.course.ownerId !== userId && !isAdmin) throw new ApiError(403, 'FORBIDDEN', 'Exam is owned by another user');
  return exam;
}

examsRouter.get('/', authorize('exams.manage'), async (req, res, next) => {
  try {
    const { courseId } = z.object({ courseId: id.optional() }).parse(req.query);
    const isAdmin = req.auth!.roles.includes('SYSTEM_ADMIN');
    const exams = await prisma.exam.findMany({
      where: { deletedAt: null, ...(courseId ? { courseId } : {}), ...(isAdmin ? {} : { course: { ownerId: req.auth!.userId } }) },
      orderBy: { createdAt: 'desc' },
      include: { _count: { select: { questions: true, sessions: true } }, sessions: { orderBy: { startsAt: 'desc' }, take: 5, select: { id: true, startsAt: true, endsAt: true, status: true } } },
    });
    res.json({ data: exams });
  } catch (error) { next(error); }
});

examsRouter.get('/trash', authorize('exams.manage'), async (req, res, next) => {
  try {
    const { courseId } = z.object({ courseId: id.optional() }).parse(req.query);
    const isAdmin = req.auth!.roles.includes('SYSTEM_ADMIN');
    const exams = await prisma.exam.findMany({
      where: { deletedAt: { not: null }, ...(courseId ? { courseId } : {}), ...(isAdmin ? {} : { course: { ownerId: req.auth!.userId } }) },
      orderBy: { deletedAt: 'desc' },
      include: { _count: { select: { questions: true, sessions: true } } },
    });
    res.json({ data: exams });
  } catch (error) { next(error); }
});

examsRouter.get('/:examId/progress', authorize('reports.view'), async (req, res, next) => {
  try {
    const examId = id.parse(req.params.examId);
    const query = z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(5).max(100).default(20), search: z.string().trim().max(100).default('') }).parse(req.query);
    await editableExam(examId, req.auth!.userId, req.auth!.roles.includes('SYSTEM_ADMIN'));
    const exam = await prisma.exam.findUniqueOrThrow({
      where: { id: examId },
      include: {
        questions: { select: { questionId: true, points: true } },
        course: { include: { enrollments: { include: { user: { select: { id: true, displayName: true, username: true, email: true } } } } } },
        sessions: { include: { attempts: { include: { student: { select: { id: true, displayName: true, username: true, email: true } }, answers: { select: { id: true } }, grades: { select: { score: true, status: true } } } } } },
      },
    });
    const questionCount = exam.questions.length;
    const maxScore = exam.questions.reduce((sum, row) => sum + Number(row.points), 0);
    const attempts = exam.sessions.flatMap((session) => session.attempts.map((attempt) => ({ ...attempt, sessionStatus: session.status })));
    const rows = exam.course.enrollments.map(({ user }) => {
      const attempt = attempts.filter((row) => row.studentId === user.id).sort((a, b) => (b.startedAt?.getTime() ?? 0) - (a.startedAt?.getTime() ?? 0))[0];
      const answered = attempt?.answers.length ?? 0;
      const score = attempt?.grades.reduce((sum, grade) => sum + Number(grade.score), 0) ?? 0;
      return {
        student: user,
        attemptId: attempt?.id ?? null,
        status: attempt?.status ?? 'NOT_STARTED',
        sessionStatus: attempt?.sessionStatus ?? null,
        answered,
        questionCount,
        progressPercent: questionCount ? Math.round((answered / questionCount) * 100) : 0,
        score,
        maxScore,
        scorePercent: maxScore ? Math.round((score / maxScore) * 10000) / 100 : 0,
        gradeStatus: attempt?.grades.some((grade) => grade.status === 'FINAL') ? 'FINAL' : attempt?.grades.length ? 'IN_PROGRESS' : 'PENDING',
        startedAt: attempt?.startedAt ?? null,
        submittedAt: attempt?.submittedAt ?? null,
        deadlineAt: attempt?.deadlineAt ?? null,
      };
    });
    const started = rows.filter((row) => row.status !== 'NOT_STARTED').length;
    const submitted = rows.filter((row) => row.status === 'SUBMITTED').length;
    const search = query.search.toLocaleLowerCase();
    const filtered = search ? rows.filter((row) => `${row.student.displayName} ${row.student.email} ${row.student.username}`.toLocaleLowerCase().includes(search)) : rows;
    const students = filtered.slice((query.page - 1) * query.limit, query.page * query.limit);
    res.json({ data: { exam: { id: exam.id, title: exam.title, questionCount, maxScore }, summary: { enrolled: rows.length, started, submitted, inProgress: started - submitted, averageProgress: rows.length ? Math.round(rows.reduce((sum, row) => sum + row.progressPercent, 0) / rows.length) : 0, averageScore: submitted ? Math.round(rows.filter((row) => row.status === 'SUBMITTED').reduce((sum, row) => sum + row.scorePercent, 0) / submitted * 100) / 100 : 0 }, students }, meta: { page: query.page, limit: query.limit, total: filtered.length, pages: Math.max(1, Math.ceil(filtered.length / query.limit)) } });
  } catch (error) { next(error); }
});

examsRouter.delete('/:examId', authorize('exams.manage'), async (req, res, next) => {
  try {
    const examId = id.parse(req.params.examId);
    const exam = await editableExam(examId, req.auth!.userId, req.auth!.roles.includes('SYSTEM_ADMIN'));
    const activeSessions = await prisma.examSession.count({ where: { examId, status: { in: ['OPEN', 'PAUSED'] } } });
    if (activeSessions) throw new ApiError(409, 'ACTIVE_SESSION', 'Close active or paused exam sessions before moving this exam to trash');
    await prisma.exam.update({ where: { id: exam.id }, data: { deletedAt: new Date() } });
    await prisma.auditLog.create({ data: { actorId: req.auth!.userId, action: 'exam.trash', resourceType: 'exam', resourceId: examId, ipAddress: req.ip, metadata: {} } });
    res.status(204).send();
  } catch (error) { next(error); }
});

examsRouter.post('/:examId/restore', authorize('exams.manage'), async (req, res, next) => {
  try {
    const examId = id.parse(req.params.examId);
    const exam = await prisma.exam.findUnique({ where: { id: examId }, include: { course: true } });
    if (!exam || !exam.deletedAt) throw new ApiError(404, 'TRASHED_EXAM_NOT_FOUND', 'Exam is not in trash');
    if (exam.course.ownerId !== req.auth!.userId && !req.auth!.roles.includes('SYSTEM_ADMIN')) throw new ApiError(403, 'FORBIDDEN', 'Exam is owned by another user');
    const restored = await prisma.exam.update({ where: { id: examId }, data: { deletedAt: null } });
    await prisma.auditLog.create({ data: { actorId: req.auth!.userId, action: 'exam.restore', resourceType: 'exam', resourceId: examId, ipAddress: req.ip, metadata: {} } });
    res.json({ data: restored });
  } catch (error) { next(error); }
});

examsRouter.delete('/trash/:examId', authorize('exams.manage'), async (req, res, next) => {
  try {
    const examId = id.parse(req.params.examId);
    const exam = await prisma.exam.findUnique({ where: { id: examId }, include: { course: true } });
    if (!exam || !exam.deletedAt) throw new ApiError(404, 'TRASHED_EXAM_NOT_FOUND', 'Exam is not in trash');
    if (exam.course.ownerId !== req.auth!.userId && !req.auth!.roles.includes('SYSTEM_ADMIN')) throw new ApiError(403, 'FORBIDDEN', 'Exam is owned by another user');
    await prisma.$transaction(async (tx) => {
      await tx.securityEvent.deleteMany({ where: { attemptId: { in: (await tx.examAttempt.findMany({ where: { session: { examId } }, select: { id: true } })).map((row) => row.id) } } });
      await tx.exam.delete({ where: { id: examId } });
    });
    await prisma.auditLog.create({ data: { actorId: req.auth!.userId, action: 'exam.delete.permanent', resourceType: 'exam', resourceId: examId, ipAddress: req.ip, metadata: {} } });
    res.status(204).send();
  } catch (error) { next(error); }
});

examsRouter.get('/:examId', authorize('exams.manage'), async (req, res, next) => {
  try {
    const examId = id.parse(req.params.examId);
    await editableExam(examId, req.auth!.userId, req.auth!.roles.includes('SYSTEM_ADMIN'));
    const exam = await prisma.exam.findUniqueOrThrow({
      where: { id: examId },
      include: {
        questions: {
          orderBy: { position: 'asc' },
          include: { question: { include: { options: { orderBy: { position: 'asc' } }, versions: { orderBy: { version: 'desc' } } } } },
        },
        sessions: { orderBy: { startsAt: 'desc' } },
      },
    });
    res.json({ data: exam });
  } catch (error) { next(error); }
});

examsRouter.patch('/:examId', authorize('exams.manage'), async (req, res, next) => {
  try {
    const examId = id.parse(req.params.examId);
    const input = z.object({ title: z.string().trim().min(1).max(250).optional(), durationMinutes: z.number().int().min(1).max(1440).optional(), settings: jsonObject.optional() }).parse(req.body);
    const exam = await editableExam(examId, req.auth!.userId, req.auth!.roles.includes('SYSTEM_ADMIN'));
    if (exam.status !== 'DRAFT') throw new ApiError(409, 'EXAM_IMMUTABLE', 'Published exams cannot be edited');
    const updated = await prisma.exam.update({
      where: { id: examId },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.durationMinutes !== undefined ? { durationMinutes: input.durationMinutes } : {}),
        ...(input.settings !== undefined ? { settings: input.settings as Prisma.InputJsonObject } : {}),
      },
    });
    res.json({ data: updated });
  } catch (error) { next(error); }
});

examsRouter.put('/:examId/questions/order', authorize('exams.manage'), async (req, res, next) => {
  try {
    const examId = id.parse(req.params.examId);
    const { questionIds } = z.object({ questionIds: z.array(id).min(1).max(500) }).parse(req.body);
    const exam = await editableExam(examId, req.auth!.userId, req.auth!.roles.includes('SYSTEM_ADMIN'));
    if (exam.status !== 'DRAFT') throw new ApiError(409, 'EXAM_IMMUTABLE', 'Published exams cannot be reordered');
    const existing = await prisma.examQuestion.findMany({ where: { examId }, select: { questionId: true } });
    if (existing.length !== questionIds.length || new Set(questionIds).size !== questionIds.length || existing.some((row) => !questionIds.includes(row.questionId))) throw new ApiError(400, 'INVALID_QUESTION_ORDER', 'Order must contain every exam question exactly once');
    await prisma.$transaction(async (tx) => {
      await tx.examQuestion.updateMany({ where: { examId }, data: { position: { increment: 100000 } } });
      for (const [position, questionId] of questionIds.entries()) await tx.examQuestion.update({ where: { examId_questionId: { examId, questionId } }, data: { position } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    res.status(204).send();
  } catch (error) { next(error); }
});

examsRouter.delete('/:examId/questions/:questionId', authorize('exams.manage'), async (req, res, next) => {
  try {
    const examId = id.parse(req.params.examId);
    const questionId = id.parse(req.params.questionId);
    const exam = await editableExam(examId, req.auth!.userId, req.auth!.roles.includes('SYSTEM_ADMIN'));
    if (exam.status !== 'DRAFT') throw new ApiError(409, 'EXAM_IMMUTABLE', 'Published exams cannot be edited');
    await prisma.examQuestion.delete({ where: { examId_questionId: { examId, questionId } } });
    const remaining = await prisma.examQuestion.findMany({ where: { examId }, orderBy: { position: 'asc' } });
    await prisma.$transaction(remaining.map((row, position) => prisma.examQuestion.update({ where: { examId_questionId: { examId, questionId: row.questionId } }, data: { position } })));
    res.status(204).send();
  } catch (error) { next(error); }
});

examsRouter.patch('/:examId/questions/:questionId', authorize('exams.manage', 'questions.manage'), async (req, res, next) => {
  try {
    const examId = id.parse(req.params.examId);
    const questionId = id.parse(req.params.questionId);
    const input = z.object({
      type: z.enum(['MULTIPLE_CHOICE', 'MATCHING', 'SHORT_ANSWER', 'ESSAY']),
      content: jsonObject,
      scoringConfig: jsonObject,
      options: z.array(z.object({ content: jsonObject })).max(100).default([]),
      points: z.number().positive().max(10000),
    }).superRefine((value, ctx) => {
      if (value.type === 'MULTIPLE_CHOICE' && value.options.length < 2) ctx.addIssue({ code: 'custom', path: ['options'], message: 'Multiple choice requires at least two options' });
      if (value.type !== 'MULTIPLE_CHOICE' && value.options.length) ctx.addIssue({ code: 'custom', path: ['options'], message: 'Options are only accepted for multiple choice questions' });
    }).parse(req.body);
    const exam = await editableExam(examId, req.auth!.userId, req.auth!.roles.includes('SYSTEM_ADMIN'));
    if (exam.status !== 'DRAFT') throw new ApiError(409, 'EXAM_IMMUTABLE', 'Published exams cannot be edited');
    const linked = await prisma.examQuestion.findUnique({ where: { examId_questionId: { examId, questionId } }, include: { question: { include: { bank: true } } } });
    if (!linked) throw new ApiError(404, 'QUESTION_NOT_FOUND', 'Question is not part of this exam');
    if (linked.question.bank.ownerId !== req.auth!.userId && !req.auth!.roles.includes('SYSTEM_ADMIN')) throw new ApiError(403, 'FORBIDDEN', 'Question is owned by another user');
    const updated = await prisma.$transaction(async (tx) => {
      const question = await tx.question.update({ where: { id: questionId }, data: { type: input.type, currentVersion: { increment: 1 } } });
      await tx.questionVersion.create({ data: { questionId, version: question.currentVersion, content: input.content as Prisma.InputJsonObject, scoringConfig: input.scoringConfig as Prisma.InputJsonObject } });
      await tx.questionOption.deleteMany({ where: { questionId } });
      if (input.options.length) await tx.questionOption.createMany({ data: input.options.map((option, position) => ({ questionId, position, content: option.content as Prisma.InputJsonObject })) });
      return tx.examQuestion.update({ where: { examId_questionId: { examId, questionId } }, data: { questionVersion: question.currentVersion, points: input.points } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    res.json({ data: updated });
  } catch (error) { next(error); }
});

examsRouter.post('/', authorize('exams.manage'), async (req, res, next) => {
  try {
    const input = z.object({ courseId: id, title: z.string().trim().min(1).max(250), durationMinutes: z.number().int().min(1).max(1440), settings: jsonObject.default({}) }).parse(req.body);
    const course = await prisma.course.findUnique({ where: { id: input.courseId } });
    if (!course) throw new ApiError(404, 'COURSE_NOT_FOUND', 'Course not found');
    if (course.ownerId !== req.auth!.userId && !req.auth!.roles.includes('SYSTEM_ADMIN')) throw new ApiError(403, 'FORBIDDEN', 'Course is owned by another user');
    const exam = await prisma.exam.create({ data: { ...input, settings: input.settings as Prisma.InputJsonObject } });
    res.status(201).json({ data: exam });
  } catch (error) { next(error); }
});

examsRouter.post('/:examId/questions', authorize('exams.manage'), async (req, res, next) => {
  try {
    const examId = id.parse(req.params.examId);
    const input = z.object({ questionId: id, points: z.number().positive().max(10000), position: z.number().int().min(0) }).parse(req.body);
    const exam = await editableExam(examId, req.auth!.userId, req.auth!.roles.includes('SYSTEM_ADMIN'));
    if (exam.status !== 'DRAFT') throw new ApiError(409, 'EXAM_IMMUTABLE', 'Only draft exams can be edited');
    const question = await prisma.question.findUnique({ where: { id: input.questionId } });
    if (!question || question.archived) throw new ApiError(404, 'QUESTION_NOT_FOUND', 'Question not found');
    const row = await prisma.examQuestion.create({ data: { ...input, examId, questionVersion: question.currentVersion } });
    res.status(201).json({ data: row });
  } catch (error) { next(error); }
});

examsRouter.post('/:examId/publish', authorize('exams.manage'), async (req, res, next) => {
  try {
    const examId = id.parse(req.params.examId);
    const exam = await editableExam(examId, req.auth!.userId, req.auth!.roles.includes('SYSTEM_ADMIN'));
    if (exam.status !== 'DRAFT') throw new ApiError(409, 'INVALID_EXAM_STATE', 'Only draft exams can be published');
    const count = await prisma.examQuestion.count({ where: { examId } });
    if (!count) throw new ApiError(409, 'EMPTY_EXAM', 'An exam must contain at least one question');
    const published = await prisma.exam.update({ where: { id: examId }, data: { status: 'PUBLISHED' } });
    res.json({ data: published });
  } catch (error) { next(error); }
});

examsRouter.post('/:examId/unpublish', authorize('exams.manage'), async (req, res, next) => {
  try {
    const examId = id.parse(req.params.examId);
    const exam = await editableExam(examId, req.auth!.userId, req.auth!.roles.includes('SYSTEM_ADMIN'));
    if (!['PUBLISHED', 'ACTIVE'].includes(exam.status)) throw new ApiError(409, 'INVALID_EXAM_STATE', 'Only published exams can be unpublished');
    const activeSessions = await prisma.examSession.count({ where: { examId, status: { in: ['OPEN', 'PAUSED'] } } });
    if (activeSessions) throw new ApiError(409, 'ACTIVE_SESSION', 'Close the active exam room before unpublishing');
    const updated = await prisma.exam.update({ where: { id: examId }, data: { status: 'DRAFT' } });
    await prisma.auditLog.create({ data: { actorId: req.auth!.userId, action: 'exam.unpublish', resourceType: 'exam', resourceId: examId, ipAddress: req.ip, metadata: {} } });
    res.json({ data: updated });
  } catch (error) { next(error); }
});

examsRouter.post('/:examId/sessions', authorize('exams.manage'), async (req, res, next) => {
  try {
    const examId = id.parse(req.params.examId);
    const input = z.object({ startsAt: z.coerce.date(), endsAt: z.coerce.date() }).refine((v) => v.endsAt > v.startsAt, { message: 'endsAt must be after startsAt' }).parse(req.body);
    const exam = await editableExam(examId, req.auth!.userId, req.auth!.roles.includes('SYSTEM_ADMIN'));
    if (!['PUBLISHED', 'ACTIVE'].includes(exam.status)) throw new ApiError(409, 'INVALID_EXAM_STATE', 'Exam must be published before creating a session');
    if (await prisma.examSession.count({ where: { examId, status: { in: ['SCHEDULED', 'OPEN', 'PAUSED'] } } })) throw new ApiError(409, 'EXAM_ROOM_EXISTS', 'Close the current exam room before opening a new one');
    const code = randomBytes(5).toString('base64url').toUpperCase();
    const session = await prisma.examSession.create({ data: { examId, ...input, codeHash: await argon2.hash(code, { type: argon2.argon2id }) } });
    await prisma.auditLog.create({ data: { actorId: req.auth!.userId, action: 'exam.session.create', resourceType: 'exam_session', resourceId: session.id, ipAddress: req.ip, metadata: { examId } } });
    res.status(201).json({ data: { ...session, codeHash: undefined, accessCode: code } });
  } catch (error) { next(error); }
});

examsRouter.patch('/sessions/:sessionId/status', authorize('sessions.proctor'), async (req, res, next) => {
  try {
    const sessionId = id.parse(req.params.sessionId);
    const { status } = z.object({ status: z.enum(['OPEN', 'PAUSED', 'CLOSED']) }).parse(req.body);
    const session = await prisma.examSession.findUnique({ where: { id: sessionId }, include: { exam: { include: { course: true } } } });
    if (!session) throw new ApiError(404, 'SESSION_NOT_FOUND', 'Exam session not found');
    if (status === 'PAUSED' && session.status !== 'OPEN') throw new ApiError(409, 'INVALID_SESSION_STATE', 'Only an open session can be paused');
    if (status === 'OPEN' && !['SCHEDULED', 'PAUSED'].includes(session.status)) throw new ApiError(409, 'INVALID_SESSION_STATE', 'Only a scheduled or paused session can be opened');
    const updated = await prisma.$transaction(async (tx) => {
      if (status === 'OPEN' && session.status === 'PAUSED' && session.pausedAt) {
        const pausedMs = Date.now() - session.pausedAt.getTime();
        const attempts = await tx.examAttempt.findMany({ where: { sessionId, status: 'IN_PROGRESS', deadlineAt: { not: null } }, select: { id: true, deadlineAt: true } });
        for (const attempt of attempts) await tx.examAttempt.update({ where: { id: attempt.id }, data: { deadlineAt: new Date(attempt.deadlineAt!.getTime() + pausedMs) } });
      }
      return tx.examSession.update({ where: { id: sessionId }, data: { status, pausedAt: status === 'PAUSED' ? new Date() : null, ...(status === 'CLOSED' ? { endsAt: new Date() } : {}) } });
    });
    if (status === 'OPEN') await prisma.exam.update({ where: { id: session.examId }, data: { status: 'ACTIVE' } });
    if (status === 'CLOSED') {
      const remaining = await prisma.examSession.count({ where: { examId: session.examId, status: { in: ['OPEN', 'PAUSED'] } } });
      if (!remaining) await prisma.exam.update({ where: { id: session.examId }, data: { status: 'PUBLISHED' } });
    }
    await prisma.auditLog.create({ data: { actorId: req.auth!.userId, action: `exam.session.${status.toLowerCase()}`, resourceType: 'exam_session', resourceId: sessionId, ipAddress: req.ip, metadata: { examId: session.examId, previousStatus: session.status } } });
    res.json({ data: updated });
  } catch (error) { next(error); }
});

