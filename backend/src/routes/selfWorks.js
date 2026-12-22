import express from 'express';
import jwt from 'jsonwebtoken';
import {
  verifyToken,
  requirePermission,
  requireAnyPermission,
  syncAndVerifyAdminUser
} from '../middlewares/authMiddleware.js';
import {
  getBookingSelfWorks,
  createBookingSelfWork,
  streamSelfWorkPhoto,
  listAdminSelfWorks,
  updateAdminSelfWorkStatus,
  listAdminIronMethods,
  createAdminIronMethod,
  updateAdminIronMethod,
  deleteAdminIronMethod,
  uploadAdminIronMethodPhoto,
  deleteAdminIronMethodPhoto,
  streamIronMethodSamplePhoto,
  getAdminSelfWorkMediaStats,
  purgeAdminSelfWorkMedia
} from '../controllers/selfWorkController.js';

const router = express.Router();

// Optional JWT decode: never rejects when missing/invalid because customer endpoints also accept scoped work tokens
const optionalAuth = async (req, _res, next) => {
  const authHeader = req.headers?.authorization || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  const token = req.cookies?.token || bearerToken;
  if (!token) return next();
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role === 'admin') {
      const verified = await syncAndVerifyAdminUser(decoded);
      if (verified) req.user = verified;
    } else {
      req.user = decoded;
    }
  } catch {
    // ignore invalid optional JWT; controller checks scoped token
  }
  return next();
};

// Customer endpoints (owner JWT OR same-day scoped token)
router.get('/booking/:bookingRef', optionalAuth, getBookingSelfWorks);
router.post('/booking/:bookingRef', optionalAuth, createBookingSelfWork);
router.get('/photo/:id', optionalAuth, streamSelfWorkPhoto);

// Public sample image stream for ironing method cards (no PII)
router.get('/iron-methods/:id/photo', streamIronMethodSamplePhoto);

// Admin read & status endpoints
const staffAuth = [verifyToken, requireAnyPermission(['reservations', 'seating', 'settings'])];
router.get('/admin/list', ...staffAuth, listAdminSelfWorks);
router.patch('/admin/:id/status', ...staffAuth, updateAdminSelfWorkStatus);
router.get('/admin/iron-methods', ...staffAuth, listAdminIronMethods);
router.get('/admin/media-stats', ...staffAuth, getAdminSelfWorkMediaStats);

// Settings-only admin endpoints
const settingsAuth = [verifyToken, requirePermission('settings')];
router.post('/admin/iron-methods', ...settingsAuth, createAdminIronMethod);
router.put('/admin/iron-methods/:id/photo', ...settingsAuth, uploadAdminIronMethodPhoto);
router.delete('/admin/iron-methods/:id/photo', ...settingsAuth, deleteAdminIronMethodPhoto);
router.put('/admin/iron-methods/:id', ...settingsAuth, updateAdminIronMethod);
router.delete('/admin/iron-methods/:id', ...settingsAuth, deleteAdminIronMethod);
router.post('/admin/media/purge', ...settingsAuth, purgeAdminSelfWorkMedia);

export default router;
