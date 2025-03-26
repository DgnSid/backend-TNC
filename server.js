// Backend Code
const express = require('express');
const mongoose = require('mongoose');
const bodyParser = require('body-parser');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const nodemailer = require('nodemailer');
const crypto = require('crypto');
require('dotenv').config();

const app = express();
const PORT = 5000;
const fs = require('fs');

const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Middleware
app.use(bodyParser.json());
app.use(cors());
app.use('/uploads', express.static(path.join(__dirname, 'uploads'))); // Serve uploaded files

// Connect to MongoDB
mongoose.connect('mongodb+srv://Nova:Xz3VtOH13ZDc8jsS@cluster0concours.tvjla.mongodb.net/TechNovaChallenge', {
  useNewUrlParser: true,
  useUnifiedTopology: true,
});

const db = mongoose.connection;
db.on('error', console.error.bind(console, 'MongoDB connection error:'));
db.once('open', () => console.log('Connected to MongoDB'));

// Multer setup for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, 'uploads/');
  },
  filename: (req, file, cb) => {
    cb(null, `${Date.now()}-${file.originalname}`);
  },
});

const upload = multer({ storage });

// User Schema
const userSchema = new mongoose.Schema({
  teamName: { type: String, required: true },
  member1: {
    fullName: { type: String, required: true },
    email: { type: String, required: true },
    idCard: { type: String }, // File path
    validationForm: { type: String }, // File path
  },
  member2: {
    fullName: { type: String, required: true },
    email: { type: String, required: true },
    idCard: { type: String }, // File path
    validationForm: { type: String }, // File path
  },
  password: { type: String, required: true },
  resetToken: { type: String },
  resetTokenExpiration: { type: Date },
});

const User = mongoose.model('User', userSchema);

// Submission Schema
const submissionSchema = new mongoose.Schema({
  teamName: { type: String, required: true }, // Link to the team
  projectTitle: { type: String, required: true },
  summary: { type: String, required: true },
  plan: { type: String, required: true },
  budget: { type: String, required: true },
  presentationFile: { type: String, required: true }, // Path to the uploaded presentation file
  submissionDate: { type: Date, default: Date.now },
});

const Submission = mongoose.model('Submission', submissionSchema);

// Middleware for token authentication
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1]; // Extraire le token après "Bearer "

  if (!token) return res.status(401).json({ error: 'Accès refusé. Token manquant.' });

  jwt.verify(token, 'secret-key', (err, user) => {
    if (err) return res.status(403).json({ error: 'Token invalide ou expiré.' });

    req.user = user; // Ajouter les infos de l'utilisateur dans la requête
    next();
  });
};

// Routes
// User Registration with file uploads
app.post('/api/register', upload.fields([
  { name: 'member1IdCard', maxCount: 1 },
  { name: 'member1ValidationForm', maxCount: 1 },
  { name: 'member2IdCard', maxCount: 1 },
  { name: 'member2ValidationForm', maxCount: 1 },
]), async (req, res) => {
  try {
    const { teamName, member1FullName, member1Email, member2FullName, member2Email, password } = req.body;

    const member1 = {
      fullName: member1FullName,
      email: member1Email,
      idCard: req.files['member1IdCard']?.[0]?.path || null,
      validationForm: req.files['member1ValidationForm']?.[0]?.path || null,
    };

    const member2 = {
      fullName: member2FullName,
      email: member2Email,
      idCard: req.files['member2IdCard']?.[0]?.path || null,
      validationForm: req.files['member2ValidationForm']?.[0]?.path || null,
    };

    const hashedPassword = await bcrypt.hash(password, 10);

    const newUser = new User({
      teamName,
      member1,
      member2,
      password: hashedPassword,
    });

    await newUser.save();
    res.status(201).json({ message: 'User registered successfully' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error registering user' });
  }
});

// Login route
app.post('/api/login', async (req, res) => {
  const { teamName, password } = req.body;

  try {
    const user = await User.findOne({ teamName });
    if (!user) return res.status(401).json({ error: 'Invalid credentials' });

    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) return res.status(401).json({ error: 'Invalid credentials' });

    const token = jwt.sign({ id: user._id, teamName: user.teamName }, 'secret-key', { expiresIn: '3h' });

    res.json({ token });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// Submission endpoint
app.post('/api/submit', authenticateToken, upload.single('presentationFile'), async (req, res) => {
  try {
    const { projectTitle, summary, plan, budget } = req.body;
    const presentationFile = req.file?.path;

    if (!projectTitle || !summary || !plan || !budget || !presentationFile) {
      return res.status(400).json({ error: 'Tous les champs sont requis.' });
    }

    const newSubmission = new Submission({
      teamName: req.user.teamName, // Associer la soumission à l'équipe connectée
      projectTitle,
      summary,
      plan,
      budget,
      presentationFile,
    });

    await newSubmission.save();

    res.status(201).json({ message: 'Soumission réussie !' });
  } catch (err) {
    console.error('Erreur lors de la soumission:', err);
    res.status(500).json({ error: 'Erreur lors de la soumission du projet.' });
  }
});

// Endpoint pour vérifier l'existence d'une soumission
app.get('/api/check-submission', authenticateToken, async (req, res) => {
  try {
    const existingSubmission = await Submission.findOne({ teamName: req.user.teamName });

    if (existingSubmission) {
      return res.status(200).json({ submissionExists: true });
    } else {
      return res.status(200).json({ submissionExists: false });
    }
  } catch (err) {
    console.error('Erreur lors de la vérification de la soumission:', err);
    res.status(500).json({ error: 'Erreur lors de la vérification de la soumission' });
  }
});

// Endpoint pour envoyer l'email de réinitialisation
app.post('/api/reset-password', async (req, res) => {
  const { email } = req.body;

  try {
    const user = await User.findOne({ 'member1.email': email });
    if (!user) {
      return res.status(404).json({ error: "Utilisateur introuvable avec cet email." });
    }

    const resetToken = crypto.randomBytes(32).toString('hex');
    user.resetToken = resetToken;
    user.resetTokenExpiration = Date.now() + 3600000; // Valide 1 heure
    await user.save();

    const transporter = nodemailer.createTransport({
      service: 'Gmail',
      auth: {
        user: 'technovachallenge@gmail.com',
        pass: 'votremotdepasse',
      },
    });

    const mailOptions = {
      from: 'technovachallenge@gmail.com',
      to: email,
      subject: 'Réinitialisation de votre mot de passe',
      html: `<p>Vous avez demandé une réinitialisation de votre mot de passe.</p>
             <p>Cliquez sur le lien ci-dessous pour définir un nouveau mot de passe :</p>
             <a href="http://localhost:3000/reset/${resetToken}">Réinitialiser le mot de passe</a>`,
    };

    await transporter.sendMail(mailOptions);

    res.json({ message: "Email de réinitialisation envoyé !" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Erreur lors de l'envoi de l'email de réinitialisation." });
  }
});

// Endpoint pour définir un nouveau mot de passe
app.post('/api/reset/:token', async (req, res) => {
  const { token } = req.params;
  const { password } = req.body;

  try {
    const user = await User.findOne({
      resetToken: token,
      resetTokenExpiration: { $gt: Date.now() },
    });

    if (!user) {
      return res.status(400).json({ error: "Token invalide ou expiré." });
    }

    user.password = await bcrypt.hash(password, 10);
    user.resetToken = undefined;
    user.resetTokenExpiration = undefined;
    await user.save();

    res.json({ message: "Mot de passe réinitialisé avec succès !" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Erreur lors de la réinitialisation du mot de passe." });
  }
});

// Start the server
app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
