const express = require("express");
const router = express.Router();
const { protect } = require("../middleware/authMiddleware");
const { quota } = require("../middleware/quota");
const c = require("../controllers/lensController");

router.get("/history", protect, c.history);
router.post("/:mode", protect, quota("vision", 60, 60 * 60e3), c.analyse);

module.exports = router;
