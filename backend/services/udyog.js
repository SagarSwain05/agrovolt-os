'use strict';
// ═══════════════════════════════════════════════════════════════════════════
// AgroVolt OS — UdyogSetu: MSME compliance, subsidy & billing co-pilot
// • Unit profile auto-filled from confirmed documents (Udyam, electricity bill,
//   GST, IEC, machinery invoices) in the Document Vault.
// • Subsidy matcher: pack rules (MP MSME Development Policy 2025 / IPP 2025 +
//   central PMEGP, ZED, CGTMSE, rooftop solar) → eligible / needs info /
//   not eligible, estimated ₹, missing documents.
// • Claim packet PDF (cover letter, computation, document list with hashes).
// • GST invoices: CGST+SGST within the state, IGST across states.
// ═══════════════════════════════════════════════════════════════════════════
const packs = require('./packs');

const GST_STATE = {
    'Jammu and Kashmir': '01', 'Himachal Pradesh': '02', Punjab: '03', Chandigarh: '04', Uttarakhand: '05', Haryana: '06', Delhi: '07', Rajasthan: '08', 'Uttar Pradesh': '09', Bihar: '10',
    Sikkim: '11', 'Arunachal Pradesh': '12', Nagaland: '13', Manipur: '14', Mizoram: '15', Tripura: '16', Meghalaya: '17', Assam: '18', 'West Bengal': '19', Jharkhand: '20',
    Odisha: '21', Chhattisgarh: '22', 'Madhya Pradesh': '23', Gujarat: '24', Maharashtra: '27', 'Andhra Pradesh': '37', Karnataka: '29', Goa: '30', Kerala: '32', 'Tamil Nadu': '33', Puducherry: '34', Telangana: '36',
};
const stateCode = (s) => GST_STATE[Object.keys(GST_STATE).find((k) => k.toLowerCase() === String(s || '').toLowerCase())] || null;

const SECTOR_MAP = [[/namkeen|snack|food|bakery|sweet/i, 'namkeen_food'], [/garment|apparel|textile|stitch/i, 'garments'], [/handloom|saree|weav/i, 'handloom'], [/auto|vehicle|forging|casting/i, 'auto_components'], [/pharma|drug|medic/i, 'pharma'], [/plastic|polymer/i, 'plastics'], [/pack/i, 'packaging'], [/dal|pulse/i, 'dal_mill'], [/spice|masala/i, 'spice_processing'], [/cold storage/i, 'cold_storage'], [/engineer|machin|fabricat/i, 'engineering']];

/** Fill unit fields from the user's confirmed documents. Returns list of sources used. */
async function autofill(unit, userId) {
    const DocRecord = require('../models/DocRecord');
    const docs = await DocRecord.find({ userId, status: 'confirmed' }).sort({ createdAt: -1 }).lean();
    const used = new Set();
    const first = (type) => docs.find((d) => d.type === type)?.fields;
    const u = first('udyam');
    if (u) {
        unit.udyamNumber ||= u.udyamNumber; unit.name ||= u.enterpriseName; unit.enterpriseType ||= u.enterpriseType || undefined;
        unit.district ||= u.district; unit.state ||= u.state;
        if ((!unit.sector || unit.sector === 'other') && u.nicCodes?.length) { const hit = SECTOR_MAP.find(([re]) => re.test(u.nicCodes.join(' '))); if (hit) unit.sector = hit[1]; }
        if (u.incorporationDate && new Date(u.incorporationDate) > new Date(Date.now() - 365 * 86400e3)) unit.newUnit = true;
        used.add('udyam');
    }
    const bills = docs.filter((d) => d.type === 'electricity_bill').map((d) => d.fields).filter((f) => f.unitsKwh);
    if (bills.length) {
        unit.monthlyKwh = Math.round(bills.slice(0, 6).reduce((s, b) => s + b.unitsKwh, 0) / Math.min(6, bills.length));
        const eff = bills.find((b) => b.effectiveInrPerKwh)?.effectiveInrPerKwh; if (eff) unit.tariffPerKwh = eff;
        const load = bills.find((b) => b.sanctionedLoadKw)?.sanctionedLoadKw; if (load) unit.sanctionedLoadKw = load;
        used.add('electricity_bill');
    }
    const g = first('gst'); if (g?.gstin) { unit.gstin ||= g.gstin; unit.address ||= g.address; used.add('gst'); }
    const i = first('iec'); if (i?.iec) { unit.iec ||= i.iec; unit.exporter = true; used.add('iec'); }
    unit.autoFilledFrom = [...used];
    return { docs, used: [...used] };
}

function invoiceTotal(docs, category) {
    return docs.filter((d) => d.type === 'invoice' && (!category || d.fields?.category === category)).reduce((s, d) => s + (Number(d.fields?.taxableValueInr) || Number(d.fields?.totalInr) || 0), 0);
}

/** Match schemes for a unit. */
function match(unit, docs, pack) {
    const have = new Set(docs.map((d) => d.type));
    const odop = pack.msme?.odop?.[unit.district] || null;
    const annualBill = (unit.monthlyKwh || 0) * 12 * (unit.tariffPerKwh || pack.tariffs?.industrialLtPerKwh || 7.5);
    const solarKw = Math.max(0, Math.min(unit.sanctionedLoadKw || 999, (unit.monthlyKwh || 0) / 120) - (unit.solarKw || 0));
    const basis = {
        energy_audit_cost: unit.sanctionedLoadKw ? Math.max(50000, Math.min(200000, unit.sanctionedLoadKw * 1500)) : null,
        pollution_equipment_cost: invoiceTotal(docs, 'pollution_control') || null,
        export_freight_cost: unit.annualExportFreightInr || null,
        branding_cost: unit.brandingBudgetInr || null,
        solar_capex: solarKw >= 1 ? Math.round(solarKw * 45000) : null,
        project_cost: unit.projectCostInr || null,
        certification_cost: 50000,
        efci: unit.efciInr || null,
        term_loan: unit.termLoanInr || null,
        infrastructure_cost: unit.infraCostInr || null,
        loan: null,
    };
    const out = [];
    for (const s of pack.msme?.schemes || []) {
        const reasons = [];
        let status = 'eligible';
        if (s.states && !s.states.some((x) => x.toLowerCase() === String(unit.state || '').toLowerCase())) { status = 'not_eligible'; reasons.push('state'); }
        if (s.sectors && !s.sectors.includes('all') && !s.sectors.includes(unit.sector)) { status = 'not_eligible'; reasons.push('sector'); }
        if (s.odopOnly && !odop) { status = 'not_eligible'; reasons.push('not_odop_district'); }
        if (s.newUnitOnly && !unit.newUnit) { status = 'not_eligible'; reasons.push('existing_unit'); }
        if (s.id === 'mp_msme_export_freight' && !unit.exporter && status === 'eligible') { status = 'needs_info'; reasons.push('need_iec'); }
        const DOC_ALIAS = { machinery_invoice: 'invoice', gst_certificate: 'gst' };
        const missing = (s.requires || []).filter((r) => r !== 'aadhaar' && !have.has(DOC_ALIAS[r] || r));
        if (missing.length && status === 'eligible') status = 'needs_info';
        const b = basis[s.basis];
        if (b == null && s.basis !== 'loan' && status === 'eligible') { status = 'needs_info'; reasons.push(`need_${s.basis}`); }
        // Higher rate for women and SC/ST entrepreneurs where the policy provides one
        const pct = s.pctPriority && ['women', 'scst'].includes(unit.ownerCategory) ? s.pctPriority : s.pct;
        let est = null, estMax = null;
        if (b != null && s.basis === 'term_loan') {
            // Interest subsidy: rate × average outstanding (~55 % of the loan over a level repayment) × years
            const yrs = s.years || 7;
            est = Math.round(b * (s.pct / 100) * 0.55 * yrs);
            estMax = Math.round(b * ((s.pctMax || s.pct) / 100) * 0.55 * yrs);
        } else if (b != null) est = Math.min(s.capInr || Infinity, Math.round(b * pct / 100));
        out.push({
            id: s.id, name: s.name, agency: s.agency, pct, pctMax: s.pctMax, years: s.years, capInr: s.capInr, basis: s.basis, basisInr: b, estimatedInr: status === 'not_eligible' ? 0 : est, estimatedMaxInr: status === 'not_eligible' ? 0 : estMax, status, reasons, missingDocs: missing, note: s.note,
            extra: s.id === 'mp_msme_solar' && solarKw >= 1 ? { suggestedKw: Math.round(solarKw * 10) / 10, annualSavingInr: Math.round(solarKw * 1450 * (unit.tariffPerKwh || 7.5)) } : undefined,
        });
    }
    const order = { eligible: 0, needs_info: 1, not_eligible: 2 };
    out.sort((a, b) => order[a.status] - order[b.status] || (b.estimatedInr || 0) - (a.estimatedInr || 0));
    return { schemes: out, odop, annualBillInr: Math.round(annualBill), totalEligibleInr: out.filter((x) => x.status === 'eligible').reduce((s, x) => s + (x.estimatedInr || 0), 0), totalPotentialInr: out.filter((x) => x.status !== 'not_eligible').reduce((s, x) => s + (x.estimatedInr || 0), 0) };
}

async function claimPdf({ unit, user, scheme, docs, code }, stream) {
    const P = require('../utils/pdf');
    const verify = require('./verify');
    const doc = P.create({ title: 'Subsidy claim packet', code });
    doc.pipe(stream);
    const name = typeof scheme.name === 'object' ? scheme.name.en : scheme.name;
    P.header(doc, { title: 'Subsidy claim packet', subtitle: `${name} · ${code}` });
    P.para(doc, `To,\nThe ${scheme.agency || 'Competent Authority'}\n\nSubject: Application / claim under "${name}"\n\nRespected Sir / Madam,\nWe submit our claim under the above scheme. The unit details, claim computation and supporting documents are given below. We confirm that the information is true and that we have not claimed the same expenditure under any other scheme.`, { size: 9.5 });
    P.section(doc, 'Unit details');
    P.kv(doc, [['Enterprise', unit.name], ['Udyam no.', unit.udyamNumber], ['Category', unit.enterpriseType], ['Sector', unit.sector], ['GSTIN', unit.gstin], ['IEC', unit.iec], ['District / State', [unit.district, unit.state].filter(Boolean).join(', ')], ['Sanctioned load', unit.sanctionedLoadKw ? `${unit.sanctionedLoadKw} kW` : null], ['Authorised signatory', user.name]], { cols: 3 });
    P.section(doc, 'Claim computation');
    P.table(doc, [{ label: 'Item', width: 0.5 }, { label: 'Amount', width: 0.5, align: 'right' }], [
        ['Eligible expenditure basis', scheme.basisInr != null ? P.inr(scheme.basisInr) : 'To be attached'],
        ['Assistance rate', `${scheme.pct} %`],
        ['Ceiling', scheme.capInr ? P.inr(scheme.capInr) : '—'],
        ['Amount claimed (estimated)', scheme.estimatedInr != null ? P.inr(scheme.estimatedInr) : 'To be computed by the department'],
    ]);
    if (scheme.note) P.para(doc, `Note: ${scheme.note}`, { size: 8, color: P.MUTED });
    P.section(doc, 'Documents attached');
    P.table(doc, [{ label: 'Document', width: 0.35 }, { label: 'Key details', width: 0.4 }, { label: 'SHA-256 (first 16)', width: 0.25 }], docs.map((d) => {
        const f = d.fields || {};
        const key = f.udyamNumber || f.consumerNumber || f.invoiceNumber || f.gstin || f.iec || f.title || '';
        return [d.type.replace(/_/g, ' '), String(key), d.fileHash.slice(0, 16)];
    }));
    if (scheme.missingDocs?.length) P.para(doc, `Still to attach: ${scheme.missingDocs.join(', ')}`, { size: 9, color: '#b91c1c' });
    P.section(doc, 'Declaration');
    P.para(doc, 'I declare that the particulars given above are correct and complete. Prepared with AgroVolt UdyogSetu from documents uploaded by the applicant; the department\'s official form and verification apply.', { size: 8.5 });
    doc.moveDown(2);
    P.para(doc, 'Signature & seal: ______________________        Date: ____________', { size: 9 });
    const v = await verify.lookup(code);
    P.verification(doc, { code, url: verify.urlFor(code), hash: v?.hash || '', qrPng: await verify.qrPng(code) });
    P.footer(doc);
    doc.end();
}

/** Build a GST invoice from items; returns totals and per-line tax. */
function buildInvoice({ seller, buyer, items }) {
    const sellerCode = seller.gstin?.slice(0, 2) || stateCode(seller.state);
    const buyerCode = buyer.gstin?.slice(0, 2) || stateCode(buyer.state) || sellerCode;
    const interState = !!(sellerCode && buyerCode && sellerCode !== buyerCode);
    const lines = items.map((it) => {
        const taxable = Math.round(Number(it.qty) * Number(it.rate) * 100) / 100;
        const tax = Math.round(taxable * Number(it.gstPct) / 100 * 100) / 100;
        return { description: String(it.description).slice(0, 120), hsn: String(it.hsn || '').slice(0, 8), qty: Number(it.qty), unit: it.unit || 'nos', rate: Number(it.rate), gstPct: Number(it.gstPct), taxable, tax };
    });
    const taxable = lines.reduce((s, l) => s + l.taxable, 0), tax = lines.reduce((s, l) => s + l.tax, 0);
    const r2 = (v) => Math.round(v * 100) / 100;
    return { lines, interState, sellerCode, buyerCode, totals: { taxable: r2(taxable), cgst: interState ? 0 : r2(tax / 2), sgst: interState ? 0 : r2(tax / 2), igst: interState ? r2(tax) : 0, total: r2(taxable + tax) } };
}

function amountInWords(n) {
    const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
    const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
    const two = (x) => (x < 20 ? a[x] : `${b[Math.floor(x / 10)]} ${a[x % 10]}`.trim());
    const three = (x) => (x >= 100 ? `${a[Math.floor(x / 100)]} Hundred ${two(x % 100)}`.trim() : two(x));
    let r = Math.floor(n); const parts = [];
    const cr = Math.floor(r / 1e7); r %= 1e7; const lk = Math.floor(r / 1e5); r %= 1e5; const th = Math.floor(r / 1000); r %= 1000;
    if (cr) parts.push(`${three(cr)} Crore`); if (lk) parts.push(`${two(lk)} Lakh`); if (th) parts.push(`${two(th)} Thousand`); if (r) parts.push(three(r));
    return `Rupees ${parts.join(' ') || 'Zero'} Only`;
}

async function invoicePdf(inv, stream) {
    const P = require('../utils/pdf');
    const doc = P.create({ title: 'Tax Invoice', code: inv.number });
    doc.pipe(stream);
    P.header(doc, { title: 'TAX INVOICE', subtitle: `${inv.number} · ${new Date(inv.date).toISOString().slice(0, 10)}` });
    P.kv(doc, [['Seller', `${inv.seller.name || ''}${inv.seller.address ? `, ${inv.seller.address}` : ''}`], ['Seller GSTIN', inv.seller.gstin || 'Unregistered'], ['Buyer', `${inv.buyer.name}${inv.buyer.address ? `, ${inv.buyer.address}` : ''}`], ['Buyer GSTIN', inv.buyer.gstin || 'Unregistered (B2C)'], ['Place of supply', inv.placeOfSupply || inv.buyer.state || '—'], ['Supply type', inv.interState ? 'Inter-state (IGST)' : 'Intra-state (CGST + SGST)']]);
    P.table(doc, [{ label: '#', width: 0.05 }, { label: 'Description', width: 0.31 }, { label: 'HSN', width: 0.1 }, { label: 'Qty', width: 0.1, align: 'right' }, { label: 'Rate', width: 0.12, align: 'right' }, { label: 'Taxable', width: 0.13, align: 'right' }, { label: 'GST', width: 0.07, align: 'right' }, { label: 'Tax', width: 0.12, align: 'right' }],
        inv.items.map((l, i) => [i + 1, l.description, l.hsn, `${l.qty} ${l.unit}`, P.num(l.rate, 2), P.num(l.taxable, 2), `${l.gstPct}%`, P.num(l.tax, 2)]));
    P.kv(doc, [['Taxable value', P.inr(inv.totals.taxable)], inv.interState ? ['IGST', P.inr(inv.totals.igst)] : ['CGST', P.inr(inv.totals.cgst)], inv.interState ? null : ['SGST', P.inr(inv.totals.sgst)], ['Invoice total', P.inr(inv.totals.total)]].filter(Boolean), { cols: 4 });
    P.para(doc, amountInWords(inv.totals.total), { bold: true });
    if (inv.passportCode) P.para(doc, `Low-carbon Green Passport for these goods: ${inv.passportCode} (verify at ${require('./verify').urlFor(inv.passportCode)})`, { size: 8.5, color: P.GREEN });
    doc.moveDown(2);
    P.para(doc, 'For the seller — Authorised signatory', { size: 9 });
    P.para(doc, 'Generated with AgroVolt UdyogSetu. Upload this invoice to the GST portal / e-invoice IRP as required for your turnover.', { size: 7.5, color: P.MUTED });
    P.footer(doc);
    doc.end();
}

module.exports = { autofill, match, claimPdf, buildInvoice, invoicePdf, amountInWords, stateCode, GST_STATE };
