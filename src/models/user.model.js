const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');

const FILE = path.join(__dirname, '..', '..', 'data', 'users.json');

function readAll() {
  try {
    if (!fs.existsSync(FILE)) return [];
    const text = fs.readFileSync(FILE, 'utf8').trim();
    return text ? JSON.parse(text) : [];
  } catch (err) {
    console.error(JSON.stringify({ error: 'Failed to read users file', message: err.message }));
    throw new Error(`Failed to read users data: ${err.message}`);
  }
}

function writeAll(users) {
  try {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(users, null, 2));
  } catch (err) {
    console.error(JSON.stringify({ error: 'Failed to write users file', message: err.message }));
    throw new Error(`Failed to save users data: ${err.message}`);
  }
}

exports.findByUsername = (username) => {
  try {
    return readAll().find((u) => u.username === username);
  } catch (err) {
    console.error(JSON.stringify({ error: 'Failed to find user', username, message: err.message }));
    throw new Error(`Failed to find user: ${err.message}`);
  }
};

exports.create = ({ username, passwordHash }) => {
  try {
    const users = readAll();
    const user = { id: randomUUID(), username, password_hash: passwordHash, created_at: new Date().toISOString() };
    users.push(user);
    writeAll(users);
    return user;
  } catch (err) {
    console.error(JSON.stringify({ error: 'Failed to create user', username, message: err.message }));
    throw new Error(`Failed to create user: ${err.message}`);
  }
};
