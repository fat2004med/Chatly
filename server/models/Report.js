const { Schema, model } = require('mongoose');

/** Abuse reports filed by users against other users. Reviewed by an admin, never shown to the reported user. */
const reportSchema = new Schema(
  {
    reporter: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    target: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    messageId: { type: Schema.Types.ObjectId, ref: 'Message' },
    reason: { type: String, enum: ['spam', 'abuse', 'harassment', 'other'], required: true },
    details: { type: String, maxlength: 500, default: '' },
  },
  { timestamps: true }
);

reportSchema.index({ reporter: 1, target: 1, createdAt: -1 });

module.exports = model('Report', reportSchema);
