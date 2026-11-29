'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let farmer, tech, tech2, msme;
before(async () => {
    await h.start();
    farmer = await h.user('farmer');
    tech = await h.user('technician', { name: 'Pooja ITI' });
    tech2 = await h.user('technician', { latitude: 26.9, longitude: 75.8, state: 'Rajasthan', district: 'Jaipur' });
    msme = await h.user('msme', { organization: 'Pithampur Auto Parts' });
});
after(h.stop);

test('labs: 8 tracks with Hindi steps and safety flags', async () => {
    const r = await h.call('GET', '/api/kaushal/tracks?lang=hi');
    assert.equal(r.body.data.tracks.length, 8);
    const pc = r.body.data.tracks.find((t) => t.id === 'panel_cleaning');
    assert.match(pc.title, /सोलर/);
    assert.ok(pc.steps.some((s) => s.safety));
});

test('scoring: safety steps weigh double; a missed safety step fails', () => {
    const { score } = require('../services/kaushal');
    const all = ['time', 'isolate', 'ppe', 'dry_brush', 'wash', 'collect', 'restore'];
    const done = score('panel_cleaning', all.map((id) => ({ id, status: 'done' })));
    assert.equal(done.score, 100);
    assert.equal(done.passed, true);
    const noIsolate = score('panel_cleaning', all.map((id) => ({ id, status: id === 'isolate' ? 'missed' : 'done' })));
    assert.equal(noIsolate.passed, false, 'missed safety step must fail');
    const violation = score('panel_cleaning', all.map((id) => ({ id, status: 'done' })), ['stood on the panel']);
    assert.equal(violation.passed, false);
});

test('exam validates input and needs the AI examiner', async () => {
    const bad = await h.call('POST', '/api/kaushal/attempts', { token: tech.token, body: { track: 'panel_cleaning', video: { mimeType: 'image/png', data: h.PNG } } });
    assert.equal(bad.status, 400);
    const off = await h.call('POST', '/api/kaushal/attempts', { token: tech.token, body: { track: 'panel_cleaning', video: { mimeType: 'video/webm', data: h.PNG } } });
    assert.equal(off.status, 503);
});

async function passTrack(t, track, scoreVal = 92) {
    const TechnicianProfile = require('../models/TechnicianProfile');
    const User = require('../models/User');
    const kaushal = require('../services/kaushal');
    const me = await h.call('GET', '/api/kaushal/profile', { token: t.token });
    const p = await TechnicianProfile.findById(me.body.data._id);
    p.verifiedTracks.push({ track, score: scoreVal, passedAt: new Date() });
    return kaushal.issuePassport(await User.findById(p.userId), p);
}

test('Skill Passport: issued on pass, re-issued (old superseded) on the next skill', async () => {
    await h.call('PUT', '/api/kaushal/profile', { token: tech.token, body: { itiTrade: 'Electrician', serviceRadiusKm: 40, available: true } });
    const v1 = await passTrack(tech, 'panel_cleaning');
    assert.match(v1.code, /^AV-SK-/);
    const v2 = await passTrack(tech, 'pump_troubleshooting', 81);
    const old = await h.call('GET', `/api/verify/${v1.code}`);
    assert.equal(old.body.data.status, 'revoked');
    const cur = await h.call('GET', `/api/verify/${v2.code}`);
    assert.equal(cur.body.data.status, 'valid');
    assert.equal(cur.body.data.public.skills.length, 2);
    const prof = await h.call('GET', '/api/kaushal/profile', { token: tech.token });
    assert.deepEqual(prof.body.data.verifiedSkills.sort(), ['panel_cleaning', 'pump_repair']);
});

test('directory lists only verified technicians within radius', async () => {
    await passTrack(tech2, 'panel_cleaning'); // verified but 500+ km away
    const r = await h.call('GET', '/api/kaushal/technicians?skill=panel_cleaning', { token: farmer.token });
    assert.equal(r.body.data.length, 1);
    assert.equal(r.body.data[0].name, 'Pooja ITI');
});

test('gig loop: farmer books → nearest verified tech notified → accept → onsite → done → rated', async () => {
    const j = await h.call('POST', '/api/jobs', { token: farmer.token, body: { skill: 'panel_cleaning', note: '5 kW array, dusty', offeredInr: 400, source: 'soiling_alert' } });
    assert.equal(j.status, 201);
    assert.equal(j.body.data.notifiedCount, 1);
    const open = await h.call('GET', '/api/jobs/open', { token: tech.token });
    assert.ok(open.body.data.some((x) => x._id === j.body.data._id));
    const notVerified = await h.user('technician');
    const deny = await h.call('POST', `/api/jobs/${j.body.data._id}/accept`, { token: notVerified.token });
    assert.equal(deny.status, 403);
    const acc = await h.call('POST', `/api/jobs/${j.body.data._id}/accept`, { token: tech.token });
    assert.equal(acc.body.data.status, 'assigned');
    const again = await h.call('POST', `/api/jobs/${j.body.data._id}/accept`, { token: tech2.token });
    assert.equal(again.status, 409);
    const farmerCannotComplete = await h.call('PUT', `/api/jobs/${j.body.data._id}/status`, { token: farmer.token, body: { status: 'completed' } });
    assert.equal(farmerCannotComplete.status, 403);
    await h.call('PUT', `/api/jobs/${j.body.data._id}/status`, { token: tech.token, body: { status: 'onsite' } });
    const done = await h.call('PUT', `/api/jobs/${j.body.data._id}/status`, { token: tech.token, body: { status: 'completed', proofImage: h.PNG, note: 'washed 18 panels' } });
    assert.equal(done.body.data.status, 'completed');
    assert.ok(done.body.data.proof.imageHash);
    const rate = await h.call('POST', `/api/jobs/${j.body.data._id}/rate`, { token: farmer.token, body: { rating: 5, review: 'shandar kaam' } });
    assert.equal(rate.body.data.rating, 5);
    const prof = await h.call('GET', '/api/kaushal/profile', { token: tech.token });
    assert.equal(prof.body.data.jobsDone, 1);
    assert.equal(prof.body.data.earningsInr, 400);
    assert.equal(prof.body.data.ratingAvg, 5);
    const notes = await h.call('GET', '/api/notifications', { token: farmer.token });
    assert.ok(JSON.stringify(notes.body).includes('Technician on the way'));
});

test('hiring board: MSME posts → verified tech applies → hired', async () => {
    const denied = await h.call('POST', '/api/hiring', { token: farmer.token, body: { title: 'x', skill: 'machining' } });
    assert.equal(denied.status, 403);
    const p = await h.call('POST', '/api/hiring', { token: msme.token, body: { title: 'Solar pump service technician', skill: 'pump_repair', type: 'full_time', wageInr: 18000 } });
    assert.equal(p.status, 201);
    const list = await h.call('GET', '/api/hiring', { token: tech.token });
    assert.ok(list.body.data.some((x) => x._id === p.body.data._id));
    const unverified = await h.call('POST', `/api/hiring/${p.body.data._id}/apply`, { token: tech2.token });
    assert.equal(unverified.status, 403);
    const ap = await h.call('POST', `/api/hiring/${p.body.data._id}/apply`, { token: tech.token, body: { note: 'ITI electrician, 2 yrs' } });
    assert.equal(ap.status, 200);
    const mine = await h.call('GET', '/api/hiring?mine=1', { token: msme.token });
    const techId = mine.body.data[0].applicants[0].technicianId._id;
    const hire = await h.call('PUT', `/api/hiring/${p.body.data._id}/applicants/${techId}`, { token: msme.token, body: { status: 'hired' } });
    assert.equal(hire.body.data.status, 'closed');
});
