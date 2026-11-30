const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const crypto = require("crypto");
require("dotenv").config();

const app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");

// ── CORS: the web app, its Vercel previews and local dev. Requests without an
// Origin (devices, partner servers, curl) are allowed; auth is enforced per route.
const allowedOrigins = ["http://localhost:3000", "http://127.0.0.1:3000", process.env.FRONTEND_URL, ...(process.env.CORS_ORIGINS || "").split(",")]
  .map((s) => (s || "").trim().replace(/\/+$/, ""))
  .filter(Boolean);
const previewRe = /^https:\/\/agrovolt-[a-z0-9-]+\.vercel\.app$/i;
app.use(cors({
  origin(origin, cb) {
    if (!origin) return cb(null, true);
    const o = origin.replace(/\/+$/, "");
    if (allowedOrigins.includes(o) || previewRe.test(o) || o === "https://agrovolt-os.vercel.app") return cb(null, true);
    cb(null, false);
  },
  credentials: true,
  exposedHeaders: ["X-TTS-Provider", "X-TTS-Voice", "X-Request-Id"],
}));

// ── Request id + timing (structured log line for slow / failed requests)
app.use((req, res, next) => {
  req.id = req.headers["x-request-id"] || crypto.randomBytes(6).toString("hex");
  res.set("X-Request-Id", req.id);
  const t0 = Date.now();
  res.on("finish", () => {
    const ms = Date.now() - t0;
    if (res.statusCode >= 500 || ms > 8000) {
      console.log(JSON.stringify({ lvl: res.statusCode >= 500 ? "error" : "slow", id: req.id, m: req.method, p: req.originalUrl.split("?")[0], s: res.statusCode, ms }));
    }
  });
  next();
});

// ── Body limits: small by default; uploads (images, audio, documents, video) get more.
const BIG_BODY = /^\/api\/(scan|disease|lens|docs|assistant\/chat|kaushal\/attempts|jobs\/[^/]+\/status|partner\/v1\/(panel|crop)-diagnostics|udyog\/qc|udyog\/docs|land|quality|whatsapp|tenancy|epc\/assist)/;
const bigJson = express.json({ limit: "30mb" });
const smallJson = express.json({ limit: "1mb" });
app.use((req, res, next) => (BIG_BODY.test(req.path) ? bigJson : smallJson)(req, res, next));
app.use(express.urlencoded({ limit: "1mb", extended: true }));

// Routes
app.use("/api/auth", require("./routes/authRoutes"));
app.use("/api/dashboard", require("./routes/dashboardRoutes"));
app.use("/api/crop", require("./routes/cropRoutes"));
app.use("/api/solar", require("./routes/solarRoutes"));
app.use("/api/disease", require("./routes/diseaseRoutes"));
app.use("/api/carbon", require("./routes/carbonRoutes"));
app.use("/api/market", require("./routes/marketRoutes"));
app.use("/api/weather", require("./routes/weatherRoutes"));
app.use("/api/scan", require("./routes/scanRoutes"));
app.use("/api/farm", require("./routes/farmRoutes"));
app.use("/api/iot", require("./routes/iotRoutes"));
app.use("/api/v1", require("./routes/v1Routes"));
app.use("/api/notifications", require("./routes/notificationRoutes"));
app.use("/api/epc", require("./routes/partnerRoutes").epc);
app.use("/api/partner/v1", require("./routes/partnerRoutes").api);
app.use("/api/assistant", require("./routes/assistantRoutes"));
app.use("/api/district", require("./routes/districtRoutes"));
app.use("/api/schemes", require("./routes/schemeRoutes"));
app.use("/api/reports", require("./routes/reportRoutes"));
app.use("/api/packs", require("./routes/packRoutes"));
app.use("/api/verify", require("./routes/verifyRoutes"));
app.use("/api/docs", require("./routes/docRoutes").docs);
app.use("/api/land", require("./routes/docRoutes").land);
app.use("/api/feasibility", require("./routes/feasibilityRoutes"));
app.use("/api/feed", require("./routes/feedRoutes"));
app.use("/api/lens", require("./routes/lensRoutes"));
app.use("/api/mandi", require("./routes/mandiRoutes"));
app.use("/api/kaushal", require("./routes/kaushalRoutes").kaushal);
app.use("/api/jobs", require("./routes/kaushalRoutes").jobs);
app.use("/api/hiring", require("./routes/kaushalRoutes").hiring);
app.use("/api/tenancy", require("./routes/tenancyRoutes"));
app.use("/api/passport", require("./routes/passportRoutes"));
app.use("/api/energy", require("./routes/energyRoutes"));
app.use("/api/climate", require("./routes/climateRoutes"));
app.use("/api/udyog", require("./routes/udyogRoutes"));
app.use("/api/whatsapp", require("./routes/whatsappRoutes"));

// Root endpoint
app.get("/", (req, res) => {
  res.json({ message: "🌾⚡ AgroVolt OS API", version: "2.0.0", status: "active" });
});

// Health check
app.get("/health", (req, res) => {
  const db = ["disconnected", "connected", "connecting", "disconnecting"][mongoose.connection.readyState] || "unknown";
  const broker = require("./services/mqttBroker").status();
  res.set("Cache-Control", "no-store");
  res.json({
    status: "healthy",
    version: "2.0.0",
    db,
    assistant: require("./services/llm").isConfigured() ? "gemini" : "rules",
    mqtt: { broker, bridge: require("./services/mqttBridge").status() },
    uptimeSec: Math.round(process.uptime()),
    // Public status page (/status): on/off per dependency — booleans only, never keys.
    services: {
      database: db === "connected",
      assistant: require("./services/llm").isConfigured(),
      email: require("./services/email").isConfigured(),
      vision: !!process.env.ROBOFLOW_API_KEY,
      mandi: !!process.env.AGMARKNET_API_KEY,
      iot: !!broker?.enabled,
    },
    timestamp: new Date(),
  });
});

app.use("/api", (req, res) => res.status(404).json({ success: false, message: "Not found" }));

// Error handling middleware
app.use((err, req, res, next) => {
  if (err.type === "entity.too.large") return res.status(413).json({ success: false, message: "Upload too large" });
  if (err.type === "entity.parse.failed") return res.status(400).json({ success: false, message: "Invalid JSON" });
  console.error(JSON.stringify({ lvl: "error", id: req.id, p: req.originalUrl, err: err.message, stack: (err.stack || "").split("\n").slice(0, 4).join(" | ") }));
  res.status(500).json({
    success: false,
    message: "Internal server error",
    requestId: req.id,
    error: process.env.NODE_ENV === "development" ? err.message : undefined
  });
});

/** Connect to MongoDB and start background services. */
async function connect({ background = true } = {}) {
  await mongoose.connect(process.env.MONGO_URI, process.env.MONGO_DB_NAME ? { dbName: process.env.MONGO_DB_NAME } : {});
  console.log("✅ MongoDB Connected");
  if (background) {
    require("./services/mqttBridge").start();
    require("./services/scheduler").start();
  }
}

module.exports = { app, connect };

if (require.main === module) {
  connect().catch((err) => {
    console.error("❌ MongoDB Error:", err.message);
    // Fail fast in production so the platform restarts the instance
    if (process.env.NODE_ENV === "production") process.exit(1);
  });
  const PORT = process.env.PORT || 5000;
  const server = app.listen(PORT, () => console.log(`🚀 Server running on port ${PORT}`));
  require("./services/mqttBroker").attach(server);
}
