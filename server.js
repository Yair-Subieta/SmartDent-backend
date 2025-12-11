// server.js - Servidor principal
const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const { testConnection } = require('./config/database');

// Importar rutas
const authRoutes = require('./routes/auth');
const odontologoRoutes = require('./routes/odontologoRoutes');
const pacienteRoutes = require('./routes/pacienteRoutes');
const chatRoutes = require('./routes/chatRoutes');

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

// Middlewares
app.use(cors({
  origin: 'http://localhost:5173',
  credentials: true
}));
app.use(express.json());

// Probar conexión a la base de datos al iniciar
testConnection();

// Rutas
app.use('/api/auth', authRoutes);
app.use('/api/odontologo', odontologoRoutes);
app.use('/api/paciente', pacienteRoutes);
app.use('/api/chat', chatRoutes);

// Ruta de prueba
app.get('/', (req, res) => {
  res.json({ message: 'Smart Dent API funcionando correctamente' });
});

app.listen(PORT, () => {
  console.log(`Servidor corriendo en puerto ${PORT}`);
});