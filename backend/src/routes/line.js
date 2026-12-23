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
  openLineConversationForUser,
  getLineConversationMessages,
  markLineConversationRead,
  markLineConversationUnread,
  markAllLineConversationsRead,
  replyLineConversation,
  sendBookingCardToConversation,
  listLineMessageLogs,
  streamLineMedia,
  streamPublicLineMedia,
  streamPublicLineAsset,
  listLineAssets,
  createLineAsset,
  deleteLineAsset,
  listLineTemplates,
  updateLineTemplate,
  resetLineTemplate,
  testLineTemplate,
  listLineQuickReplies,
  createLineQuickReply,
  updateLineQuickReply,
  deleteLineQuickReply,
  purgeLineMediaHandler,
  listLineAutoReplies,
  createLineAutoReply,
  updateLineAutoReply,
  deleteLineAutoReply,
  seedDefaultLineAutoReplies,
  simulateLineAutoReply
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
router.post('/admin/conversations/open', ...lineHubReadWrite, openLineConversationForUser);
router.post('/admin/conversations/read-all', ...lineHubReadWrite, markAllLineConversationsRead);
router.get('/admin/conversations/:id/messages', ...lineHubReadWrite, getLineConversationMessages);
router.post('/admin/conversations/:id/read', ...lineHubReadWrite, markLineConversationRead);
router.post('/admin/conversations/:id/unread', ...lineHubReadWrite, markLineConversationUnread);
router.post('/admin/conversations/:id/reply', ...lineHubReadWrite, replyLineConversation);
router.post('/admin/conversations/:id/send-booking-card', ...lineHubReadWrite, sendBookingCardToConversation);
router.get('/admin/logs', ...lineHubReadWrite, listLineMessageLogs);
router.get('/admin/media/:messageId', ...lineHubReadWrite, streamLineMedia);
router.get('/admin/assets', ...lineHubReadWrite, listLineAssets);
router.get('/admin/templates', ...lineHubReadWrite, listLineTemplates);
router.get('/admin/quick-replies', ...lineHubReadWrite, listLineQuickReplies);
router.get('/admin/auto-replies', ...lineHubReadWrite, listLineAutoReplies);

// Restricted to settings permission
router.put('/admin/templates/:key', verifyToken, requirePermission('settings'), updateLineTemplate);
router.post('/admin/templates/:key/reset', verifyToken, requirePermission('settings'), resetLineTemplate);
router.post('/admin/templates/:key/test', verifyToken, requirePermission('settings'), testLineTemplate);
router.post('/admin/quick-replies', verifyToken, requirePermission('settings'), createLineQuickReply);
router.put('/admin/quick-replies/:id', verifyToken, requirePermission('settings'), updateLineQuickReply);
router.delete('/admin/quick-replies/:id', verifyToken, requirePermission('settings'), deleteLineQuickReply);
router.post('/admin/auto-replies/seed-defaults', verifyToken, requirePermission('settings'), seedDefaultLineAutoReplies);
router.post('/admin/auto-replies/simulate', verifyToken, requirePermission('settings'), simulateLineAutoReply);
router.post('/admin/auto-replies', verifyToken, requirePermission('settings'), createLineAutoReply);
router.put('/admin/auto-replies/:id', verifyToken, requirePermission('settings'), updateLineAutoReply);
router.delete('/admin/auto-replies/:id', verifyToken, requirePermission('settings'), deleteLineAutoReply);
router.post('/admin/assets', verifyToken, requirePermission('settings'), createLineAsset);
router.delete('/admin/assets/:id', verifyToken, requirePermission('settings'), deleteLineAsset);
router.post('/admin/media/purge', verifyToken, requirePermission('settings'), purgeLineMediaHandler);

export default router;
