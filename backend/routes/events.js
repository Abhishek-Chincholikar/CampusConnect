const express = require('express');
const multer = require('multer');
const Event = require('../models/Event');
const Organization = require('../models/Organization');
const User = require('../models/User');
const cloudinary = require('../config/cloudinary');
const { authenticate } = require('../middleware/auth');

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 }, fileFilter(req, file, cb) { cb(null, /^image\/(jpeg|png|webp|gif)$/.test(file.mimetype)); } });

const canManage = async (user, organization) => {
  if (user.role === 'Admin') return true;
  if (user.role === 'Faculty') return false;
  const freshUser = await User.findById(user._id).lean();
  return Boolean((freshUser?.organizationMemberships || []).some((m) => m.canModerate && String(m.organization) === String(organization._id)) || (user.role === 'Head' && String(organization.student_head) === String(user._id)));
};

const uploadImage = (file, folder) => new Promise((resolve, reject) => {
  cloudinary.uploader.upload_stream({ resource_type: 'image', folder }, (error, result) => error ? reject(error) : resolve(result)).end(file.buffer);
});

const hydrate = (query) => query.populate('organization', 'name type').populate('createdBy', 'full_name');

router.get('/', authenticate, async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.organizationId) filter.organization = req.query.organizationId;
    if (req.query.status) filter.status = req.query.status;
    const events = await hydrate(Event.find(filter).sort({ eventDate: 1, createdAt: -1 }));
    const data = await Promise.all(events.map(async (event) => {
      const item = event.toObject();
      const org = item.organization?._id ? await Organization.findById(item.organization._id) : null;
      const includeRoster = org && await canManage(req.user, org);
      item.rsvpCount = item.rsvps.length;
      item.myRsvp = item.rsvps.some((rsvp) => String(rsvp.user) === String(req.user._id));
      if (includeRoster) {
        const attendeeIds = item.rsvps.map((rsvp) => rsvp.user);
        const attendees = await User.find({ _id: { $in: attendeeIds } }).select('full_name Roll_Number email avatarUrl').lean();
        const attendeesById = new Map(attendees.map((attendee) => [String(attendee._id), attendee]));
        item.rsvps = item.rsvps.map((rsvp) => ({ ...rsvp, user: attendeesById.get(String(rsvp.user)) }));
      } else {
        item.rsvps = [];
      }
      return item;
    }));
    return res.json({ data });
  } catch (error) { return next(error); }
});

router.post('/', authenticate, async (req, res, next) => {
  try {
    const { organizationId, title, description, eventDate, endDate, venue, status, capacity } = req.body;
    if (!organizationId || !title?.trim()) return res.status(400).json({ message: 'Organization and event title are required.' });
    const organization = await Organization.findById(organizationId);
    if (!organization) return res.status(404).json({ message: 'Organization not found.' });
    if (!(await canManage(req.user, organization))) return res.status(403).json({ message: 'Only this organization’s POC or an Admin can manage its events.' });
    const event = await Event.create({ organization: organization._id, title, description, eventDate: eventDate || null, endDate: endDate || null, venue, status: status || 'Upcoming', capacity: capacity || null, createdBy: req.user._id });
    return res.status(201).json({ data: await hydrate(Event.findById(event._id)) });
  } catch (error) { if (error.code === 11000) return res.status(409).json({ message: 'This event already exists for the selected date.' }); return next(error); }
});

router.post('/:id/banner', authenticate, upload.single('image'), async (req, res, next) => {
  try {
    const event = await Event.findById(req.params.id);
    if (!event) return res.status(404).json({ message: 'Event not found.' });
    const organization = await Organization.findById(event.organization);
    if (!(await canManage(req.user, organization))) return res.status(403).json({ message: 'Only this organization’s POC or an Admin can manage its events.' });
    if (!req.file) return res.status(400).json({ message: 'A JPG, PNG, WEBP, or GIF image is required (8 MB max).' });
    const result = await uploadImage(req.file, `campusconnect/events/${event._id}`);
    event.banner = { url: result.secure_url, publicId: result.public_id };
    await event.save();
    return res.json({ data: event.banner });
  } catch (error) { return next(error); }
});

router.post('/:id/gallery', authenticate, upload.single('image'), async (req, res, next) => {
  try {
    const event = await Event.findById(req.params.id);
    if (!event) return res.status(404).json({ message: 'Event not found.' });
    const organization = await Organization.findById(event.organization);
    if (!(await canManage(req.user, organization))) return res.status(403).json({ message: 'Only this organization’s POC or an Admin can manage its events.' });
    if (!req.file) return res.status(400).json({ message: 'A JPG, PNG, WEBP, or GIF image is required (8 MB max).' });
    const result = await uploadImage(req.file, `campusconnect/events/${event._id}/gallery`);
    event.gallery.push({ url: result.secure_url, publicId: result.public_id, caption: String(req.body.caption || '').trim() });
    await event.save();
    return res.status(201).json({ data: event.gallery[event.gallery.length - 1] });
  } catch (error) { return next(error); }
});

router.post('/:id/rsvp', authenticate, async (req, res, next) => {
  try {
    if (!['Student', 'Head'].includes(req.user.role)) return res.status(403).json({ message: 'Only students can RSVP to events.' });
    const event = await Event.findById(req.params.id);
    if (!event) return res.status(404).json({ message: 'Event not found.' });
    if (event.status !== 'Upcoming') return res.status(400).json({ message: 'RSVP is available for upcoming events only.' });
    if (event.eventDate && event.eventDate <= new Date()) return res.status(400).json({ message: 'RSVP is closed for this event.' });
    const filter = { _id: event._id, status: 'Upcoming', 'rsvps.user': { $ne: req.user._id } };
    if (event.eventDate) filter.eventDate = { $gt: new Date() };
    if (event.capacity) filter.$expr = { $lt: [{ $size: { $ifNull: ['$rsvps', []] } }, '$capacity'] };
    const updatedEvent = await Event.findOneAndUpdate(filter, { $push: { rsvps: { user: req.user._id } } }, { new: true });
    if (!updatedEvent) {
      const latest = await Event.findById(event._id).select('status eventDate capacity rsvps').lean();
      if (!latest) return res.status(404).json({ message: 'Event not found.' });
      if ((latest.rsvps || []).some((rsvp) => String(rsvp.user) === String(req.user._id))) return res.status(409).json({ message: 'You have already RSVP’d to this event.' });
      if (latest.capacity && latest.rsvps.length >= latest.capacity) return res.status(409).json({ message: 'This event has reached its RSVP capacity.' });
      return res.status(400).json({ message: 'RSVP is closed for this event.' });
    }
    return res.status(201).json({ message: 'RSVP confirmed.', data: { rsvpCount: updatedEvent.rsvps.length } });
  } catch (error) { return next(error); }
});

router.put('/:id/attendance/:userId', authenticate, async (req, res, next) => {
  try {
    const event = await Event.findById(req.params.id);
    if (!event) return res.status(404).json({ message: 'Event not found.' });
    const organization = await Organization.findById(event.organization);
    if (!(await canManage(req.user, organization))) return res.status(403).json({ message: 'Only this organization’s POC or an Admin can manage attendance.' });
    const rsvp = event.rsvps.find((entry) => String(entry.user) === String(req.params.userId));
    if (!rsvp) return res.status(404).json({ message: 'RSVP not found.' });
    rsvp.attended = Boolean(req.body.attended);
    await event.save();
    return res.json({ data: { userId: rsvp.user, attended: rsvp.attended } });
  } catch (error) { return next(error); }
});

module.exports = router;
