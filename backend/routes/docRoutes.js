const express = require("express");
const { protect } = require("../middleware/authMiddleware");
const { quota } = require("../middleware/quota");
const c = require("../controllers/docController");

const docs = express.Router();
docs.get("/types", c.types);
docs.post("/extract", protect, quota("ocr", 30, 60 * 60e3), c.extract);
docs.post("/manual", protect, c.manual);
docs.get("/", protect, c.list);
docs.put("/:id", protect, c.confirm);
docs.delete("/:id", protect, c.remove);

const land = express.Router();
land.get("/", protect, c.lands);
land.put("/:id/plot", protect, c.setPlot);

module.exports = { docs, land };
