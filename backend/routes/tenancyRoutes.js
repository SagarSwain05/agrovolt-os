const express = require("express");
const router = express.Router();
const { protect } = require("../middleware/authMiddleware");
const { quota } = require("../middleware/quota");
const c = require("../controllers/tenancyController");

router.get("/", protect, c.list);
router.get("/ledger", protect, c.ledger);
router.post("/", protect, quota("tenancy", 10, 60 * 60e3), c.create);
router.post("/:id/consent", protect, c.cultivatorConsent);
router.post("/:id/resend", protect, quota("tenancy-otp", 6, 60 * 60e3), c.resend);
router.post("/:id/witness", protect, c.witness);
router.post("/:id/revoke", protect, c.revoke);
router.get("/:id/pdf", protect, c.pdf);
router.get("/invite/:token", quota("tenancy-invite", 60, 60 * 60e3), c.invite);
router.post("/invite/:token/consent", quota("tenancy-invite-consent", 10, 60 * 60e3), c.landownerConsent);

module.exports = router;
