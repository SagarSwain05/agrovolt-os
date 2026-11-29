'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let farmer;
before(async () => { await h.start(); farmer = await h.user('farmer'); });
after(h.stop);

test('intent router: Hindi, Malwi, Hinglish, Devanagari digits', () => {
    const i = require('../services/intents');
    const cases = [
        ['Meri 2 acre zameen pe solar lagane mein kitna kharcha aur subsidy milegi?', 'solar_cost', { acres: 2 }],
        ['म्हारे ढाई एकड़ खेत में सोलर पंप को खरचो कितरो?', 'solar_cost', { acres: 2.5 }],
        ['मेरी ३ एकड़ ज़मीन पर सोलर लगाने का खर्च', 'solar_cost', { acres: 3 }],
        ['पैनल पर धूल है साफ करवाना है', 'book_technician', { skill: 'panel_cleaning' }],
        ['गेहूं का भाव क्या है', 'mandi_price', { crop: 'Wheat' }],
        ['10 quintal soybean bechu ya rukun?', 'hold_sell', { crop: 'Soybean', qtl: 10 }],
        ['आज पंप कितनी देर चलाऊं', 'pump_today', {}],
    ];
    for (const [q, intent, slots] of cases) {
        const d = i.detect(q);
        assert.equal(d.intent, intent, q);
        for (const [k, v] of Object.entries(slots)) assert.equal(d.slots[k], v, `${q} → ${k}`);
    }
});

test('farm accepts pump details', async () => {
    const r = await h.call('PUT', '/api/farm', { token: farmer.token, body: { pump: { source: 'diesel', hp: 5, headM: 30 } } });
    assert.equal(r.status, 200);
    assert.equal(r.body.data.pump.source, 'diesel');
    assert.equal(r.body.data.pump.hp, 5);
});

test('Sahayak (rules mode) answers the solar cost question with real numbers and a DPR action', async () => {
    const r = await h.call('POST', '/api/assistant/chat', { token: farmer.token, body: { message: 'Meri 2 acre zameen pe solar lagane mein kitna kharcha aur subsidy milegi?', lang: 'hi', speak: false } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.data.intent, 'solar_cost');
    assert.match(r.body.data.reply, /₹/);
    assert.match(r.body.data.reply, /90%/);
    assert.equal(r.body.data.actions[0].href, '/feasibility?acres=2');
});

test('Daily feed returns weather, pump plan, tasks and a spoken brief', async (t) => {
    const r = await h.call('GET', '/api/feed/today?lang=hi', { token: farmer.token });
    if (r.status === 503) return t.skip('weather upstream unavailable');
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const f = r.body.data;
    assert.equal(f.lang, 'hi');
    assert.ok(f.weather.text.length > 5);
    assert.ok(f.pump, 'pump plan present');
    assert.ok(typeof f.pump.run === 'boolean');
    assert.ok(f.brief.startsWith('नमस्ते'));
});

test('soiling estimate grows with dry days', () => {
    const { soiling } = require('../services/dailyFeed');
    const pack = require('../services/packs').get('malwa');
    const farm = { solarInstalled: true, solarCapacityKW: 5, tariffPerKwh: 4 };
    const a = soiling({ farm, ctx: { solar: { dryDays: 4 } }, pack, lang: 'en' });
    const b = soiling({ farm, ctx: { solar: { dryDays: 20 } }, pack, lang: 'en' });
    assert.ok(b.lossPct > a.lossPct);
    assert.equal(b.action, true);
    assert.match(b.text, /technician/);
});
