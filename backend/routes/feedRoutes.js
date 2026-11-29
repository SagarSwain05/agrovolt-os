const express = require("express");
const router = express.Router();
const { protect } = require("../middleware/authMiddleware");
const feed = require("../services/dailyFeed");

// @route GET /api/feed/today?lang=
router.get("/today", protect, async (req, res) => {
  try {
    const data = await feed.build(req.user, req.query.lang);
    require("../services/habit").touch(req.user._id).catch(() => {});
    if (!data) return res.status(404).json({ success: false, message: "Farm not found" });
    res.json({ success: true, data });
  } catch (e) {
    console.error("[feed]", e.message);
    res.status(503).json({ success: false, message: "Daily feed unavailable right now" });
  }
});

// @route GET /api/feed/ladder — daily / weekly / seasonal / annual habit ladder + ₹ this month
router.get("/ladder", protect, async (req, res) => {
  try {
    if (req.query.touch === "1") await require("../services/habit").touch(req.user._id);
    const user = await require("../models/User").findById(req.user._id).lean();
    res.json({ success: true, data: await require("../services/habit").ladder(user) });
  } catch (e) {
    console.error("[ladder]", e.message);
    res.status(500).json({ success: false, message: "Could not load your ladder" });
  }
});

module.exports = router;
