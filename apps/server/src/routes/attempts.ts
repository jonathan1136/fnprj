import argon2 from 'argon2';
import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { ApiError } from '../errors.js';
import { authenticate, authorize } from '../middleware/auth.js';

export const attemptsRouter = Router();
attemptsRouter.use(authenticate, authorize('exam.take'));
const id = z.string().uuid();

attemptsRouter.post('/join', async (req, res, next) => {
  try {
    const input = z.object({ sessionId: id, accessCode: z.string().min(6).max(30), deviceId: id.optional() }).parse(req.body);
    const session = await prisma.examSession.findUnique({ where: { id: input.sessionId }, include: { exam: true } });
    const now = new Date();
    if (!session || !(await argon2.verify(session.codeHash, input.accessCode))) throw new ApiError(401, 'INVALID_SESSION_CODE', 'Session or access code is invalid');
    if (session.status !== 'OPEN' || now < session.startsAt || now > session.endsAt) throw new ApiError(409, 'SESSION_NOT_OPEN', 'Exam session is not open');
    const enrollment = await prisma.enrollment.findUnique({ where: { courseId_userId: { courseId: session.exam.courseId, userId: req.auth!.userId } } });
    if (!enrollment) throw new ApiError(403, 'NOT_ENROLLED', 'Student is not enrolled in this course');
    const calculatedDeadline = new Date(Math.min(session.endsAt.getTime(), now.getTime() + session.exam.durationMinutes * 60_000));
    const attempt = await prisma.examAttempt.upsert({
      where: { sessionId_studentId: { sessionId: session.id, studentId: req.auth!.userId } },
      update: {},
      create: { sessionId: session.id, studentId: req.auth!.userId, deviceId: input.deviceId, status: 'IN_PROGRESS', startedAt: now, deadlineAt: calculatedDeadline },
    });
    if (attempt.status !== 'IN_PROGRESS') throw new ApiError(409, 'ATTEMPT_NOT_ACTIVE', `Attempt is ${attempt.status}`);
    res.status(201).json({ data: attempt });
  } catch (error) { next(error); }
});

attemptsRouter.get('/:attemptId/paper', async (req, res, next) => {
  try {
    const attemptId = id.parse(req.params.attemptId);
    const attempt = await prisma.examAttempt.findFirst({
      where: { id: attemptId, studentId: req.auth!.userId },
      include: { session: { include: { exam: { include: { questions: { orderBy: { position: 'asc' }, include: { question: { include: { versions: true, options: { orderBy: { position: 'asc' } } } } } } } } } }, answers: true },
    });
    if (!attempt) throw new ApiError(404, 'ATTEMPT_NOT_FOUND', 'Attempt not found');
    const questions = attempt.session.exam.questions.map((item) => {
      const version = item.question.versions.find((candidate) => candidate.version === item.questionVersion);
      return { id: item.questionId, type: item.question.type, position: item.position, points: item.points, content: version?.content, options: item.question.options.map(({ id: optionId, content, position }) => ({ id: optionId, content, position })) };
    });
    res.json({ data: { attempt: { id: attempt.id, status: attempt.status, deadlineAt: attempt.deadlineAt, lastSequence: attempt.lastSequence }, exam: { id: attempt.session.exam.id, title: attempt.session.exam.title, settings: attempt.session.exam.settings, questions }, answers: attempt.answers } });
  } catch (error) { next(error); }
});

attemptsRouter.put('/:attemptId/answers/:questionId', async (req, res, next) => {
  try {
    const attemptId = id.parse(req.params.attemptId);
    const questionId = id.parse(req.params.questionId);
    const input = z.object({ sequence: z.number().int().positive(), idempotencyKey: z.string().uuid(), payload: z.unknown() }).parse(req.body);
    const payloadHash = createHash('sha256').update(JSON.stringify(input.payload)).digest('hex');
    const result = await prisma.$transaction(async (tx) => {
      const duplicate = await tx.answerReceipt.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
      if (duplicate) {
        if (duplicate.attemptId !== attemptId || duplicate.questionId !== questionId || duplicate.sequence !== input.sequence || duplicate.payloadHash !== payloadHash) throw new ApiError(409, 'IDEMPOTENCY_KEY_REUSED', 'Idempotency key was used with different answer data');
        const answer = await tx.answer.findUniqueOrThrow({ where: { attemptId_questionId: { attemptId, questionId } } });
        return { answer, duplicate: true };
      }
      const attempt = await tx.examAttempt.findFirst({ where: { id: attemptId, studentId: req.auth!.userId }, include: { session: { include: { exam: { include: { questions: { where: { questionId } } } } } } } });
      if (!attempt) throw new ApiError(404, 'ATTEMPT_NOT_FOUND', 'Attempt not found');
      if (attempt.session.status !== 'OPEN') throw new ApiError(409, 'SESSION_PAUSED', 'Exam session is paused or closed');
      if (attempt.status !== 'IN_PROGRESS' || !attempt.deadlineAt || attempt.deadlineAt <= new Date()) throw new ApiError(409, 'ATTEMPT_NOT_ACTIVE', 'Attempt is closed or time has expired');
      if (!attempt.session.exam.questions.length) throw new ApiError(400, 'QUESTION_NOT_IN_EXAM', 'Question does not belong to this exam');
      const advanced = await tx.examAttempt.updateMany({ where: { id: attemptId, lastSequence: { lt: input.sequence } }, data: { lastSequence: input.sequence } });
      if (advanced.count !== 1) throw new ApiError(409, 'STALE_SEQUENCE', 'Sequence must be greater than the last accepted sequence', { lastSequence: attempt.lastSequence });
      const answer = await tx.answer.upsert({
        where: { attemptId_questionId: { attemptId, questionId } },
        update: { payload: input.payload as Prisma.InputJsonValue, sequence: input.sequence, idempotencyKey: input.idempotencyKey, savedAt: new Date() },
        create: { attemptId, questionId, payload: input.payload as Prisma.InputJsonValue, sequence: input.sequence, idempotencyKey: input.idempotencyKey },
      });
      await tx.answerReceipt.create({ data: { idempotencyKey: input.idempotencyKey, attemptId, questionId, sequence: input.sequence, payloadHash } });
      return { answer, duplicate: false };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    res.json({ data: { ...result.answer, duplicate: result.duplicate } });
  } catch (error) { next(error); }
});

attemptsRouter.post('/:attemptId/submit', async (req, res, next) => {
  try {
    const attemptId = id.parse(req.params.attemptId);
    const result = await prisma.$transaction(async (tx) => {
      const attempt = await tx.examAttempt.findFirst({ where: { id: attemptId, studentId: req.auth!.userId } });
      if (!attempt) throw new ApiError(404, 'ATTEMPT_NOT_FOUND', 'Attempt not found');
      if (attempt.status === 'SUBMITTED') return attempt;
      if (attempt.status !== 'IN_PROGRESS') throw new ApiError(409, 'ATTEMPT_NOT_ACTIVE', `Attempt is ${attempt.status}`);
      return tx.examAttempt.update({ where: { id: attemptId }, data: { status: 'SUBMITTED', submittedAt: new Date() } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    res.json({ data: result });
  } catch (error) { next(error); }
});
