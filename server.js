require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cors = require('cors');

const app = express();
app.use(express.json());
app.use(cors());

// ---------------- MongoDB ----------------
mongoose.connect("mongodb://127.0.0.1:27017/LMS", {
  useNewUrlParser: true,
  useUnifiedTopology: true
})
.then(() => console.log("Connected to MongoDB LMS Database"))
.catch(err => console.error("DB Connection Failed:", err));

// ---------------- Schemas & Models ----------------
const userSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  role: { type: String, enum: ["student","teacher"], required: true }
});

const studentSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  course: String,
  year: Number
});

const teacherSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  subject: String,
  department: String
});

const classSchema = new mongoose.Schema({
  title: String,
  description: String,
  teacherId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  startTime: Date,
  endTime: Date
});

const videoSchema = new mongoose.Schema({
  title: String,
  url: String,
  teacherId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  uploadedAt: { type: Date, default: Date.now }
});

const materialSchema = new mongoose.Schema({
  title: String,
  fileUrl: String,
  teacherId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  uploadedAt: { type: Date, default: Date.now }
});

const quizSchema = new mongoose.Schema({
  title: String,
  questions: [
    { 
      text: String, 
      type: { type: String, enum: ["mcq", "fitb"] }, 
      options: [String], 
      correctAnswer: String 
    }
  ],
  teacherId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  createdAt: { type: Date, default: Date.now },
  endTime: Date,   // ⏰ teacher sets deadline
  submissions: [
    {
      studentId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      score: Number,
      submittedAt: { type: Date, default: Date.now }
    }
  ]
});

const User = mongoose.model("User", userSchema, "users");
const Student = mongoose.model("Student", studentSchema, "students");
const Teacher = mongoose.model("Teacher", teacherSchema, "teachers");
const Class = mongoose.model("Class", classSchema, "classes");
const Video = mongoose.model("Video", videoSchema, "videos");
const Material = mongoose.model("Material", materialSchema, "materials");
const Quiz = mongoose.model("Quiz", quizSchema, "quizzes");

// ---------------- Middleware ----------------
function authMiddleware(req,res,next){
  const token = req.headers['authorization'];
  if(!token) return res.status(401).json({error:"No token provided"});
  try{
    const decoded = jwt.verify(token,"secretKey"); // Use env in prod
    req.user = decoded;
    next();
  } catch(err){ return res.status(403).json({error:"Invalid token"});}
}

// ---------------- Auth Routes ----------------
app.post("/api/register", async (req,res)=>{
  try{
    const { username,password,role } = req.body;
    const hashed = await bcrypt.hash(password,10);
    const user = new User({ username,password:hashed,role });
    await user.save();

    if(role === "student") await new Student({ userId: user._id, course:"", year:1 }).save();
    if(role === "teacher") await new Teacher({ userId:user._id, subject:"", department:"" }).save();

    res.json({ message:"User registered", userId:user._id });
  }catch(err){ res.status(500).json({ error: err.message });}
});

app.post("/api/login", async (req,res)=>{
  const { username,password } = req.body;
  const user = await User.findOne({ username });
  if(!user) return res.status(400).json({ error:"User not found" });

  const isMatch = await bcrypt.compare(password,user.password);
  if(!isMatch) return res.status(400).json({ error:"Invalid credentials" });

  const token = jwt.sign({ id:user._id, role:user.role }, "secretKey",{ expiresIn:"1h" });
  res.json({ message:"Login successful", token, role:user.role });
});

// ---------------- REST APIs ----------------
// Classes
app.post("/api/classes", authMiddleware, async (req,res)=>{
  if(req.user.role!=="teacher") return res.status(403).json({error:"Only teachers can create classes"});
  const cls = new Class({...req.body, teacherId:req.user.id});
  await cls.save();
  res.json({ message:"Class created", cls });
});
app.get("/api/classes", authMiddleware, async (req,res)=>{ 
  const classes = await Class.find().populate("teacherId","username"); 
  res.json(classes); 
});

// Videos
app.post("/api/videos", authMiddleware, async (req,res)=>{
  if(req.user.role!=="teacher") return res.status(403).json({error:"Only teachers can upload videos"});
  const video = new Video({...req.body, teacherId:req.user.id}); await video.save();
  res.json({ message:"Video uploaded", video });
});
app.get("/api/videos", authMiddleware, async (req,res)=>{ 
  const videos = await Video.find().populate("teacherId","username"); 
  res.json(videos); 
});

// Materials
app.post("/api/materials", authMiddleware, async (req,res)=>{
  if(req.user.role!=="teacher") return res.status(403).json({error:"Only teachers can upload materials"});
  const mat = new Material({...req.body, teacherId:req.user.id}); await mat.save();
  res.json({ message:"Material uploaded", material: mat });
});
app.get("/api/materials", authMiddleware, async (req,res)=>{ 
  const mats = await Material.find().populate("teacherId","username"); 
  res.json(mats); 
});

// ---------------- Quizzes ----------------
// 1. Teacher creates quiz
app.post("/api/quizzes", authMiddleware, async (req,res)=>{
  if(req.user.role!=="teacher") return res.status(403).json({error:"Only teachers can create quizzes"});
  const quiz = new Quiz({...req.body, teacherId:req.user.id});
  await quiz.save();
  res.json({ message:"Quiz created", quiz });
});

// 2. Get all quizzes (students & teachers)
app.get("/api/quizzes", authMiddleware, async (req,res)=>{
  const quizzes = await Quiz.find().populate("teacherId","username");
  res.json(quizzes);
});

// 3. Student submits quiz
app.post("/api/quizzes/:id/submit", authMiddleware, async (req,res)=>{
  if(req.user.role!=="student") return res.status(403).json({error:"Only students can submit quizzes"});
  const { answers } = req.body; // { questionIndex: "A" or "text" }
  const quiz = await Quiz.findById(req.params.id);
  if(!quiz) return res.status(404).json({error:"Quiz not found"});

  // Check endTime
  if(quiz.endTime && new Date() > quiz.endTime){
    return res.status(400).json({ error: "Quiz has ended" });
  }

  // Check if student already submitted
  const already = quiz.submissions.find(s => s.studentId.toString() === req.user.id);
  if(already) return res.status(400).json({ error:"You have already submitted this quiz" });

  // Calculate score
  let score = 0;
  quiz.questions.forEach((q, idx) => {
    if(answers[idx] && answers[idx].toString().trim().toLowerCase() === q.correctAnswer.toString().trim().toLowerCase()){
      score++;
    }
  });

  quiz.submissions.push({ studentId: req.user.id, score });
  await quiz.save();

  res.json({ message:"Quiz submitted", score, total: quiz.questions.length });
});

// 4. Teacher views quiz results
app.get("/api/quizzes/:id/results", authMiddleware, async (req,res)=>{
  const quiz = await Quiz.findById(req.params.id).populate("submissions.studentId","username");
  if(!quiz) return res.status(404).json({error:"Quiz not found"});
  if(req.user.role!=="teacher" || quiz.teacherId.toString() !== req.user.id){
    return res.status(403).json({error:"Not authorized"});
  }
  res.json({ title: quiz.title, submissions: quiz.submissions });
});

// ---------------- Start Server ----------------
const PORT = 4000;
app.listen(PORT, ()=>console.log(`🚀 Server running at http://localhost:${PORT}`));
