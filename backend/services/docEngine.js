'use strict';
// ═══════════════════════════════════════════════════════════════════════════
// AgroVolt OS — Unified Document & Scheme Engine (OCR + extraction)
// Indian documents → structured fields, via Gemini multimodal (images & PDFs,
// Hindi/English/Odia). Without an LLM the record is created in "manual" mode
// and the user types the fields. Every value is validated/normalised here.
// ═══════════════════════════════════════════════════════════════════════════
const crypto = require('crypto');
const llm = require('./llm');

const S = (description) => ({ type: 'STRING', description });
const N = (description) => ({ type: 'NUMBER', description });
const A = (description) => ({ type: 'ARRAY', items: { type: 'STRING' }, description });

const TYPES = {
    khasra: {
        label: 'Khasra / Khatauni / B-1 / RoR land record',
        props: {
            ownerNames: A('Names of the land owners (khatedar), original script'),
            relativeName: S('Father/husband name if shown'),
            khasraNumbers: A('Khasra / survey / plot numbers'),
            khataNumber: S('Khata / khatauni / account number'),
            areaValue: N('Total area as printed'),
            areaUnit: S('Unit as printed: hectare, acre, bigha, sqm, are'),
            village: S('Village (gram / mauza)'),
            tehsil: S('Tehsil / tahsil / block'),
            patwariHalka: S('Patwari halka / RI circle if shown'),
            district: S('District'),
            state: S('State'),
            landType: S('One of: irrigated, unirrigated, fallow, barren, other'),
            recordYear: S('Year / date of the record'),
            encumbrance: S('Any mortgage, loan, lease or dispute note; empty if none'),
        },
        required: ['ownerNames', 'khasraNumbers'],
    },
    agristack: {
        label: 'AgriStack Farmer ID card / Farmer Registry printout',
        props: { farmerId: S('Farmer ID number'), name: S('Farmer name'), district: S('District'), state: S('State'), landParcels: A('Survey/khasra numbers listed') },
        required: ['farmerId'],
    },
    udyam: {
        label: 'Udyam Registration Certificate (MSME)',
        props: {
            udyamNumber: S('UDYAM-XX-00-0000000'),
            enterpriseName: S('Name of enterprise'),
            enterpriseType: S('micro, small or medium'),
            majorActivity: S('manufacturing or services'),
            nicCodes: A('NIC 2-digit/5-digit activity descriptions'),
            incorporationDate: S('Date of incorporation / commencement (YYYY-MM-DD)'),
            ownerName: S('Name of entrepreneur'),
            socialCategory: S('General / SC / ST / OBC'),
            district: S('District of the unit'),
            state: S('State of the unit'),
        },
        required: ['udyamNumber', 'enterpriseName'],
    },
    electricity_bill: {
        label: 'Electricity bill (DISCOM)',
        props: {
            discom: S('Distribution company name'),
            consumerNumber: S('Consumer / IVRS / account number'),
            consumerName: S('Consumer name'),
            tariffCategory: S('Tariff category, e.g. LV-1, LV-4 industrial, LV-5 agriculture, non-domestic'),
            sanctionedLoadKw: N('Sanctioned/contract load in kW (convert HP×0.746, kVA×0.9)'),
            billMonth: S('Billing month YYYY-MM'),
            unitsKwh: N('Units consumed this bill (kWh)'),
            amountInr: N('Net amount payable (₹)'),
            energyChargesInr: N('Energy charges (₹)'),
            fixedChargesInr: N('Fixed/demand charges (₹)'),
            district: S('District / city'),
        },
        required: ['consumerNumber', 'unitsKwh'],
    },
    invoice: {
        label: 'Purchase / machinery invoice (GST)',
        props: {
            sellerName: S('Seller name'), sellerGstin: S('Seller GSTIN'), buyerName: S('Buyer name'), buyerGstin: S('Buyer GSTIN'),
            invoiceNumber: S('Invoice number'), invoiceDate: S('YYYY-MM-DD'),
            items: A('Line items as "description | HSN | qty | amount"'),
            taxableValueInr: N('Taxable value ₹'), gstInr: N('Total GST ₹'), totalInr: N('Invoice total ₹'),
            category: S('One of: machinery, pollution_control, solar, energy_efficiency, packaging, raw_material, service, other'),
        },
        required: ['invoiceNumber', 'totalInr'],
    },
    gst: {
        label: 'GST registration certificate (REG-06)',
        props: { gstin: S('GSTIN'), legalName: S('Legal name'), tradeName: S('Trade name'), registrationDate: S('YYYY-MM-DD'), address: S('Principal place of business'), state: S('State') },
        required: ['gstin'],
    },
    iec: {
        label: 'Importer-Exporter Code (IEC) certificate',
        props: { iec: S('10-character IEC'), firmName: S('Firm name'), issueDate: S('YYYY-MM-DD') },
        required: ['iec'],
    },
    other: { label: 'Other document', props: { title: S('Document title'), summary: S('One-line summary'), keyValues: A('Important "label: value" pairs') }, required: ['title'] },
};

const AREA_TO_HA = { hectare: 1, ha: 1, acre: 0.404686, acres: 0.404686, sqm: 0.0001, 'sq m': 0.0001, are: 0.01 };
const RE = {
    gstin: /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/,
    udyam: /^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/,
    iec: /^[A-Z0-9]{10}$/,
};

/** Normalise and validate extracted fields. Returns { fields, warnings }. */
function normalise(type, f = {}) {
    const fields = { ...f };
    const warnings = [];
    const up = (k) => { if (fields[k]) fields[k] = String(fields[k]).toUpperCase().replace(/\s+/g, ''); };
    if (type === 'khasra') {
        const unit = String(fields.areaUnit || '').toLowerCase().trim();
        const v = Number(fields.areaValue);
        if (Number.isFinite(v) && v > 0 && AREA_TO_HA[unit] != null) {
            fields.areaHectare = Math.round(v * AREA_TO_HA[unit] * 10000) / 10000;
            fields.areaAcres = Math.round((fields.areaHectare / 0.404686) * 100) / 100;
        } else if (Number.isFinite(v) && v > 0) {
            warnings.push(`area_unit_unknown:${unit || 'none'}`); // bigha etc. differ by state — ask the user
        }
        const lt = String(fields.landType || '').toLowerCase();
        fields.landType = ['irrigated', 'unirrigated', 'fallow', 'barren', 'other'].find((x) => lt.includes(x)) || 'unknown';
        for (const k of ['ownerNames', 'khasraNumbers']) if (!Array.isArray(fields[k])) fields[k] = fields[k] ? [String(fields[k])] : [];
        if (fields.encumbrance && !/^(none|nil|no|-|na|n\/a)$/i.test(String(fields.encumbrance).trim())) warnings.push('encumbrance_present');
    }
    if (type === 'udyam') { up('udyamNumber'); if (fields.udyamNumber && !RE.udyam.test(fields.udyamNumber)) warnings.push('udyam_format'); fields.enterpriseType = String(fields.enterpriseType || '').toLowerCase().match(/micro|small|medium/)?.[0] || null; }
    if (type === 'gst') { up('gstin'); if (fields.gstin && !RE.gstin.test(fields.gstin)) warnings.push('gstin_format'); }
    if (type === 'invoice') { up('sellerGstin'); up('buyerGstin'); if (fields.sellerGstin && !RE.gstin.test(fields.sellerGstin)) warnings.push('gstin_format'); }
    if (type === 'iec') { up('iec'); if (fields.iec && !RE.iec.test(fields.iec)) warnings.push('iec_format'); }
    if (type === 'agristack') { up('farmerId'); }
    if (type === 'electricity_bill') {
        for (const k of ['unitsKwh', 'amountInr', 'sanctionedLoadKw', 'energyChargesInr', 'fixedChargesInr']) if (fields[k] != null) fields[k] = Number(fields[k]) || null;
        if (fields.unitsKwh && fields.amountInr) fields.effectiveInrPerKwh = Math.round((fields.amountInr / fields.unitsKwh) * 100) / 100;
    }
    for (const [k, v] of Object.entries(fields)) if (v === '' || v === undefined) fields[k] = null;
    return { fields, warnings };
}

function hashOf(base64) {
    return crypto.createHash('sha256').update(Buffer.from(base64, 'base64')).digest('hex');
}

const ALLOWED_MIME = /^(image\/(jpeg|png|webp|heic|heif)|application\/pdf)$/;

/**
 * Extract fields from a document image/PDF.
 * @returns {{engine, model?, fields, warnings, confidence?}}
 */
async function extract(type, file, lang = 'en') {
    const spec = TYPES[type];
    if (!spec) throw Object.assign(new Error('Unknown document type'), { status: 400 });
    if (!file?.data || !ALLOWED_MIME.test(file.mimeType || '')) throw Object.assign(new Error('Upload a JPG/PNG/WebP photo or a PDF'), { status: 400 });
    if (!llm.isConfigured()) return { engine: 'manual', fields: {}, warnings: ['ocr_unavailable'] };

    const schema = {
        type: 'OBJECT',
        properties: { ...spec.props, isExpectedDocument: { type: 'BOOLEAN', description: `true only if this really is a ${spec.label}` }, confidence: N('0–1 overall legibility/extraction confidence') },
        required: [...spec.required, 'isExpectedDocument', 'confidence'],
    };
    const r = await llm.generate({
        system: `You read Indian government and business documents (Hindi, English, Odia, Marathi, Gujarati). Extract exactly what is printed; never guess. Use null/empty for anything not visible. Keep names in their original script. Dates as YYYY-MM-DD.`,
        text: `Document type expected: ${spec.label}. Extract the fields.`,
        media: [{ mimeType: file.mimeType, data: file.data }],
        schema,
        maxTokens: 1500,
        temperature: 0,
    });
    if (!r?.json) return { engine: 'manual', fields: {}, warnings: ['ocr_failed'] };
    const { isExpectedDocument, confidence, ...raw } = r.json;
    const { fields, warnings } = normalise(type, raw);
    if (isExpectedDocument === false) warnings.unshift('not_expected_document');
    return { engine: 'gemini', model: r.model, fields, warnings, confidence: Number(confidence) || null };
}

module.exports = { extract, normalise, hashOf, TYPES, RE };
