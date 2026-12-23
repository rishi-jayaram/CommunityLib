const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { after, before, test } = require('node:test');

const root = path.resolve(__dirname, '..');
const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'communitylib-test-'));
const port = 31000 + Math.floor(Math.random() * 20000);
const baseUrl = `http://127.0.0.1:${port}`;
const serverLog = path.join(workDir, 'server.log');
let server;
let librarianToken;
let arjunToken;
let priyaToken;
let testMemberToken;
let createdBookId;
let createdTransactionId;

async function request(pathname, { token, method = 'GET', body } = {}) {
  const response = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await response.json()
    : await response.text();
  return { response, data };
}

async function login(email, password) {
  const { response, data } = await request('/api/auth/login', {
    method: 'POST',
    body: { email, password }
  });
  assert.equal(response.status, 200, `login failed for ${email}`);
  assert.ok(data.token);
  return data.token;
}

before(async () => {
  server = spawn(process.execPath, ['server.js'], {
    cwd: root,
    env: {
      ...process.env,
      PORT: String(port),
      DATABASE_URL: '',
      JWT_SECRET: 'communitylib-test-secret-not-for-production',
      SQLITE_DB_PATH: path.join(workDir, 'test-library.db')
    },
    stdio: ['ignore', fs.openSync(serverLog, 'a'), fs.openSync(serverLog, 'a')]
  });

  let ready = false;
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (server.exitCode !== null) {
      throw new Error(`Test server exited early:\n${fs.readFileSync(serverLog, 'utf8')}`);
    }
    try {
      const { response, data } = await request('/api/health');
      if (response.ok && data.status === 'ok' && data.database === 'sqlite') {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert.ok(ready, `Test server did not become ready:\n${fs.readFileSync(serverLog, 'utf8')}`);

  librarianToken = await login('librarian@communitylib.local', 'Lib@2026');
  arjunToken = await login('arjun@communitylib.local', 'Member@2026');
  priyaToken = await login('priya@communitylib.local', 'Member@2026');
});

after(async () => {
  if (server && server.exitCode === null) {
    server.kill();
    await once(server, 'close');
  }
  fs.rmSync(workDir, { recursive: true, force: true });
});

test('CommunityLib API: authentication, authorization, circulation, and librarian operations', async (t) => {
  await t.test('health check reports the isolated SQLite test database', async () => {
    const { response, data } = await request('/api/health');
    assert.equal(response.status, 200);
    assert.equal(data.status, 'ok');
    assert.equal(data.database, 'sqlite');
  });

  await t.test('registration validates input and never grants privileged roles', async () => {
    const invalid = await request('/api/auth/register', {
      method: 'POST',
      body: { name: 'A', email: 'bad-email', password: 'short', role: 'librarian' }
    });
    assert.equal(invalid.response.status, 400);

    const registered = await request('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Test Member',
        email: `test-${Date.now()}@communitylib.local`,
        password: 'test-password-123',
        role: 'librarian'
      }
    });
    assert.equal(registered.response.status, 201);
    assert.equal(registered.data.user.role, 'member');
    testMemberToken = registered.data.token;
  });

  await t.test('protected routes reject anonymous users and members cannot access librarian APIs', async () => {
    const anonymous = await request('/api/books', {
      method: 'POST',
      body: { title: 'Unauthorized', author: 'Test', category: 'Test', listing_type: 'borrow' }
    });
    assert.equal(anonymous.response.status, 401);

    const forbidden = await request('/api/admin/overview', { token: priyaToken });
    assert.equal(forbidden.response.status, 403);

    const overview = await request('/api/admin/overview', { token: librarianToken });
    assert.equal(overview.response.status, 200);
  });

  await t.test('a borrow request follows the lifecycle and rejects duplicate requests', async () => {
    const created = await request('/api/books', {
      token: arjunToken,
      method: 'POST',
      body: {
        title: 'Integration Test Book',
        author: 'CommunityLib Tests',
        category: 'Testing',
        condition: 'Good',
        listing_type: 'borrow',
        description: 'Temporary record created by the integration test.'
      }
    });
    assert.equal(created.response.status, 201);
    createdBookId = created.data.book.id;

    const selfRequest = await request('/api/transactions', {
      token: arjunToken,
      method: 'POST',
      body: { book_id: createdBookId }
    });
    assert.equal(selfRequest.response.status, 409);

    const concurrentRequests = await Promise.all([
      request('/api/transactions', {
        token: priyaToken,
        method: 'POST',
        body: { book_id: createdBookId }
      }),
      request('/api/transactions', {
        token: testMemberToken,
        method: 'POST',
        body: { book_id: createdBookId }
      })
    ]);
    assert.deepEqual(
      concurrentRequests.map(({ response }) => response.status).sort(),
      [201, 409]
    );
    createdTransactionId = concurrentRequests.find(({ response }) => response.status === 201).data.transaction.id;

    const unauthorizedDecision = await request(`/api/transactions/${createdTransactionId}/decision`, {
      token: priyaToken,
      method: 'PATCH',
      body: { decision: 'APPROVE' }
    });
    assert.equal(unauthorizedDecision.response.status, 403);

    const prematureReturn = await request(`/api/transactions/${createdTransactionId}/return`, {
      token: arjunToken,
      method: 'PATCH',
      body: { condition: 'Good' }
    });
    assert.equal(prematureReturn.response.status, 409);

    const approved = await request(`/api/transactions/${createdTransactionId}/decision`, {
      token: arjunToken,
      method: 'PATCH',
      body: { decision: 'APPROVE', due_days: 14 }
    });
    assert.equal(approved.response.status, 200);

    const returned = await request(`/api/transactions/${createdTransactionId}/return`, {
      token: arjunToken,
      method: 'PATCH',
      body: { condition: 'Good', notes: 'Returned in acceptable condition.' }
    });
    assert.equal(returned.response.status, 200);
    assert.equal(returned.data.transaction.status, 'RETURNED');

    const catalog = await request(`/api/books/${createdBookId}`);
    assert.equal(catalog.response.status, 200);
    assert.equal(catalog.data.book.status, 'AVAILABLE');
  });

  await t.test('librarian audit and CSV export endpoints work', async () => {
    const audit = await request('/api/admin/audit-logs', { token: librarianToken });
    assert.equal(audit.response.status, 200);
    assert.ok(Array.isArray(audit.data.logs));

    const csv = await request('/api/admin/export-csv', { token: librarianToken });
    assert.equal(csv.response.status, 200);
    assert.match(csv.response.headers.get('content-type'), /text\/csv/);
    assert.match(csv.data, /Integration Test Book/);
  });
});
