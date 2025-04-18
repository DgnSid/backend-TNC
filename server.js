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
const axios = require('axios');

const app = express();
const PORT = process.env.PORT || 5000;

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

app.get('/', (req, res) => {
  res.send('✅ Backend fonctionne correctement !');
});


const db = mongoose.connection;
db.on('error', console.error.bind(console, 'MongoDB connection error:'));
db.once('open', () => console.log('Connected to MongoDB'));

// Configuration Multer (stockage en mémoire)
const storage = multer.memoryStorage();
const upload = multer({ storage });


// Ajoutez ce middleware après la configuration Cloudinary
app.use(express.json({ limit: '100mb' }));
app.use(express.urlencoded({ extended: true, limit: '100mb' }));

// Schéma Utilisateur
// Schéma Utilisateur (version mise à jour)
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
  // Nouveaux champs ajoutés ici
  mediaSubmissions: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'MediaSubmission'
  }],
  lastMediaSubmission: {
    type: Date
  }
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
             <a href="https://technovachallenge.com/forgot-password/${resetToken}">Réinitialiser le mot de passe</a>`,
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

// Ajouter le nouveau schéma Media
const mediaSubmissionSchema = new mongoose.Schema({
  teamName: { type: String, required: true },
  photos: [{ type: String, required: true }], // Tableau de liens Cloudinary
  fiche: { type: String, required: true }, // Tableau de liens Cloudinary
  video: { type: String, required: true },
  submissionDate: { type: Date, default: Date.now }
});

const MediaSubmission = mongoose.model('MediaSubmission', mediaSubmissionSchema);

// Ajouter la nouvelle route de soumission média
// Modifiez la configuration Multer pour inclure le nouveau fichier
app.post('/api/submit-media', authenticateToken, upload.fields([
  { name: 'photo1', maxCount: 1 },
  { name: 'photo2', maxCount: 1 },
  { name: 'fiche', maxCount: 1 }, // Ajout du nouveau champ
  { name: 'video', maxCount: 1 }
]), async (req, res) => {
  try {
    const teamName = req.user.teamName;
    const files = req.files;

    // Vérification des fichiers requis
    const requiredFiles = ['photo1', 'photo2','fiche', 'video' ];
    const missingFiles = requiredFiles.filter(field => !files?.[field]?.[0]);
    
    if (missingFiles.length > 0) {
      return res.status(400).json({ 
        error: `Fichiers manquants: ${missingFiles.join(', ')}` 
      });
    }

    // Configuration Cloudinary améliorée
    const uploadToCloudinary = async (file, folder, resourceType) => {
      try {
        return await cloudinary.uploader.upload(
          `data:${file.mimetype};base64,${file.buffer.toString('base64')}`,
          {
            folder: `${folder}/${resourceType}s`,
            resource_type: resourceType,
            timeout: 60000 // 60 secondes timeout
          }
        );
      } catch (err) {
        console.error(`Erreur Cloudinary (${resourceType}):`, err);
        throw new Error(`Échec upload ${resourceType}`);
      }
    };

    // Upload parallèle avec gestion d'erreur
    const uploads = await Promise.allSettled([
      uploadToCloudinary(files.photo1[0], teamName, 'image'),
      uploadToCloudinary(files.photo2[0], teamName, 'image'),
      uploadToCloudinary(files.fiche[0], teamName, 'raw'), // PDF/DOCX
      uploadToCloudinary(files.video[0], teamName, 'video')
    ]);

    // Vérification des erreurs d'upload
    const errors = uploads.filter(r => r.status === 'rejected');
    if (errors.length > 0) {
      throw new Error(errors.map(e => e.reason.message).join(' | '));
    }

    // Récupération des URLs
    const [photo1, photo2, fiche, video] = uploads.map(r => r.value.secure_url);

    // Sauvegarde dans la base de données
    const mediaSubmission = new MediaSubmission({
      teamName,
      photos: [photo1, photo2],
      fiche, // Ajout du nouveau champ
      video
    });

    await mediaSubmission.save();

    // Mise à jour de l'utilisateur
    await User.findOneAndUpdate(
      { teamName },
      { 
        $push: { mediaSubmissions: mediaSubmission._id },
        $set: { lastMediaSubmission: new Date() }
      }
    );

    res.status(201).json({ message: 'Soumission réussie !' });

  } catch (err) {
    console.error('Erreur détaillée:', {
      error: err.message,
      stack: err.stack,
      files: req.files ? Object.keys(req.files) : null
    });
    res.status(500).json({ 
      error: err.message || 'Erreur interne du serveur',
      details: process.env.NODE_ENV === 'development' ? err.stack : null
    });
  }
});


// Vérifier l'existence d'une soumission média
app.get('/api/check-media-submission', authenticateToken, async (req, res) => {
  try {
    const existingSubmission = await MediaSubmission.findOne({ 
      teamName: req.user.teamName 
    });

    res.status(200).json({ 
      submissionExists: !!existingSubmission,
      lastSubmission: existingSubmission?.submissionDate
    });
    
  } catch (err) {
    console.error('Erreur vérification soumission média:', err);
    res.status(500).json({ error: 'Erreur vérification soumission' });
  }
});


// Modifier le schéma pour suivre le total des votes
const voteSchema = new mongoose.Schema({
  teamName: { type: String, unique: true },
  totalVotes: { type: Number, default: 0 },
  members: [String],
  projectTitle: String,
  imageSrc: String
});

// Récupérer tous les candidats avec leurs votes
app.get('/api/candidates', async (req, res) => {
  try {
    const candidates = await Vote.find();
    res.json(candidates);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Mettre à jour les votes
app.post('/api/vote/:teamName', async (req, res) => {
  const { quantity } = req.body;
  try {
    const updated = await Vote.findOneAndUpdate(
      { teamName: req.params.teamName },
      { $inc: { totalVotes: quantity } },
      { new: true, upsert: true }
    );
    res.json(updated);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});


// Start the server
app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
