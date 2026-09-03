const bcrypt = require('bcryptjs');
const db = require('./store');

// Seed a default admin user on first run so the app is usable immediately.
if (db.count('users') === 0) {
  const defaultEmail = process.env.ADMIN_EMAIL || 'admin@example.com';
  const defaultPassword = process.env.ADMIN_PASSWORD || 'ChangeMe123!';
  const hash = bcrypt.hashSync(defaultPassword, 10);
  db.insert('users', {
    name: 'Admin',
    email: defaultEmail.trim().toLowerCase(),
    password_hash: hash,
    role: 'admin',
  });
  console.log('==============================================');
  console.log('Created default admin user:');
  console.log('  Email:    ' + defaultEmail);
  console.log('  Password: ' + defaultPassword);
  console.log('Log in and change this password / create real users right away.');
  console.log('==============================================');
}

module.exports = db;
