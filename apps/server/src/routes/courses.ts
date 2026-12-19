import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { ApiError } from '../errors.js';
import { authenticate, authorize } from '../middleware/auth.js';

export const coursesRouter = Router();
coursesRouter.use(authenticate);

coursesRouter.get('/', async (req, res, next) => {
  try {
    const isAdmin = req.auth!.roles.includes('SYSTEM_ADMIN');
    const courses = await prisma.course.findMany({
      where: isAdmin ? {} : { OR: [{ ownerId: req.auth!.userId }, { enrollments: { some: { userId: req.auth!.userId } } }] },
      orderBy: { code: 'asc' },
      include: { _count: { select: { enrollments: true, exams: true, questionBanks: true } } },
    });
    res.json({ data: courses });
  } catch (error) { next(error); }
});

coursesRouter.post('/', authorize('exams.manage'), async (req, res, next) => {
  try {
    const input = z.object({ code: z.string().trim().min(2).max(50).regex(/^[A-Za-z0-9._-]+$/), name: z.string().trim().min(1).max(200) }).parse(req.body);
    const course = await prisma.course.create({ data: { ...input, code: input.code.toUpperCase(), ownerId: req.auth!.userId } });
    res.status(201).json({ data: course });
  } catch (error: unknown) {
    if (typeof error === 'object' && error && 'code' in error && error.code === 'P2002') return next(new ApiError(409, 'COURSE_EXISTS', 'Course code already exists'));
    next(error);
  }
});

coursesRouter.post('/:courseId/enrollments', authorize('exams.manage'), async (req, res, next) => {
  try {
    const courseId = z.string().uuid().parse(req.params.courseId);
    const { userId } = z.object({ userId: z.string().uuid() }).parse(req.body);
    const course = await prisma.course.findUnique({ where: { id: courseId } });
    if (!course) throw new ApiError(404, 'COURSE_NOT_FOUND', 'Course not found');
    if (course.ownerId !== req.auth!.userId && !req.auth!.roles.includes('SYSTEM_ADMIN')) throw new ApiError(403, 'FORBIDDEN', 'Only the course owner may enroll students');
    const studentRole = await prisma.userRole.findFirst({ where: { userId, role: { name: 'STUDENT' } } });
    if (!studentRole) throw new ApiError(400, 'NOT_A_STUDENT', 'The selected user is not a student');
    const enrollment = await prisma.enrollment.upsert({ where: { courseId_userId: { courseId, userId } }, update: {}, create: { courseId, userId } });
    res.status(201).json({ data: enrollment });
  } catch (error) { next(error); }
});

