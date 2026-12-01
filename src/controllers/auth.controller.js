const bcrypt = require('bcryptjs');
const users = require('../models/user.model');
const { signToken } = require('../utils/jwt');
const AppError = require('../utils/AppError');

const USERNAME = /^[a-z0-9_.-]{3,30}$/;

function readCredentials(body = {}) {
  const username = String(body.username || '').trim().toLowerCase();
  const password = String(body.password || '');
  const problems = [];
  if (!USERNAME.test(username)) problems.push('username must be 3-30 characters (letters, numbers, _ . -)');
  if (password.length < 8) problems.push('password must be at least 8 characters');
  if (problems.length) throw new AppError(problems.join('; '), 400);
  return { username, password };
}

const session = (user) => ({
  success: true,
  data: { token: signToken(user), user: { id: user.id, username: user.username } },
});

exports.register = async (req, res, next) => {
  try {
    const { username, password } = readCredentials(req.body);
    if (users.findByUsername(username)) throw new AppError('Username already taken', 409);
    const user = users.create({ username, passwordHash: await bcrypt.hash(password, 10) });
    res.status(201).json(session(user));
  } catch (err) { next(err); }
};

exports.login = async (req, res, next) => {
  try {
    const { username, password } = readCredentials(req.body);
    const user = users.findByUsername(username);
    const ok = user && (await bcrypt.compare(password, user.password_hash));
    if (!ok) throw new AppError('Invalid username or password', 401); // same message: attackers can't tell which was wrong
    res.json(session(user));
  } catch (err) { next(err); }
};
