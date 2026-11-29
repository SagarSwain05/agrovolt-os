'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let farmer, csc;
const VOICE = { mimeType: 'audio/webm', data: Buffer.from('main sahmat hoon').toString('base64') };
before(async () => { await h.start(); farmer = await h.user('farmer', { phone: '+91 98260 12345' }); csc = await h.user('csc', { organization: 'CSC Hatpipliya' }); });
after(h.stop);

test('H.1 habit: feed opens build a daily streak; ladder lists weekly/annual actions', async () => {
    const User = require('../models/User');
    const me = await h.call('GET', '/api/auth/me', { token: farmer.token });
    const istYesterday = new Date(Date.now() + 5.5 * 3600e3 - 86400e3).toISOString().slice(0, 10);
    await User.updateOne({ _id: me.body.data._id }, { habit: { lastDay: istYesterday, streak: 4, best: 4 } });
    const r = await h.call('GET', '/api/feed/ladder?touch=1', { token: farmer.token });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.data.streak, 5);
    assert.equal(r.body.data.best, 5);
    const keys = r.body.data.items.map((i) => i.key);
    assert.ok(keys.includes('feed') && keys.includes('scan') && keys.includes('dpr'));
    assert.equal(r.body.data.items.find((i) => i.key === 'feed').done, true);
    assert.equal(typeof r.body.data.money.total, 'number');
});

test('H.2 assisted onboarding: CSC registers a farmer with voice consent, opens an audited session', async () => {
    const denied = await h.call('POST', '/api/epc/assist', { token: farmer.token, body: { name: 'X', district: 'Dewas' } });
    assert.equal(denied.status, 403);
    const noVoice = await h.call('POST', '/api/epc/assist', { token: csc.token, body: { name: 'Gopal Singh', district: 'Dewas', state: 'Madhya Pradesh' } });
    assert.equal(noVoice.status, 400);
    const r = await h.call('POST', '/api/epc/assist', { token: csc.token, body: { name: 'Gopal Singh', district: 'Dewas', state: 'Madhya Pradesh', farmSize: 3, phone: '9425011111', voice: VOICE } });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.data.email, null, 'no email needed');
    const list = await h.call('GET', '/api/epc/assisted', { token: csc.token });
    assert.equal(list.body.data.length, 1);
    const s = await h.call('POST', `/api/epc/assisted/${r.body.data.userId}/session`, { token: csc.token });
    assert.equal(s.status, 200);
    const asFarmer = await h.call('GET', '/api/farm', { token: s.body.data.token });
    assert.equal(asFarmer.body.data.farmSize, 3);
    assert.equal(asFarmer.body.data.soilType, 'black', 'Malwa pack default soil');
    const other = await h.user('csc', { organization: 'Other CSC' });
    const nope = await h.call('POST', `/api/epc/assisted/${r.body.data.userId}/session`, { token: other.token });
    assert.equal(nope.status, 404, 'only the operator who onboarded the farmer');
    const fleet = await h.call('GET', '/api/epc/fleet', { token: csc.token });
    assert.equal(fleet.status, 200);
});

test('H.3 regional pack override per farm', async () => {
    const r = await h.call('PUT', '/api/farm', { token: farmer.token, body: { packId: 'western_arid' } });
    assert.equal(r.body.data.packId, 'western_arid');
    const p = await h.call('GET', '/api/packs/mine', { token: farmer.token });
    assert.equal(p.body.data.id, 'western_arid');
    const bad = await h.call('PUT', '/api/farm', { token: farmer.token, body: { packId: 'mars' } });
    assert.equal(bad.body.data.packId, undefined);
    await h.call('PUT', '/api/farm', { token: farmer.token, body: { packId: '' } });
});

test('V.3 WhatsApp: verification handshake and a Hinglish question answered from the farmer\'s data', async () => {
    process.env.WHATSAPP_VERIFY_TOKEN = 'av-verify';
    const v = await h.call('GET', '/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=av-verify&hub.challenge=42', { raw: true });
    assert.equal(await v.text(), '42');
    const wrong = await h.call('GET', '/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=x&hub.challenge=42', { raw: true });
    assert.equal(wrong.status, 403);
    const { handleMessage } = require('../controllers/whatsappController');
    const sent = [];
    const reply = async (to, body) => sent.push({ to, body });
    const r = await handleMessage({ from: '919826012345', type: 'text', text: { body: 'meri 2 acre zameen pe solar ka kharcha aur subsidy?' } }, { reply });
    assert.equal(r.status, 'answered');
    assert.equal(r.intent, 'solar_cost');
    assert.match(sent[0].body, /₹/);
    assert.match(sent[0].body, /feasibility\?acres=2/);
    const u = await handleMessage({ from: '919999999999', type: 'text', text: { body: 'hi' } }, { reply });
    assert.equal(u.status, 'unregistered');
});
