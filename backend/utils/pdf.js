'use strict';
// Shared PDFKit helpers for AgroVolt OS documents (DPR, certificates, claim
// packets, agreements, passports). Latin text uses Helvetica; Indic text uses
// Noto Sans (Devanagari/Odia) when the font files are present in assets/fonts.
const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');

const GREEN = '#065f46', MUTED = '#6b7280', LINE = '#d1d5db', ACCENT = '#059669';
const FONT_DIR = path.join(__dirname, '..', 'assets', 'fonts');
const INDIC = { deva: 'NotoSansDevanagari-Regular.ttf', orya: 'NotoSansOriya-Regular.ttf' };

const inr = (v) => (v == null || !Number.isFinite(Number(v)) ? '—' : `Rs ${Math.round(Number(v)).toLocaleString('en-IN')}`);
const num = (v, d = 0) => (v == null || !Number.isFinite(Number(v)) ? '—' : Number(v).toLocaleString('en-IN', { maximumFractionDigits: d }));

function create({ title, subtitle, code }) {
    const doc = new PDFDocument({ size: 'A4', margin: 48, bufferPages: true, info: { Title: title, Author: 'AgroVolt OS', Subject: subtitle || '' } });
    for (const [name, file] of Object.entries(INDIC)) {
        const p = path.join(FONT_DIR, file);
        if (fs.existsSync(p)) doc.registerFont(name, p);
    }
    doc._avCode = code;
    return doc;
}

/** Pick a font that can render `text` (Devanagari / Odia / Latin). */
function fontFor(doc, text, bold = false) {
    const s = String(text || '');
    // Odia first: Odia text often uses the Devanagari danda (।)
    if (/[଀-୿]/.test(s) && doc._registeredFonts?.orya) return 'orya';
    if (/[ऀ-ॿ]/.test(s) && doc._registeredFonts?.deva) return 'deva';
    return bold ? 'Helvetica-Bold' : 'Helvetica';
}
/** Strip characters Helvetica cannot draw when no Indic font is available. */
function safe(doc, text) {
    const s = String(text ?? '');
    const f = fontFor(doc, s);
    return f.startsWith('Helvetica') ? s.replace(/₹/g, 'Rs ').replace(/→/g, '->').replace(/≈/g, '~').replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/[^\x00-\x7F°±×÷–—’‘“”•…²³µ]/g, '') : s;
}

function header(doc, { title, subtitle }) {
    doc.rect(0, 0, doc.page.width, 70).fill(GREEN);
    doc.fillColor('white').font('Helvetica-Bold').fontSize(16).text('AgroVolt OS', 48, 18);
    doc.font('Helvetica').fontSize(8).fillColor('#a7f3d0').text("Bharat's Rural Energy-to-Market Operating System", 48, 38);
    doc.font(fontFor(doc, title, true)).fontSize(11).fillColor('white').text(safe(doc, title), 260, 20, { width: doc.page.width - 308, align: 'right' });
    if (subtitle) doc.font(fontFor(doc, subtitle)).fontSize(8).fillColor('#d1fae5').text(safe(doc, subtitle), 260, 38, { width: doc.page.width - 308, align: 'right' });
    doc.fillColor('black').moveDown(0);
    doc.y = 90;
}

function section(doc, text) {
    ensure(doc, 60);
    doc.moveDown(0.6);
    doc.font('Helvetica-Bold').fontSize(12).fillColor(GREEN).text(safe(doc, text), 48);
    const y = doc.y + 2;
    doc.moveTo(48, y).lineTo(doc.page.width - 48, y).strokeColor(LINE).lineWidth(0.7).stroke();
    doc.moveDown(0.5);
    doc.fillColor('black').font('Helvetica').fontSize(9.5);
}

function para(doc, text, opts = {}) {
    const s = String(text ?? '');
    doc.font(fontFor(doc, s, opts.bold)).fontSize(opts.size || 9.5).fillColor(opts.color || 'black').text(safe(doc, s), 48, doc.y, { width: doc.page.width - 96, ...opts });
    doc.font('Helvetica').fillColor('black');
}

function ensure(doc, h) {
    if (doc.y + h > doc.page.height - 70) doc.addPage();
}

/** Two-column key/value grid. rows: [[label, value], …] */
function kv(doc, rows, { cols = 2 } = {}) {
    const W = doc.page.width - 96, colW = W / cols, x0 = 48;
    const list = rows.filter((r) => r && r[1] != null && r[1] !== '');
    for (let i = 0; i < list.length; i += cols) {
        ensure(doc, 28);
        const y = doc.y;
        let maxH = 0;
        for (let c = 0; c < cols; c++) {
            const r = list[i + c];
            if (!r) continue;
            const x = x0 + c * colW;
            doc.font('Helvetica').fontSize(7.5).fillColor(MUTED).text(safe(doc, r[0]).toUpperCase(), x, y, { width: colW - 10 });
            const v = String(r[1]);
            doc.font(fontFor(doc, v, true)).fontSize(9.5).fillColor('black').text(safe(doc, v), x, y + 10, { width: colW - 10 });
            maxH = Math.max(maxH, doc.y - y);
        }
        doc.y = y + maxH + 6;
    }
    doc.font('Helvetica');
}

/** Simple table. columns: [{ label, width (fraction), align }], rows: [[…]] */
function table(doc, columns, rows, { fontSize = 8.5, zebra = true } = {}) {
    const W = doc.page.width - 96, x0 = 48;
    const widths = columns.map((c) => (c.width || 1 / columns.length) * W);
    const drawRow = (cells, bold, fill) => {
        const h = Math.max(...cells.map((c, i) => doc.font(bold ? 'Helvetica-Bold' : fontFor(doc, c)).fontSize(fontSize).heightOfString(safe(doc, c), { width: widths[i] - 8 }))) + 6;
        ensure(doc, h + 4);
        const y = doc.y;
        if (fill) doc.rect(x0, y, W, h).fill(fill);
        let x = x0;
        cells.forEach((c, i) => {
            doc.fillColor(bold ? GREEN : 'black').font(bold ? 'Helvetica-Bold' : fontFor(doc, c)).fontSize(fontSize)
                .text(safe(doc, c), x + 4, y + 3, { width: widths[i] - 8, align: columns[i].align || 'left' });
            x += widths[i];
        });
        doc.y = y + h;
    };
    drawRow(columns.map((c) => c.label), true, '#ecfdf5');
    rows.forEach((r, i) => drawRow(r.map((c) => (c == null ? '—' : String(c))), false, zebra && i % 2 ? '#f9fafb' : null));
    doc.moveDown(0.4).font('Helvetica').fillColor('black');
}

/** Vertical bar chart. values: number[], labels: string[] */
function bars(doc, values, labels, { height = 110, unit = '', color = ACCENT } = {}) {
    ensure(doc, height + 30);
    const W = doc.page.width - 96, x0 = 48, y0 = doc.y + 4;
    const max = Math.max(...values, 1);
    const bw = W / values.length;
    values.forEach((v, i) => {
        const h = (v / max) * (height - 16);
        doc.rect(x0 + i * bw + bw * 0.15, y0 + height - h, bw * 0.7, h).fill(color);
        doc.fillColor(MUTED).fontSize(6.5).text(num(v), x0 + i * bw, y0 + height - h - 9, { width: bw, align: 'center' });
        doc.fillColor(MUTED).fontSize(7).text(labels[i], x0 + i * bw, y0 + height + 3, { width: bw, align: 'center' });
    });
    doc.fillColor(MUTED).fontSize(7).text(unit, x0, y0 - 2);
    doc.y = y0 + height + 16;
    doc.fillColor('black');
}

/** Verification block with QR, code and hash. */
function verification(doc, { code, url, hash, qrPng }) {
    ensure(doc, 120);
    doc.moveDown(0.6);
    const y = doc.y;
    doc.rect(48, y, doc.page.width - 96, 104).strokeColor(LINE).lineWidth(0.7).stroke();
    if (qrPng) doc.image(qrPng, 56, y + 8, { width: 88 });
    doc.font('Helvetica-Bold').fontSize(10).fillColor(GREEN).text('Verify this document', 156, y + 10);
    doc.font('Helvetica').fontSize(8.5).fillColor('black').text(`Code: ${code}`, 156, y + 28);
    doc.text(url, 156, y + 42, { link: url, underline: true, width: doc.page.width - 220 });
    doc.fontSize(6.5).fillColor(MUTED).text(`SHA-256: ${hash}`, 156, y + 62, { width: doc.page.width - 220 });
    doc.fontSize(7).text('Scan the QR or open the link: the page shows the record as issued, and whether it is still valid.', 156, y + 82, { width: doc.page.width - 220 });
    doc.y = y + 112;
    doc.fillColor('black');
}

function footer(doc) {
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
        doc.switchToPage(i);
        const bottom = doc.page.margins.bottom;
        doc.page.margins.bottom = 0; // writing inside the margin must not add a page
        const y = doc.page.height - 36;
        doc.font('Helvetica').fontSize(7).fillColor(MUTED)
            .text(`AgroVolt OS · ${doc._avCode || ''} · Generated ${new Date().toISOString().slice(0, 10)} · Page ${i + 1} of ${range.count}`, 48, y, { width: doc.page.width - 96, align: 'center', lineBreak: false });
        doc.page.margins.bottom = bottom;
    }
}

module.exports = { create, header, section, para, kv, table, bars, verification, footer, ensure, inr, num, safe, GREEN, MUTED };
