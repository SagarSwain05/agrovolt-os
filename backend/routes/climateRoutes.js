const express = require("express");
const router = express.Router();
const { protect } = require("../middleware/authMiddleware");
const { quota } = require("../middleware/quota");
const c = require("../controllers/climateController");

router.get("/triggers", protect, c.mine);
router.post("/check", protect, quota("climate-check", 12, 60 * 60e3), c.check);
router.get("/partner", protect, c.partner);
router.put("/triggers/:id/payout", protect, c.payout);

module.exports = router;
