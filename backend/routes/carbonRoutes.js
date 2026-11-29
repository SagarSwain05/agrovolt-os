const express = require("express");
const router = express.Router();
const {
  getCarbonWallet,
  calculateCredits,
  withdrawCredits,
  getCarbonHistory,
  generateCertificate,
  getIntelligence,
  verifyCertificate,
  getMrv,
  getPoa,
  getDmrv,
  tapToEarn,
  createBatch,
  listBatches,
  payBatch
} = require("../controllers/carbonController");
const { protect } = require("../middleware/authMiddleware");

router.get("/wallet", protect, getCarbonWallet);
router.post("/calculate", protect, calculateCredits);
router.post("/withdraw", protect, withdrawCredits);
router.get("/history", protect, getCarbonHistory);
router.post("/certificate", protect, generateCertificate);
router.get("/intelligence", protect, getIntelligence);
router.get("/verify/:certId", verifyCertificate);
router.get("/mrv", protect, getMrv);
router.get("/poa", protect, getPoa);
router.get("/dmrv", protect, getDmrv);
router.post("/tap", protect, tapToEarn);
router.post("/batches", protect, createBatch);
router.get("/batches", protect, listBatches);
router.post("/batches/:id/pay", protect, payBatch);

module.exports = router;
