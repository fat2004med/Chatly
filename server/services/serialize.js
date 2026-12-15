/**
 * Converts database documents into safe API objects.
 * Privacy settings are applied here so no endpoint can accidentally leak hidden data.
 */
const realtime = require('./realtime');

const id = (v) => (v ? String(v._id || v) : null);
const canSee = (setting, isContact) => setting === 'everyone' || (setting === 'contacts' && isContact);

function mediaOut(m) {
  if (!m || !m.url) return null;
  return {
    url: m.url,
    thumbnailUrl: m.thumbnailUrl || null,
    kind: m.kind,
    mimeType: m.mimeType,
    fileName: m.fileName,
    size: m.size,
    width: m.width,
    height: m.height,
    duration: m.duration,
  };
}

function selfUser(u) {
  return {
    id: id(u),
    name: u.name,
    username: u.username,
    email: u.email,
    phone: u.phone,
    avatar: mediaOut(u.avatar),
    about: u.about,
    lastSeen: u.lastSeen,
    isOnline: true,
    blockedIds: (u.blocked || []).map(String),
    privacy: u.privacy,
    notificationSettings: u.notificationSettings,
    preferences: u.preferences,
    createdAt: u.createdAt,
  };
}

/** Another user's profile as seen by `viewerId`. `contactIds` = Set of the viewer's contacts. */
function publicUser(u, viewerId, contactIds) {
  if (!u || !u._id) return null;
  if (id(u) === String(viewerId)) {
    return { id: id(u), name: u.name, username: u.username, avatar: mediaOut(u.avatar), about: u.about, isOnline: true, lastSeen: u.lastSeen, isSelf: true };
  }
  // A user is a "contact" if they share a private chat with the viewer
  const isContact = Boolean(contactIds && contactIds.has(id(u)));
  const p = u.privacy || {};
  return {
    id: id(u),
    name: u.name,
    username: u.username,
    phone: isContact ? u.phone : undefined,
    avatar: canSee(p.profilePhoto || 'everyone', isContact) ? mediaOut(u.avatar) : null,
    about: canSee(p.about || 'everyone', isContact) ? u.about : null,
    isOnline: canSee(p.online || 'everyone', isContact) ? realtime.isOnline(id(u)) : false,
    lastSeen: canSee(p.lastSeen || 'everyone', isContact) ? u.lastSeen : null,
    isContact,
    createdAt: u.createdAt,
  };
}

/** Information needed to compute message ticks for a conversation. */
function statusContext(conv) {
  const joined = new Map((conv.memberSettings || []).map((m) => [String(m.user), m.joinedAt]));
  return {
    type: conv.type,
    members: (conv.participants || []).map((p) => ({
      id: id(p),
      readReceipts: p.privacy ? p.privacy.readReceipts !== false : true,
      joinedAt: joined.get(id(p)),
    })),
  };
}

/** sent → delivered → read. In private chats "read" is only shown if both users allow read receipts. */
function messageStatus(msg, ctx) {
  const sender = id(msg.sender);
  const created = new Date(msg.createdAt);
  const others = ctx.members.filter((m) => m.id !== sender && (!m.joinedAt || new Date(m.joinedAt) <= created));
  if (!others.length) return 'sent';
  const read = new Set((msg.readBy || []).map((r) => id(r.user)));
  const delivered = new Set((msg.deliveredTo || []).map((r) => id(r.user)));
  const senderAllows = ctx.members.find((m) => m.id === sender)?.readReceipts !== false;
  const readVisible = (m) => ctx.type === 'group' || (m.readReceipts && senderAllows);
  if (others.every((m) => read.has(m.id) && readVisible(m))) return 'read';
  if (others.every((m) => delivered.has(m.id) || read.has(m.id))) return 'delivered';
  return 'sent';
}

function replyOut(r) {
  if (!r || !r._id) return null;
  return {
    id: id(r),
    senderId: id(r.sender),
    senderName: r.sender?.name || 'Unknown',
    type: r.type,
    text: r.deletedForEveryone ? '' : r.text,
    deleted: Boolean(r.deletedForEveryone),
    media: r.deletedForEveryone ? null : mediaOut(r.media) && { kind: r.media.kind, fileName: r.media.fileName, thumbnailUrl: r.media.thumbnailUrl, duration: r.media.duration },
  };
}

function serializeMessage(msg, viewerId, ctx) {
  const deleted = Boolean(msg.deletedForEveryone);
  return {
    id: id(msg),
    conversationId: id(msg.conversation),
    senderId: id(msg.sender),
    senderName: msg.sender?.name || undefined,
    type: msg.type,
    text: deleted ? '' : msg.text,
    media: deleted ? null : mediaOut(msg.media),
    replyTo: deleted ? null : replyOut(msg.replyTo),
    forwarded: Boolean(msg.forwarded),
    reactions: deleted ? [] : (msg.reactions || []).map((r) => ({ userId: id(r.user), emoji: r.emoji })),
    editedAt: msg.editedAt || null,
    deleted,
    starred: viewerId ? (msg.starredBy || []).some((u) => id(u) === String(viewerId)) : false,
    status: ctx ? messageStatus(msg, ctx) : 'sent',
    call: msg.call || null,
    createdAt: msg.createdAt,
  };
}

function lastMessageVisible(msg, settings, viewerId) {
  if (!msg || !msg._id) return false;
  if ((msg.deletedFor || []).some((u) => id(u) === String(viewerId))) return false;
  if (settings?.clearedAt && msg.createdAt <= settings.clearedAt) return false;
  if (settings?.joinedAt && msg.createdAt < settings.joinedAt) return false;
  return true;
}

function serializeConversation(conv, viewerId, { contactIds, unreadCount = 0 } = {}) {
  const vid = String(viewerId);
  const s = (conv.memberSettings || []).find((m) => String(m.user) === vid) || {};
  const now = new Date();
  const ctx = statusContext(conv);
  const out = {
    id: id(conv),
    type: conv.type,
    participants: (conv.participants || []).map((p) => publicUser(p, vid, contactIds)).filter(Boolean),
    admins: (conv.admins || []).map(id),
    createdBy: id(conv.createdBy),
    description: conv.description || '',
    settings: conv.settings || {},
    lastMessage: lastMessageVisible(conv.lastMessage, s, vid) ? serializeMessage(conv.lastMessage, vid, ctx) : null,
    lastMessageAt: conv.lastMessageAt,
    unreadCount,
    pinned: Boolean(s.pinnedAt),
    pinnedAt: s.pinnedAt || null,
    archived: Boolean(s.archived),
    muted: Boolean(s.mutedUntil && s.mutedUntil > now),
    mutedUntil: s.mutedUntil && s.mutedUntil > now ? s.mutedUntil : null,
    createdAt: conv.createdAt,
  };
  if (conv.type === 'private') {
    const other = out.participants.find((p) => p.id !== vid);
    out.name = other ? other.name : 'Deleted user';
    out.avatar = other ? other.avatar : null;
    out.otherUserId = other ? other.id : null;
  } else {
    out.name = conv.name;
    out.avatar = mediaOut(conv.image);
  }
  return out;
}

function serializeNotification(n) {
  return {
    id: id(n),
    type: n.type,
    text: n.text,
    count: n.count,
    isRead: n.isRead,
    createdAt: n.updatedAt || n.createdAt,
    sender: n.sender && n.sender._id ? { id: id(n.sender), name: n.sender.name } : null,
    conversationId: id(n.conversation),
    conversationName: n.conversation?.type === 'group' ? n.conversation.name : undefined,
    messageId: id(n.message),
    callId: id(n.call),
  };
}

module.exports = {
  id,
  canSee,
  mediaOut,
  selfUser,
  publicUser,
  statusContext,
  messageStatus,
  serializeMessage,
  serializeConversation,
  serializeNotification,
};
