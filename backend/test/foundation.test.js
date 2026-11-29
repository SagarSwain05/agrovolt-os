'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

before(h.start);
after(h.stop);

test('health reports db connected', async () => {
    const r = await h.call('GET', '/health');
    assert.equal(r.status, 200);
    assert.equal(r.body.db, 'connected');
});

test('regional packs resolve by state', async () => {
    const r = await h.call('GET', '/api/packs');
    assert.equal(r.status, 200);
    const ids = r.body.data.map((p) => p.id);
    assert.deepEqual(ids, ['malwa', 'eastern', 'western_arid']);
    const packs = require('../services/packs');
    assert.equal(packs.resolve({ state: 'Madhya Pradesh' }).id, 'malwa');
    assert.equal(packs.resolve({ state: 'Odisha' }).id, 'eastern');
    assert.equal(packs.resolve({ state: 'Rajasthan' }).id, 'western_arid');
    assert.ok(packs.get('eastern').schemes.some((s) => s.id === 'pmkusum_b'), 'base schemes merged');
});

test('farmer in MP gets the Malwa pack and black soil', async () => {
    const { token } = await h.user('farmer');
    const farm = await h.call('GET', '/api/farm', { token });
    assert.equal(farm.body.data.soilType, 'black');
    assert.equal(farm.body.data.kind, 'farm');
    const mine = await h.call('GET', '/api/packs/mine', { token });
    assert.equal(mine.body.data.id, 'malwa');
});

test('new roles register with a site, not a farm', async () => {
    for (const role of ['msme', 'technician']) {
        const { token, user } = await h.user(role, { organization: 'Shree Namkeen' });
        assert.equal(user.role, role);
        const farm = await h.call('GET', '/api/farm', { token });
        assert.equal(farm.body.data.kind, 'site');
    }
    const csc = await h.user('csc', { organization: 'CSC Dewas' });
    assert.match(csc.user.partnerCode, /^CSC-/);
});

test('AgriStack ID is stored as self-declared', async () => {
    const { token, user } = await h.user('farmer', { agristackId: 'mp1234567890' });
    assert.equal(user.agristackId, 'MP1234567890');
    const me = await h.call('GET', '/api/auth/me', { token });
    assert.equal(me.body.data.agristackVerified, 'self_declared');
});

test('vision routes require login', async () => {
    const r = await h.call('POST', '/api/scan/panel', { body: { image: h.PNG } });
    assert.equal(r.status, 401);
});

test('CORS rejects unknown origins but allows the app', async () => {
    const bad = await h.call('GET', '/health', { headers: { Origin: 'https://evil.example' } });
    assert.equal(bad.headers.get('access-control-allow-origin'), null);
    const good = await h.call('GET', '/health', { headers: { Origin: 'https://agrovolt-ai.vercel.app' } });
    assert.equal(good.headers.get('access-control-allow-origin'), 'https://agrovolt-ai.vercel.app');
});

test('unknown API route is a JSON 404 and oversized bodies are 413', async () => {
    const r = await h.call('GET', '/api/nope');
    assert.equal(r.status, 404);
    const big = await h.call('POST', '/api/auth/login', { body: { email: 'x'.repeat(2 * 1024 * 1024), password: 'x' } });
    assert.equal(big.status, 413);
});
