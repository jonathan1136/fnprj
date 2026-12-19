import cors from 'cors';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { config } from './config.js';
import { prisma } from './db.js';
import { errorHandler, notFound } from './errors.js';
import { openApiDocument } from './openapi.js';
import { authRouter } from './routes/auth.js';
import { attemptsRouter } from './routes/attempts.js';
import { coursesRouter } from './routes/courses.js';
import { examsRouter } from './routes/exams.js';
import { questionsRouter } from './routes/questions.js';
import { usersRouter } from './routes/users.js';
import { accessRouter } from './routes/access.js';
import { mediaRouter } from './routes/media.js';
import { uploadsDirectory } from './media.js';
import { classroomRouter } from './routes/classroom.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(pinoHttp({ redact: ['req.headers.authorization', 'req.body.password', 'req.body.refreshToken'] }));
  app.use(helmet({ contentSecurityPolicy: config.NODE_ENV === 'production' ? undefined : false }));
  app.use(cors({ origin: config.corsOrigins, credentials: false, methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] }));
  app.use(express.json({ limit: '8mb' }));
  app.use('/uploads', express.static(uploadsDirectory, {
    index: false,
    maxAge: config.NODE_ENV === 'production' ? '1d' : 0,
    setHeaders: (res) => {
      // Studio and API use different development origins (5173 and 4000).
      // Uploaded question images are intentionally public assets once their URL is known.
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    },
  }));
  app.use('/api', rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: 'draft-8', legacyHeaders: false }));

  app.get('/api/v1/health', async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ status: 'ok', database: 'ok', timestamp: new Date().toISOString() });
    } catch { res.status(503).json({ status: 'degraded', database: 'unavailable' }); }
  });
  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/users', usersRouter);
  app.use('/api/v1/access', accessRouter);
  app.use('/api/v1/courses', coursesRouter);
  app.use('/api/v1/questions', questionsRouter);
  app.use('/api/v1/media', mediaRouter);
  app.use('/api/v1/classroom', classroomRouter);
  app.use('/api/v1/exams', examsRouter);
  app.use('/api/v1/attempts', attemptsRouter);
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiDocument));
  app.get('/api/openapi.json', (_req, res) => res.json(openApiDocument));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

