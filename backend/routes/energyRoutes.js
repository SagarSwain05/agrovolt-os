const express = require("express");
const router = express.Router();
const { protect } = require("../middleware/authMiddleware");
const c = require("../controllers/energyController");

router.get("/quote", protect, c.quote);
router.get("/market", protect, c.market);
router.post("/offers", protect, c.createOffer);
router.put("/offers/:id", protect, c.updateOffer);
router.post("/demands", protect, c.createDemand);
router.post("/contracts", protect, c.propose);
router.put("/contracts/:id", protect, c.updateContract);
router.get("/contracts", protect, c.contracts);
router.put("/settlements/:id/pay", protect, c.pay);

module.exports = router;
