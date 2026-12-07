const mongoose = require('mongoose');

const eventSchema = new mongoose.Schema({
  organization: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
  title: { type: String, required: true, trim: true, maxlength: 180 },
  description: { type: String, trim: true, default: '' },
  eventDate: { type: Date, default: null, index: true },
  endDate: { type: Date, default: null },
  venue: { type: String, trim: true, default: '' },
  status: { type: String, enum: ['Upcoming', 'Completed', 'Cancelled'], default: 'Upcoming', index: true },
  capacity: { type: Number, min: 1, default: null },
  banner: { url: { type: String, default: '' }, publicId: { type: String, default: '' } },
  gallery: [{ url: String, publicId: String, caption: { type: String, default: '' }, uploadedAt: { type: Date, default: Date.now } }],
  rsvps: [{ user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }, createdAt: { type: Date, default: Date.now }, attended: { type: Boolean, default: false } }],
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true });

eventSchema.index({ organization: 1, title: 1, eventDate: 1 }, { unique: true });

module.exports = mongoose.model('Event', eventSchema);
