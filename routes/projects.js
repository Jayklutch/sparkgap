const express = require('express');
const db = require('../db/init');
const { requireLogin } = require('../middleware/auth');

const router = express.Router();

const STATUSES = [
  'Quoting',
  'Quote Sent',
  'Awaiting Response',
  'Won',
  'Lost',
  'In Progress',
  'On Hold',
  'Complete',
];

// Once a job reaches one of these statuses, the "quote due" countdown is no
// longer relevant — we're past quoting and into delivery, so the
// "completion due" countdown takes over instead.
const IN_DELIVERY_STATUSES = ['In Progress', 'On Hold', 'Complete'];

function daysUntil(dateStr) {
  if (!dateStr) return null;
  const due = new Date(dateStr + 'T00:00:00');
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffMs = due - today;
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

function withComputed(project) {
  const inDelivery = IN_DELIVERY_STATUSES.includes(project.status);
  return {
    ...project,
    days_till_due: daysUntil(project.date_quote_due),
    days_till_completion: daysUntil(project.completion_due_date),
    in_delivery: inDelivery,
  };
}

function toBool(v) {
  return v === 'on' || v === '1' || v === true;
}

function numOrNull(v) {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function readForm(body) {
  return {
    project_name: (body.project_name || '').trim(),
    address: (body.address || '').trim(),
    main_contractor: (body.main_contractor || '').trim(),
    contact_name: (body.contact_name || '').trim(),
    contact_email: (body.contact_email || '').trim(),
    contact_phone: (body.contact_phone || '').trim(),
    security_needed: toBool(body.security_needed),
    electrical_needed: toBool(body.electrical_needed),
    data_needed: toBool(body.data_needed),
    mechanical_needed: toBool(body.mechanical_needed),
    date_quote_issued: body.date_quote_issued || null,
    date_quote_due: body.date_quote_due || null,
    status: STATUSES.includes(body.status) ? body.status : 'Quoting',
    work_order_number: (body.work_order_number || '').trim(),
    start_date: body.start_date || null,
    completion_due_date: body.completion_due_date || null,
    progress_percentage: Math.max(0, Math.min(100, Number(body.progress_percentage) || 0)),
    project_amount: numOrNull(body.project_amount),
    project_profit: numOrNull(body.project_profit),
    notes: body.notes || '',
    internal_notes: body.internal_notes || '',
  };
}

// --- List / dashboard ---
router.get('/', requireLogin, (req, res) => {
  const { status, q } = req.query;
  let projects = db.all('projects');

  if (status && STATUSES.includes(status)) {
    projects = projects.filter((p) => p.status === status);
  }
  if (q) {
    const needle = q.toLowerCase();
    projects = projects.filter((p) =>
      [p.project_name, p.main_contractor, p.address, p.work_order_number]
        .filter(Boolean)
        .some((field) => field.toLowerCase().includes(needle))
    );
  }

  projects = projects
    .slice()
    .sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at))
    .map(withComputed);

  const summary = {
    total: projects.length,
    inProgress: projects.filter((p) => p.status === 'In Progress').length,
    quoting: projects.filter((p) => ['Quoting', 'Quote Sent', 'Awaiting Response'].includes(p.status)).length,
    won: projects.filter((p) => p.status === 'Won').length,
    totalValue: projects.reduce((sum, p) => sum + (p.project_amount || 0), 0),
  };

  res.render('dashboard', {
    title: 'Projects',
    projects,
    statuses: STATUSES,
    filterStatus: status || '',
    q: q || '',
    summary,
  });
});

// --- New project form ---
router.get('/new', requireLogin, (req, res) => {
  res.render('project-form', {
    title: 'New Project',
    project: {},
    statuses: STATUSES,
    error: null,
    isNew: true,
  });
});

router.post('/', requireLogin, (req, res) => {
  const data = readForm(req.body);
  if (!data.project_name) {
    return res.status(400).render('project-form', {
      title: 'New Project',
      project: data,
      statuses: STATUSES,
      error: 'Project name is required.',
      isNew: true,
    });
  }

  const created = db.insert('projects', { ...data, created_by: req.session.userId });
  res.redirect('/projects/' + created.id);
});

// --- View / edit single project ---
router.get('/:id', requireLogin, (req, res) => {
  const project = db.findById('projects', req.params.id);
  if (!project) return res.status(404).render('error', { title: 'Not Found', message: 'Project not found.' });
  res.render('project-detail', { title: project.project_name, project: withComputed(project), statuses: STATUSES });
});

router.get('/:id/edit', requireLogin, (req, res) => {
  const project = db.findById('projects', req.params.id);
  if (!project) return res.status(404).render('error', { title: 'Not Found', message: 'Project not found.' });
  res.render('project-form', { title: 'Edit Project', project, statuses: STATUSES, error: null, isNew: false });
});

router.post('/:id', requireLogin, (req, res) => {
  const existing = db.findById('projects', req.params.id);
  if (!existing) return res.status(404).render('error', { title: 'Not Found', message: 'Project not found.' });

  const data = readForm(req.body);
  if (!data.project_name) {
    return res.status(400).render('project-form', {
      title: 'Edit Project',
      project: { ...data, id: existing.id },
      statuses: STATUSES,
      error: 'Project name is required.',
      isNew: false,
    });
  }

  db.update('projects', existing.id, data);
  res.redirect('/projects/' + existing.id);
});

router.post('/:id/delete', requireLogin, (req, res) => {
  db.remove('projects', req.params.id);
  res.redirect('/projects');
});

module.exports = router;
