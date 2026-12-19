import argon2 from 'argon2';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { config } from '../config.js';
import { prisma } from '../db.js';
import { ApiError } from '../errors.js';
import { authenticate, authorize } from '../middleware/auth.js';

export const classroomRouter = Router();
const scopes = ['https://www.googleapis.com/auth/classroom.courses.readonly', 'https://www.googleapis.com/auth/classroom.rosters.readonly', 'https://www.googleapis.com/auth/classroom.profile.emails'];
const encryptionKey = createHash('sha256').update(config.JWT_REFRESH_SECRET).digest();

function googleConfigured() {
  if (!config.GOOGLE_CLIENT_ID || !config.GOOGLE_CLIENT_SECRET) throw new ApiError(503, 'GOOGLE_NOT_CONFIGURED', 'ยังไม่ได้ตั้งค่า Google OAuth Client ID และ Client Secret');
}
function encrypt(value: string) {
  const iv = randomBytes(12); const cipher = createCipheriv('aes-256-gcm', encryptionKey, iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return `${iv.toString('base64url')}.${cipher.getAuthTag().toString('base64url')}.${encrypted.toString('base64url')}`;
}
function decrypt(value: string) {
  const [iv, tag, encrypted] = value.split('.');
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey, Buffer.from(iv!, 'base64url'));
  decipher.setAuthTag(Buffer.from(tag!, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(encrypted!, 'base64url')), decipher.final()]).toString('utf8');
}
async function exchangeToken(body: URLSearchParams) {
  googleConfigured();
  const response = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
  if (!response.ok) throw new ApiError(502, 'GOOGLE_TOKEN_FAILED', 'Google ไม่สามารถออก access token ได้');
  return response.json() as Promise<{ access_token:string;refresh_token?:string;expires_in:number }>;
}
async function accessToken(userId: string) {
  const connection = await prisma.googleClassroomConnection.findUnique({ where: { userId } });
  if (!connection) throw new ApiError(409, 'GOOGLE_NOT_CONNECTED', 'กรุณาเชื่อมต่อ Google Classroom ก่อน');
  if (connection.encryptedAccessToken && connection.tokenExpiresAt && connection.tokenExpiresAt.getTime() > Date.now() + 60_000) return decrypt(connection.encryptedAccessToken);
  if (!connection.encryptedRefreshToken) throw new ApiError(409, 'GOOGLE_RECONNECT_REQUIRED', 'สิทธิ์ Google หมดอายุ กรุณาเชื่อมต่อใหม่');
  const token = await exchangeToken(new URLSearchParams({ client_id: config.GOOGLE_CLIENT_ID!, client_secret: config.GOOGLE_CLIENT_SECRET!, refresh_token: decrypt(connection.encryptedRefreshToken), grant_type: 'refresh_token' }));
  await prisma.googleClassroomConnection.update({ where: { userId }, data: { encryptedAccessToken: encrypt(token.access_token), tokenExpiresAt: new Date(Date.now() + token.expires_in * 1000) } });
  return token.access_token;
}
async function googleGet<T>(userId: string, url: string): Promise<T> {
  const response = await fetch(url, { headers: { Authorization: `Bearer ${await accessToken(userId)}` } });
  if (!response.ok) throw new ApiError(response.status === 403 ? 403 : 502, 'GOOGLE_API_ERROR', response.status === 403 ? 'บัญชี Google ไม่มีสิทธิ์ดู Classroom นี้' : 'โหลดข้อมูลจาก Google Classroom ไม่สำเร็จ');
  return response.json() as Promise<T>;
}
type GoogleStudent = {userId:string;profile:{name:{fullName:string};emailAddress?:string;photoUrl?:string}};
async function classroomStudents(userId: string, googleCourseId: string) {
  const students: GoogleStudent[] = []; let pageToken = '';
  do {
    const data = await googleGet<{students?:GoogleStudent[];nextPageToken?:string}>(userId, `https://classroom.googleapis.com/v1/courses/${encodeURIComponent(googleCourseId)}/students?pageSize=100${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`);
    students.push(...(data.students ?? [])); pageToken = data.nextPageToken ?? '';
  } while (pageToken);
  return students.filter((student) => student.profile.emailAddress);
}

classroomRouter.get('/oauth/callback', async (req, res, next) => {
  try {
    googleConfigured();
    const { code, state } = z.object({ code: z.string(), state: z.string() }).parse(req.query);
    const claims = jwt.verify(state, config.JWT_ACCESS_SECRET, { algorithms: ['HS256'], issuer: 'secureexam-google-oauth' }) as { sub:string };
    const token = await exchangeToken(new URLSearchParams({ code, client_id: config.GOOGLE_CLIENT_ID!, client_secret: config.GOOGLE_CLIENT_SECRET!, redirect_uri: config.GOOGLE_REDIRECT_URI, grant_type: 'authorization_code' }));
    const existing = await prisma.googleClassroomConnection.findUnique({ where: { userId: claims.sub } });
    await prisma.googleClassroomConnection.upsert({ where: { userId: claims.sub }, update: { encryptedAccessToken: encrypt(token.access_token), ...(token.refresh_token ? { encryptedRefreshToken: encrypt(token.refresh_token) } : {}), tokenExpiresAt: new Date(Date.now() + token.expires_in * 1000) }, create: { userId: claims.sub, encryptedAccessToken: encrypt(token.access_token), encryptedRefreshToken: token.refresh_token ? encrypt(token.refresh_token) : existing?.encryptedRefreshToken, tokenExpiresAt: new Date(Date.now() + token.expires_in * 1000) } });
    res.redirect(`${config.STUDIO_URL}/?google=connected`);
  } catch (error) { next(error); }
});

classroomRouter.use(authenticate, authorize('exams.manage'));
classroomRouter.get('/status', async (req, res) => {
  const connection = await prisma.googleClassroomConnection.findUnique({ where: { userId: req.auth!.userId }, select: { updatedAt: true, googleEmail: true } });
  res.json({ data: { configured: !!(config.GOOGLE_CLIENT_ID && config.GOOGLE_CLIENT_SECRET), connected: !!connection, connection } });
});
classroomRouter.get('/auth-url', async (req, res) => {
  googleConfigured();
  const state = jwt.sign({}, config.JWT_ACCESS_SECRET, { subject: req.auth!.userId, algorithm: 'HS256', expiresIn: '10m', issuer: 'secureexam-google-oauth' });
  const query = new URLSearchParams({ client_id: config.GOOGLE_CLIENT_ID!, redirect_uri: config.GOOGLE_REDIRECT_URI, response_type: 'code', access_type: 'offline', prompt: 'consent', scope: scopes.join(' '), state });
  res.json({ data: { url: `https://accounts.google.com/o/oauth2/v2/auth?${query}` } });
});
classroomRouter.get('/courses', async (req, res) => {
  const courses: Array<{id:string;name:string;section?:string;courseState:string}> = []; let pageToken = '';
  do { const data = await googleGet<{courses?:typeof courses;nextPageToken?:string}>(req.auth!.userId, `https://classroom.googleapis.com/v1/courses?teacherId=me&courseStates=ACTIVE&pageSize=100${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`); courses.push(...(data.courses ?? [])); pageToken = data.nextPageToken ?? ''; } while (pageToken);
  res.json({ data: courses });
});
classroomRouter.get('/courses/:googleCourseId/students', async (req, res) => {
  const students = await classroomStudents(req.auth!.userId, req.params.googleCourseId);
  res.json({ data: students.filter((student) => student.profile.emailAddress).map((student) => ({ googleUserId: student.userId, name: student.profile.name.fullName, email: student.profile.emailAddress, photoUrl: student.profile.photoUrl })) });
});
classroomRouter.post('/import', async (req, res, next) => {
  try {
    const input = z.object({ secureExamCourseId: z.string().uuid(), googleCourseId: z.string().min(1).max(100), googleCourseName: z.string().min(1).max(250) }).parse(req.body);
    const course = await prisma.course.findUnique({ where: { id: input.secureExamCourseId } });
    if (!course) throw new ApiError(404, 'COURSE_NOT_FOUND', 'ไม่พบรายวิชา SecureExam');
    if (course.ownerId !== req.auth!.userId && !req.auth!.roles.includes('SYSTEM_ADMIN')) throw new ApiError(403, 'FORBIDDEN', 'เฉพาะเจ้าของรายวิชาเท่านั้นที่ Sync รายชื่อได้');
    const students = await classroomStudents(req.auth!.userId, input.googleCourseId);
    const studentRole = await prisma.role.findUnique({ where: { name: 'STUDENT' } });
    if (!studentRole) throw new ApiError(500, 'STUDENT_ROLE_MISSING', 'ไม่พบ Role STUDENT');
    const link = await prisma.googleClassroomCourse.upsert({ where: { courseId_googleCourseId: { courseId: course.id, googleCourseId: input.googleCourseId } }, update: { googleCourseName: input.googleCourseName }, create: { courseId: course.id, googleCourseId: input.googleCourseId, googleCourseName: input.googleCourseName } });
    let added = 0; let existingCount = 0;
    for (const student of students) {
      const email = student.profile.emailAddress!.toLowerCase();
      let user = await prisma.user.findUnique({ where: { email } });
      if (!user) {
        const base = email.split('@')[0]!.replace(/[^a-z0-9._-]/g, '').slice(0, 65) || 'student';
        let username = base; let suffix = 1;
        while (await prisma.user.findUnique({ where: { username } })) username = `${base.slice(0, 70)}-${suffix++}`;
        user = await prisma.user.create({ data: { email, username, displayName: student.profile.name.fullName, passwordHash: await argon2.hash(randomBytes(24).toString('base64url')), roles: { create: { roleId: studentRole.id } } } });
        added++;
      } else existingCount++;
      await prisma.userRole.upsert({ where: { userId_roleId: { userId: user.id, roleId: studentRole.id } }, update: {}, create: { userId: user.id, roleId: studentRole.id } });
      await prisma.enrollment.upsert({ where: { courseId_userId: { courseId: course.id, userId: user.id } }, update: {}, create: { courseId: course.id, userId: user.id } });
      await prisma.googleClassroomEnrollment.upsert({ where: { classroomCourseId_userId: { classroomCourseId: link.id, userId: user.id } }, update: { googleUserId: student.userId, googleEmail: email }, create: { classroomCourseId: link.id, userId: user.id, googleUserId: student.userId, googleEmail: email } });
    }
    const currentIds = new Set(students.map((student) => student.userId));
    const stale = await prisma.googleClassroomEnrollment.findMany({ where: { classroomCourseId: link.id, googleUserId: { notIn: [...currentIds] } } });
    for (const mapping of stale) {
      await prisma.googleClassroomEnrollment.delete({ where: { classroomCourseId_userId: { classroomCourseId: link.id, userId: mapping.userId } } });
      const otherGoogleSource = await prisma.googleClassroomEnrollment.count({ where: { userId: mapping.userId, classroomCourse: { courseId: course.id } } });
      if (!otherGoogleSource) await prisma.enrollment.deleteMany({ where: { courseId: course.id, userId: mapping.userId } });
    }
    await prisma.googleClassroomCourse.update({ where: { id: link.id }, data: { lastSyncedAt: new Date() } });
    res.json({ data: { added, existing: existingCount, removed: stale.length, total: students.length, googleCourseId: input.googleCourseId } });
  } catch (error) { next(error); }
});
