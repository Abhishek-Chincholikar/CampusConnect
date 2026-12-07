const express = require('express');
const mongoose = require('mongoose');
const multer = require('multer');
const Organization = require('../models/Organization');
const User = require('../models/User');
const cloudinary = require('../config/cloudinary');

const authMiddleware = require('../middleware/auth');
const authenticate = authMiddleware.authenticate || authMiddleware.protect || ((req, res, next) => next());
const authorizeRoles = authMiddleware.authorizeRoles || authMiddleware.restrictTo || (() => (req, res, next) => next());

const router = express.Router();
const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter(req, file, callback) {
    callback(null, /^image\/(jpeg|png|webp|gif)$/.test(file.mimetype));
  },
});

const uploadImage = (file, folder) => new Promise((resolve, reject) => {
  cloudinary.uploader.upload_stream({ resource_type: 'image', folder }, (error, result) => {
    if (error) reject(error);
    else resolve(result);
  }).end(file.buffer);
});

const canManageOrg = async (user, organization) => {
  if (user.role === 'Admin') return true;
  if (user.role === 'Faculty') return false;
  const freshUser = await User.findById(user._id).lean();
  return Boolean((freshUser?.organizationMemberships || []).some((membership) =>
    membership.canModerate && String(membership.organization) === String(organization._id)
  ) || (user.role === 'Head' && String(organization.student_head) === String(user._id)));
};

router.get('/faculty/overview', authenticate, async (req, res, next) => {
  try {
    if (req.user.role !== 'Faculty') return res.status(403).json({ message: 'Faculty access is required.' });
    const email = String(req.user.email || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const name = String(req.user.full_name || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const organizations = await Organization.find({ $or: [{ faculty_coordinator: { $regex: email, $options: 'i' } }, { faculty_coordinator: { $regex: name, $options: 'i' } }, { convenors: { $regex: name, $options: 'i' } }] }).lean();
    const data = await Promise.all(organizations.map(async (organization) => {
      const members = await User.find(organization.type === 'Committee' ? { joined_committee: organization._id } : { joined_clubs: organization._id }).select('full_name Roll_Number email avatarUrl').lean();
      return { ...organization, memberCount: members.length, members };
    }));
    return res.json({ data });
  } catch (error) { return next(error); }
});

// 1. GET: Fetch all organizations normally
router.get('/', async (req, res, next) => {
  try {
    const organizations = await Organization.find()
      .populate('student_head', 'full_name Roll_Number role')
      .sort({ type: 1, name: 1 })
      .lean();

    const organizationsWithCounts = await Promise.all(
      organizations.map(async (organization) => {
        const acceptedMembers = await User.countDocuments(
          organization.type === 'Committee'
            ? { joined_committee: organization._id }
            : { joined_clubs: organization._id }
        );

        return {
          ...organization,
          accepted_members: acceptedMembers,
        };
      })
    );

    res.json({ data: organizationsWithCounts });
  } catch (error) {
    next(error);
  }
});

// 2. GET BY ID: Fetch an individual organization profile
router.get('/:id', async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid organization id' });
    }

    const organization = await Organization.findById(req.params.id)
      .populate('student_head', 'full_name Roll_Number role')
      .lean();

    if (!organization) {
      return res.status(404).json({ message: 'Organization not found' });
    }

    const acceptedMembers = await User.countDocuments(
      organization.type === 'Committee'
        ? { joined_committee: organization._id }
        : { joined_clubs: organization._id }
    );

    return res.json({
      data: {
        ...organization,
        accepted_members: acceptedMembers,
      },
    });
  } catch (error) {
    return next(error);
  }
});

router.post('/:id/media/cover', authenticate, imageUpload.single('image'), async (req, res, next) => {
  try {
    const organization = await Organization.findById(req.params.id);
    if (!organization) return res.status(404).json({ message: 'Organization not found.' });
    if (!(await canManageOrg(req.user, organization))) return res.status(403).json({ message: 'Only this organization’s POC or an Admin can upload media.' });
    if (!req.file) return res.status(400).json({ message: 'A JPG, PNG, WEBP, or GIF image is required (8 MB max).' });
    const image = await uploadImage(req.file, `campusconnect/organizations/${organization._id}`);
    organization.coverImage = { url: image.secure_url, publicId: image.public_id };
    await organization.save();
    return res.json({ data: organization.coverImage });
  } catch (error) { return next(error); }
});

router.post('/:id/media/gallery', authenticate, imageUpload.single('image'), async (req, res, next) => {
  try {
    const organization = await Organization.findById(req.params.id);
    if (!organization) return res.status(404).json({ message: 'Organization not found.' });
    if (!(await canManageOrg(req.user, organization))) return res.status(403).json({ message: 'Only this organization’s POC or an Admin can upload media.' });
    if (!req.file) return res.status(400).json({ message: 'A JPG, PNG, WEBP, or GIF image is required (8 MB max).' });
    const image = await uploadImage(req.file, `campusconnect/organizations/${organization._id}/gallery`);
    organization.gallery.push({ url: image.secure_url, publicId: image.public_id, caption: String(req.body.caption || '').trim() });
    await organization.save();
    return res.status(201).json({ data: organization.gallery[organization.gallery.length - 1] });
  } catch (error) { return next(error); }
});

// ==========================================
// INSTITUTIONAL PROVISIONING ARCHITECTURE 
// ==========================================

// 3. POST: Provision organization metadata; faculty accounts are created separately by Admins
router.post('/create', authenticate, authorizeRoles('Admin'), async (req, res, next) => {
  try {
    const { name, type, description, student_head, faculty_coordinator, max_capacity } = req.body;

    if (!name || !type || !description) {
      return res.status(400).json({ message: 'Name, Type classification, and Operational Description are required' });
    }

    const normalizedName = String(name).trim();
    const existingOrg = await Organization.findOne({ name: { $regex: `^${normalizedName}$`, $options: 'i' } });
    
    if (existingOrg) {
      return res.status(409).json({ message: 'An organization with this precise name already exists' });
    }

    const facultyEmail = faculty_coordinator ? String(faculty_coordinator).trim() : 'Not Assigned';

    const newOrgData = {
      name: normalizedName,
      type,
      description,
      faculty_coordinator: facultyEmail,
      max_capacity: max_capacity ? Number(max_capacity) : 50
    };

    if (student_head && mongoose.Types.ObjectId.isValid(student_head)) {
      newOrgData.student_head = student_head;
    }

    const organization = await Organization.create(newOrgData);

    return res.status(201).json({ message: 'Organization provisioned successfully', data: organization });
  } catch (error) {
    return next(error);
  }
});

// 4. DELETE: Complete physical erasure with cascade cleanup behaviors
router.delete('/:id', authenticate, authorizeRoles('Admin'), async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid target organization tracking key' });
    }

    const organization = await Organization.findByIdAndDelete(id);
    if (!organization) {
      return res.status(404).json({ message: 'Target organization not found in database records' });
    }

    if (organization.type === 'Committee') {
      await User.updateMany({ joined_committee: id }, { $set: { joined_committee: null } });
    } else {
      await User.updateMany({ joined_clubs: id }, { $pull: { joined_clubs: id } });
    }

    return res.json({ message: 'Organization disbanded and user associations purged successfully' });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
