const fs = require('fs');
const os = require('os');
const path = require('path');
const request = require('supertest');

jest.mock('dotenv', () => ({ config: jest.fn() }));

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'upload-test-'));
const config = require('../src/config');
config.uploadDir = path.join(tmpDir, 'uploads');
config.metadataFile = path.join(tmpDir, 'metadata.json');
config.databaseFile = ':memory:';
config.jwtSecret = 'test-secret';
config.jwtExpiresIn = '1h';
const app = require('../src/app');
const files = require('../src/models/file.model');
const { signToken } = require('../src/utils/jwt');
const ownerToken = signToken({ id: 'owner-id', username: 'owner' });
const otherToken = signToken({ id: 'other-id', username: 'other' });

beforeAll(() => jest.spyOn(console, 'log').mockImplementation(() => {}));
beforeEach(() => {
  files.findAll().forEach((file) => files.remove(file.id));
  fs.rmSync(config.uploadDir, { recursive: true, force: true });
  fs.mkdirSync(config.uploadDir, { recursive: true });
});
afterAll(() => {
  jest.restoreAllMocks();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

const uploadText = (name = 'hello.txt', token = ownerToken) =>
  request(app)
    .post('/api/files')
    .set('Authorization', `Bearer ${token}`)
    .attach('file', Buffer.from('hello world'), { filename: name, contentType: 'text/plain' });

describe('POST /api/files', () => {
  it('saves a valid file to disk and returns 201 with metadata', async () => {
    const res = await uploadText();
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ name: 'hello.txt', type: 'text/plain', size: 11, uploaded_by: 'owner' });
    expect(res.body.data.uploaded_at).toBeDefined();
    expect(fs.readFileSync(path.join(config.uploadDir, res.body.data.stored_name), 'utf8')).toBe('hello world');
    expect(files.findById(res.body.data.id)).toEqual(res.body.data);
  });

  it('returns 400 when no file is attached', async () => {
    const res = await request(app).post('/api/files').set('Authorization', `Bearer ${ownerToken}`);
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('returns 415 for an unsupported file type', async () => {
    const res = await request(app)
      .post('/api/files')
      .set('Authorization', `Bearer ${ownerToken}`)
      .attach('file', Buffer.from('MZ'), { filename: 'bad.exe', contentType: 'application/x-msdownload' });
    expect(res.status).toBe(415);
  });

  it('rejects a file exceeding the configured size limit', async () => {
    const res = await request(app).post('/api/files')
      .set('Authorization', `Bearer ${ownerToken}`)
      .attach('file', Buffer.alloc(config.maxFileSize + 1), { filename: 'large.txt', contentType: 'text/plain' });
    expect(res.status).toBe(413);
    expect(files.findAll()).toHaveLength(0);
    expect(fs.readdirSync(config.uploadDir)).toHaveLength(0);
  });

  it('rejects requests without a token', async () => {
    const res = await request(app).post('/api/files');
    expect(res.status).toBe(401);
  });

  it('rejects an invalid token', async () => {
    const res = await request(app).post('/api/files').set('Authorization', 'Bearer invalid');
    expect(res.status).toBe(401);
  });
});

describe('GET /api/files', () => {
  it('filters by name and paginates using query params', async () => {
    await uploadText('report-q1.txt');
    await uploadText('other.txt');
    const res = await request(app).get('/api/files')
      .set('Authorization', `Bearer ${ownerToken}`)
      .query({ search: 'report', page: 1, limit: 5 });
    expect(res.status).toBe(200);
    expect(res.body.data.map((file) => file.name)).toEqual(['report-q1.txt']);
    expect(res.body.meta).toMatchObject({ page: 1, limit: 5, total: 1 });
  });

  it('returns 400 with details for invalid query params', async () => {
    const res = await request(app).get('/api/files')
      .set('Authorization', `Bearer ${ownerToken}`)
      .query({ page: 0, limit: 500 });
    expect(res.status).toBe(400);
    expect(res.body.error.details).toHaveLength(2);
  });
});

describe('GET /api/files/:id', () => {
  it('returns file details by id', async () => {
    const { body } = await uploadText();
    const res = await request(app).get(`/api/files/${body.data.id}`).set('Authorization', `Bearer ${ownerToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(body.data.id);
  });

  it('downloads the uploaded content', async () => {
    const { body } = await uploadText();
    const res = await request(app).get(`/api/files/${body.data.id}/download`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(res.status).toBe(200);
    expect(res.text).toBe('hello world');
    expect(res.headers['content-disposition']).toContain('attachment');
  });

  it('returns 404 for an unknown id and 400 for a malformed id', async () => {
    const unknown = await request(app).get('/api/files/00000000-0000-0000-0000-000000000000')
      .set('Authorization', `Bearer ${ownerToken}`);
    const invalid = await request(app).get('/api/files/not-a-uuid').set('Authorization', `Bearer ${ownerToken}`);
    expect(unknown.status).toBe(404);
    expect(invalid.status).toBe(400);
  });
});

describe('PUT and DELETE /api/files/:id', () => {
  it('rejects an empty update and handles missing files', async () => {
    const { body } = await uploadText();
    const empty = await request(app).put(`/api/files/${body.data.id}`)
      .set('Authorization', `Bearer ${ownerToken}`).send({});
    expect(empty.status).toBe(400);
    const missing = '00000000-0000-0000-0000-000000000000';
    const remove = await request(app).delete(`/api/files/${missing}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(remove.status).toBe(404);
  });

  it('replaces the uploaded file and removes its old content', async () => {
    const { body } = await uploadText();
    const original = body.data;
    const res = await request(app).put(`/api/files/${original.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .attach('file', Buffer.from('new content'), { filename: 'new.txt', contentType: 'text/plain' });
    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe('new.txt');
    expect(fs.existsSync(path.join(config.uploadDir, original.stored_name))).toBe(false);
    expect(fs.readFileSync(path.join(config.uploadDir, res.body.data.stored_name), 'utf8')).toBe('new content');
  });

  it('allows the owner to rename and delete a file', async () => {
    const { body } = await uploadText();
    const file = body.data;
    const updated = await request(app).put(`/api/files/${file.id}`)
      .set('Authorization', `Bearer ${ownerToken}`).send({ name: 'renamed.txt' });
    expect(updated.status).toBe(200);
    expect(updated.body.data.name).toBe('renamed.txt');
    expect(files.findById(file.id).name).toBe('renamed.txt');
    const deleted = await request(app).delete(`/api/files/${file.id}`).set('Authorization', `Bearer ${ownerToken}`);
    expect(deleted.status).toBe(200);
    expect(files.findById(file.id)).toBeUndefined();
    expect(fs.existsSync(path.join(config.uploadDir, file.stored_name))).toBe(false);
  });

  it('forbids another user from updating or deleting a file', async () => {
    const { body } = await uploadText();
    const update = await request(app).put(`/api/files/${body.data.id}`)
      .set('Authorization', `Bearer ${otherToken}`).send({ name: 'changed.txt' });
    const remove = await request(app).delete(`/api/files/${body.data.id}`).set('Authorization', `Bearer ${otherToken}`);
    expect(update.status).toBe(403);
    expect(remove.status).toBe(403);
    expect(files.findById(body.data.id).name).toBe('hello.txt');
  });
});

