import express from 'express';

export const LARGE_UPLOAD_PATHS = [
  '/api/shop/admin/products',
  '/api/seat-layouts',
  '/api/kiosk/admin/slides',
  '/api/kiosk/admin/firmware',
  '/api/display/admin/slides',
  '/api/display/admin/settings',
  '/api/line/admin/assets',
  '/api/line/admin/conversations'
];

/**
 * Apply route-scoped JSON body size limits, global 1MB parser, and 413 error handler.
 * Shared by server.js and backend/test/helpers/testServer.js so tests mirror production limits.
 */
export function applyBodyParsers(app) {
  const json15mb = express.json({ limit: '15mb' });
  const json6mb = express.json({ limit: '6mb' });
  const json5mb = express.json({ limit: '5mb' });
  const json4mb = express.json({ limit: '4mb' });
  const json2mb = express.json({ limit: '2mb' });

  app.use('/api/kiosk/v1', express.json({ limit: '16kb' }));
  app.use('/api/line/webhook', express.raw({ type: 'application/json', limit: '2mb' }));
  app.use('/api/line/admin/assets', (req, res, next) => {
    if (req.method === 'POST') return json6mb(req, res, next);
    return next();
  });
  app.use('/api/line/admin/conversations', (req, res, next) => {
    if (req.method === 'POST' && /\/reply\/?$/.test(req.path)) return json6mb(req, res, next);
    return next();
  });
  app.use('/api/self-works/booking', (req, res, next) => {
    if (req.method === 'POST') return json4mb(req, res, next);
    return next();
  });
  app.use('/api/self-works/admin/iron-methods', (req, res, next) => {
    if (req.method === 'PUT') return json4mb(req, res, next);
    return next();
  });

  app.use('/api/kiosk/admin/slides', (req, res, next) => {
    if (req.method === 'POST' || req.method === 'PATCH') {
      return json2mb(req, res, next);
    }
    return next();
  });

  app.use('/api/kiosk/admin/firmware', (req, res, next) => {
    if (req.method === 'POST') {
      return json5mb(req, res, next);
    }
    return next();
  });

  app.use('/api/display/admin/slides', (req, res, next) => {
    if (req.method === 'POST') {
      return json4mb(req, res, next);
    }
    return next();
  });

  app.use('/api/display/admin/settings', (req, res, next) => {
    if (req.method === 'PUT') {
      return json4mb(req, res, next);
    }
    return next();
  });

  app.use(['/api/shop/admin/products', '/api/seat-layouts'], (req, res, next) => {
    if (req.method === 'POST' || req.method === 'PUT') {
      return json15mb(req, res, next);
    }
    return next();
  });

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ limit: '1mb', extended: true }));

  app.use((err, _req, res, next) => {
    if (err?.type === 'entity.too.large' || err?.status === 413) {
      return res.status(413).json({ error: '資料太大' });
    }
    return next(err);
  });
}
