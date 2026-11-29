const express = require("express");
const router = express.Router();
const { protect } = require("../middleware/authMiddleware");
const feed = require("../services/dailyFeed");

// @route GET /api/feed/today?lang=
router.get("/today", protect, async (req, res) => {
  try {
    const data = await feed.build(req.user, req.query.lang);
    if (!data) return res.status(404).json({ success: false, message: "Farm not found" });
    res.json({ success: true, data });
  } catch (e) {
    console.error("[feed]", e.message);
    res.status(503).json({ success: false, message: "Daily feed unavailable right now" });
  }
});

module.exports = router;
