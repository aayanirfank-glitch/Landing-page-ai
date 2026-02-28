require("dotenv").config();
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const axios = require("axios");
const archiver = require("archiver");

const app = express();
app.use(cors());
app.use(express.json());

mongoose.connect(process.env.MONGO_URI)
.then(()=> console.log("MongoDB Connected"))
.catch(err => console.log(err));

const User = mongoose.model("User", {
  email: String,
  password: String,
  credits: { type: Number, default: 5 }
});


// REGISTER
app.post("/register", async (req, res) => {
  const hashed = await bcrypt.hash(req.body.password, 10);
  await User.create({
    email: req.body.email,
    password: hashed
  });
  res.json({ message: "Registered successfully" });
});


// LOGIN
app.post("/login", async (req, res) => {
  const user = await User.findOne({ email: req.body.email });
  if (!user) return res.status(400).json({ error: "User not found" });

  const valid = await bcrypt.compare(req.body.password, user.password);
  if (!valid) return res.status(400).json({ error: "Wrong password" });

  const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET);

  res.json({ token, credits: user.credits });
});


// GENERATE
app.post("/generate", async (req, res) => {
  try {
    const token = req.headers.authorization;
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id);

    if (user.credits <= 0)
      return res.status(400).json({ error: "No credits left" });

    const ai = await axios.post(
      "https://openrouter.ai/api/v1/chat/completions",
      {
        model: "mistralai/mistral-7b-instruct",
        messages: [
          {
            role: "user",
            content: `Generate full responsive HTML landing page with internal CSS and JS only. No explanation. ${req.body.prompt}`
          }
        ]
      },
      {
        headers: {
          Authorization: `Bearer ${process.env.API_KEY}`
        }
      }
    );

    user.credits -= 1;
    await user.save();

    res.json({
      result: ai.data.choices[0].message.content,
      credits: user.credits
    });

  } catch (err) {
    res.status(500).json({ error: "Server error" });
  }
});


// ZIP DOWNLOAD
app.post("/download", (req, res) => {
  const archive = archiver("zip");
  res.attachment("landing-page.zip");
  archive.pipe(res);
  archive.append(req.body.code, { name: "index.html" });
  archive.finalize();
});

app.listen(3000, () => console.log("Server running on 3000"));