const express = require("express");
const Class = require("../models/Class");

const router = express.Router();

// Create class
router.post("/", async (req, res) => {
  const { title, description, teacher, schedule } = req.body;
  const newClass = new Class({ title, description, teacher, schedule });
  await newClass.save();
  res.json(newClass);
});

// Join class
router.post("/join", async (req, res) => {
  const { classId, studentId } = req.body;
  const foundClass = await Class.findById(classId);
  foundClass.students.push(studentId);
  await foundClass.save();
  res.json(foundClass);
});

// Get all classes
router.get("/", async (req, res) => {
  const classes = await Class.find().populate("teacher").populate("students");
  res.json(classes);
});

module.exports = router;
