const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db/init');
const { requireLogin, requireAdmin } = require('../middleware/auth');

const router = express.Router();

router.get('/login', (req, res) => {
  if (req.session.userId) return res.redirect('/');
  res.render('login', { error: null, title: 'Log In' });
});

router.post('/login', (req, res) => {
  const { email, password } = req.body;
  const user = db.findOne('users', (u) => u.email === (email || '').trim().toLowerCase());

  if (!user || !bcrypt.compareSync(password || '', user.password_hash)) {
    return res.status(401).render('login', { error: 'Invalid email or password.', title: 'Log In' });
  }

  req.session.userId = user.id;
  req.session.name = user.name;
  req.session.email = user.email;
  req.session.role = user.role;

  console.log('[login-debug] sessionID before save:', req.sessionID, 'cookie.secure:', req.session.cookie.secure);

  req.session.save((err) => {
    console.log('[login-debug] save callback fired. err:', err, 'sessionID:', req.sessionID);
    if (err) {
      console.error('Session save failed on login:', err);
      return res.status(500).render('login', { error: 'Something went wrong logging you in. Please try again.', title: 'Log In' });
    }
    console.log('[login-debug] about to redirect, response headers so far:', res.getHeaders());
    res.redirect('/');
  });
});

router.post('/logout', (req, res) => {
  req.session.destroy(() => {
    res.redirect('/login');
  });
});

// --- User management (admin only) ---

function listUsers() {
  return db
    .all('users')
    .map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, created_at: u.created_at }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

router.get('/users', requireLogin, requireAdmin, (req, res) => {
  res.render('users', { title: 'Manage Users', users: listUsers(), error: null });
});

router.post('/users', requireLogin, requireAdmin, (req, res) => {
  const { name, email, password, role } = req.body;

  if (!name || !email || !password) {
    return res.status(400).render('users', { title: 'Manage Users', users: listUsers(), error: 'Name, email, and password are all required.' });
  }

  const normalizedEmail = email.trim().toLowerCase();
  if (db.findOne('users', (u) => u.email === normalizedEmail)) {
    return res.status(400).render('users', { title: 'Manage Users', users: listUsers(), error: 'A user with that email already exists.' });
  }

  const hash = bcrypt.hashSync(password, 10);
  db.insert('users', {
    name: name.trim(),
    email: normalizedEmail,
    password_hash: hash,
    role: role === 'admin' ? 'admin' : 'user',
  });
  res.redirect('/users');
});

router.post('/users/:id/delete', requireLogin, requireAdmin, (req, res) => {
  const targetId = Number(req.params.id);
  if (targetId === req.session.userId) {
    return res.status(400).render('users', { title: 'Manage Users', users: listUsers(), error: "You can't delete your own account while logged in." });
  }
  db.remove('users', targetId);
  res.redirect('/users');
});

router.get('/account', requireLogin, (req, res) => {
  res.render('account', { title: 'My Account', error: null, success: null });
});

router.post('/account/password', requireLogin, (req, res) => {
  const { current_password, new_password, confirm_password } = req.body;
  const user = db.findById('users', req.session.userId);

  if (!user || !bcrypt.compareSync(current_password || '', user.password_hash)) {
    return res.status(400).render('account', { title: 'My Account', error: 'Current password is incorrect.', success: null });
  }
  if (!new_password || new_password.length < 8) {
    return res.status(400).render('account', { title: 'My Account', error: 'New password must be at least 8 characters.', success: null });
  }
  if (new_password !== confirm_password) {
    return res.status(400).render('account', { title: 'My Account', error: 'New passwords do not match.', success: null });
  }

  const hash = bcrypt.hashSync(new_password, 10);
  db.update('users', user.id, { password_hash: hash });
  res.render('account', { title: 'My Account', error: null, success: 'Password updated.' });
});

module.exports = router;
