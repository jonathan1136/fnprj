import { Prisma } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { ApiError } from '../errors.js';
import { authenticate, authorize } from '../middleware/auth.js';

export const questionsRouter = Router();
questionsRouter.use(authenticate, authorize('questions.manage'));

const jsonObject = z.record(z.string(), z.unknown());
const questionInput = z.object({
  type: z.enum(['MULTIPLE_CHOICE', 'MATCHING', 'SHORT_ANSWER', 'ESSAY']),
  tags: z.array(z.string().trim().min(1).max(50)).max(30).default([]),
  content: jsonObject,
  scoringConfig: jsonObject,
  options: z.array(z.object({ content: jsonObject })).max(100).default([]),
}).superRefine((value, ctx) => {
  if (value.type === 'MULTIPLE_CHOICE' && value.options.length < 2) ctx.addIssue({ code: 'custom', path: ['options'], message: 'Multiple choice requires at least two options' });
  if (value.type !== 'MULTIPLE_CHOICE' && value.options.length) ctx.addIssue({ code: 'custom', path: ['options'], message: 'Options are only accepted for multiple choice questions' });
});

async function ownedBank(bankId: string, userId: string, isAdmin: boolean) {
  const bank = await prisma.questionBank.findUnique({ where: { id: bankId } });
  if (!bank) throw new ApiError(404, 'QUESTION_BANK_NOT_FOUND', 'Question bank not found');
  if (bank.ownerId !== userId && !isAdmin) throw new ApiError(403, 'FORBIDDEN', 'Question bank is owned by another user');
  return bank;
}

questionsRouter.post('/banks', async (req, res, next) => {
  try {
    const input = z.object({ courseId: z.string().uuid(), name: z.string().trim().min(1).max(200) }).parse(req.body);
    const course = await prisma.course.findUnique({ where: { id: input.courseId } });
    if (!course) throw new ApiError(404, 'COURSE_NOT_FOUND', 'Course not found');
    if (course.ownerId !== req.auth!.userId && !req.auth!.roles.includes('SYSTEM_ADMIN')) throw new ApiError(403, 'FORBIDDEN', 'Course is owned by another user');
    const bank = await prisma.questionBank.create({ data: { ...input, ownerId: req.auth!.userId } });
    res.status(201).json({ data: bank });
  } catch (error) { next(error); }
});

questionsRouter.get('/banks', async (req, res, next) => {
  try {
    const { courseId } = z.object({ courseId: z.string().uuid().optional() }).parse(req.query);
    const isAdmin = req.auth!.roles.includes('SYSTEM_ADMIN');
    const banks = await prisma.questionBank.findMany({
      where: { ...(courseId ? { courseId } : {}), ...(isAdmin ? {} : { ownerId: req.auth!.userId }) },
      orderBy: { name: 'asc' },
      include: { _count: { select: { questions: true } } },
    });
    res.json({ data: banks });
  } catch (error) { next(error); }
});

questionsRouter.get('/banks/:bankId', async (req, res, next) => {
  try {
    const bankId = z.string().uuid().parse(req.params.bankId);
    await ownedBank(bankId, req.auth!.userId, req.auth!.roles.includes('SYSTEM_ADMIN'));
    const bank = await prisma.questionBank.findUniqueOrThrow({ where: { id: bankId }, include: { questions: { where: { archived: false }, include: { versions: { orderBy: { version: 'desc' }, take: 1 }, options: { orderBy: { position: 'asc' } } } } } });
    res.json({ data: bank });
  } catch (error) { next(error); }
});

questionsRouter.post('/banks/:bankId/questions', async (req, res, next) => {
  try {
    const bankId = z.string().uuid().parse(req.params.bankId);
    const input = questionInput.parse(req.body);
    await ownedBank(bankId, req.auth!.userId, req.auth!.roles.includes('SYSTEM_ADMIN'));
    const question = await prisma.question.create({
      data: {
        bankId, type: input.type, tags: input.tags,
        versions: { create: { version: 1, content: input.content as Prisma.InputJsonObject, scoringConfig: input.scoringConfig as Prisma.InputJsonObject } },
        options: { create: input.options.map((option, position) => ({ position, content: option.content as Prisma.InputJsonObject })) },
      },
      include: { versions: true, options: { orderBy: { position: 'asc' } } },
    });
    res.status(201).json({ data: question });
  } catch (error) { next(error); }
});

questionsRouter.post('/questions/:questionId/versions', async (req, res, next) => {
  try {
    const questionId = z.string().uuid().parse(req.params.questionId);
    const input = z.object({ content: jsonObject, scoringConfig: jsonObject }).parse(req.body);
    const existing = await prisma.question.findUnique({ where: { id: questionId }, include: { bank: true } });
    if (!existing) throw new ApiError(404, 'QUESTION_NOT_FOUND', 'Question not found');
    if (existing.bank.ownerId !== req.auth!.userId && !req.auth!.roles.includes('SYSTEM_ADMIN')) throw new ApiError(403, 'FORBIDDEN', 'Question is owned by another user');
    const updated = await prisma.$transaction(async (tx) => {
      const locked = await tx.question.update({ where: { id: questionId }, data: { currentVersion: { increment: 1 } } });
      return tx.questionVersion.create({ data: { questionId, version: locked.currentVersion, content: input.content as Prisma.InputJsonObject, scoringConfig: input.scoringConfig as Prisma.InputJsonObject } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    res.status(201).json({ data: updated });
  } catch (error) { next(error); }
});

