const express = require("express");
const router = express.Router();
const c = require("../controllers/whatsappController");

router.get("/webhook", c.verify);
router.post("/webhook", c.receive);
router.get("/status", c.status);

module.exports = router;
