export const openApiDocument = {
  openapi: '3.1.0',
  info: { title: 'SecureExam Server API', version: '0.1.0', description: 'Central API for SecureExam OS. Answers and scoring keys are separated by authorization.' },
  servers: [{ url: '/api/v1' }],
  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
    schemas: { Error: { type: 'object', properties: { error: { type: 'object', properties: { code: { type: 'string' }, message: { type: 'string' } } } } } },
  },
  paths: {
    '/health': { get: { summary: 'Liveness and database health', responses: { '200': { description: 'Healthy' }, '503': { description: 'Database unavailable' } } } },
    '/auth/login': { post: { summary: 'Sign in', requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['identifier', 'password'], properties: { identifier: { type: 'string' }, password: { type: 'string', format: 'password' } } } } } }, responses: { '200': { description: 'Tokens issued' }, '401': { description: 'Invalid credentials' } } } },
    '/auth/refresh': { post: { summary: 'Refresh access token', responses: { '200': { description: 'Access token issued' }, '401': { description: 'Invalid token' } } } },
    '/auth/me': { get: { summary: 'Current identity', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Identity' } } } },
    '/users': {
      get: { summary: 'List users', security: [{ bearerAuth: [] }], responses: { '200': { description: 'User page' }, '403': { description: 'Forbidden' } } },
      post: { summary: 'Create user', security: [{ bearerAuth: [] }], responses: { '201': { description: 'Created' }, '409': { description: 'Duplicate' } } },
    },
    '/courses': {
      get: { summary: 'List accessible courses', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Courses' } } },
      post: { summary: 'Create course', security: [{ bearerAuth: [] }], responses: { '201': { description: 'Created' } } },
    },
    '/questions/banks': {
      get: { summary: 'List accessible question banks', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Question banks' } } },
      post: { summary: 'Create question bank', security: [{ bearerAuth: [] }], responses: { '201': { description: 'Created' } } },
    },
    '/questions/banks/{bankId}/questions': { post: { summary: 'Create versioned question', security: [{ bearerAuth: [] }], parameters: [{ in: 'path', name: 'bankId', required: true, schema: { type: 'string', format: 'uuid' } }], responses: { '201': { description: 'Created' } } } },
    '/exams': {
      get: { summary: 'List accessible exams and recent sessions', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Exams' } } },
      post: { summary: 'Create draft exam', security: [{ bearerAuth: [] }], responses: { '201': { description: 'Created' } } },
    },
    '/exams/{examId}/publish': { post: { summary: 'Publish and freeze an exam', security: [{ bearerAuth: [] }], parameters: [{ in: 'path', name: 'examId', required: true, schema: { type: 'string', format: 'uuid' } }], responses: { '200': { description: 'Published' }, '409': { description: 'Invalid state' } } } },
    '/attempts/join': { post: { summary: 'Join an open exam session', security: [{ bearerAuth: [] }], responses: { '201': { description: 'Attempt started' } } } },
    '/attempts/{attemptId}/paper': { get: { summary: 'Get exam paper without scoring keys', security: [{ bearerAuth: [] }], parameters: [{ in: 'path', name: 'attemptId', required: true, schema: { type: 'string', format: 'uuid' } }], responses: { '200': { description: 'Exam paper' } } } },
    '/attempts/{attemptId}/answers/{questionId}': { put: { summary: 'Idempotent, sequenced answer autosave', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Saved' }, '409': { description: 'Stale sequence or inactive attempt' } } } },
    '/attempts/{attemptId}/submit': { post: { summary: 'Submit attempt atomically', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Submitted' } } } },
  },
} as const;

