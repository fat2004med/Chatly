/** Shared zod schemas – used by REST routes and Socket.IO handlers. */
const { z } = require('zod');

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid id');
const normalizePhone = (v) => String(v || '').replace(/[\s\-()]/g, '');
const phone = z.preprocess(normalizePhone, z.string().regex(/^\+?[0-9]{10,15}$/, 'Enter a valid phone number (10–15 digits, optional +country code)'));
const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128)
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/[0-9]/, 'Password must contain a number');
const email = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address').max(254));
const username = z.string().trim().toLowerCase().regex(/^[a-z0-9_.]{3,24}$/, 'Username: 3–24 letters, numbers, _ or .');
const name = z.string().trim().min(1, 'Name is required').max(50);
const bool = z.preprocess((v) => (v === 'true' ? true : v === 'false' ? false : v), z.boolean());
const idList = z.preprocess((v) => {
  if (typeof v === 'string') {
    try {
      return JSON.parse(v);
    } catch {
      return v.split(',').filter(Boolean);
    }
  }
  return v;
}, z.array(objectId).max(256));
const visibility = z.enum(['everyone', 'contacts', 'nobody']);

const schemas = {
  objectId,
  idParam: z.object({ id: objectId }),

  register: z
    .object({
      name,
      email,
      phone,
      username: username.optional().or(z.literal('').transform(() => undefined)),
      password,
      confirmPassword: z.string(),
    })
    .refine((d) => d.password === d.confirmPassword, { message: 'Passwords do not match', path: ['confirmPassword'] }),
  login: z.object({ identifier: z.string().trim().min(3, 'Enter your email or phone').max(254), password: z.string().min(1, 'Password is required').max(128) }),
  forgotPassword: z.object({ email }),
  resetPassword: z
    .object({ token: z.string().regex(/^[a-f0-9]{64}$/, 'Invalid or expired reset link'), password, confirmPassword: z.string() })
    .refine((d) => d.password === d.confirmPassword, { message: 'Passwords do not match', path: ['confirmPassword'] }),
  changePassword: z
    .object({ currentPassword: z.string().min(1).max(128), newPassword: password, confirmPassword: z.string() })
    .refine((d) => d.newPassword === d.confirmPassword, { message: 'Passwords do not match', path: ['confirmPassword'] }),

  updateMe: z.object({
    name: name.optional(),
    username: username.optional(),
    about: z.string().trim().max(140).optional(),
    phone: phone.optional(),
    email: email.optional(),
  }),
  privacy: z.object({
    lastSeen: visibility.optional(),
    online: visibility.optional(),
    profilePhoto: visibility.optional(),
    about: visibility.optional(),
    status: z.enum(['everyone', 'contacts']).optional(),
    readReceipts: z.boolean().optional(),
  }),
  report: z.object({
    reason: z.enum(['spam', 'abuse', 'harassment', 'other']),
    details: z.string().trim().max(500).optional(),
  }),
  notificationSettings: z.object({
    messages: z.boolean().optional(),
    groups: z.boolean().optional(),
    calls: z.boolean().optional(),
    sound: z.boolean().optional(),
    showPreview: z.boolean().optional(),
    browser: z.boolean().optional(),
  }),
  preferences: z.object({
    theme: z.enum(['light', 'dark', 'system']).optional(),
    wallpaper: z.string().regex(/^[a-z0-9-]{1,32}$/).optional(),
    enterToSend: z.boolean().optional(),
    fontSize: z.enum(['small', 'medium', 'large']).optional(),
  }),
  searchQuery: z.object({ q: z.string().trim().max(100).default('') }),

  createPrivate: z.object({ userId: objectId }),
  conversationAction: z.object({
    action: z.enum(['pin', 'unpin', 'archive', 'unarchive', 'mute', 'unmute', 'clear', 'delete']),
    muteHours: z.coerce.number().min(0).max(24 * 365).optional(),
  }),

  listMessages: z.object({ before: objectId.optional(), limit: z.coerce.number().int().min(1).max(100).default(40) }),
  sendMessage: z.object({
    conversationId: objectId,
    type: z.enum(['text', 'image', 'video', 'audio', 'voice', 'document']).default('text'),
    text: z.string().max(5000).default(''),
    mediaToken: z.string().max(4000).optional(),
    replyTo: objectId.optional().nullable(),
    clientId: z.string().max(64).optional(),
  }),
  editMessage: z.object({ text: z.string().max(5000) }),
  deleteMessageQuery: z.object({ scope: z.enum(['me', 'everyone']).default('me') }),
  reaction: z.object({ emoji: z.string().min(1).max(16) }),
  forward: z.object({ conversationIds: z.array(objectId).min(1).max(5) }),

  createGroup: z.object({
    name: z.string().trim().min(1, 'Group name is required').max(60),
    description: z.string().trim().max(500).default(''),
    participantIds: idList.refine((a) => a.length >= 1, 'Add at least one member'),
  }),
  updateGroup: z.object({
    name: z.string().trim().min(1).max(60).optional(),
    description: z.string().trim().max(500).optional(),
    onlyAdminsCanSend: bool.optional(),
    onlyAdminsCanEdit: bool.optional(),
  }),
  addMembers: z.object({ userIds: idList.refine((a) => a.length >= 1, 'Select at least one contact') }),
  memberParams: z.object({ id: objectId, userId: objectId }),

  createStatus: z.object({
    type: z.enum(['text', 'image', 'video']),
    text: z.string().trim().max(700).default(''),
    backgroundColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#075E54'),
    caption: z.string().trim().max(300).default(''),
    privacy: z.enum(['contacts', 'everyone']).optional(),
    duration: z.coerce.number().optional(),
  }),

  conversationRef: z.object({ conversationId: objectId }),
  typing: z.object({ conversationId: objectId, kind: z.enum(['typing', 'recording']).default('typing') }),
  delivered: z.object({ conversationId: objectId, messageIds: z.array(objectId).max(500) }),
  socketEdit: z.object({ messageId: objectId, text: z.string().max(5000) }),
  socketDelete: z.object({ messageId: objectId, scope: z.enum(['me', 'everyone']).default('me') }),
  socketReaction: z.object({ messageId: objectId, emoji: z.string().min(1).max(16) }),
  callInitiate: z.object({ conversationId: objectId, type: z.enum(['voice', 'video']) }),
  callRef: z.object({ callId: objectId }),
  callSignal: z.object({ callId: objectId, sdp: z.object({ type: z.enum(['offer', 'answer']), sdp: z.string().max(20000) }) }),
  callIce: z.object({ callId: objectId, candidate: z.object({ candidate: z.string().max(2000), sdpMid: z.string().max(64).nullable().optional(), sdpMLineIndex: z.number().nullable().optional(), usernameFragment: z.string().max(256).nullable().optional() }) }),
  callMediaState: z.object({ callId: objectId, audio: z.boolean(), video: z.boolean() }),
};

module.exports = { schemas, normalizePhone };
