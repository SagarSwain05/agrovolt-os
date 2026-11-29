const express = require("express");
const router = express.Router();
const { protect } = require("../middleware/authMiddleware");
const { quota } = require("../middleware/quota");
const c = require("../controllers/feasibilityController");

router.post("/", protect, c.assess);
router.post("/quick", quota("feasibility-quick", 30, 60 * 60e3), c.quick);
router.post("/dpr", protect, quota("dpr", 20, 60 * 60e3), c.createDpr);
router.get("/dpr", protect, c.listDpr);
router.get("/dpr/:id/pdf", protect, c.dprPdf);

module.exports = router;
