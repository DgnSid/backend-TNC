const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
require('dotenv').config();

if (!process.env.MONGODB_URI) {
  console.error('Missing environment variable: MONGODB_URI');
  process.exit(1);
}

const app = express();

// Configuration CORS
const corsOptions = {
  origin: [
    'https://www.technovachallenge.com', // Votre domaine de production
    'http://localhost:3000' // Pour le développement local
  ],
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: true
};

app.use(cors(corsOptions));
app.use(express.json());

// Connexion à MongoDB
mongoose.connect(process.env.MONGODB_URI, {
  useNewUrlParser: true,
  useUnifiedTopology: true,
});

const db = mongoose.connection;
db.on('error', console.error.bind(console, 'MongoDB connection error:'));
db.once('open', () => console.log('Connected to MongoDB'));

// Schéma pour la sélection finale
const FinalSelectionSchema = new mongoose.Schema({
  binomeNumber: {
    type: String,
    required: true,
    unique: true
  },
  member1FullName: {
    type: String,
    required: true
  },
  member2FullName: {
    type: String,
    required: true
  },
  password: {
    type: String,
    required: true
  },
  registeredAt: {
    type: Date,
    default: Date.now
  }
}, { collection: 'FinalSelection' });

// Modèle pour la sélection finale
const FinalSelection = mongoose.model('FinalSelection', FinalSelectionSchema);

// Route pour enregistrer un binôme
app.post('/api/final-selection', async (req, res) => {
  try {
    const { binomeNumber, member1FullName, member2FullName, password } = req.body;

    // Vérifier si le binôme existe déjà
    const existingBinome = await FinalSelection.findOne({ binomeNumber });
    if (existingBinome) {
      return res.status(400).json({ message: 'Ce numéro de binôme est déjà enregistré' });
    }

    // Créer un nouveau document
    const newSelection = new FinalSelection({
      binomeNumber,
      member1FullName,
      member2FullName,
      password
    });

    // Sauvegarder dans la base de données
    await newSelection.save();

    const { password: _password, ...safeSelection } = newSelection.toObject();
    res.status(201).json({ 
      message: 'Binôme enregistré avec succès dans la sélection finale',
      data: safeSelection
    });
  } catch (error) {
    console.error('Erreur lors de l\'enregistrement:', error);
    res.status(500).json({ message: 'Erreur serveur' });
  }
});

// Route pour récupérer tous les binômes sélectionnés
app.get('/api/final-selection', async (req, res) => {
  try {
    const allSelections = await FinalSelection.find().select('-password').sort({ registeredAt: -1 });
    res.status(200).json(allSelections);
  } catch (error) {
    console.error('Erreur lors de la récupération:', error);
    res.status(500).json({ message: 'Erreur serveur' });
  }
});

// Route de connexion simple
app.post('/api/login', async (req, res) => {
  try {
    const { binomeNumber, password } = req.body;

    // Trouver le binôme
    const binome = await FinalSelection.findOne({ binomeNumber });
    
    // Vérifier si le binôme existe et si le mot de passe correspond
    if (!binome || binome.password !== password) {
      return res.status(401).json({ message: 'Numéro de binôme ou mot de passe incorrect' });
    }

    // Réponse en cas de succès
    res.json({
      success: true,
      message: 'Connexion réussie',
      binome: {
        binomeNumber: binome.binomeNumber,
        member1FullName: binome.member1FullName,
        member2FullName: binome.member2FullName
      }
    });

  } catch (error) {
    console.error('Erreur lors de la connexion:', error);
    res.status(500).json({ message: 'Erreur serveur' });
  }
});

// Route de test
app.get('/', (req, res) => {
  res.send('✅ Backend fonctionne correctement !');
});

// Port d'écoute
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Serveur démarré sur le port ${PORT}`);
});
