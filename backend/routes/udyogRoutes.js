const express = require("express");
const router = express.Router();
const { protect } = require("../middleware/authMiddleware");
const { quota } = require("../middleware/quota");
const c = require("../controllers/udyogController");

router.get("/unit", protect, c.getUnit);
router.put("/unit", protect, c.updateUnit);
router.post("/unit/autofill", protect, c.autofill);
router.get("/subsidies", protect, c.subsidies);
router.post("/subsidies/explain", protect, quota("udyog-explain", 20, 60 * 60e3), c.explain);
router.post("/claims/:schemeId", protect, c.createClaim);
router.get("/claims", protect, c.claims);
router.get("/claims/:id/pdf", protect, c.claimPdf);
router.post("/qc/batches", protect, c.startQc);
router.get("/qc/batches", protect, c.qcBatches);
router.post("/qc/batches/:id/frame", protect, quota("qc-frames", 900, 60 * 60e3), c.frame);
router.put("/qc/batches/:id/close", protect, c.closeQc);
router.post("/invoices", protect, c.createInvoice);
router.get("/invoices", protect, c.invoices);
router.get("/invoices/:id/pdf", protect, c.invoicePdf);
router.put("/invoices/:id", protect, c.invoiceStatus);

module.exports = router;
