const { Schema, model } = require('mongoose');
const { mediaSchema } = require('./shared');

const visibility = { type: String, enum: ['everyone', 'contacts', 'nobody'], default: 'everyone' };

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 50 },
    username: { type: String, required: true, unique: true, lowercase: true, trim: true, match: /^[a-z0-9_.]{3,24}$/ },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
    phone: { type: String, required: true, unique: true, trim: true, match: /^\+?[0-9]{10,15}$/ },
    passwordHash: { type: String, required: true, select: false },
    avatar: { type: mediaSchema, default: undefined },
    about: { type: String, default: 'Hey there! I am using Chatly.', maxlength: 140 },
    lastSeen: { type: Date, default: Date.now },
    isOnline: { type: Boolean, default: false },

    // Users this account has blocked (one-to-one chats only)
    blocked: [{ type: Schema.Types.ObjectId, ref: 'User' }],

    // Incremented on "logout from all sessions" / password change → invalidates every JWT issued before
    tokenVersion: { type: Number, default: 0, select: false },
    resetPasswordTokenHash: { type: String, select: false },
    resetPasswordExpires: { type: Date, select: false },

    privacy: {
      lastSeen: visibility,
      online: visibility,
      profilePhoto: visibility,
      about: visibility,
      status: { type: String, enum: ['everyone', 'contacts'], default: 'contacts' },
      readReceipts: { type: Boolean, default: true },
    },
    notificationSettings: {
      messages: { type: Boolean, default: true },
      groups: { type: Boolean, default: true },
      calls: { type: Boolean, default: true },
      sound: { type: Boolean, default: true },
      showPreview: { type: Boolean, default: true },
      browser: { type: Boolean, default: true },
    },
    preferences: {
      theme: { type: String, enum: ['light', 'dark', 'system'], default: 'system' },
      wallpaper: { type: String, default: 'default', maxlength: 32 },
      enterToSend: { type: Boolean, default: true },
      fontSize: { type: String, enum: ['small', 'medium', 'large'], default: 'medium' },
    },
  },
  { timestamps: true }
);

userSchema.index({ name: 1 });

module.exports = model('User', userSchema);
