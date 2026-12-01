const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const config = require('../config');

let db;

// Initialize SQLite database and create schema if it doesn't exist
try {
  fs.mkdirSync(path.dirname(config.databaseFile), { recursive: true }); // Create data directory
  db = new Database(config.databaseFile); // Open database connection

  // Create files table (runs only if table doesn't exist)
  db.exec(`
    CREATE TABLE IF NOT EXISTS files (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      stored_name TEXT NOT NULL,
      type TEXT NOT NULL,
      size INTEGER NOT NULL,
      uploaded_at TEXT NOT NULL,
      uploaded_by TEXT NOT NULL,
      updated_at TEXT
    )
  `);
} catch (err) {
  console.error(JSON.stringify({ error: 'Failed to initialize database', message: err.message }));
  throw new Error(`Database initialization failed: ${err.message}`);
}

// Prepared statements prevent SQL injection by binding parameters separately
const insert = db.prepare(`
  INSERT INTO files (id, name, stored_name, type, size, uploaded_at, uploaded_by, updated_at)
  VALUES (@id, @name, @stored_name, @type, @size, @uploaded_at, @uploaded_by, @updated_at)
`);
const findAll = db.prepare('SELECT * FROM files ORDER BY rowid'); // Retrieve all files
const findById = db.prepare('SELECT * FROM files WHERE id = ?'); // Retrieve specific file
const update = db.prepare(`
  UPDATE files SET name = @name, stored_name = @stored_name, type = @type,
    size = @size, updated_at = @updated_at WHERE id = @id
`);
const remove = db.prepare('DELETE FROM files WHERE id = ?'); // Delete file record

// Helper function to clean up response data (remove null updated_at)
function fromRow(row) {
  if (!row) return undefined;
  if (row.updated_at === null) delete row.updated_at; // Remove field if never updated
  return row;
}

module.exports = {
  // Retrieve all files from database
  findAll: () => {
    try {
      return findAll.all().map(fromRow);
    } catch (err) {
      console.error(JSON.stringify({ error: 'Failed to fetch all files', message: err.message }));
      throw new Error(`Failed to fetch files: ${err.message}`);
    }
  },
  // Retrieve specific file by ID
  findById: (id) => {
    try {
      return fromRow(findById.get(id));
    } catch (err) {
      console.error(JSON.stringify({ error: 'Failed to fetch file by ID', id, message: err.message }));
      throw new Error(`Failed to fetch file: ${err.message}`);
    }
  },
  // Insert new file record into database
  create: (record) => {
    try {
      insert.run({ ...record, updated_at: record.updated_at ?? null });
      return record;
    } catch (err) {
      console.error(JSON.stringify({ error: 'Failed to create file record', message: err.message }));
      throw new Error(`Failed to create file: ${err.message}`);
    }
  },
  // Update file record (with transaction to ensure consistency)
  update: db.transaction((id, changes) => {
    try {
      const existing = fromRow(findById.get(id)); // Check if file exists
      if (!existing) return null; // Return null if not found
      const updated = { ...existing, ...changes, updated_at: new Date().toISOString() }; // Add timestamp
      update.run(updated);
      return updated;
    } catch (err) {
      console.error(JSON.stringify({ error: 'Failed to update file', id, message: err.message }));
      throw new Error(`Failed to update file: ${err.message}`);
    }
  }),
  // Delete file record (with transaction for consistency)
  remove: db.transaction((id) => {
    try {
      const existing = fromRow(findById.get(id)); // Get file details before deleting
      if (!existing) return null; // Return null if not found
      remove.run(id); // Delete from database
      return existing; // Return deleted file details for cleanup
    } catch (err) {
      console.error(JSON.stringify({ error: 'Failed to delete file', id, message: err.message }));
      throw new Error(`Failed to delete file: ${err.message}`);
    }
  }),
  // Close database connection (called on graceful shutdown)
  close: () => {
    try {
      if (db && db.open) { // Check if connection is open before closing
        db.close();
        console.log('Database connection closed');
      }
    } catch (err) {
      console.error(JSON.stringify({ error: 'Failed to close database', message: err.message }));
    }
  },
};

