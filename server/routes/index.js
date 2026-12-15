const { Router } = require('express');
const { requireAuth } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { upload } = require('../middleware/upload');
const { authLimiter, uploadLimiter } = require('../middleware/rateLimit');
const { schemas: s } = require('../utils/validators');

const auth = require('../controllers/auth.controller');
const users = require('../controllers/users.controller');
const conversations = require('../controllers/conversations.controller');
const messages = require('../controllers/messages.controller');
const groups = require('../controllers/groups.controller');
const status = require('../controllers/status.controller');
const misc = require('../controllers/misc.controller');

const { z } = require('zod');
const convIdParam = z.object({ conversationId: s.objectId });

const router = Router();

// ---------- Auth ----------
router.post('/auth/register', authLimiter, upload.single('avatar'), validate({ body: s.register }), auth.register);
router.post('/auth/login', authLimiter, validate({ body: s.login }), auth.login);
router.post('/auth/logout', auth.logout);
router.post('/auth/logout-all', requireAuth, auth.logoutAll);
router.post('/auth/forgot-password', authLimiter, validate({ body: s.forgotPassword }), auth.forgotPassword);
router.post('/auth/reset-password', authLimiter, validate({ body: s.resetPassword }), auth.resetPassword);
router.post('/auth/change-password', requireAuth, authLimiter, validate({ body: s.changePassword }), auth.changePassword);

// Everything below requires authentication
router.use(requireAuth);

// ---------- Users ----------
router.get('/users/me', users.getMe);
router.put('/users/me', validate({ body: s.updateMe }), users.updateMe);
router.put('/users/me/avatar', uploadLimiter, upload.single('avatar'), users.updateAvatar);
router.delete('/users/me/avatar', users.removeAvatar);
router.put('/users/privacy', validate({ body: s.privacy }), users.updatePrivacy);
router.put('/users/notification-settings', validate({ body: s.notificationSettings }), users.updateNotificationSettings);
router.put('/users/preferences', validate({ body: s.preferences }), users.updatePreferences);
router.get('/users/search', validate({ query: s.searchQuery }), users.searchUsers);
router.get('/users/blocked', users.listBlocked);
router.post('/users/:id/block', validate({ params: s.idParam }), users.blockUser);
router.delete('/users/:id/block', validate({ params: s.idParam }), users.unblockUser);
router.post('/users/:id/report', validate({ params: s.idParam, body: s.report }), users.reportUser);
router.get('/users/:id', validate({ params: s.idParam }), users.getUser);

// ---------- Conversations ----------
router.get('/conversations', conversations.list);
router.post('/conversations', validate({ body: s.createPrivate }), conversations.createPrivate);
router.get('/conversations/:id', validate({ params: s.idParam }), conversations.get);
router.put('/conversations/:id', validate({ params: s.idParam, body: s.conversationAction }), conversations.update);
router.delete('/conversations/:id', validate({ params: s.idParam }), conversations.remove);
router.post('/conversations/:id/read', validate({ params: s.idParam }), conversations.markRead);
router.get('/conversations/:id/media', validate({ params: s.idParam }), conversations.media);

// ---------- Messages ----------
router.get('/messages/starred', messages.starred);
router.post('/messages', validate({ body: s.sendMessage }), messages.send);
router.get('/messages/:conversationId', validate({ params: convIdParam, query: s.listMessages }), messages.list);
router.put('/messages/:id', validate({ params: s.idParam, body: s.editMessage }), messages.edit);
router.delete('/messages/:id', validate({ params: s.idParam, query: s.deleteMessageQuery }), messages.remove);
router.post('/messages/:id/reactions', validate({ params: s.idParam, body: s.reaction }), messages.react);
router.post('/messages/:id/star', validate({ params: s.idParam }), messages.star);
router.post('/messages/:id/forward', validate({ params: s.idParam, body: s.forward }), messages.forward);
router.post('/messages/:id/read', validate({ params: s.idParam }), messages.read);
router.get('/messages/:id/info', validate({ params: s.idParam }), messages.info);

// ---------- Groups ----------
router.post('/groups', uploadLimiter, upload.single('image'), validate({ body: s.createGroup }), groups.create);
router.put('/groups/:id', upload.single('image'), validate({ params: s.idParam, body: s.updateGroup }), groups.update);
router.delete('/groups/:id/image', validate({ params: s.idParam }), groups.removeImage);
router.post('/groups/:id/members', validate({ params: s.idParam, body: s.addMembers }), groups.addMembers);
router.delete('/groups/:id/members/:userId', validate({ params: s.memberParams }), groups.removeMember);
router.post('/groups/:id/admins/:userId', validate({ params: s.memberParams }), groups.promote);
router.delete('/groups/:id/admins/:userId', validate({ params: s.memberParams }), groups.demote);
router.post('/groups/:id/leave', validate({ params: s.idParam }), groups.leave);

// ---------- Status ----------
router.post('/status', uploadLimiter, upload.single('media'), validate({ body: s.createStatus }), status.create);
router.get('/status', status.feed);
router.get('/status/:id', validate({ params: s.idParam }), status.getOne);
router.delete('/status/:id', validate({ params: s.idParam }), status.remove);
router.post('/status/:id/view', validate({ params: s.idParam }), status.view);
router.get('/status/:id/viewers', validate({ params: s.idParam }), status.viewers);

// ---------- Notifications ----------
router.get('/notifications', misc.listNotifications);
router.put('/notifications/read-all', misc.markAllNotificationsRead);
router.put('/notifications/:id/read', validate({ params: s.idParam }), misc.markNotificationRead);
router.delete('/notifications/:id', validate({ params: s.idParam }), misc.deleteNotification);
router.delete('/notifications', misc.clearNotifications);

// ---------- Calls ----------
router.get('/calls', misc.callHistory);
router.get('/calls/config', misc.iceConfig);

// ---------- Search & uploads ----------
router.get('/search', validate({ query: s.searchQuery }), misc.globalSearch);
router.post('/uploads', uploadLimiter, upload.single('file'), misc.uploadFile);

module.exports = router;
