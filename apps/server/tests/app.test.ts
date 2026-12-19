import { afterAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://postgres:test@localhost:5433/secureexam?schema=public';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-at-least-32-characters';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-at-least-32-characters';

vi.mock('../src/db.js', () => ({ prisma: { $queryRaw: vi.fn().mockResolvedValue([{ '?column?': 1 }]), $disconnect: vi.fn() } }));
const { createApp } = await import('../src/app.js');

describe('server baseline', () => {
  const app = createApp();
  afterAll(() => vi.restoreAllMocks());
  it('reports health without disclosing secrets', async () => {
    const response = await request(app).get('/api/v1/health');
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: 'ok', database: 'ok' });
    expect(JSON.stringify(response.body)).not.toContain('postgresql://');
  });
  it('returns a stable error envelope', async () => {
    const response = await request(app).get('/missing');
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });
  it('protects exam workflow endpoints', async () => {
    const response = await request(app).post('/api/v1/attempts/join').send({});
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
  });
  it('protects access-control administration endpoints', async () => {
    const response = await request(app).get('/api/v1/access/roles');
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
  });
  it('protects question image uploads', async () => {
    const response = await request(app).post('/api/v1/media/images').send({ dataUrl: 'data:image/png;base64,AA==' });
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
  });
  it('protects Google Classroom roster access and import', async () => {
    const courses = await request(app).get('/api/v1/classroom/courses');
    const roster = await request(app).post('/api/v1/classroom/import').send({});
    expect(courses.status).toBe(401);
    expect(roster.status).toBe(401);
  });
  it('protects exam trash and session controls', async () => {
    const trash = await request(app).get('/api/v1/exams/trash');
    const pause = await request(app).patch('/api/v1/exams/sessions/00000000-0000-0000-0000-000000000000/status').send({ status: 'PAUSED' });
    expect(trash.status).toBe(401);
    expect(pause.status).toBe(401);
  });
  it('protects editing an existing exam question', async () => {
    const response = await request(app)
      .patch('/api/v1/exams/00000000-0000-0000-0000-000000000000/questions/00000000-0000-0000-0000-000000000000')
      .send({});
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
  });
  it('protects unpublishing exams and reopening exam rooms', async () => {
    const unpublish = await request(app).post('/api/v1/exams/00000000-0000-0000-0000-000000000000/unpublish').send({});
    const reopen = await request(app).post('/api/v1/exams/00000000-0000-0000-0000-000000000000/sessions').send({ startsAt: new Date().toISOString(), endsAt: new Date(Date.now() + 60000).toISOString() });
    expect(unpublish.status).toBe(401);
    expect(reopen.status).toBe(401);
  });
  it('protects score reports and password resets', async () => {
    const report = await request(app).get('/api/v1/exams/00000000-0000-0000-0000-000000000000/progress');
    const password = await request(app).patch('/api/v1/users/00000000-0000-0000-0000-000000000000/password').send({ password: 'StrongPassword123!' });
    expect(report.status).toBe(401);
    expect(password.status).toBe(401);
  });
  it('requires authentication before changing the current password', async () => {
    const response = await request(app).post('/api/v1/auth/change-password').send({ currentPassword: 'old-password', newPassword: 'NewStrongPassword123!' });
    expect(response.status).toBe(401);
  });
  it('publishes the new workflow in OpenAPI', async () => {
    const response = await request(app).get('/api/openapi.json');
    expect(response.status).toBe(200);
    expect(response.body.paths['/attempts/{attemptId}/answers/{questionId}']).toBeDefined();
  });
});
