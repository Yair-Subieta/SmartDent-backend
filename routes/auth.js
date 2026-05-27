// routes/auth.js - Rutas de autenticación
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/database');
const { authenticateToken, authorizeRole } = require('../middleware/auth');

const router = express.Router();

// ============================================================
//  POST /api/auth/login - Iniciar sesión
// ============================================================
router.post('/login', async (req, res) => {
  try {
    const { correo, contraseña } = req.body;

    if (!correo || !contraseña) {
      return res.status(400).json({ error: 'Correo y contraseña son requeridos' });
    }

    const [users] = await pool.execute(
      'SELECT * FROM usuarios WHERE correo = ? AND estado = ?',
      [correo, 'activo']
    );

    if (users.length === 0) {
      return res.status(401).json({ error: 'Usuario no encontrado o inactivo' });
    }

    const user = users[0];

    const validPassword = await bcrypt.compare(contraseña, user.contraseña);
    if (!validPassword) {
      return res.status(401).json({ error: 'Contraseña incorrecta' });
    }

    const token = jwt.sign(
      {
        id: user.id_usuario,
        rol: user.rol,
        correo: user.correo
      },
      process.env.JWT_SECRET,
      { expiresIn: '24h' }
    );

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

// ============================================================
//  POST /api/auth/register - Registrar paciente u odontólogo
//  ⚠️  El rol 'asistente' está BLOQUEADO aquí.
//      Solo puede ser creado por un odontólogo autenticado
//      via POST /api/auth/registrar-asistente
// ============================================================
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

    if (!nombre_completo || !correo || !celular || !contraseña || !rol) {
      return res.status(400).json({ error: 'Todos los campos son requeridos' });
    }

    // 'asistente' explícitamente bloqueado — solo odontologo y paciente permitidos
    if (!['paciente', 'odontologo'].includes(rol)) {
      return res.status(400).json({
        error: 'Rol inválido. Solo se permite registrar pacientes u odontólogos.'
      });
    }

    const [existingUsers] = await pool.execute(
      'SELECT id_usuario FROM usuarios WHERE correo = ?',
      [correo]
    );

    if (existingUsers.length > 0) {
      return res.status(400).json({ error: 'El correo ya está registrado' });
    }

    const hashedPassword = await bcrypt.hash(contraseña, 10);

    const [result] = await pool.execute(
      `INSERT INTO usuarios (nombre_completo, correo, celular, contraseña, rol, estado)
       VALUES (?, ?, ?, ?, ?, 'activo')`,
      [nombre_completo, correo, celular, hashedPassword, rol]
    );

    const userId = result.insertId;

    if (rol === 'paciente' && id_odontologo) {
      try {
        await pool.execute(
          'INSERT INTO pacientes (id_usuario, id_odontologo, telefono) VALUES (?, ?, ?)',
          [userId, id_odontologo, celular]
        );
        console.log(`✅ Paciente ${userId} vinculado con odontólogo ${id_odontologo}`);
      } catch (errorPaciente) {
        console.error('❌ Error al insertar en tabla pacientes:', errorPaciente.message);
      }
    }

    res.status(201).json({
      success: true,
      message: 'Usuario registrado exitosamente',
      user: { id: userId, nombre_completo, correo, celular, rol }
    });

  } catch (error) {
    console.error('Error en registro:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// ============================================================
//  POST /api/auth/registrar-asistente
//  Protegida: solo odontólogo autenticado
//  Crea el usuario asistente y lo vincula en odontologo_asistentes
// ============================================================
router.post('/registrar-asistente',
  authenticateToken,
  authorizeRole(['odontologo']),
  async (req, res) => {
    const { nombre_completo, correo, celular, contraseña } = req.body;

    // El id del odontólogo viene directamente del token JWT
    const id_odontologo = req.user.id;

    // Validar campos requeridos
    if (!nombre_completo || !correo || !celular || !contraseña) {
      return res.status(400).json({
        success: false,
        error: 'Todos los campos son requeridos: nombre_completo, correo, celular, contraseña'
      });
    }

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();

      // Verificar que el correo no esté en uso
      const [existente] = await conn.execute(
        'SELECT id_usuario FROM usuarios WHERE correo = ?',
        [correo]
      );

      if (existente.length > 0) {
        await conn.rollback();
        return res.status(409).json({
          success: false,
          error: 'El correo ya está registrado en el sistema'
        });
      }

      // Hashear contraseña
      const hashedPassword = await bcrypt.hash(contraseña, 10);

      // Insertar en tabla usuarios con rol 'asistente'
      const [resultUsuario] = await conn.execute(
        `INSERT INTO usuarios (nombre_completo, correo, celular, contraseña, rol, estado)
         VALUES (?, ?, ?, ?, 'asistente', 'activo')`,
        [nombre_completo, correo, celular, hashedPassword]
      );

      const id_asistente = resultUsuario.insertId;

      // Vincular asistente con el odontólogo en odontologo_asistentes
      await conn.execute(
        'INSERT INTO odontologo_asistentes (id_odontologo, id_asistente) VALUES (?, ?)',
        [id_odontologo, id_asistente]
      );

      await conn.commit();

      console.log(`✅ Asistente ${id_asistente} creado y vinculado al odontólogo ${id_odontologo}`);

      res.status(201).json({
        success: true,
        message: 'Asistente registrado exitosamente',
        asistente: {
          id_usuario: id_asistente,
          nombre_completo,
          correo,
          celular,
          rol: 'asistente'
        }
      });

    } catch (error) {
      await conn.rollback();
      console.error('❌ Error al registrar asistente:', error);
      res.status(500).json({
        success: false,
        error: 'Error al registrar el asistente'
      });
    } finally {
      conn.release();
    }
  }
);

// ============================================================
//  GET /api/auth/odontologos - Lista pública de odontólogos
// ============================================================
router.get('/odontologos', async (req, res) => {
  try {
    const [odontologos] = await pool.execute(
      'SELECT id_usuario, nombre_completo FROM usuarios WHERE rol = ? AND estado = ?',
      ['odontologo', 'activo']
    );

    res.json({ success: true, odontologos });

  } catch (error) {
    console.error('Error al obtener odontólogos:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

module.exports = router;