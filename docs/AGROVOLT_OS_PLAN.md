# AgroVolt OS — Implementation Plan & Progress Tracker

**AgroVolt OS: Bharat's Rural Energy-to-Market Operating System.**
The aim is to turn a one-time solar feasibility tool, which a farmer opens once every 10–15 years, into a platform people use every day. It is piloted in the Indore–Malwa–Pithampur belt and built to scale across India through regional packs.

Source: *Part 1: How to Make AgroVolt AI 10x Stronger for Indore & MP*. Every point in that document maps to a numbered item below.

Legend: ✅ done & deployed · 🟡 in progress · ⬜ not started · 🔌 code done, needs an external account or key to go live · ❄️ frozen for Phase 2 (waiting on a government / regulator / commercial partner).

---

## 0. Ground rules (feasible and robust)

1. **Keep the stack.** Next.js (Vercel) + Express (Render) + MongoDB Atlas + Roboflow. There are no new microservices. The three shared engines (Vision, Document & Scheme, Voice) are backend service modules with one API each.
2. **Gemini multimodal is the OCR and vision fallback engine.** The key pool is already in production. Images, PDFs and short videos go to one `services/` module with model fallback. Roboflow stays for the detectors it already serves.
3. **Regional packs are JSON.** Adding a state means adding `backend/data/packs/<pack>.json`, not code.
4. **Be honest about data.** Where no public API exists (AgriStack, e-NAM trading, DISCOM P2P settlement, insurer payout), we build the full workflow, label the record as *self-declared*, *simulated* or *pending partner*, and keep an adapter ready for the official API.
5. **Every feature is verifiable.** Certificates, passports, DPRs, consents and triggers are SHA-256 hashed, numbered, and have a public `/verify/...` page with a QR code.
6. **Test before deploy.** Each feature gets backend smoke tests (`npm test`) against a local MongoDB plus a frontend typecheck and build. Then it is committed and pushed to `main`, which auto-deploys Vercel and Render.

---

## 1. Feature list (scope & functionality)

### S0 — Foundation (platform)

| ID | Feature | Scope / functionality |
|---|---|---|
| F0.1 | **AgroVolt OS shell** | Rebrand to "AgroVolt OS". The home screen is role-aware and organised around the 4 loops (Power & Grow · Grade & Sell · Process & Comply · Install & Earn), with navigation grouped by loop. |
| F0.2 | **Regional Packs** | `packs/malwa.json` (Pack 1: Malwa & Central India — vertisols, soybean/wheat/garlic/onion, MPUVNL / PM Krishak Mitra Surya Yojana, MP DISCOM tariffs, Pithampur/Indore clusters, MP MSME Policy 2025), `packs/eastern.json` (Pack 2: Odisha/Eastern — the current behaviour), `packs/western_arid.json` (Pack 3: Rajasthan/Gujarat). Each farm or unit is resolved to a pack by state. Crops, soils, schemes, tariffs, mandis, storage and languages are read from the pack. `GET /api/packs`. |
| F0.3 | **New roles** | `msme` (owner), `technician` (rural youth / ITI), plus tenant/landowner relationships. Registration lets the user pick a role, and each role gets its own home. |
| F0.4 | **Hardening** | Restricted CORS allow-list; auth plus a per-user quota on every vision and LLM route; per-route body limits; Mongo-connect fail-fast; request IDs and structured error logs; `npm test` smoke suite. |
| F0.5 | **Hindi + Malwi first** | Hindi is the default language for the MP pack. Malwi phrasing is handled by the voice layer (Hindi script). All new screens are in EN/HI/OR. |

### S1 — The Hook + Daily Habit (Loop 1: Power & Grow)

| ID | Feature | Scope / functionality |
|---|---|---|
| 1.1 | **AgriStack Farmer ID entry** | Field with format validation, stored on the profile, marked *self-declared* (no public API). Used as the farm identity on DPRs, certificates and consents. |
| 1.2 | **Khasra/Khatauni OCR** | Upload a photo or PDF of the land record → Document Engine extracts owner(s), khasra/survey no., area (ha/acre, converted), village, tehsil, district, state, land type, and any encumbrance note. The user confirms or edits, then it is saved to a **Land Record** with the source document hash. |
| 1.3 | **Plot mapping** | Geocode village/tehsil/district → map pin the user can adjust (or use phone GPS). Plot area comes from the record. |
| 1.4 | **Irradiance + shadow model** | Solar position for the plot latitude: sun path, inter-row shading by panel height / row pitch / tilt, ground coverage ratio, % light at crop level by month, annual kWh/kWp from Open-Meteo / NASA POWER. |
| 1.5 | **PM-KUSUM 2.0 / MP feasibility** | Eligibility for Components A, B and C (and PM Krishak Mitra Surya Yojana in MP), land and pump rules, capacity sizing (kW per acre, pump HP), subsidy % and caps from the pack. |
| 1.6 | **Dual-income ROI** | Capex, subsidy, farmer share, loan EMI; DISCOM buy-back tariff (pack), crop revenue under panels (recommender × mandi price), carbon income; payback, IRR, 25-year cash flow. |
| 1.7 | **Auto-DPR PDF** | Bankable Detailed Project Report: applicant & land, site & solar resource, design, shadow analysis, crop plan, financials, subsidy, risk, document checklist, QR verification, SHA-256. Public `/verify/dpr/<id>`. |
| 1.8 | **Malwa Crop-Shade Recommender** | Vertisol-calibrated matrix (soybean, wheat, garlic, onion, chickpea, turmeric, ginger, leafy greens, etc.). Inter-row crop ranking by **profit** under the farm's actual tilt and spacing (light fraction), with water saving of 30–55 % under shade. |
| 1.9 | **Panel wash-water recycling calculator** | Litres per wash × washes per month (soiling-driven) → water recoverable for irrigation (litres, mm on the inter-row strip), share of the crop's ET demand, diesel/pump energy saved. |
| 1.10 | **Solar pump tracker & irrigation schedule** | Pump HP / head → daily litres from today's irradiance; crop ET₀ × Kc − rain → schedule (when and how long to run the pump); pump uptime log. |
| 1.11 | **Soiling / dust efficiency alert** | Dry-day soiling model (plus device power vs expected when present) → % loss and ₹ lost per day → alert with a **"Book verified technician"** button (links to 4.6). |
| 1.12 | **Crop stress diagnosis by camera** | Existing Scan Hub, now part of AgroVolt Lens (2.1). |
| 1.13 | **Daily Feed** | One card / one voice brief / one WhatsApp message: weather, mandi rates for my crops, pump schedule, alerts, today's tasks. Push at 6 AM. |

### Voice layer (shared engine)

| ID | Feature | Scope / functionality |
|---|---|---|
| V.1 | **Voice co-pilot with tools** | Sahayak calls engines: *"Meri 2 acre zameen pe solar lagane mein kitna kharcha aur subsidy milegi?"* → runs the feasibility engine and answers with ₹ figures, plus a "Make my DPR" action. Tools: feasibility, mandi price, hold/sell, weather, scheme match, book technician, wallet balance. |
| V.2 | **Offline-first voice** | Low-bandwidth intake (Opus 16 kbps, short clips). An offline intent engine on the device (keyword + number parser in Hindi/Malwi/English) answers from cached data (feed, prices, pump schedule, feasibility calculator) with no network. Questions are queued and answered on reconnect. |
| V.3 | **WhatsApp interface** 🔌 | `POST /api/whatsapp/webhook` (Meta Cloud API): text and voice notes go to the same co-pilot, plus a daily feed template. It goes live when `WHATSAPP_*` keys are set. |
| V.4 | **Malwi / Hindi dialect** | Prompt handles Malwi words (e.g. *"kai", "hau", "thari"*) and replies in simple Hindi. |

### S2 — AgroVolt Lens (Unified Vision Engine) + Loop 2: Grade & Sell (MandiLens)

| ID | Feature | Scope / functionality |
|---|---|---|
| 2.1 | **AgroVolt Lens: one camera, many modes** | One screen and one API `POST /api/lens/:mode` with modes **crop** (existing), **panel** (soiling + hotspots + cracks), **dual** (one phone/drone image → panel soiling *and* crop stress underneath), **grain**, **qc**, **skill** (video). Swappable model registry (Roboflow → Gemini fallback). |
| 2.2 | **Drone-image support** | Larger aerial images, tiled analysis, per-panel soiling %, aligned with MP Drone Promotion & Use Policy 2025 (operator/drone ID fields). |
| 2.3 | **Smartphone grain/produce grading** | Soybean, wheat, garlic, onion (+ chana, maize, rice): grain size uniformity, broken/shrivelled %, discolouration / moisture indicators, foreign matter %, insect damage → **grade (FAQ / A / B / C)** against the AGMARK-style spec in the pack, plus an estimated price impact. A guided capture (plain sheet, coin for scale) improves accuracy. |
| 2.4 | **Digital Quality Certificate** | Tamper-evident: image hash + metrics + grader model + time + location, SHA-256 chained, QR code, public `/verify/quality/<id>`, printable PDF, shareable with a trader. |
| 2.5 | **Live mandi prices + arrivals** | Agmarknet live (all commodities), arrival-volume trend per mandi, MP mandis (Indore Chhawni, Devi Ahilyabai Holkar, Ujjain, Dewas, Mandsaur, Neemuch) from the pack. |
| 2.6 | **Hold-vs-Sell intelligence** | Price forecast + arrival glut signal + weather (rain risk to stored produce) + storage cost per quintal per day + quality grade → "Sell today at X" or "Hold N days in Y storage, expected +₹Z/qtl". |
| 2.7 | **Cold storage / warehouse finder & booking** | Directory from the pack (WDRA warehouses, solar cold rooms, FPO stores) with distance, rate and capacity. A booking request goes to the operator (in-app and email) with status tracking. Operators can list capacity. |
| 2.8 | **e-NAM sale prep** | Lot summary (commodity, qty, grade certificate) and a deep link to e-NAM / nearest e-NAM mandi; record the sale for ledger and splits. |

### S3 — Loop 4: Install, Maintain & Earn (KaushalVerify)

| ID | Feature | Scope / functionality |
|---|---|---|
| 4.1 | **Technician profile** | Role `technician`: ITI trade, skills, languages, location, service radius, availability. |
| 4.2 | **Voice-guided micro-labs** | Tracks: Solar PV wiring, inverter connection, panel cleaning, pump troubleshooting, sensor calibration, vernier caliper, CNC safety, PPE check. Step cards in Hindi/Malwi with TTS, cached offline. |
| 4.3 | **AI practical exam (30 s video)** | Record in app (capped bitrate) → multimodal scoring per rubric step (done / partially / missed, safety violations) → score and feedback in Hindi. Pass threshold per skill. |
| 4.4 | **Verified Green-Tech Skill Passport** | Skills, scores, video hash, dates → QR / public `/verify/skill/<id>`, PDF. |
| 4.5 | **Hiring board** | MSMEs and EPCs browse and filter verified technicians (skill, distance, rating) and post openings; technicians apply. |
| 4.6 | **Technician dispatch (gig loop)** | From a soiling/fault/pump alert, the farmer taps "Book verified technician". The nearest verified technicians with that skill are notified, one accepts, then status flows through accepted → on-site → completed (photo proof) → farmer rating. Earnings are logged. |

### S4 — Climate-Fintech (global hooks)

| ID | Feature | Scope / functionality |
|---|---|---|
| G1 | **Automated dMRV & Tap-to-Earn Carbon Wallet (CCTS & Verra ready)** | Extends the existing ledger and MRV. Adds a diesel-pump displacement baseline (solar pump litres/kWh vs diesel), shade water savings, and a CCTS/Verra methodology tag. FPO aggregation turns small farms into **Carbon Credit Certificate (CCC) batches**. The farmer sees a live ₹/tonne balance and a transparent payout ledger (gross, aggregator fee, farmer share, tenant split, paid/pending), with **"Tap to earn"** to request payout. |
| G2 | **Dual-Consent Tenant Ledger** | Tenant invites landowner. Each verifies with OTP (email now, SMS when Twilio is set) plus a recorded Hindi voice consent (audio hash). Pre-agreed split (e.g. 70/30) for carbon, solar sales and mandi payouts, plus the clause *"sharing carbon/energy rights never transfers land ownership"*. Bilingual agreement PDF, QR verification, revocation and expiry, and splits applied automatically in the wallet and P2P ledgers. |
| G3 | **Farm-to-Export Green Passport (EU CBAM / ESG)** | Per batch (grain, spice, textile, auto part): inputs (kWh solar vs grid, diesel, fertiliser, transport) → kg CO₂e per unit, compared with a sector benchmark. QR code, public `/verify/passport/<id>` with linked quality certificate / MSME / farm and its hashes. Export PDF. |
| G4 | **"UPI for Kilowatts": P2P solar trading** | Prosumers list surplus kWh (from the ledger/meter forecast). Buyers (cold storage, atta chakki, dairy chiller, EV charging, MSME) post demand. Matching by distance; dynamic price inside a band between the DISCOM buy-back rate and the commercial tariff. Metered/estimated delivery → automatic bill → settlement record (UPI reference field), tenant split. Labelled **simulated settlement** until a DISCOM/open-access partner exists. |
| G5 | **Parametric climate trigger** | Rule engine on hyperlocal weather + farm irradiance: e.g. ≥4 consecutive days >44 °C during wheat flowering, hail/extreme rain (≥65 mm/day), sudden irradiance collapse vs a clear-sky baseline, dry spell during kharif. Crop-stage aware. Creates a **signed trigger record** (evidence data, SHA-256), notifies the farmer, emits a webhook to partner micro-insurers / FPO emergency funds, and shows a payout status. |

### S5 — Loop 3: Process & Comply (UdyogSetu)

| ID | Feature | Scope / functionality |
|---|---|---|
| 3.1 | **MSME / FPO unit profile** | Udyam number, sector (namkeen, garments, Maheshwari handloom, auto, pharma, dal mill, cold storage), cluster (Pithampur, Sanwer Road, Indore), size, sanctioned load, solar status. |
| 3.2 | **Document OCR** | Electricity bill (consumer no., load, units, ₹, tariff category), Udyam certificate, machinery invoice (GSTIN, items, value), GST certificate → structured fields into the Document Vault (shared engine with 1.2). |
| 3.3 | **Subsidy & compliance matcher** | Rules from the pack: MP MSME Development Policy 2025 / IPP 2025 (50 % energy audit, ZLD/pollution control, export freight, ODOP branding, capital, interest subsidy), central (PMEGP, CGTMSE, ZED, PM-KUSUM-C for agri units, rooftop solar). Shows eligibility, estimated ₹, missing documents and deadlines. An LLM explains each in Hindi. |
| 3.4 | **Claim packet generator** | Pre-filled claim forms and a cover letter PDF per matched scheme, with the attached document list and hashes. |
| 3.5 | **Zero-hardware Visual QC** | "QC station" mode: a mounted phone captures every N seconds → fabric defects (holes, stains, weave faults) / seal and label defects (namkeen, pharma) → pass/reject banner with sound, batch counters, rejection-rate chart, defect gallery. |
| 3.6 | **Simple GST invoice & billing** | Create GST invoices (HSN, CGST/SGST/IGST), invoice register, monthly summary — this removes the "manual billing, GST friction" problem. |
| 3.7 | **Green energy for units** | Units can buy P2P solar (G4) and generate a Green Passport (G3) per batch. |

### S6 — Habit engine & distribution

| ID | Feature | Scope / functionality |
|---|---|---|
| H.1 | **Frequency ladder** | Daily (feed, voice, mandi, pump), weekly (Lens scan reminders: crop / panel / QC), seasonal (grade + storage + e-NAM), annual (DPR, subsidy packets). The home screen shows the right action for today. Streaks and "₹ saved this month" counter. |
| H.2 | **FPO / CSC / vendor multi-farmer dashboard (B2B2C)** | The existing partner portal gains **assisted onboarding** (a CSC operator registers farmers with their consent), bulk DPRs, carbon batches, storage capacity, grading desk, technician pool, district radar. |
| H.3 | **National scale** | Pack switcher, state auto-detect, all copy in packs + i18n. |

---

## 2. Who uses it, and how (user flows)

### A. Smallholder & mid-size farmer — *Ramesh, 2 acres near Dewas, soybean→wheat, Hindi/Malwi, patchy 4G*
1. **Onboard (5 minutes):** signs up on a phone or at a CSC → enters AgriStack ID **or** photographs the Khatauni → fields auto-filled → drops the map pin → Malwa pack applied.
2. **The hook (once):** "Solar feasibility" → sees cost ₹X, subsidy ₹Y (90 % under MP scheme), his share, payback, crops that grow well under the panels → **Download DPR** → takes it to the vendor or bank. Or asks Sahayak by voice.
3. **Daily (30 seconds):** 6 AM push / WhatsApp / voice brief: *"Aaj 41°C, baarish nahi. Pump 7–10 baje chalao, 18,000 litre. Indore mandi soybean ₹4,620."* Ticks today's tasks.
4. **Weekly:** Lens → panel (soiling 9 %, ₹38/day lost → **Book technician**) → crop (early pest, organic treatment).
5. **Seasonal (harvest):** Lens → grain → Grade A certificate (QR) → Hold-vs-Sell says *"Hold 12 days at Dewas cold store, +₹310/qtl"* → books storage → sells on e-NAM with the certificate.
6. **Always on:** the carbon wallet grows daily, surplus kWh sells to the neighbouring cold store (P2P), and a heatwave during wheat flowering auto-creates a climate relief trigger.

### B. Tenant & sharecropper — *Kamla, cultivates 3 leased acres; the record is in the landowner's name*
1. Registers as **cultivator** → "Add lease" → enters the landowner's phone/email and the khasra no. (or photo) → chooses split for carbon / solar / mandi (default 70/30).
2. The landowner gets a link → both confirm with **OTP + a 10-second voice consent in Hindi** → the agreement is locked (hash, QR, PDF) and states that *ownership never transfers*.
3. From then on all earnings (carbon, P2P kWh, mandi sales) **split automatically**. Both see the same ledger.
4. The agreement certificate serves as cultivation proof when applying for schemes, insurance triggers and credit.

### C. Rural & semi-urban MSME owner — *Imran, namkeen unit on Sanwer Road (12 workers)*
1. Registers as **MSME** → photographs the Udyam certificate, last electricity bill and machinery invoice → **subsidy matches**: energy audit 50 %, solar rooftop, ODOP branding, interest subsidy → ₹ total → downloads **claim packets**.
2. **Daily:** sets up the **QC station** (phone on a stand over the packing line) → seal/label defects flagged live → rejection rate drops.
3. Creates **GST invoices** in the same app.
4. Buys **P2P solar** from a farmer 3 km away below the commercial tariff → each export batch gets a **Green Passport QR**.
5. **Hires** a verified technician from the hiring board.

### D. Rural youth / ITI technician — *Pooja, ITI electrician, Pithampur*
1. Registers as a **technician** → picks the "Solar PV installation" track → **voice-guided micro-lab** in Hindi (works offline).
2. Records a **30-second video** wiring an inverter / checking PPE → AI scores each step → passes → **Skill Passport** with QR.
3. **Daily / gig:** sees nearby jobs (farmers' soiling/fault alerts, MSME openings) → accepts → completes with a photo → rated → earnings and passport level grow.

### E. Operators who distribute it (B2B2C) — FPO, CSC, PM-KUSUM vendor, insurer
- **FPO/CSC:** onboards 100s of farmers, bulk DPRs, a grading desk at the collection centre, carbon batches (CCC), storage capacity, outbreak radar.
- **Vendor/EPC:** receives DPR leads, fleet health, soiling webhooks, technician pool.
- **Micro-insurer / FPO fund:** receives signed parametric triggers through webhook/API.

### One app, four loops — navigation
`Home (today)` · `Power & Grow` (solar, feasibility/DPR, crops, pump, wallet) · `Lens` (crop | panel | dual | grain | QC | skill) · `Grade & Sell` (market, hold/sell, storage, certificates) · `Process & Comply` (docs vault, subsidies, QC, invoices, passport) · `Install & Earn` (labs, passport, jobs) · `Sahayak` (always-on voice). The menu is filtered by role.

---

## 3. Build order

| Sprint | Items |
|---|---|
| S0 Foundation | F0.1–F0.5 |
| S1 Hook + Habit | 1.1–1.13, V.1–V.4 |
| S2 Lens + MandiLens | 2.1–2.8 |
| S3 Service loop | 4.1–4.6 |
| S4 Climate-fintech | G1, G2, G3, G4, G5 |
| S5 UdyogSetu | 3.1–3.7 |
| S6 Habit & distribution | H.1–H.3 |

---

## 4. Progress tracker

`██████████` = 100 %. Updated as each item ships.

| ID | Feature | Progress | Status |
|---|---|---|---|
| F0.1 | AgroVolt OS shell | `██████████` 100 % | ✅ loop-grouped, role-filtered nav and a home per role |
| F0.2 | Regional packs | `██████████` 100 % | ✅ malwa / eastern / western_arid + _base |
| F0.3 | New roles | `██████████` 100 % | ✅ farmer, MSME, technician, FPO, CSC, EPC, insurer |
| F0.4 | Hardening & tests | `██████████` 100 % | ✅ hardening + 57 tests + GitHub Actions CI (Mongo service, typecheck, build) |
| F0.5 | Hindi + Malwi first | `██████████` 100 % | ✅ Hindi default for the MP pack; Malwi understood in voice, chat and WhatsApp |
| 1.1 | AgriStack ID | `██████████` 100 % | ✅ self-declared / read from card |
| 1.2 | Khasra/Khatauni OCR | `██████████` 100 % | ✅ Gemini OCR + manual fallback, area conversion, warnings |
| 1.3 | Plot mapping | `██████████` 100 % | ✅ village geocode + per-plot phone GPS |
| 1.4 | Irradiance + shadow model | `██████████` 100 % | ✅ shadow model + PVGIS resource |
| 1.5 | PM-KUSUM / MP feasibility | `██████████` 100 % | ✅ MP 90 % pump, KUSUM A/B/C, state-restricted schemes |
| 1.6 | Dual-income ROI | `██████████` 100 % | ✅ capex, subsidy, loan/EMI, payback, IRR, NPV, 25-yr cash flow |
| 1.7 | Auto-DPR PDF | `██████████` 100 % | ✅ 3-page PDF, QR + SHA-256, /v/<code> |
| 1.8 | Malwa crop-shade recommender | `██████████` 100 % | ✅ vertisol matrix, profit ranking by season |
| 1.9 | Wash-water recycling calculator | `██████████` 100 % | ✅ |
| 1.10 | Solar pump & irrigation schedule | `██████████` 100 % | ✅ ET₀×Kc − rain → minutes & m³ |
| 1.11 | Soiling alert → technician | `██████████` 100 % | ✅ weekly alert + Lens → "Book verified technician" |
| 1.12 | Crop stress by camera | `██████████` 100 % | ✅ classic scan + Lens dual mode |
| 1.13 | Daily Feed | `██████████` 100 % | ✅ card + listen + 6 AM push |
| V.1 | Voice co-pilot with tools | `██████████` 100 % | ✅ + hold/sell and mandi price tools |
| V.2 | Offline-first voice | `█████████░` 90 % | ❄️ Phase 2 — on-device answers, queue, 16 kbps; on-device Whisper/Indic STT swap is architected |
| V.3 | WhatsApp interface | `█████████░` 90 % | 🔌 code complete (webhook, text + voice notes, same tools); activation = Meta sandbox number + `WHATSAPP_*` keys on Render (see roadmap) |
| V.4 | Malwi dialect | `█████████░` 90 % | ❄️ Phase 2 — Malwi understood in voice/chat/WhatsApp; needs field recordings to tune |
| 2.1 | AgroVolt Lens (multi-mode) | `██████████` 100 % | ✅ crop · panel · dual · grain · qc on one switcher, Gemini fallback engine |
| 2.2 | Drone image support | `██████████` 100 % | ✅ 2×2 tiling, pilot/UIN/altitude logged, one-tap sample aerial drone images (CC BY-SA) for live demos |
| 2.3 | Grain/produce grading | `██████████` 100 % | ✅ FCI/AGMARK spec → A / FAQ / B / C, refuses bad samples |
| 2.4 | Digital Quality Certificate | `██████████` 100 % | ✅ QR + hash chain + 30-day validity + PDF |
| 2.5 | Live mandi + arrivals | `████████░░` 85 % | ❄️ Phase 2 — crowd FPO/farmer arrival signals live; official arrival tonnage needs Agmarknet/e-NAM data access |
| 2.6 | Hold-vs-Sell | `██████████` 100 % | ✅ horizons × storage × spoilage × rent × grade × glut × rain |
| 2.7 | Storage finder & booking | `██████████` 100 % | ✅ operator listing, booking, accept/reject, capacity, e-NWR flag |
| 2.8 | e-NAM sale prep | `█████████░` 90 % | ❄️ Phase 2 — lots + e-NAM link + sale ledger; direct listing needs e-NAM API sandbox |
| 4.1 | Technician profile | `██████████` 100 % | ✅ ITI trade, radius, availability, rating, earnings |
| 4.2 | Voice micro-labs | `██████████` 100 % | ✅ 8 tracks, spoken step cards in EN/HI/OR, cached offline |
| 4.3 | AI video practical exam | `██████████` 100 % | ✅ ≤ 60 s video, step rubric, safety weighting, fakes rejected |
| 4.4 | Skill Passport | `██████████` 100 % | ✅ hash-chained, superseded on each new skill, public QR |
| 4.5 | Hiring board | `██████████` 100 % | ✅ MSME/EPC/FPO posts, verified-only apply, shortlist/hire |
| 4.6 | Technician dispatch | `██████████` 100 % | ✅ nearest verified within radius, accept → onsite → photo proof (Lens re-check) → rating |
| G1 | dMRV + Tap-to-Earn wallet | `█████████░` 95 % | ❄️ Phase 2 — audit-ready FPO bundles live; registry listing via a CCTS/Verra project developer |
| G2 | Dual-consent tenant ledger | `██████████` 100 % | ✅ OTP + voice consent both sides, CSC witness, bilingual PDF, auto-splits across mandi / P2P / carbon, revocation |
| G3 | Green Passport (CBAM) | `██████████` 100 % | ✅ scope 1/2/upstream/transport, per-tonne (CBAM format), benchmark, P2P solar auto-fill, QR + PDF |
| G4 | P2P solar trading | `█████████░` 90 % | ❄️ Phase 2 — financial settlement ledger live; physical wheeling needs a DISCOM sandbox |
| G5 | Parametric climate trigger | `█████████░` 95 % | ❄️ Phase 2 — triggers, evidence, webhooks, payout tracking live; needs a micro-insurer partner |
| 3.1 | MSME unit profile | `██████████` 100 % | ✅ auto-filled from Udyam / bill / GST / IEC |
| 3.2 | MSME document OCR | `██████████` 100 % | ✅ shared Document Engine |
| 3.3 | Subsidy & compliance matcher | `██████████` 100 % | ✅ MP MSME Policy 2025 + central schemes, ₹ estimates, ODOP, missing docs, spoken explanation |
| 3.4 | Claim packet generator | `██████████` 100 % | ✅ cover letter, computation, doc hashes, QR |
| 3.5 | Zero-hardware Visual QC | `██████████` 100 % | ✅ mounted-phone station, pass/reject + beep, counters, reject gallery, batch history |
| 3.6 | GST invoice & billing | `██████████` 100 % | ✅ CGST+SGST / IGST, FY numbering, monthly register, PDF in words |
| 3.7 | Green energy for units | `██████████` 100 % | ✅ P2P solar purchase + Green Passport for unit batches |
| H.1 | Frequency ladder / home | `██████████` 100 % | ✅ daily / weekly / seasonal / annual ladder, streak, ₹ earned & saved this month |
| H.2 | FPO/CSC multi-farmer dashboard | `██████████` 100 % | ✅ CSC/FPO assisted onboarding with voice consent, audited kiosk session, Programme desk, storage desk |
| H.3 | National scale (pack switcher) | `██████████` 100 % | ✅ 3 packs, state auto-detect, per-farm override |

**Overall: 43 / 51 items at 100 % · weighted completion 99 % · all sprints S0–S6 deployed. Code work is complete; the remaining items are frozen as the Phase 2 Partner Sandbox Roadmap below (❄️).** Items below 100 % are waiting on an external partner or API (noted per row), not on code. · S0–S5 deployed. · S0–S4 deployed. · S0–S3 deployed. · S0, S1, S2 deployed. · S0 Foundation and S1 Hook + Habit deployed.


---

## 5. Live today vs. State / Partner sandbox-ready

Every partner-dependent module shows an **Integration status** pill in the app (EN / हिन्दी / ଓଡ଼ିଆ) so users and judges see exactly what is live.

| Module | Live today | Waiting on (Phase 2) |
|---|---|---|
| AgriStack Farmer ID (1.1) | Self-declared or read from the card, used on DPRs | AgriStack registry API sandbox |
| e-NAM sale (2.8) | Sale lots, quality certificate, e-NAM link, sale ledger + splits | e-NAM trading API sandbox |
| Mandi arrivals (2.5) | Live Agmarknet prices + crowdsourced FPO / farmer arrival signals | Official arrival-tonnage data access |
| P2P solar (G4) | Offers, matching ≤ 5 km, contracts, daily settlement ledger, UPI reference | DISCOM / regulator P2P sandbox for physical wheeling |
| Carbon wallet (G1) | dMRV, CCC batches, transparent payouts | CCTS / Verra project developer for registry listing |
| Climate relief (G5) | Verified triggers, evidence, insurer webhooks, payout tracking | Micro-insurer / FPO relief-fund partner |
| Voice co-pilot (V.2 / V.4) | Cloud STT at 16 kbps, offline answers & queue, Malwi understanding | On-device Whisper / Indic STT swap, Malwi field recordings |
| WhatsApp (V.3) | Webhook, text + voice notes, same tools | Meta Cloud API number + keys (no code needed) |

## 6. Phase 2 Partner Sandbox Roadmap (frozen — no further code until a partner/API is available)

2.5 · 2.8 · G1 · G4 · G5 · V.4 (and V.2 on-device STT). Each has a modular adapter in place: the official API or partner plugs into the existing service without UI changes.

### Activating WhatsApp (V.3) — about 10 minutes, no code

1. developers.facebook.com → create a Business app → add the **WhatsApp** product (free +1 555 sandbox test number).
2. Add up to 5 verified +91 numbers to the allow-list.
3. On Render set `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `WHATSAPP_VERIFY_TOKEN` (any secret string) and optionally `WHATSAPP_APP_SECRET`.
4. WhatsApp → Configuration → webhook URL `https://agrovolt-backend.onrender.com/api/whatsapp/webhook`, same verify token, subscribe to `messages`.
5. Send a message from an allow-listed phone (opens the 24-hour window). The phone number must also be saved on an AgroVolt account.
6. The temporary token expires in about 24 hours — refresh it on demo morning or create a permanent System User token.

## 7. Quality record

- **Backend:** 58 automated tests (`cd backend && npm test`); GitHub Actions CI on every push (tests on MongoDB, frontend typecheck + build).
- **Mobile audit (29 Nov 2026):** 44 screens × 5 personas + public pages rendered in headless Chrome at 390 × 844 (Hindi): 0 horizontal overflow, 0 runtime errors. Found and fixed: Profit page crash on crops missing from the national yield file, old "AgroVolt AI" branding in the mobile header.
- **Production demo data:** 9 personas seeded (`node backend/scripts/seedDemo.js --apply`).
