const { isValidObjectId } = require('mongoose');
const { User, Conversation, Report } = require('../models');
const { notFound, conflict, badRequest } = require('../utils/AppError');
const { selfUser, publicUser, mediaOut } = require('../services/serialize');
const { contactIdsOf } = require('../services/conversation.service');
const { processUpload } = require('../services/media.service');
const { removeMedia } = require('../services/storage');
const { escapeRegex } = require('../services/message.service');
const realtime = require('../services/realtime');

/** Tells everyone who shares a chat with the user to refresh their profile. */
async function announceProfileChange(user) {
  const convs = await Conversation.find({ participants: user._id }, { _id: 1 }).lean();
  const io = realtime.getIO();
  if (io && convs.length) io.to(convs.map((c) => `conv:${c._id}`)).emit('user:updated', { id: String(user._id), name: user.name });
}

async function getMe(req, res) {
  res.json({ user: selfUser(req.user) });
}

async function updateMe(req, res) {
  const updates = req.body;
  for (const field of ['username', 'email', 'phone']) {
    if (updates[field] && updates[field] !== req.user[field] && (await User.exists({ [field]: updates[field], _id: { $ne: req.user._id } }))) {
      throw conflict(`This ${field} is already in use`);
    }
  }
  Object.assign(req.user, updates);
  await req.user.save();
  await announceProfileChange(req.user);
  res.json({ user: selfUser(req.user) });
}

async function updateAvatar(req, res) {
  const media = await processUpload(req.file, { purpose: 'avatar' });
  const old = req.user.avatar ? req.user.avatar.toObject() : null;
  req.user.avatar = media;
  await req.user.save();
  await removeMedia(old);
  await announceProfileChange(req.user);
  res.json({ user: selfUser(req.user) });
}

async function removeAvatar(req, res) {
  const old = req.user.avatar ? req.user.avatar.toObject() : null;
  req.user.avatar = undefined;
  await req.user.save();
  await removeMedia(old);
  await announceProfileChange(req.user);
  res.json({ user: selfUser(req.user) });
}

const settingsUpdater = (key) => async (req, res) => {
  for (const [k, v] of Object.entries(req.body)) req.user.set(`${key}.${k}`, v);
  await req.user.save();
  if (key === 'privacy') await announceProfileChange(req.user);
  res.json({ user: selfUser(req.user) });
};

async function searchUsers(req, res) {
  const q = req.q.q;
  const filter = { _id: { $ne: req.user._id } };
  if (q) {
    const rx = { $regex: escapeRegex(q), $options: 'i' };
    // name/username: partial match. email/phone: exact match only (privacy)
    filter.$or = [{ name: rx }, { username: rx }, { email: q.toLowerCase() }, { phone: q.replace(/[\s\-()]/g, '') }];
  }
  const [users, contactIds] = await Promise.all([User.find(filter).sort({ name: 1 }).limit(50), contactIdsOf(req.user._id)]);
  res.json({ users: users.map((u) => publicUser(u, req.user._id, contactIds)) });
}

async function getUser(req, res) {
  if (!isValidObjectId(req.params.id)) throw notFound('User not found');
  const user = await User.findById(req.params.id);
  if (!user) throw notFound('User not found');
  const [contactIds, groups] = await Promise.all([
    contactIdsOf(req.user._id),
    Conversation.find({ type: 'group', participants: { $all: [req.user._id, user._id] } }, { name: 1 }).lean(),
  ]);
  res.json({
    user: { ...publicUser(user, req.user._id, contactIds), commonGroups: groups.map((g) => ({ id: String(g._id), name: g.name })) },
  });
}

/** Block a user: they can no longer message this account (one-to-one chats). */
async function blockUser(req, res) {
  const targetId = req.params.id;
  if (!isValidObjectId(targetId) || String(targetId) === String(req.user._id)) throw badRequest('Invalid user');
  if (!(await User.exists({ _id: targetId }))) throw notFound('User not found');
  await User.updateOne({ _id: req.user._id }, { $addToSet: { blocked: targetId } });
  const user = await User.findById(req.user._id);
  res.json({ user: selfUser(user) });
}

async function unblockUser(req, res) {
  const targetId = req.params.id;
  if (!isValidObjectId(targetId)) throw badRequest('Invalid user');
  await User.updateOne({ _id: req.user._id }, { $pull: { blocked: targetId } });
  const user = await User.findById(req.user._id);
  res.json({ user: selfUser(user) });
}

async function listBlocked(req, res) {
  const me = await User.findById(req.user._id).populate('blocked', 'name username about avatar');
  res.json({
    users: (me.blocked || []).map((u) => ({ id: String(u._id), name: u.name, username: u.username, about: u.about, avatar: mediaOut(u.avatar) })),
  });
}

/** File an abuse report against a user. Visible to admins only. */
async function reportUser(req, res) {
  const targetId = req.params.id;
  if (!isValidObjectId(targetId) || String(targetId) === String(req.user._id)) throw badRequest('Invalid user');
  if (!(await User.exists({ _id: targetId }))) throw notFound('User not found');
  await Report.create({ reporter: req.user._id, target: targetId, reason: req.body.reason, details: req.body.details || '' });
  res.status(201).json({ reported: true });
}

module.exports = {
  getMe,
  updateMe,
  updateAvatar,
  removeAvatar,
  updatePrivacy: settingsUpdater('privacy'),
  updateNotificationSettings: settingsUpdater('notificationSettings'),
  updatePreferences: settingsUpdater('preferences'),
  searchUsers,
  getUser,
  blockUser,
  unblockUser,
  listBlocked,
  reportUser,
};
