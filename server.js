require('dotenv').config();
const path = require('path');
const express = require('express');
const session = require('express-session');
const FileStore = require('session-file-store')(session);
const methodOverride = require('method-override');

const { attachUser } = require('./middleware/auth');
const authRoutes = require('./routes/auth');
const projectRoutes = require('./routes/projects');

const app = express();
const PORT = process.env.PORT || 3000;

// Trust the X-Forwarded-Proto header from nginx so Express knows a request
// that arrived over HTTPS is actually secure, even though nginx forwards it
// to this app as plain HTTP internally. Without this, "secure" cookies
// (COOKIE_SECURE=true) never get sent, since Express thinks every request
// is insecure.
app.set('trust proxy', 1);

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(methodOverride('_method'));
app.use(express.static(path.join(__dirname, 'public')));

app.use(
  session({
    store: new FileStore({ path: path.join(__dirname, 'sessions'), logFn: console.error }),
    secret: process.env.SESSION_SECRET || 'dev-secret-change-me',
    resave: false,
    saveUninitialized: false,
    cookie: {
      maxAge: 1000 * 60 * 60 * 24 * 7, // 7 days
      secure: process.env.COOKIE_SECURE === 'true',
      httpOnly: true,
    },
  })
);

app.use(attachUser);

app.use('/', authRoutes);
app.use('/projects', projectRoutes);

// Root redirects into the projects dashboard.
app.get('/', (req, res) => {
  if (!req.session.userId) return res.redirect('/login');
  res.redirect('/projects');
});

app.use((req, res) => {
  res.status(404).render('error', { title: 'Not Found', message: 'Page not found.' });
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).render('error', { title: 'Error', message: 'Something went wrong.' });
});

app.listen(PORT, () => {
  console.log(`PM Tool running on http://localhost:${PORT}`);
});
