// A tiny dependency-free JSON-file database. No native modules involved,
// so there's nothing to compile — it works the same on Windows, macOS,
// Linux, and any EC2 instance without build tools installed.
//
// Not meant for high concurrency or huge datasets, but is plenty for a
// small internal tool with a handful of users and a few hundred projects.

const fs = require('fs');
const path = require('path');

class JSONStore {
  constructor(filePath) {
    this.filePath = filePath;
    this.data = this._load();
  }

  _load() {
    if (fs.existsSync(this.filePath)) {
      try {
        const raw = fs.readFileSync(this.filePath, 'utf8');
        return JSON.parse(raw);
      } catch (err) {
        throw new Error(`Could not read/parse database file at ${this.filePath}: ${err.message}`);
      }
    }
    return { users: [], projects: [], _seq: { users: 1, projects: 1 } };
  }

  _save() {
    // Write to a temp file then rename, so a crash mid-write can't corrupt
    // the real data file.
    const tmpPath = this.filePath + '.tmp';
    fs.writeFileSync(tmpPath, JSON.stringify(this.data, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.filePath);
  }

  _nextId(collection) {
    if (!this.data._seq) this.data._seq = {};
    const next = this.data._seq[collection] || 1;
    this.data._seq[collection] = next + 1;
    return next;
  }

  all(collection) {
    return [...(this.data[collection] || [])];
  }

  find(collection, predicate) {
    return this.all(collection).filter(predicate);
  }

  findOne(collection, predicate) {
    return this.all(collection).find(predicate) || null;
  }

  findById(collection, id) {
    return this.findOne(collection, (row) => String(row.id) === String(id));
  }

  count(collection) {
    return (this.data[collection] || []).length;
  }

  insert(collection, obj) {
    const now = new Date().toISOString();
    const row = { id: this._nextId(collection), created_at: now, updated_at: now, ...obj };
    if (!this.data[collection]) this.data[collection] = [];
    this.data[collection].push(row);
    this._save();
    return row;
  }

  update(collection, id, patch) {
    const rows = this.data[collection] || [];
    const idx = rows.findIndex((row) => String(row.id) === String(id));
    if (idx === -1) return null;
    rows[idx] = { ...rows[idx], ...patch, id: rows[idx].id, updated_at: new Date().toISOString() };
    this._save();
    return rows[idx];
  }

  remove(collection, id) {
    const rows = this.data[collection] || [];
    const before = rows.length;
    this.data[collection] = rows.filter((row) => String(row.id) !== String(id));
    if (this.data[collection].length !== before) this._save();
    return before !== this.data[collection].length;
  }
}

module.exports = new JSONStore(path.join(__dirname, '..', 'data.json'));
