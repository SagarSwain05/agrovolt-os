const express = require("express");
const router = express.Router();
const { protect } = require("../middleware/authMiddleware");
const c = require("../controllers/passportController");

router.get("/factors", c.factors);
router.post("/", protect, c.create);
router.get("/", protect, c.list);
router.get("/:id/pdf", protect, c.pdf);

module.exports = router;
