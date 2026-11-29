const express = require("express");
const router = express.Router();
const { protect } = require("../middleware/authMiddleware");
const packs = require("../services/packs");
const Farm = require("../models/Farm");

// Public: list of regional packs
router.get("/", (req, res) => res.json({ success: true, data: packs.list() }));

// The pack that applies to the signed-in user's farm/site (full config)
router.get("/mine", protect, async (req, res) => {
  const farm = await Farm.findOne({ userId: req.user._id }).lean();
  const pack = packs.forFarm(farm);
  res.json({ success: true, data: pack });
});

router.get("/:id", (req, res) => {
  const p = packs.get(req.params.id);
  if (!p) return res.status(404).json({ success: false, message: "Pack not found" });
  res.json({ success: true, data: p });
});

module.exports = router;
