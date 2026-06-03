// server.js - Servidor principal
const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const { testConnection } = require('./config/database');

// Importar rutas
const authRoutes       = require('./routes/auth');
const odontologoRoutes = require('./routes/odontologoRoutes');
const pacienteRoutes   = require('./routes/pacienteRoutes');
const asistenteRoutes  = require('./routes/asistenteRoutes');
const iaRoutes         = require('./routes/iaRoutes'); // ← NUEVO

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

// Middlewares
app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    const allowed = [
      /^http:\/\/localhost(:\d+)?$/,
      /^http:\/\/127\.0\.0\.1(:\d+)?$/,
      /^http:\/\/192\.168\.\d+\.\d+(:\d+)?$/
    ];
    const permitido = allowed.some((regex) => regex.test(origin));
    if (permitido) {
      callback(null, true);
    } else {
      callback(new Error(`CORS bloqueado para: ${origin}`));
    }
  },
  credentials: true
}));
app.use(express.json());

// Probar conexión a la base de datos al iniciar
testConnection();

// Rutas
app.use('/api/auth',       authRoutes);
app.use('/api/odontologo', odontologoRoutes);
app.use('/api/paciente',   pacienteRoutes);
app.use('/api/asistente',  asistenteRoutes);
app.use('/api/ia',         iaRoutes); // ← NUEVO

// Ruta de prueba
app.get('/', (req, res) => {
  res.json({ message: 'Smart Dent API funcionando correctamente' });
});

// Escuchar en todas las interfaces de red
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Servidor corriendo en puerto ${PORT}`);
  console.log(`Local:   http://localhost:${PORT}`);
  console.log(`Red:     http://<tu-ip-local>:${PORT}`);
});