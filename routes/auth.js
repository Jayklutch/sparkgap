const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db/init');
const { requireLogin, requireAdmin } = require('../middleware/auth');
const { checkLoginLimit, recordFailure, recordSuccess } = require('../middleware/loginLimiter');

const router = express.Router();

// Form fields can arrive as arrays/objects (e.g. "email[]=x" or a crafted
// JSON body). Only accept plain strings; anything else becomes ''.
const str = (v) => (typeof v === 'string' ? v : '');

router.get('/login', (req, res) => {
  if (req.session.userId) return res.redirect('/');
  res.render('login', { error: null, title: 'Log In' });
});

router.post('/login', checkLoginLimit, (req, res) => {
  const email = str(req.body.email).trim().toLowerCase();
  const password = str(req.body.password);
  const user = email ? db.findOne('users', (u) => u.email === email) : null;

  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    recordFailure(req.ip);
    return res.status(401).render('login', { error: 'Invalid email or password.', title: 'Log In' });
  }

  recordSuccess(req.ip);

  req.session.userId = user.id;
  req.session.name = user.name;
  req.session.email = user.email;
  req.session.role = user.role;

  req.session.save((err) => {
    if (err) {
      console.error('Session save failed on login:', err.message);
      return res.status(500).render('login', { error: 'Something went wrong logging you in. Please try again.', title: 'Log In' });
    }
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
  const name = str(req.body.name).trim();
  const email = str(req.body.email).trim().toLowerCase();
  const password = str(req.body.password);
  const role = str(req.body.role);

  if (!name || !email || !password) {
    return res.status(400).render('users', { title: 'Manage Users', users: listUsers(), error: 'Name, email, and password are all required.' });
  }

  if (db.findOne('users', (u) => u.email === email)) {
    return res.status(400).render('users', { title: 'Manage Users', users: listUsers(), error: 'A user with that email already exists.' });
  }

  const hash = bcrypt.hashSync(password, 10);
  db.insert('users', {
    name,
    email,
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
  const current_password = str(req.body.current_password);
  const new_password = str(req.body.new_password);
  const confirm_password = str(req.body.confirm_password);
  const user = db.findById('users', req.session.userId);

  if (!user || !bcrypt.compareSync(current_password, user.password_hash)) {
    return res.status(400).render('account', { title: 'My Account', error: 'Current password is incorrect.', success: null });
  }
  if (new_password.length < 8) {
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
