const express = require('express');
const User = require('../models/User');
const Organization = require('../models/Organization');
const crypto = require('crypto');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

// Middleware: Strictly block non-admins
const isAdmin = (req, res, next) => {
  if (req.user.role !== 'Admin') {
    return res.status(403).json({ message: 'Forbidden: Admin clearance required.' });
  }
  next();
};

// ==========================================
// ASSIGN STUDENT LEADERSHIP / POC ROLE
// ==========================================
router.post('/assign-leadership', authenticate, isAdmin, async (req, res, next) => {
  try {
    const { studentEmail, organizationId, customTitle, grantModeration } = req.body;

    const organization = await Organization.findById(organizationId);
    if (!organization) return res.status(404).json({ message: 'Committee/Club not found.' });

    const student = await User.findOne({ email: studentEmail.toLowerCase().trim() });
    if (!student) return res.status(404).json({ message: 'Student account not found.' });

    // Check if student is already in this organization's matrix
    const existingIndex = student.organizationMemberships.findIndex(
      (m) => m.organization.toString() === organizationId
    );

    if (existingIndex >= 0) {
      student.organizationMemberships[existingIndex].title = customTitle;
      student.organizationMemberships[existingIndex].canModerate = grantModeration;
    } else {
      student.organizationMemberships.push({
        organization: organizationId,
        title: customTitle,
        canModerate: grantModeration
      });
    }

    await student.save();

    return res.status(200).json({
      message: `Successfully appointed ${student.full_name} as ${customTitle} for ${organization.name}.`,
      data: student.organizationMemberships
    });
  } catch (error) {
    return next(error);
  }
});

router.get('/users', authenticate, isAdmin, async (req, res, next) => {
  try {
    const users = await User.find().select('Roll_Number full_name email role isVerified isFirstLogin createdAt').sort({ role: 1, full_name: 1 }).lean();
    return res.json({ data: users });
  } catch (error) { return next(error); }
});

router.post('/users/faculty', authenticate, isAdmin, async (req, res, next) => {
  try {
    const { full_name, email, Roll_Number } = req.body;
    const cleanName = String(full_name || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const rollNumber = String(Roll_Number || '').trim().toUpperCase();
    if (!cleanName || !/^\S+@sies\.edu\.in$/.test(cleanEmail)) {
      return res.status(400).json({ message: 'Faculty name and an @sies.edu.in email are required.' });
    }
    const facultyRoll = rollNumber || `FAC_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    if (await User.exists({ $or: [{ email: cleanEmail }, { Roll_Number: facultyRoll }] })) {
      return res.status(409).json({ message: 'An account with this email or roll number already exists.' });
    }
    const faculty = new User({ full_name: cleanName, email: cleanEmail, Roll_Number: facultyRoll, role: 'Faculty', isVerified: true, isFirstLogin: true, mustChangePassword: true });
    faculty.setPassword('12345678');
    await faculty.save();
    return res.status(201).json({ message: 'Faculty account created. Temporary password: 12345678', data: { id: faculty._id, full_name: faculty.full_name, email: faculty.email, Roll_Number: faculty.Roll_Number, role: faculty.role } });
  } catch (error) { return next(error); }
});

router.post('/users/:id/reset-password', authenticate, isAdmin, async (req, res, next) => {
  try {
    const password = String(req.body.password || '');
    if (password.length < 8) return res.status(400).json({ message: 'Temporary password must be at least 8 characters.' });
    const user = await User.findById(req.params.id).select('+password_hash +password_salt');
    if (!user) return res.status(404).json({ message: 'User not found.' });
    const requiresInitialFacultyChange = user.role === 'Faculty' && user.mustChangePassword === true;
    user.setPassword(password);
    user.isFirstLogin = false;
    user.mustChangePassword = requiresInitialFacultyChange;
    await user.save();
    return res.json({ message: 'Password reset. The user can now sign in with the new temporary password.' });
  } catch (error) { return next(error); }
});

module.exports = router;
