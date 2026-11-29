'use strict';
// ═══════════════════════════════════════════════════════════════════════════
// AgroVolt OS — Sun geometry & agrivoltaic shadow model
// • Solar position (Cooper declination, hour angle) for any latitude.
// • East–west panel rows facing south: beam shadow length on the ground
//   L = W·(cos β + sin β·cos γ / tan α); shaded ground fraction = min(1, L/P).
// • Diffuse light under elevated arrays: ground sky-view reduced by GCR,
//   partly restored by panel height.
// • Monthly / annual light fraction at crop level and the minimum row pitch
//   that avoids row-to-row PV shading 09:00–15:00 on the winter solstice.
// Clear-sky weighting (Meinel air-mass model) with a monsoon beam fraction
// keeps the result data-light enough to run in a request.
// ═══════════════════════════════════════════════════════════════════════════
const RAD = Math.PI / 180;
const MID_MONTH_DOY = [17, 47, 75, 105, 135, 162, 198, 228, 258, 288, 318, 344];

function declination(doy) {
    return 23.45 * Math.sin(RAD * (360 / 365) * (284 + doy));
}

/** Sun altitude and azimuth (° from south, + west) at solar time `hour`. */
function sunPosition(latDeg, doy, hour) {
    const phi = latDeg * RAD;
    const d = declination(doy) * RAD;
    const w = 15 * (hour - 12) * RAD;
    const sinAlt = Math.sin(phi) * Math.sin(d) + Math.cos(phi) * Math.cos(d) * Math.cos(w);
    const alt = Math.asin(Math.max(-1, Math.min(1, sinAlt)));
    const cosAz = (Math.sin(alt) * Math.sin(phi) - Math.sin(d)) / (Math.cos(alt) * Math.cos(phi) || 1e-9);
    let az = Math.acos(Math.max(-1, Math.min(1, cosAz))); // from south
    if (w > 0) az = az; else az = -az;
    return { altitude: alt / RAD, azimuth: az / RAD };
}

/** Clear-sky direct normal irradiance (W/m²), Meinel model. */
function dniClear(altDeg) {
    if (altDeg <= 0) return 0;
    const am = 1 / (Math.sin(altDeg * RAD) + 0.50572 * Math.pow(altDeg + 6.07995, -1.6364));
    return 1353 * Math.pow(0.7, Math.pow(am, 0.678));
}

/** Monthly beam (direct) share of global horizontal irradiance for Indian climates. */
const BEAM_SHARE = { default: [0.72, 0.72, 0.7, 0.68, 0.65, 0.5, 0.35, 0.35, 0.45, 0.62, 0.7, 0.72] };

/**
 * @param {object} g
 * @param {number} g.lat
 * @param {number} g.tiltDeg   panel tilt
 * @param {number} g.widthM    slant width of one panel row (e.g. 2 portrait modules ≈ 2.3 m)
 * @param {number} g.pitchM    row-to-row distance
 * @param {number} g.heightM   clearance of the lowest edge above ground
 */
function analyse({ lat, tiltDeg = 20, widthM = 2.3, pitchM = 7, heightM = 3 }) {
    const beta = tiltDeg * RAD;
    const gcr = Math.min(0.95, widthM / pitchM);
    // Diffuse reaching the crop: open sky minus the array's share; elevation restores part of it
    const elev = Math.min(1, Math.max(0, (heightM - 1) / 4));
    const diffuseFactor = 1 - gcr * (0.75 - 0.35 * elev);
    const monthly = MID_MONTH_DOY.map((doy, m) => {
        let total = 0, atCrop = 0, beamSum = 0, diffSum = 0;
        const beamRows = [];
        for (let h = 5; h <= 19; h += 0.25) {
            const { altitude, azimuth } = sunPosition(lat, doy, h);
            if (altitude <= 2) continue;
            const ghi = dniClear(altitude) * Math.sin(altitude * RAD);
            beamRows.push({ altitude, azimuth, ghi });
        }
        const share = BEAM_SHARE.default[m];
        for (const r of beamRows) {
            const beam = r.ghi * share;
            const diff = r.ghi * (1 - share);
            const L = widthM * (Math.cos(beta) + (Math.sin(beta) * Math.cos(r.azimuth * RAD)) / Math.tan(r.altitude * RAD));
            const shaded = Math.min(1, Math.max(0, L / pitchM));
            atCrop += beam * (1 - shaded) + diff * diffuseFactor;
            total += r.ghi;
            beamSum += beam; diffSum += diff;
        }
        return { month: m + 1, lightFraction: total ? atCrop / total : 1 };
    });
    // Weight months by their clear-sky energy (roughly equal across India's latitudes)
    const annual = monthly.reduce((s, x) => s + x.lightFraction, 0) / 12;

    // Minimum pitch for no PV row-to-row shading 09:00–15:00 on 21 Dec
    const winter = sunPosition(lat, 355, 9);
    const minPitch = widthM * (Math.cos(beta) + (Math.sin(beta) * Math.cos(winter.azimuth * RAD)) / Math.tan(Math.max(5, winter.altitude) * RAD));
    const noon = sunPosition(lat, 355, 12);

    return {
        gcr: round(gcr, 3),
        lightFractionAnnual: round(annual, 3),
        monthlyLight: monthly.map((x) => round(x.lightFraction, 3)),
        minPitchNoShadingM: round(minPitch, 2),
        rowShadingRisk: pitchM < minPitch ? 'yes' : 'no',
        winterNoonAltitude: round(noon.altitude, 1),
        summerNoonAltitude: round(sunPosition(lat, 172, 12).altitude, 1),
        groundAreaPerKwM2: null,
        diffuseFactor: round(diffuseFactor, 3),
        method: 'Clear-sky Meinel model; east-west rows facing south; beam shadow length L = W x (cos(tilt) + sin(tilt) x cos(sun azimuth) / tan(sun altitude)); monsoon beam share 35-50 %',
    };
}

/** Panel-to-module geometry: ground area per kW for a given GCR (module ≈ 0.2 kW/m²). */
function groundAreaPerKw(gcr, kwPerM2Module = 0.2) {
    return 1 / kwPerM2Module / gcr;
}

/** Latitude-optimal fixed tilt (annual), clamped. */
function optimalTilt(lat) {
    return Math.max(10, Math.min(35, Math.round(0.76 * Math.abs(lat) + 3.1)));
}

function round(v, d = 2) { return Math.round(v * 10 ** d) / 10 ** d; }

module.exports = { analyse, sunPosition, declination, optimalTilt, groundAreaPerKw, dniClear };
