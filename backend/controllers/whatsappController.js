// ═══════════════════════════════════════════════════════════════════════════
// AgroVolt OS — WhatsApp channel (Meta WhatsApp Cloud API)
// Farmers text or send a voice note to the AgroVolt number; Sahayak answers
// with the same tools as the app (solar cost & subsidy, mandi, hold/sell,
// pump schedule, technician booking). Live when WHATSAPP_TOKEN,
// WHATSAPP_PHONE_ID and WHATSAPP_VERIFY_TOKEN are set (optional
// WHATSAPP_APP_SECRET verifies the X-Hub-Signature-256 header).
// ═══════════════════════════════════════════════════════════════════════════
const crypto = require("crypto");
const axios = require("axios");
const User = require("../models/User");
const { answerFor } = require("./assistantController");

const GRAPH = "https://graph.facebook.com/v21.0";
const configured = () => !!(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_ID);
const last10 = (p) => String(p || "").replace(/\D/g, "").slice(-10);
const FRONT = () => (process.env.FRONTEND_URL || "https://agrovolt-ai.vercel.app").replace(/\/+$/, "");

async function send(to, body) {
  if (!configured()) return false;
  await axios.post(`${GRAPH}/${process.env.WHATSAPP_PHONE_ID}/messages`, { messaging_product: "whatsapp", to, type: "text", text: { body: body.slice(0, 4000), preview_url: true } }, { headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}` }, timeout: 15000 });
  return true;
}
async function media(id) {
  const meta = await axios.get(`${GRAPH}/${id}`, { headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}` }, timeout: 15000 });
  const file = await axios.get(meta.data.url, { headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}` }, responseType: "arraybuffer", timeout: 20000 });
  return { mimeType: (meta.data.mime_type || "audio/ogg").split(";")[0], data: Buffer.from(file.data).toString("base64") };
}

// @route GET /api/whatsapp/webhook  (Meta verification handshake)
exports.verify = (req, res) => {
  if (req.query["hub.mode"] === "subscribe" && process.env.WHATSAPP_VERIFY_TOKEN && req.query["hub.verify_token"] === process.env.WHATSAPP_VERIFY_TOKEN) return res.status(200).send(String(req.query["hub.challenge"] || ""));
  res.sendStatus(403);
};

/** Handle one inbound message (exported for tests). */
async function handleMessage(m, { reply = send } = {}) {
  const phone = m.from;
  const candidates = await User.find({ phone: { $exists: true, $ne: "" } }).select("phone name language role farmId").lean();
  const user = candidates.find((u) => last10(u.phone) === last10(phone));
  if (!user) {
    await reply(phone, `नमस्ते! यह नंबर AgroVolt पर पंजीकृत नहीं है। ${FRONT()}/register पर खाता बनाएं या नज़दीकी CSC पर जाएं। / This number is not registered on AgroVolt — sign up at ${FRONT()}/register`);
    return { status: "unregistered" };
  }
  let payload = null;
  if (m.type === "text") payload = { message: m.text?.body || "" };
  else if (m.type === "audio" && configured()) payload = { audio: await media(m.audio.id) };
  else { await reply(phone, "कृपया अपना सवाल लिखें या वॉइस नोट भेजें। / Please type your question or send a voice note."); return { status: "unsupported" }; }
  const full = await User.findById(user._id).select("-password");
  const out = await answerFor(full, { ...payload, lang: user.language });
  const text = out.data ? `${out.data.reply}${out.data.actions?.length ? `\n\n${out.data.actions.map((a) => `${a.label}: ${FRONT()}${a.href}`).join("\n")}` : ""}` : (out.message || "Sorry, please try again.");
  await reply(phone, text);
  return { status: "answered", intent: out.data?.intent, text };
}
exports.handleMessage = handleMessage;

// @route POST /api/whatsapp/webhook
exports.receive = async (req, res) => {
  if (process.env.WHATSAPP_APP_SECRET) {
    const sig = String(req.headers["x-hub-signature-256"] || "");
    const expected = "sha256=" + crypto.createHmac("sha256", process.env.WHATSAPP_APP_SECRET).update(JSON.stringify(req.body || {})).digest("hex");
    if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return res.sendStatus(401);
  }
  res.sendStatus(200); // acknowledge fast; Meta retries slow webhooks
  const msgs = (req.body?.entry || []).flatMap((e) => (e.changes || []).flatMap((c) => c.value?.messages || []));
  for (const m of msgs.slice(0, 5)) await handleMessage(m).catch((e) => console.error("[whatsapp]", e.message));
};

exports.status = (req, res) => res.json({ success: true, data: { configured: configured(), verifyToken: !!process.env.WHATSAPP_VERIFY_TOKEN, signature: !!process.env.WHATSAPP_APP_SECRET, number: process.env.WHATSAPP_DISPLAY_NUMBER || null } });
