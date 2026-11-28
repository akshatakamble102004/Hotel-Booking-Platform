const profiles = require('../services/profileService');

// All handlers act on req.user (the authenticated account) only.
module.exports = {
  get: async (req, res) => res.json({ success: true, data: await profiles.getPersonalInfo(req.user) }),
  update: async (req, res) => res.json({ success: true, message: 'Saved', data: await profiles.updatePersonalInfo(req.user, req.body) }),
  uploadAvatar: async (req, res) => res.json({ success: true, message: 'Profile photo updated', data: await profiles.setAvatar(req.user, req.file) }),
  removeAvatar: async (req, res) => res.json({ success: true, message: 'Profile photo removed', data: await profiles.removeAvatar(req.user) }),
  changePassword: async (req, res) => {
    await profiles.changePassword(req.user, req.body.currentPassword, req.body.newPassword);
    res.json({ success: true, message: 'Password changed' });
  },
  emailChangeStart: async (req, res) => res.status(201).json({
    success: true, message: 'Verification code sent to your new email address', data: await profiles.startEmailChange(req.user, req.body.newEmail, req.body.currentPassword),
  }),
  emailChangeResend: async (req, res) => res.json({ success: true, message: 'A new code was sent', data: await profiles.resendEmailChange(req.user) }),
  emailChangeVerify: async (req, res) => res.json({ success: true, message: 'Email address changed', data: await profiles.verifyEmailChange(req.user, req.body.otp) }),
  emailChangeCancel: async (req, res) => {
    await profiles.cancelEmailChange(req.user);
    res.json({ success: true, message: 'Email change cancelled' });
  },
};
