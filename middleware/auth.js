function requireLogin(req, res, next) {
  if (req.session && req.session.userId) {
    return next();
  }
  return res.redirect('/login');
}

function requireAdmin(req, res, next) {
  if (req.session && req.session.role === 'admin') {
    return next();
  }
  return res.status(403).render('error', {
    title: 'Forbidden',
    message: 'You need admin access to view this page.',
    user: req.session.user || null,
  });
}

// Makes the logged-in user available to every view without passing it manually each time.
function attachUser(req, res, next) {
  res.locals.user = req.session && req.session.userId
    ? { id: req.session.userId, name: req.session.name, email: req.session.email, role: req.session.role }
    : null;
  next();
}

module.exports = { requireLogin, requireAdmin, attachUser };
