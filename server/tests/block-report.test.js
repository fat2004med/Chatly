const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let A, B, sa, sb, conversationId;

before(async () => {
  await h.startServer();
  [A, B] = await Promise.all([h.createUser({ name: 'Ana' }), h.createUser({ name: 'Ben' })]);
  const res = await h.authed(A.token).post('/api/conversations').send({ userId: B.user.id });
  conversationId = res.body.conversation.id;
  [sa, sb] = await Promise.all([h.connectSocket(A.token), h.connectSocket(B.token)]);
  await h.wait(200);
});

after(async () => {
  sa?.close();
  sb?.close();
  await h.stopServer();
});

test('messages flow before blocking', async () => {
  const ack = await h.emit(sa, 'message:send', { conversationId, text: 'Hi Ben' });
  assert.equal(ack.ok, true);
});

test('blocking prevents messages in both directions', async () => {
  const res = await h.authed(A.token).post(`/api/users/${B.user.id}/block`);
  assert.equal(res.status, 200);
  assert.ok(res.body.user.blockedIds.includes(B.user.id));

  const fromBlocker = await h.emit(sa, 'message:send', { conversationId, text: 'hello?' });
  assert.equal(fromBlocker.ok, false);
  assert.match(fromBlocker.error, /can't send messages/);

  const fromBlocked = await h.emit(sb, 'message:send', { conversationId, text: 'why?' });
  assert.equal(fromBlocked.ok, false);
  assert.match(fromBlocked.error, /can't send messages/);
});

test('blocked list is exposed and unblocking restores messaging', async () => {
  const list = await h.authed(A.token).get('/api/users/blocked');
  assert.equal(list.status, 200);
  assert.deepEqual(list.body.users.map((u) => u.id), [B.user.id]);

  const unblock = await h.authed(A.token).delete(`/api/users/${B.user.id}/block`);
  assert.equal(unblock.status, 200);
  assert.equal(unblock.body.user.blockedIds.includes(B.user.id), false);

  const ack = await h.emit(sa, 'message:send', { conversationId, text: 'again' });
  assert.equal(ack.ok, true);
});

test('a user cannot block or report themselves', async () => {
  const block = await h.authed(A.token).post(`/api/users/${A.user.id}/block`);
  assert.equal(block.status, 400);
  const report = await h.authed(A.token).post(`/api/users/${A.user.id}/report`).send({ reason: 'spam' });
  assert.equal(report.status, 400);
});

test('reports are accepted with a valid reason and rejected otherwise', async () => {
  const ok = await h.authed(A.token).post(`/api/users/${B.user.id}/report`).send({ reason: 'spam', details: 'sends ads' });
  assert.equal(ok.status, 201);
  assert.equal(ok.body.reported, true);

  const bad = await h.authed(A.token).post(`/api/users/${B.user.id}/report`).send({ reason: 'because' });
  assert.equal(bad.status, 400);
});
