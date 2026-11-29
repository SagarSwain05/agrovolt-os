const express = require("express");
const router = express.Router();
const verify = require("../services/verify");

// Public: verify any AgroVolt record by its code (AV-QC-XXXXXX …)
router.get("/:code", async (req, res) => {
  const r = await verify.lookup(req.params.code);
  if (!r) return res.status(404).json({ success: false, message: "No record with this code" });
  res.json({ success: true, data: r });
});

router.get("/:code/qr.png", async (req, res) => {
  const r = await verify.lookup(req.params.code);
  if (!r) return res.status(404).end();
  res.type("png").set("Cache-Control", "public, max-age=86400").send(await verify.qrPng(r.code, 300));
});

module.exports = router;
