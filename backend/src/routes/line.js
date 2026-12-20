import express from 'express';
import {
  verifyToken,
  requirePermission,
  requireAnyPermission
} from '../middlewares/authMiddleware.js';
import {
  handleLineWebhook,
  getLineOverview,
  listLineConversations,
  getLineConversationMessages,
  markLineConversationRead,
  replyLineConversation,
  listLineMessageLogs,
  streamLineMedia,
  streamPublicLineMedia,
  streamPublicLineAsset,
  listLineAssets,
  createLineAsset,
  deleteLineAsset,
  purgeLineMediaHandler
} from '../controllers/lineController.js';

const router = express.Router();

// Public LINE Messaging API Webhook (signature verified against rawBody)
router.post('/webhook', handleLineWebhook);
// Public tokenized LINE image endpoints (for LINE Messaging API fetches)
router.get('/assets/:publicToken', streamPublicLineAsset);
router.get('/public-media/:publicToken', streamPublicLineMedia);

// Admin routes: view & reply allowed for settings, members, or reservations permissions
const lineHubReadWrite = [verifyToken, requireAnyPermission(['settings', 'members', 'reservations'])];

router.get('/admin/overview', ...lineHubReadWrite, getLineOverview);
router.get('/admin/conversations', ...lineHubReadWrite, listLineConversations);
router.get('/admin/conversations/:id/messages', ...lineHubReadWrite, getLineConversationMessages);
router.post('/admin/conversations/:id/read', ...lineHubReadWrite, markLineConversationRead);
router.post('/admin/conversations/:id/reply', ...lineHubReadWrite, replyLineConversation);
router.get('/admin/logs', ...lineHubReadWrite, listLineMessageLogs);
router.get('/admin/media/:messageId', ...lineHubReadWrite, streamLineMedia);
router.get('/admin/assets', ...lineHubReadWrite, listLineAssets);

// Restricted to settings permission
router.post('/admin/assets', verifyToken, requirePermission('settings'), createLineAsset);
router.delete('/admin/assets/:id', verifyToken, requirePermission('settings'), deleteLineAsset);
router.post('/admin/media/purge', verifyToken, requirePermission('settings'), purgeLineMediaHandler);

export default router;
