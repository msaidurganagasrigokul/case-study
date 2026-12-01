const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

function runScript(script, directory) {
  return spawnSync(process.execPath, ['-e', script], {
    cwd: path.join(__dirname, '..'),
    env: {
      ...process.env,
      TEST_METADATA_FILE: path.join(directory, 'metadata.json'),
      TEST_DATABASE_FILE: path.join(directory, 'metadata.sqlite'),
      TEST_UPLOAD_DIR: path.join(directory, 'uploads'),
      DATABASE_FILE: path.join(directory, 'metadata.sqlite'),
      DOTENV_CONFIG_QUIET: 'true',
    },
    encoding: 'utf8',
  });
}

test('imports existing metadata into a SQLite database', (context) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'file-metadata-test-'));
  context.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const metadataFile = path.join(directory, 'metadata.json');
  const databaseFile = path.join(directory, 'metadata.sqlite');
  const record = {
    id: 'existing-id', name: 'example.txt', stored_name: 'stored.txt',
    type: 'text/plain', size: 5, uploaded_at: '2026-01-01T00:00:00.000Z', uploaded_by: 'owner',
  };
  fs.writeFileSync(metadataFile, JSON.stringify([record]));

  const script = `
    const config = require('./src/config');
    config.metadataFile = process.env.TEST_METADATA_FILE;
    const model = require('./src/models/file.model');
    Promise.resolve(model.findAll()).then(files => process.stdout.write(JSON.stringify(files)));
  `;
  const result = runScript(script, directory);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), [record]);
  assert.equal(fs.readFileSync(databaseFile).subarray(0, 16).toString(), 'SQLite format 3\u0000');
  assert.deepEqual(JSON.parse(fs.readFileSync(metadataFile, 'utf8')), [record]);
});

test('persists changes across restarts without reimporting deleted records', (context) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'file-metadata-test-'));
  context.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const record = {
    id: 'existing-id', name: 'example.txt', stored_name: 'stored.txt',
    type: 'text/plain', size: 5, uploaded_at: '2026-01-01T00:00:00.000Z', uploaded_by: 'owner',
  };
  fs.writeFileSync(path.join(directory, 'metadata.json'), JSON.stringify([record]));
  const setup = `
    const config = require('./src/config');
    config.metadataFile = process.env.TEST_METADATA_FILE;
    config.databaseFile = process.env.TEST_DATABASE_FILE;
    const assert = require('node:assert/strict');
    const model = require('./src/models/file.model');
    assert.equal(model.findById('existing-id').name, 'example.txt');
    assert.equal(model.update('existing-id', { name: 'renamed.txt' }).name, 'renamed.txt');
    assert.ok(model.findById('existing-id').updated_at);
    assert.equal(model.remove('existing-id').name, 'renamed.txt');
    assert.equal(model.remove('missing'), null);
    assert.equal(model.update('missing', { name: 'missing.txt' }), null);
    model.create({ id: 'new-id', name: 'new.txt', stored_name: 'new-file', type: 'text/plain',
      size: 3, uploaded_at: '2026-01-02T00:00:00.000Z', uploaded_by: 'owner' });
  `;
  const setupResult = runScript(setup, directory);
  assert.equal(setupResult.status, 0, setupResult.stderr);
  const restart = `
    const config = require('./src/config');
    config.metadataFile = process.env.TEST_METADATA_FILE;
    config.databaseFile = process.env.TEST_DATABASE_FILE;
    process.stdout.write(JSON.stringify(require('./src/models/file.model').findAll()));
  `;
  const restartResult = runScript(restart, directory);
  assert.equal(restartResult.status, 0, restartResult.stderr);
  assert.deepEqual(JSON.parse(restartResult.stdout).map((file) => file.id), ['new-id']);
});

test('rolls back a failed import and retries on the next startup', (context) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'file-metadata-test-'));
  context.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const metadataFile = path.join(directory, 'metadata.json');
  const record = {
    id: 'existing-id', name: 'example.txt', stored_name: 'stored.txt',
    type: 'text/plain', size: 5, uploaded_at: '2026-01-01T00:00:00.000Z', uploaded_by: 'owner',
  };
  const script = `
    const config = require('./src/config');
    config.metadataFile = process.env.TEST_METADATA_FILE;
    config.databaseFile = process.env.TEST_DATABASE_FILE;
    process.stdout.write(JSON.stringify(require('./src/models/file.model').findAll()));
  `;
  fs.writeFileSync(metadataFile, JSON.stringify([record, record]));
  assert.notEqual(runScript(script, directory).status, 0);
  fs.writeFileSync(metadataFile, JSON.stringify([record]));
  const result = runScript(script, directory);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), [record]);
});

test('file API uses SQLite for upload, update, and delete', (context) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'file-api-test-'));
  context.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const script = `
    const assert = require('node:assert/strict');
    const fs = require('node:fs');
    const path = require('node:path');
    const config = require('./src/config');
    config.metadataFile = process.env.TEST_METADATA_FILE;
    config.databaseFile = process.env.TEST_DATABASE_FILE;
    config.uploadDir = process.env.TEST_UPLOAD_DIR;
    config.jwtSecret = 'test-secret';
    const users = new Map();
    const userModel = require.resolve('./src/models/user.model');
    require.cache[userModel] = { id: userModel, filename: userModel, loaded: true, exports: {
      findByUsername: name => users.get(name),
      create: ({ username, passwordHash }) => {
        const user = { id: 'user-id', username, password_hash: passwordHash };
        users.set(username, user);
        return user;
      },
    } };
    const server = require('./src/app').listen(0, '127.0.0.1');
    const run = async () => {
      await new Promise(resolve => server.once('listening', resolve));
      const base = 'http://127.0.0.1:' + server.address().port;
      const register = await fetch(base + '/api/auth/register', { method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'owner', password: 'password123' }) });
      assert.equal(register.status, 201);
      const token = (await register.json()).data.token;
      const headers = { Authorization: 'Bearer ' + token };
      const form = new FormData();
      form.append('file', new Blob(['hello'], { type: 'text/plain' }), 'hello.txt');
      const upload = await fetch(base + '/api/files', { method: 'POST', headers, body: form });
      assert.equal(upload.status, 201);
      const file = (await upload.json()).data;
      assert.equal(fs.readFileSync(path.join(config.uploadDir, file.stored_name), 'utf8'), 'hello');
      const database = new (require('better-sqlite3'))(config.databaseFile, { readonly: true });
      assert.equal(database.prepare('SELECT uploaded_by FROM files WHERE id = ?').get(file.id).uploaded_by, 'owner');
      const update = await fetch(base + '/api/files/' + file.id, { method: 'PUT',
        headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'new.txt' }) });
      assert.equal(update.status, 200);
      assert.equal(database.prepare('SELECT name FROM files WHERE id = ?').get(file.id).name, 'new.txt');
      const remove = await fetch(base + '/api/files/' + file.id, { method: 'DELETE', headers });
      assert.equal(remove.status, 200);
      assert.equal(database.prepare('SELECT id FROM files WHERE id = ?').get(file.id), undefined);
      assert.equal(fs.existsSync(path.join(config.uploadDir, file.stored_name)), false);
      database.close();
    };
    run().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => server.close());
  `;
  const result = runScript(script, directory);
  assert.equal(result.status, 0, result.stderr);
});