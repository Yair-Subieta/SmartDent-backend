// routes/auth.js - Rutas de autenticación
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/database');

const router = express.Router();

// POST /api/auth/login - Iniciar sesión
router.post('/login', async (req, res) => {
  try {
    const { correo, contraseña } = req.body;

    if (!correo || !contraseña) {
      return res.status(400).json({ error: 'Correo y contraseña son requeridos' });
    }

    // Buscar usuario en tu tabla usuarios
    const [users] = await pool.execute(
      'SELECT * FROM usuarios WHERE correo = ? AND estado = ?',
      [correo, 'activo']
    );

    if (users.length === 0) {
      return res.status(401).json({ error: 'Usuario no encontrado o inactivo' });
    }

    const user = users[0];

    // Verificar contraseña
    const validPassword = await bcrypt.compare(contraseña, user.contraseña);
    if (!validPassword) {
      return res.status(401).json({ error: 'Contraseña incorrecta' });
    }

    // Crear token JWT
    const token = jwt.sign(
      { 
        id: user.id_usuario, 
        rol: user.rol,
        correo: user.correo
      },
      process.env.JWT_SECRET,
      { expiresIn: '24h' }
    );

    // Respuesta exitosa
    res.json({
      success: true,
      token,
      user: {
        id_usuario: user.id_usuario,
        nombre_completo: user.nombre_completo,
        correo: user.correo,
        celular: user.celular,
        rol: user.rol
      }
    });

  } catch (error) {
    console.error('Error en login:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// POST /api/auth/register - Registrar nuevo usuario
router.post('/register', async (req, res) => {
  try {
    const { 
      nombre_completo, 
      correo, 
      celular, 
      contraseña, 
      rol, 
      id_odontologo 
    } = req.body;

    // Validaciones básicas
    if (!nombre_completo || !correo || !celular || !contraseña || !rol) {
      return res.status(400).json({ error: 'Todos los campos son requeridos' });
    }

    if (!['paciente', 'odontologo'].includes(rol)) {
      return res.status(400).json({ error: 'Rol inválido' });
    }

    // Verificar si el correo ya existe
    const [existingUsers] = await pool.execute(
      'SELECT id_usuario FROM usuarios WHERE correo = ?',
      [correo]
    );

    if (existingUsers.length > 0) {
      return res.status(400).json({ error: 'El correo ya está registrado' });
    }

    // Hashear contraseña
    const hashedPassword = await bcrypt.hash(contraseña, 10);

    // Insertar usuario
    const [result] = await pool.execute(
      `INSERT INTO usuarios (nombre_completo, correo, celular, contraseña, rol, estado) 
       VALUES (?, ?, ?, ?, ?, 'activo')`,
      [nombre_completo, correo, celular, hashedPassword, rol]
    );

    const userId = result.insertId;

    // Si es paciente, crear registro en tabla pacientes
    if (rol === 'paciente' && id_odontologo) {
      try {
        await pool.execute(
          'INSERT INTO pacientes (id_usuario, id_odontologo, telefono) VALUES (?, ?, ?)',
          [userId, id_odontologo, celular]
        );
        console.log(`✅ Paciente ${userId} vinculado con odontólogo ${id_odontologo}`);
      } catch (errorPaciente) {
        console.error('❌ Error al insertar en tabla pacientes:', errorPaciente.message);
        // Continuar aunque falle - el usuario ya fue creado
      }
    }

    res.status(201).json({
      success: true,
      message: 'Usuario registrado exitosamente',
      user: {
        id: userId,
        nombre_completo,
        correo,
        celular,
        rol
      }
    });

  } catch (error) {
    console.error('Error en registro:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// GET /api/auth/odontologos - Lista de odontólogos para registro
router.get('/odontologos', async (req, res) => {
  try {
    const [odontologos] = await pool.execute(
      'SELECT id_usuario, nombre_completo FROM usuarios WHERE rol = ? AND estado = ?',
      ['odontologo', 'activo']
    );

    res.json({
      success: true,
      odontologos
    });

  } catch (error) {
    console.error('Error al obtener odontólogos:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

module.exports = router;