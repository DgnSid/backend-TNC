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
const cloudinary = require('cloudinary').v2;
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 5000;

app.get('/', (req, res) => {
    res.send('✅ Backend fonctionne correctement !');
});

// Configuration de Cloudinary
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

// Middleware
app.use(bodyParser.json());
app.use(cors());

// Connexion à MongoDB
mongoose.connect('mongodb+srv://Nova:Xz3VtOH13ZDc8jsS@cluster0concours.tvjla.mongodb.net/TechNovaChallenge', {
  useNewUrlParser: true,
  useUnifiedTopology: true,
});

const db = mongoose.connection;
db.on('error', console.error.bind(console, 'MongoDB connection error:'));
db.once('open', () => console.log('Connected to MongoDB'));

// Configuration Multer (stockage en mémoire)
const storage = multer.memoryStorage();
const upload = multer({ storage });

// Schéma Utilisateur
const userSchema = new mongoose.Schema({
  teamName: { type: String, required: true },
  member1: {
    fullName: { type: String, required: true },
    email: { type: String, required: true },
    idCard: { type: String },
    validationForm: { type: String },
    phone: { type: String, required: true },
  },
  member2: {
    fullName: { type: String, required: true },
    email: { type: String, required: true },
    idCard: { type: String },
    validationForm: { type: String },
    phone: { type: String, required: true },
  },
  password: { type: String, required: true },
  resetToken: { type: String },
  resetTokenExpiration: { type: Date },
});

const User = mongoose.model('User', userSchema);

// Schéma Soumission
const submissionSchema = new mongoose.Schema({
  teamName: { type: String, required: true },
  projectTitle: { type: String, required: true },
  summary: { type: String, required: true },
  plan: { type: String, required: true },
  budget: { type: String, required: true },
  presentationFile: { type: String, required: true },
  submissionDate: { type: Date, default: Date.now },
});

const Submission = mongoose.model('Submission', submissionSchema);

// Middleware d'authentification
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) return res.status(401).json({ error: 'Accès refusé. Token manquant.' });

  jwt.verify(token, 'secret-key', (err, user) => {
    if (err) return res.status(403).json({ error: 'Token invalide ou expiré.' });
    req.user = user;
    next();
  });
};

// Fonction d'upload vers Cloudinary
const uploadToCloudinary = async (fileBuffer, folderName) => {
  try {
    // Sanitize le nom du dossier
    const sanitizedFolder = `${folderName.replace(/[^a-zA-Z0-9_-]/g, '').toLowerCase()}`;

    // Configuration avec signature générée par le SDK
    return await cloudinary.uploader.upload(
      `data:application/octet-stream;base64,${fileBuffer.toString('base64')}`,
      {
        folder: sanitizedFolder,
        resource_type: 'auto',
        timestamp: Math.round(Date.now() / 1000),
        unique_filename: true,
        overwrite: false
      }
    );
  } catch (error) {
    console.error('Erreur Cloudinary complète:', error);
    throw new Error('Échec de l\'upload Cloudinary');
  }
};

// Vérification de la configuration Cloudinary
console.log('Configuration Cloudinary:');
console.log({
  cloud: process.env.CLOUDINARY_CLOUD_NAME,
  key: process.env.CLOUDINARY_API_KEY?.slice(0, 4) + '...', // Affiche uniquement les 4 premiers caractères
  secret: process.env.CLOUDINARY_API_SECRET?.slice(0, 4) + '...'
});

// Routes
app.post('/api/register', upload.fields([
  { name: 'member1IdCard', maxCount: 1 },
  { name: 'member1ValidationForm', maxCount: 1 },
  { name: 'member2IdCard', maxCount: 1 },
  { name: 'member2ValidationForm', maxCount: 1 },
]), async (req, res) => {
  try {
    const { teamName, member1FullName, member1Phone, member1Email, 
            member2FullName, member2Phone, member2Email, password } = req.body;
    
    // Upload des fichiers vers Cloudinary
    const uploadFile = async (file, folder) => {
      return file ? await uploadToCloudinary(file.buffer, folder) : null;
    };

    const [
      member1IdCard,
      member1ValidationForm,
      member2IdCard,
      member2ValidationForm
    ] = await Promise.all([
      uploadFile(req.files.member1IdCard?.[0], teamName),
      uploadFile(req.files.member1ValidationForm?.[0], teamName),
      uploadFile(req.files.member2IdCard?.[0], teamName),
      uploadFile(req.files.member2ValidationForm?.[0], teamName)
    ]);

    const hashedPassword = await bcrypt.hash(password, 10);
    
    const newUser = new User({
      teamName,
      password: hashedPassword,
      member1: {
        fullName: member1FullName,
        email: member1Email,
        phone: member1Phone,
        idCard: member1IdCard?.secure_url,
        validationForm: member1ValidationForm?.secure_url,
      },
      member2: {
        fullName: member2FullName,
        email: member2Email,
        phone: member2Phone,
        idCard: member2IdCard?.secure_url,
        validationForm: member2ValidationForm?.secure_url,
      },
    });

    await newUser.save();
    res.status(200).json({ message: "Inscription réussie !" });
  } catch (error) {
    console.error("Erreur lors de l'enregistrement:", error);
    res.status(500).json({ error: "Erreur d'inscription" });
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

app.post('/api/submit', authenticateToken, upload.single('presentationFile'), async (req, res) => {
  try {
    const { projectTitle, summary, plan, budget } = req.body;

    if (!req.file) {
      return res.status(400).json({ error: 'Fichier de présentation manquant' });
    }

    // Création du dossier au nom de l'équipe et upload sur Cloudinary
    const folderName = `${req.user.teamName}`;
    const presentation = await uploadToCloudinary(req.file.buffer, folderName);

    const newSubmission = new Submission({
      teamName: req.user.teamName,
      projectTitle,
      summary,
      plan,
      budget,
      presentationFile: presentation.secure_url, // URL Cloudinary
    });

    await newSubmission.save();
    res.status(201).json({ message: 'Soumission réussie !', fileUrl: presentation.secure_url });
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
             <a href="https://technovachallenge.com/reset/${resetToken}">Réinitialiser le mot de passe</a>`,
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
