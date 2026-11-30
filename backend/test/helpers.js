'use strict';
// Test harness: boots the Express app against a throwaway local database.
// Email is never sent and the LLM is off unless TEST_LLM=1.
process.env.MONGO_DB_NAME = process.env.TEST_DB_NAME || 'agrovolt_test';
process.env.DISABLE_SCHEDULER = 'true';
process.env.EMAIL_DRY_RUN = 'true';
process.env.BREVO_API_KEY = '';
process.env.NODE_ENV = 'test';
process.env.AGMARKNET_API_KEY = ''; // hermetic: no live mandi feed in tests
process.env.ROBOFLOW_API_KEY = '';
if (process.env.TEST_LLM !== '1') { process.env.GEMINI_API_KEYS = ''; process.env.GEMINI_API_KEY = ''; }
process.env.MONGO_URI = process.env.TEST_MONGO_URI || 'mongodb://localhost:27017/agrovolt-test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

const mongoose = require('mongoose');
const { app, connect } = require('../server');

let server, base;

async function start() {
    if (server) return base;
    await connect({ background: false });
    await mongoose.connection.db.dropDatabase();
    await new Promise((r) => { server = app.listen(0, r); });
    base = `http://127.0.0.1:${server.address().port}`;
    return base;
}

async function stop() {
    if (server) await new Promise((r) => server.close(r));
    await mongoose.disconnect();
    server = null;
}

async function call(method, path, { token, body, headers = {}, raw = false } = {}) {
    const res = await fetch(base + path, {
        method,
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (raw) return res;
    const text = await res.text();
    let json; try { json = JSON.parse(text); } catch { json = { text }; }
    return { status: res.status, body: json, headers: res.headers };
}

let n = 0;
/** Register a user of the given role and return { token, user }. */
async function user(role = 'farmer', extra = {}) {
    const email = `t${Date.now()}${n++}@agrovolt.test`;
    const body = { name: `Test ${role}`, email, password: 'Passw0rd!', role, state: 'Madhya Pradesh', district: 'Indore', latitude: 22.72, longitude: 75.86, language: 'hi', ...extra };
    // Pass coordinates as `location` so registration never geocodes over the network (hermetic CI).
    body.location = { latitude: body.latitude, longitude: body.longitude, district: body.district, state: body.state, ...(extra.location || {}) };
    const r = await call('POST', '/api/auth/register', { body });
    if (r.status !== 201) throw new Error(`register ${role} failed: ${r.status} ${JSON.stringify(r.body)}`);
    return { token: r.body.data.token, user: r.body.data, email };
}

// 1×1 PNG for upload tests
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

module.exports = { start, stop, call, user, PNG };
