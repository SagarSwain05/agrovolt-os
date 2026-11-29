const express = require("express");
const { protect } = require("../middleware/authMiddleware");
const { quota } = require("../middleware/quota");
const c = require("../controllers/kaushalController");

const kaushal = express.Router();
kaushal.get("/tracks", c.tracks);
kaushal.get("/profile", protect, c.getProfile);
kaushal.put("/profile", protect, c.updateProfile);
kaushal.post("/attempts", protect, quota("skill-exam", 10, 60 * 60e3), c.attempt);
kaushal.get("/attempts", protect, c.attempts);
kaushal.get("/technicians", protect, c.directory);

const jobs = express.Router();
jobs.post("/", protect, quota("jobs", 10, 60 * 60e3), c.createJob);
jobs.get("/mine", protect, c.myJobs);
jobs.get("/open", protect, c.openJobs);
jobs.post("/:id/accept", protect, c.accept);
jobs.put("/:id/status", protect, c.status);
jobs.post("/:id/rate", protect, c.rate);

const hiring = express.Router();
hiring.post("/", protect, c.createPost);
hiring.get("/", protect, c.listPosts);
hiring.post("/:id/apply", protect, c.apply);
hiring.put("/:id/applicants/:techId", protect, c.updateApplicant);

module.exports = { kaushal, jobs, hiring };
