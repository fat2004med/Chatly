const { isValidObjectId, Types } = require('mongoose');
const { Conversation, Message, User } = require('../models');
const { badRequest, forbidden, notFound } = require('../utils/AppError');
const { verifyMediaToken } = require('../utils/tokens');
const { serializeMessage, statusContext, messageStatus, id } = require('./serialize');
const { getConversationForMember, visibleSince, POPULATE, contactIdsOf } = require('./conversation.service');
const notifications = require('./notification.service');
const { removeMedia } = require('./storage');
const realtime = require('./realtime');

const MSG_POPULATE = [
  { path: 'sender', select: 'name' },
  { path: 'replyTo', select: 'sender type text media deletedForEveryone', populate: { path: 'sender', select: 'name' } },
];
const EDIT_WINDOW_MS = 15 * 60 * 1000;
const DELETE_EVERYONE_WINDOW_MS = 2 * 24 * 60 * 60 * 1000;
const MEDIA_TYPES = { image: ['image'], video: ['video'], audio: ['audio'], voice: ['audio'], document: ['document'] };

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function visibleFilter(conv, userId) {
  return {
    conversation: conv._id,
    createdAt: visibleSince(conv, userId),
    deletedFor: { $ne: new Types.ObjectId(String(userId)) },
  };
}

async function loadMessageForMember(messageId, userId) {
  if (!isValidObjectId(messageId)) throw notFound('Message not found');
  const msg = await Message.findById(messageId);
  if (!msg) throw notFound('Message not found');
  const conv = await getConversationForMember(msg.conversation, userId); // throws if not a member
  return { msg, conv };
}

/** Paginated history (newest page first, returned oldest→newest). */
async function listMessages(userId, conversationId, { before, limit = 40 } = {}) {
  const conv = await getConversationForMember(conversationId, userId, { populate: true });
  const filter = visibleFilter(conv, userId);
  if (before) {
    if (!isValidObjectId(before)) throw badRequest('Invalid cursor');
    filter._id = { $lt: new Types.ObjectId(String(before)) };
  }
  const docs = await Message.find(filter).sort({ _id: -1 }).limit(limit + 1).populate(MSG_POPULATE);
  const hasMore = docs.length > limit;
  const ctx = statusContext(conv);
  return {
    messages: docs.slice(0, limit).reverse().map((m) => serializeMessage(m, userId, ctx)),
    hasMore,
  };
}

/** Creates a message, updates the conversation and pushes it to every member in real time. */
async function createAndBroadcast({ sender, conv, type, text = '', media, replyTo = null, forwarded = false, forwardedFrom = null, call, clientId }) {
  const now = new Date();
  const recipients = conv.participants.map(String).filter((p) => p !== String(sender._id));
  const msg = await Message.create({
    conversation: conv._id,
    sender: sender._id,
    type,
    text,
    media,
    replyTo,
    forwarded,
    forwardedFrom,
    call,
    // a recipient with an open connection receives the push immediately → delivered
    deliveredTo: type === 'system' ? [] : recipients.filter((r) => realtime.isOnline(r)).map((user) => ({ user, at: now })),
    readBy: [],
  });
  await Conversation.updateOne(
    { _id: conv._id },
    { $set: { lastMessage: msg._id, lastMessageAt: msg.createdAt, 'memberSettings.$[m].hidden': false } },
    { arrayFilters: [{ 'm.hidden': true }] }
  );
  await msg.populate(MSG_POPULATE);
  const ctx = statusContext(conv);
  const out = serializeMessage(msg, null, ctx);
  if (clientId) out.clientId = clientId; // lets the sender match its optimistic message
  realtime.toConversation(conv._id, 'message:new', out);
  if (type !== 'system' && type !== 'call') notifications.onNewMessage(conv, msg, sender).catch((e) => console.error('notify failed', e));
  return out;
}

async function sendMessage(user, { conversationId, type = 'text', text = '', mediaToken, replyTo, clientId }) {
  const conv = await getConversationForMember(conversationId, user._id);
  if (conv.type === 'group' && conv.settings?.onlyAdminsCanSend && !conv.isAdmin(user._id)) {
    throw forbidden('Only admins can send messages to this group');
  }
  if (conv.type === 'private') {
    const otherId = conv.participants.map(String).find((p) => p !== String(user._id));
    if (otherId) {
      const blocked = await User.exists({ $or: [{ _id: otherId, blocked: user._id }, { _id: user._id, blocked: otherId }] });
      if (blocked) throw forbidden("You can't send messages to this contact");
    }
  }
  text = String(text || '').trim();
  let media;
  if (type === 'text') {
    if (!text) throw badRequest('Message cannot be empty');
  } else {
    if (!MEDIA_TYPES[type]) throw badRequest('Invalid message type');
    if (!mediaToken) throw badRequest('Attachment is missing');
    try {
      media = verifyMediaToken(mediaToken, user._id);
    } catch {
      throw badRequest('Attachment expired, please upload it again');
    }
    if (!MEDIA_TYPES[type].includes(media.kind)) throw badRequest('Attachment does not match message type');
  }
  let replyId = null;
  if (replyTo) {
    if (!isValidObjectId(replyTo)) throw badRequest('Invalid reply');
    const original = await Message.exists({ _id: replyTo, conversation: conv._id });
    if (!original) throw badRequest('The message you replied to no longer exists');
    replyId = replyTo;
  }
  return createAndBroadcast({ sender: user, conv, type, text, media, replyTo: replyId, clientId });
}

async function createSystemMessage(conv, actor, text) {
  return createAndBroadcast({ sender: actor, conv, type: 'system', text });
}

/** Marks all unread messages in a conversation as read and notifies the senders. */
async function markConversationRead(userId, conversationId) {
  const conv = await getConversationForMember(conversationId, userId, { populate: true });
  const uid = new Types.ObjectId(String(userId));
  const filter = { ...visibleFilter(conv, userId), sender: { $ne: uid }, 'readBy.user': { $ne: uid } };
  const unread = await Message.find(filter, { _id: 1 }).limit(2000).lean();
  if (unread.length) {
    const ids = unread.map((m) => m._id);
    const now = new Date();
    await Message.updateMany({ _id: { $in: ids } }, { $push: { readBy: { user: uid, at: now } } });
    await Message.updateMany({ _id: { $in: ids }, 'deliveredTo.user': { $ne: uid } }, { $push: { deliveredTo: { user: uid, at: now } } });
    const updated = await Message.find({ _id: { $in: ids } }, { sender: 1, readBy: 1, deliveredTo: 1, createdAt: 1 }).lean();
    const ctx = statusContext(conv);
    realtime.toConversation(conv._id, 'message:read', {
      conversationId: String(conv._id),
      readerId: String(userId),
      updates: updated.map((m) => ({ id: String(m._id), status: messageStatus(m, ctx) })),
    });
  }
  await notifications.markConversationNotificationsRead(userId, conv._id);
  return { read: unread.length };
}

/** Called when a user connects: everything sent to them while offline is now delivered. */
async function markDeliveredOnConnect(userId) {
  const uid = new Types.ObjectId(String(userId));
  const convs = await Conversation.find({ participants: uid }).populate({ path: 'participants', select: 'privacy' });
  for (const conv of convs) {
    const pending = await Message.find(
      { ...visibleFilter(conv, userId), sender: { $ne: uid }, type: { $ne: 'system' }, 'deliveredTo.user': { $ne: uid } },
      { _id: 1 }
    ).limit(1000).lean();
    if (!pending.length) continue;
    const ids = pending.map((m) => m._id);
    await Message.updateMany({ _id: { $in: ids } }, { $push: { deliveredTo: { user: uid, at: new Date() } } });
    const updated = await Message.find({ _id: { $in: ids } }, { sender: 1, readBy: 1, deliveredTo: 1, createdAt: 1 }).lean();
    const ctx = statusContext(conv);
    realtime.toConversation(conv._id, 'message:delivered', {
      conversationId: String(conv._id),
      updates: updated.map((m) => ({ id: String(m._id), status: messageStatus(m, ctx) })),
    });
  }
}

async function editMessage(user, messageId, text) {
  const { msg, conv } = await loadMessageForMember(messageId, user._id);
  if (String(msg.sender) !== String(user._id)) throw forbidden('You can only edit your own messages');
  if (msg.deletedForEveryone) throw badRequest('This message was deleted');
  if (!['text', 'image', 'video', 'document'].includes(msg.type)) throw badRequest('This message cannot be edited');
  if (Date.now() - msg.createdAt.getTime() > EDIT_WINDOW_MS) throw badRequest('Messages can only be edited within 15 minutes');
  text = String(text || '').trim();
  if (!text && msg.type === 'text') throw badRequest('Message cannot be empty');
  msg.text = text;
  msg.editedAt = new Date();
  await msg.save();
  const payload = { conversationId: String(conv._id), messageId: String(msg._id), text: msg.text, editedAt: msg.editedAt };
  realtime.toConversation(conv._id, 'message:edit', payload);
  return payload;
}

async function deleteMessage(user, messageId, scope = 'me') {
  const { msg, conv } = await loadMessageForMember(messageId, user._id);
  const payload = { conversationId: String(conv._id), messageId: String(msg._id), scope };
  if (scope === 'everyone') {
    if (String(msg.sender) !== String(user._id)) throw forbidden('You can only delete your own messages for everyone');
    if (msg.type === 'system' || msg.type === 'call') throw badRequest('This message cannot be deleted for everyone');
    if (Date.now() - msg.createdAt.getTime() > DELETE_EVERYONE_WINDOW_MS) throw badRequest('Messages older than 2 days can only be deleted for you');
    const media = msg.media ? msg.media.toObject() : null;
    msg.deletedForEveryone = true;
    msg.text = '';
    msg.media = undefined;
    msg.reactions = [];
    await msg.save();
    // delete the file only if no forwarded copy still uses it
    if (media && !(await Message.exists({ 'media.url': media.url, _id: { $ne: msg._id } }))) await removeMedia(media);
    realtime.toConversation(conv._id, 'message:delete', payload);
  } else {
    await Message.updateOne({ _id: msg._id }, { $addToSet: { deletedFor: user._id } });
    realtime.toUser(user._id, 'message:delete', payload);
  }
  return payload;
}

async function reactToMessage(user, messageId, emoji) {
  const { msg, conv } = await loadMessageForMember(messageId, user._id);
  if (msg.deletedForEveryone || msg.type === 'system') throw badRequest('You cannot react to this message');
  const existing = msg.reactions.find((r) => String(r.user) === String(user._id));
  if (existing && existing.emoji === emoji) msg.reactions = msg.reactions.filter((r) => r !== existing);
  else if (existing) {
    existing.emoji = emoji;
    existing.at = new Date();
  } else msg.reactions.push({ user: user._id, emoji });
  await msg.save();
  const payload = {
    conversationId: String(conv._id),
    messageId: String(msg._id),
    reactions: msg.reactions.map((r) => ({ userId: String(r.user), emoji: r.emoji })),
  };
  realtime.toConversation(conv._id, 'message:reaction', payload);
  return payload;
}

async function toggleStar(user, messageId) {
  const { msg } = await loadMessageForMember(messageId, user._id);
  const starred = msg.starredBy.some((u) => String(u) === String(user._id));
  await Message.updateOne({ _id: msg._id }, starred ? { $pull: { starredBy: user._id } } : { $addToSet: { starredBy: user._id } });
  return { messageId: String(msg._id), starred: !starred };
}

async function listStarred(userId) {
  const convIds = (await Conversation.find({ participants: userId }, { _id: 1 }).lean()).map((c) => c._id);
  const docs = await Message.find({ starredBy: userId, conversation: { $in: convIds }, deletedForEveryone: false, deletedFor: { $ne: userId } })
    .sort({ createdAt: -1 })
    .limit(200)
    .populate([...MSG_POPULATE, { path: 'conversation', select: 'type name participants', populate: { path: 'participants', select: 'name' } }]);
  return docs.map((m) => ({
    ...serializeMessage(m, userId),
    conversationId: id(m.conversation),
    conversationName:
      m.conversation.type === 'group' ? m.conversation.name : m.conversation.participants.find((p) => String(p._id) !== String(userId))?.name,
  }));
}

async function forwardMessage(user, messageId, conversationIds) {
  const { msg } = await loadMessageForMember(messageId, user._id);
  if (msg.deletedForEveryone || ['system', 'call'].includes(msg.type)) throw badRequest('This message cannot be forwarded');
  const results = [];
  for (const cid of [...new Set(conversationIds)].slice(0, 5)) {
    const conv = await getConversationForMember(cid, user._id);
    if (conv.type === 'group' && conv.settings?.onlyAdminsCanSend && !conv.isAdmin(user._id)) continue;
    results.push(
      await createAndBroadcast({
        sender: user,
        conv,
        type: msg.type,
        text: msg.text,
        media: msg.media ? msg.media.toObject() : undefined,
        forwarded: true,
        forwardedFrom: msg._id,
      })
    );
  }
  return results;
}

/** Who received / read my message (shown in "Message info"). */
async function messageInfo(user, messageId) {
  const { msg, conv } = await loadMessageForMember(messageId, user._id);
  if (String(msg.sender) !== String(user._id)) throw forbidden('Only the sender can view message info');
  await msg.populate([{ path: 'readBy.user', select: 'name avatar privacy' }, { path: 'deliveredTo.user', select: 'name avatar' }]);
  const readers = conv.type === 'group' ? msg.readBy : msg.readBy.filter((r) => r.user?.privacy?.readReceipts !== false && user.privacy?.readReceipts !== false);
  return {
    readBy: readers.filter((r) => r.user).map((r) => ({ userId: id(r.user), name: r.user.name, at: r.at })),
    deliveredTo: msg.deliveredTo.filter((r) => r.user).map((r) => ({ userId: id(r.user), name: r.user.name, at: r.at })),
  };
}

/** Searches only inside the user's own conversations. */
async function searchMessages(userId, q, conversationId) {
  const convQuery = { participants: userId };
  if (conversationId) {
    if (!isValidObjectId(conversationId)) throw badRequest('Invalid conversation');
    convQuery._id = conversationId;
  }
  const convs = await Conversation.find(convQuery).populate(POPULATE[0]);
  if (!convs.length) return [];
  const uid = new Types.ObjectId(String(userId));
  const docs = await Message.find({
    $or: convs.map((c) => ({ conversation: c._id, createdAt: visibleSince(c, userId) })),
    text: { $regex: escapeRegex(q.slice(0, 100)), $options: 'i' },
    type: { $nin: ['system', 'call'] },
    deletedForEveryone: false,
    deletedFor: { $ne: uid },
  })
    .sort({ _id: -1 })
    .limit(50)
    .populate(MSG_POPULATE);
  const byId = new Map(convs.map((c) => [String(c._id), c]));
  return docs.map((m) => {
    const c = byId.get(String(m.conversation));
    const other = c.type === 'private' ? c.participants.find((p) => String(p._id) !== String(userId)) : null;
    return { ...serializeMessage(m, userId), conversationName: c.type === 'group' ? c.name : other?.name, conversationType: c.type };
  });
}

async function sharedMedia(userId, conversationId) {
  const conv = await getConversationForMember(conversationId, userId);
  const docs = await Message.find({ ...visibleFilter(conv, userId), type: { $in: ['image', 'video', 'document', 'audio'] }, deletedForEveryone: false })
    .sort({ _id: -1 })
    .limit(120)
    .populate(MSG_POPULATE);
  return docs.map((m) => serializeMessage(m, userId));
}

async function createCallMessage(conv, callerId, call) {
  const sender = await User.findById(callerId, { name: 1 });
  if (!sender) return null;
  return createAndBroadcast({
    sender,
    conv,
    type: 'call',
    text: '',
    call: { callId: call._id, callType: call.type, status: call.status, duration: call.duration },
  });
}

module.exports = {
  listMessages,
  sendMessage,
  createSystemMessage,
  createCallMessage,
  markConversationRead,
  markDeliveredOnConnect,
  editMessage,
  deleteMessage,
  reactToMessage,
  toggleStar,
  listStarred,
  forwardMessage,
  messageInfo,
  searchMessages,
  sharedMedia,
  escapeRegex,
  contactIdsOf,
};
