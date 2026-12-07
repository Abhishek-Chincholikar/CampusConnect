const express = require('express');
const multer = require('multer');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { authenticate } = require('../middleware/auth');
const cloudinary = require('../config/cloudinary');
const axios = require('axios'); 
const TempUser = require('../models/TempUser');

const router = express.Router();
const avatarUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter(req, file, callback) {
    callback(null, /^image\/(jpeg|png|webp|gif)$/.test(file.mimetype));
  },
});

router.post('/avatar', authenticate, avatarUpload.single('avatar'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ message: 'Choose a JPG, PNG, WEBP, or GIF image up to 5 MB.' });
    const user = await User.findById(req.user._id);
    if (!user) return res.status(404).json({ message: 'User not found.' });
    const previousPublicId = user.avatarPublicId;
    const uploaded = await new Promise((resolve, reject) => {
      cloudinary.uploader.upload_stream({ resource_type: 'image', folder: 'campusconnect/avatars', public_id: `user-${user._id}`, overwrite: true }, (error, result) => {
        if (error) reject(error);
        else resolve(result);
      }).end(req.file.buffer);
    });
    user.avatarUrl = uploaded.secure_url;
    user.avatarPublicId = uploaded.public_id;
    await user.save();
    if (previousPublicId && previousPublicId !== uploaded.public_id) {
      cloudinary.uploader.destroy(previousPublicId, { resource_type: 'image' }).catch((error) => console.warn('Old avatar cleanup failed:', error.message));
    }
    return res.json({ data: { avatarUrl: user.avatarUrl, avatarPublicId: user.avatarPublicId, user: sanitizeProfile(user) } });
  } catch (error) { return next(error); }
});

// ==========================================
// BREVO REST API EMAIL SENDER (BYPASSES RENDER SMTP BLOCKS)
// ==========================================
const sendEmailViaRest = async (toEmail, subject, htmlContent) => {
  try {
    const response = await axios.post(
      'https://api.brevo.com/v3/smtp/email',
      {
        sender: { 
          name: "SIESCOMS", 
          email: process.env.EMAIL_FROM || "abhuchincholikar@gmail.com" 
        },
        to: [{ email: toEmail }],
        subject: subject,
        htmlContent: htmlContent
      },
      {
        headers: {
          'accept': 'application/json',
          'api-key': process.env.BREVO_SMTP_KEY,
          'content-type': 'application/json'
        }
      }
    );
    console.log("✅ Email successfully sent via REST API:", response.data);
  } catch (error) {
    console.error("❌ Brevo REST API Error:", error.response?.data || error.message);
    throw new Error('Email verification message could not be delivered. Please try again later.');
  }
};

// ==========================================
// HELPERS & SANITIZATION
// ==========================================
const createToken = (user) => {
  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET is required for authentication');
  }

  return jwt.sign(
    {
      role: user.role,
      Roll_Number: user.Roll_Number,
      organizationMemberships: user.organizationMemberships || [],
      isFirstLogin: user.isFirstLogin ?? false,
    },
    process.env.JWT_SECRET,
    {
      subject: user._id.toString(),
      issuer: process.env.JWT_ISSUER || 'campusconnect',
      expiresIn: '7d',
    }
  );
};

const normalizeRollNumber = (rollNumber) => String(rollNumber || '').trim().toUpperCase();

const sanitizeProfile = (user) => {
  if (typeof user.toSafeProfile === 'function') {
    return user.toSafeProfile();
  }

  return {
    id: user._id,
    Roll_Number: user.Roll_Number,
    full_name: user.full_name,
    email: user.email,
    avatarUrl: user.avatarUrl || '',
    role: user.role,
    isFirstLogin: user.isFirstLogin ?? false,
    mustChangePassword: user.mustChangePassword === true,
    organizationMemberships: user.organizationMemberships || [],
    joined_clubs: user.joined_clubs,
    joined_committee: user.joined_committee,
  };
};

// ==========================================
// 1. STUDENT REGISTRATION (OTP IS OPTIONAL UNTIL AN APPROVED SENDER IS CONFIGURED)
// ==========================================
router.post('/register', async (req, res, next) => {
  try {
    const { Roll_Number, full_name, email, password } = req.body;

    const normalizedRollNumber = normalizeRollNumber(Roll_Number);
    const cleanEmail = String(email || '').toLowerCase().trim();
    const cleanName = String(full_name || '').trim();

    if (cleanEmail.endsWith('@sies.edu.in') || normalizedRollNumber.startsWith('FAC_')) {
      return res.status(403).json({ message: 'Faculty accounts must be provisioned by an administrator.' });
    }

    if (!cleanEmail.endsWith('@siescoms.sies.edu.in')) {
      return res.status(400).json({ message: 'Student registration requires an official institutional email (@siescoms.sies.edu.in).' });
    }

    const isStudentRoll = /^(MCA|MMS)\d{5}$/i.test(normalizedRollNumber);
    if (!isStudentRoll) {
      return res.status(400).json({ message: 'Roll number must be MCA or MMS followed by 5 digits (e.g., MCA24001).' });
    }

    if (!cleanName) {
      return res.status(400).json({ message: 'Full name is required.' });
    }

    if (String(password).length < 8) {
      return res.status(400).json({ message: 'Password must be at least 8 characters long' });
    }

    const existingUser = await User.findOne({
      $or: [{ Roll_Number: normalizedRollNumber }, { email: cleanEmail }],
    });

    if (existingUser) {
      return res.status(409).json({ message: 'An account with this Roll Number or Email already exists. Please sign in.' });
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(password, salt, 64).toString('hex');

    if (process.env.ENABLE_EMAIL_OTP !== 'true') {
      const student = new User({
        Roll_Number: normalizedRollNumber,
        full_name: cleanName,
        email: cleanEmail,
        role: 'Student',
        isVerified: true,
        isFirstLogin: false,
        password_hash: hash,
        password_salt: salt,
      });

      await student.save();
      return res.status(201).json({
        message: 'Account created. You are now signed in.',
        data: { token: createToken(student), user: sanitizeProfile(student) },
      });
    }

    const TempUser = require('../models/TempUser');

    const generatedOtp = crypto.randomInt(100000, 1000000).toString();

    await TempUser.deleteMany({ email: cleanEmail });
    
    const tempRecord = new TempUser({
      Roll_Number: normalizedRollNumber,
      full_name,
      email: cleanEmail,
      password_hash: hash,
      password_salt: salt,
      otp: generatedOtp
    });
    await tempRecord.save();

    const htmlBody = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 540px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #ffffff;">
        <h2 style="color: #0f172a; margin-bottom: 8px; font-size: 20px;">Welcome to CampusConnect</h2>
        <p style="color: #475569; font-size: 14px; margin-bottom: 24px;">Hi ${full_name}, use the one-time verification code below to activate your student account.</p>
        <div style="background-color: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 16px; text-align: center; margin-bottom: 24px;">
          <span style="font-family: monospace; font-size: 32px; font-weight: 700; letter-spacing: 8px; color: #047857;">${generatedOtp}</span>
        </div>
        <p style="color: #64748b; font-size: 12px; margin-bottom: 4px;">This code is valid for <strong>10 minutes</strong>.</p>
      </div>
    `;

    await sendEmailViaRest(cleanEmail, 'CampusConnect — Verify Your Institutional Account', htmlBody);

    return res.status(200).json({
      message: 'Verification OTP sent to your institutional email. Please verify to continue.',
      data: { email: cleanEmail },
    });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'An account with this Roll Number or Email already exists. Please sign in.' });
    console.error("🔥 REGISTRATION CRASH:", error);
    return next(error);
  }
});

// ==========================================
// 2. VERIFY REGISTRATION OTP & COMMIT TO MAIN DB
// ==========================================
router.post('/verify-otp', async (req, res, next) => {
  try {
    if (process.env.ENABLE_EMAIL_OTP !== 'true') {
      return res.status(404).json({ message: 'Email OTP verification is disabled.' });
    }
    const TempUser = require('../models/TempUser');
    const { email, otp } = req.body;
    const cleanEmail = String(email || '').toLowerCase().trim();
    const cleanOtp = String(otp || '').trim();

    if (!cleanEmail || !cleanOtp) {
      return res.status(400).json({ message: 'Institutional email and 6-digit OTP are required.' });
    }

    const tempUser = await TempUser.findOne({ email: cleanEmail });

    if (!tempUser) {
      return res.status(400).json({ message: 'Invalid or expired OTP. Please register again.' });
    }

    const isOtpValid = tempUser.otp.length === cleanOtp.length && 
                       crypto.timingSafeEqual(Buffer.from(tempUser.otp), Buffer.from(cleanOtp));

    if (!isOtpValid) {
      return res.status(400).json({ message: 'Invalid verification code provided.' });
    }

    const newUser = new User({
      Roll_Number: tempUser.Roll_Number,
      full_name: tempUser.full_name,
      email: tempUser.email,
      role: 'Student',
      isVerified: true,
      isFirstLogin: true,
      password_hash: tempUser.password_hash,
      password_salt: tempUser.password_salt
    });
    
    await newUser.save();
    await TempUser.deleteMany({ email: cleanEmail });

    const token = createToken(newUser);

    return res.status(200).json({
      message: 'Account successfully verified.',
      data: {
        token,
        user: sanitizeProfile(newUser),
      },
    });
  } catch (error) {
    return next(error);
  }
});

// ==========================================
// 3. RESEND REGISTRATION OTP
// ==========================================
router.post('/resend-otp', async (req, res, next) => {
  try {
    if (process.env.ENABLE_EMAIL_OTP !== 'true') {
      return res.status(404).json({ message: 'Email OTP verification is disabled.' });
    }
    const TempUser = require('../models/TempUser');
    const { email } = req.body;
    const cleanEmail = String(email || '').toLowerCase().trim();
    const tempUser = await TempUser.findOne({ email: cleanEmail });
    if (!tempUser) return res.status(404).json({ message: 'Pending registration was not found. Please register again.' });

    const generatedOtp = crypto.randomInt(100000, 1000000).toString();
    tempUser.otp = generatedOtp;
    tempUser.createdAt = new Date();
    await tempUser.save();

    const htmlBody = `
      <div style="font-family: sans-serif; padding: 20px; color: #1e293b;">
        <h2>Your New Verification Code</h2>
        <p>Hi ${tempUser.full_name}, your refreshed verification code is:</p>
        <h1 style="color: #047857; letter-spacing: 6px; font-family: monospace;">${generatedOtp}</h1>
        <p>This code expires in 10 minutes.</p>
      </div>
    `;

    await sendEmailViaRest(cleanEmail, 'CampusConnect — Resent Verification OTP', htmlBody);

    return res.status(200).json({ message: 'A new verification code has been dispatched to your email.' });
  } catch (error) {
    return next(error);
  }
});

// ==========================================
// BULLETPROOF DEBUGGABLE LOGIN ROUTE
// ==========================================
router.post('/login', async (req, res, next) => {
  try {
    const { Roll_Number, email, identifier, emailOrRollNumber, password } = req.body;
    const rawIdentifier = Roll_Number || email || identifier || emailOrRollNumber;

    console.log('--- LOGIN ATTEMPT ---');
    console.log('Raw Identifier received:', rawIdentifier);
    console.log('Password received:', password ? '******' : 'MISSING');

    if (!rawIdentifier || !password) {
      return res.status(400).json({ message: 'Institutional identifier/email and password are required' });
    }

    const inputCredential = String(rawIdentifier).trim().toLowerCase();

    const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const safeCredential = escapeRegex(inputCredential);
    const user = await User.findOne({
      $or: [
        { email: new RegExp(`^${safeCredential}$`, 'i') },
        { Roll_Number: new RegExp(`^${safeCredential}$`, 'i') },
        { full_name: new RegExp(`^${safeCredential}$`, 'i') }
      ]
    }).select('+password_hash +password_salt +hash +salt +password');

    if (!user) {
      console.log('>>> LOGIN FAILED: User not found in database for:', inputCredential);
      return res.status(401).json({ message: 'Invalid institutional login credentials provided' });
    }

    console.log('>>> User found in DB:', user.email, '| Role:', user.role);

    let isValidPassword = false;

    if (typeof user.validatePassword === 'function') {
      isValidPassword = user.validatePassword(password);
    } else if (user.password_hash && user.password_salt) {
      const hash = crypto.scryptSync(password, user.password_salt, 64).toString('hex');
      isValidPassword = hash === user.password_hash;
    } else if (user.password) {
      isValidPassword = user.password === password;
    }

    if (!isValidPassword) {
      console.log('>>> LOGIN FAILED: Password validation mismatch for:', user.email);
      return res.status(401).json({ message: 'Invalid institutional login credentials provided' });
    }

    const token = createToken(user);
    console.log('>>> LOGIN SUCCESS for:', user.email);

    return res.json({
      message: 'Login successful',
      data: {
        token,
        user: sanitizeProfile(user),
      promptPasswordChange: user.role === 'Faculty' && user.mustChangePassword === true,
      },
    });
  } catch (error) {
    console.error('>>> LOGIN EXCEPTION:', error);
    return next(error);
  }
});

// ==========================================
// 5. VOLUNTARY / FIRST-LOGIN PASSWORD UPDATE
// ==========================================
router.post('/change-password', authenticate, async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!newPassword || String(newPassword).length < 8) {
      return res.status(400).json({ message: 'New password must be at least 8 characters long.' });
    }

    const user = await User.findById(req.user._id).select('+password_hash +password_salt');
    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

    if (!currentPassword) return res.status(400).json({ message: 'Current password is required.' });
    let isCurrentValid = false;
    if (typeof user.validatePassword === 'function') {
      isCurrentValid = user.validatePassword(currentPassword);
    } else if (user.password_hash && user.password_salt) {
      const hash = crypto.scryptSync(currentPassword, user.password_salt, 64).toString('hex');
      isCurrentValid = hash === user.password_hash;
    }
    if (!isCurrentValid) {
      return res.status(401).json({ message: 'Current password provided is incorrect.' });
    }

    if (typeof user.setPassword === 'function') {
      user.setPassword(newPassword);
    } else {
      const salt = crypto.randomBytes(16).toString('hex');
      const hash = crypto.scryptSync(newPassword, salt, 64).toString('hex');
      user.password_salt = salt;
      user.password_hash = hash;
    }

    user.isFirstLogin = false;
    user.mustChangePassword = false;
    await user.save();

    return res.json({ message: 'Password updated successfully.' });
  } catch (error) {
    return next(error);
  }
});

// ==========================================
// 6. SESSION IDENTITY & DEMO RECOVERY
// ==========================================
router.get('/me', authenticate, async (req, res) => {
  return res.json({
    data: {
      user: sanitizeProfile(req.user),
    },
  });
});

router.post('/forgot-password', async (req, res, next) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ message: 'Institutional email is required' });
    }

    const user = await User.findOne({ email: email.toLowerCase().trim() }).select(
      'Roll_Number full_name email role +password_hash +password_salt'
    );

    if (!user) {
      return res.status(404).json({ message: 'No account registered with this email address' });
    }

    const token = crypto.randomBytes(20).toString('hex');
    user.resetPasswordToken = token;
    user.resetPasswordExpires = Date.now() + 3600000;

    await user.save({ validateBeforeSave: false });

    return res.json({
      message: 'Demo Recovery Engine: Token generated successfully',
      token: token,
    });
  } catch (error) {
    return next(error);
  }
});

router.post('/reset-password/:token', async (req, res, next) => {
  try {
    const { token } = req.params;
    const { password } = req.body;

    if (!password || String(password).length < 8) {
      return res.status(400).json({ message: 'New password must be at least 8 characters long' });
    }

    const user = await User.findOne({
      resetPasswordToken: token,
      resetPasswordExpires: { $gt: Date.now() },
    }).select('Roll_Number full_name email role +password_hash +password_salt');

    if (!user) {
      return res.status(400).json({ message: 'Recovery token is invalid or has expired' });
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(password, salt, 64).toString('hex');

    user.password_salt = salt;
    user.password_hash = hash;
    user.resetPasswordToken = undefined;
    user.resetPasswordExpires = undefined;

    await user.save({ validateBeforeSave: false });

    return res.json({ message: 'Password updated successfully' });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
