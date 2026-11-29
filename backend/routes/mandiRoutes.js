const express = require("express");
const router = express.Router();
const { protect } = require("../middleware/authMiddleware");
const c = require("../controllers/mandiController");

router.get("/prices", protect, c.prices);
router.get("/hold-sell", protect, c.holdSell);
router.post("/report", protect, c.report);
router.get("/grades", protect, c.grades);
router.post("/grades/:id/certify", protect, c.certify);
router.get("/grades/:id/pdf", protect, c.certPdf);
router.get("/storage", protect, c.storage);
router.post("/storage", protect, c.listFacility);
router.post("/storage/:id/book", protect, c.book);
router.get("/bookings", protect, c.bookings);
router.put("/bookings/:id", protect, c.updateBooking);
router.post("/lots", protect, c.createLot);
router.get("/lots", protect, c.lots);
router.put("/lots/:id/sold", protect, c.soldLot);

module.exports = router;
