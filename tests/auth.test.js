const fs = require('fs');
const os = require('os');
const path = require('path');
const request = require('supertest');

jest.mock('dotenv', () => ({ config: jest.fn() }));
jest.mock('../src/models/user.model', () => ({
  findByUsername: jest.fn(),
  create: jest.fn(),
}));

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'auth-test-'));
const config = require('../src/config');
config.uploadDir = path.join(tmpDir, 'uploads');
config.databaseFile = ':memory:';
config.jwtSecret = 'test-secret';
const users = require('../src/models/user.model');
const app = require('../src/app');
const files = require('../src/models/file.model');

beforeAll(() => jest.spyOn(console, 'log').mockImplementation(() => {}));
beforeEach(() => {
  const records = new Map();
  users.findByUsername.mockImplementation((name) => records.get(name));
  users.create.mockImplementation(({ username, passwordHash }) => {
    const user = { id: 'user-id', username, password_hash: passwordHash };
    records.set(username, user);
    return user;
  });
});
afterAll(() => {
  files.close();
  jest.restoreAllMocks();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('authentication API', () => {
  const credentials = { username: 'test_user', password: 'password123' };

  it('registers, logs in, and uses the returned token on protected routes', async () => {
    const registration = await request(app).post('/api/auth/register').send(credentials);
    expect(registration.status).toBe(201);
    expect(registration.body.data.user.username).toBe(credentials.username);
    expect(registration.body.data.user.password_hash).toBeUndefined();
    expect(users.create.mock.calls[0][0].passwordHash).not.toBe(credentials.password);

    const login = await request(app).post('/api/auth/login').send(credentials);
    expect(login.status).toBe(200);
    const list = await request(app).get('/api/files')
      .set('Authorization', `Bearer ${login.body.data.token}`);
    expect(list.status).toBe(200);
  });

  it('rejects duplicate users, invalid credentials, and malformed input', async () => {
    await request(app).post('/api/auth/register').send(credentials);
    expect((await request(app).post('/api/auth/register').send(credentials)).status).toBe(409);
    expect((await request(app).post('/api/auth/login').send({ ...credentials, password: 'incorrect' })).status).toBe(401);
    expect((await request(app).post('/api/auth/register').send({ username: 'x', password: 'short' })).status).toBe(400);
    const malformed = await request(app).post('/api/auth/login')
      .set('Content-Type', 'application/json').send('{');
    expect(malformed.status).toBe(400);
    expect(malformed.body.error.message).toBe('Malformed JSON body');
  });
});
