const jwt = require('jsonwebtoken');
const config = require('../config');

function secret() {
  if (!config.jwtSecret) throw new Error('JWT_SECRET is missing: add it to .env');
  return config.jwtSecret;
}

exports.signToken = (user) => jwt.sign({ username: user.username }, secret(), {
  subject: user.id, expiresIn: config.jwtExpiresIn, algorithm: 'HS256',
});

exports.verifyToken = (token) => jwt.verify(token, secret(), { algorithms: ['HS256'] });
