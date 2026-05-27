// ============================================================
//  SmartDent — asistenteRoutes.js
// ============================================================

const express = require('express');
const router  = express.Router();
const bcrypt  = require('bcryptjs');
const { pool, getConnection } = require('../config/database');
const { authenticateToken, authorizeRole } = require('../middleware/auth');

router.use(authenticateToken);
router.use(authorizeRole(['asistente']));

const getIdOdontologoDeAsistente = async (id_asistente) => {
  const [rows] = await pool.query(
    'SELECT id_odontologo FROM odontologo_asistentes WHERE id_asistente = ?',
    [id_asistente]
  );
  if (rows.length === 0) throw new Error('Asistente sin odontólogo vinculado');
  return rows[0].id_odontologo;
};

// ============================================================
//  1. GET /api/asistente/dashboard-stats/:userId
// ============================================================
router.get('/dashboard-stats/:userId', async (req, res) => {
  const { userId } = req.params;
  if (req.user.id != userId) return res.status(403).json({ success: false, error: 'Acceso denegado' });

  try {
    const id_odontologo = await getIdOdontologoDeAsistente(userId);

    const [[{ totalPacientes }]] = await pool.query(
      `SELECT COUNT(*) AS totalPacientes FROM pacientes WHERE id_odontologo = ?`, [id_odontologo]
    );
    const [[{ nuevosPacientes }]] = await pool.query(
      `SELECT COUNT(*) AS nuevosPacientes
       FROM pacientes p JOIN usuarios u ON p.id_usuario = u.id_usuario
       WHERE p.id_odontologo = ? AND DATE(u.fecha_registro) = CURDATE()`, [id_odontologo]
    );
    const [[{ citasHoy }]] = await pool.query(
      `SELECT COUNT(*) AS citasHoy FROM citas c
       INNER JOIN pacientes p ON c.id_paciente = p.id_paciente
       WHERE p.id_odontologo = ? AND DATE(c.fecha_hora) = CURDATE()`, [id_odontologo]
    );
    const [[{ citasPendientes }]] = await pool.query(
      `SELECT COUNT(*) AS citasPendientes FROM citas c
       INNER JOIN pacientes p ON c.id_paciente = p.id_paciente
       WHERE p.id_odontologo = ? AND c.estado = 'pendiente'`, [id_odontologo]
    );
    const [[{ citasConfirmadas }]] = await pool.query(
      `SELECT COUNT(*) AS citasConfirmadas FROM citas c
       INNER JOIN pacientes p ON c.id_paciente = p.id_paciente
       WHERE p.id_odontologo = ? AND c.estado = 'completada'`, [id_odontologo]
    );

    return res.json({
      success: true,
      stats: {
        pacientes: { total: totalPacientes, nuevos: nuevosPacientes },
        citas: { hoy: citasHoy, pendientes: citasPendientes, confirmadas: citasConfirmadas },
      },
    });
  } catch (error) {
    console.error('[dashboard-stats]', error);
    return res.status(500).json({ success: false, message: error.message || 'Error al obtener estadísticas.' });
  }
});

// ============================================================
//  2. GET /api/asistente/pacientes/:userId
// ============================================================
router.get('/pacientes/:userId', async (req, res) => {
  const { userId } = req.params;
  if (req.user.id != userId) return res.status(403).json({ success: false, error: 'Acceso denegado' });

  try {
    const id_odontologo = await getIdOdontologoDeAsistente(userId);

    const [pacientes] = await pool.query(
      `SELECT p.id_paciente, u.id_usuario, u.nombre_completo, u.correo, u.celular,
              DATE_FORMAT(u.fecha_registro, '%d/%m/%Y') AS fecha_registro
       FROM pacientes p
       JOIN usuarios u ON p.id_usuario = u.id_usuario
       WHERE p.id_odontologo = ? AND u.estado = 'activo'
       ORDER BY u.nombre_completo ASC`,
      [id_odontologo]
    );

    return res.json({ success: true, pacientes });
  } catch (error) {
    console.error('[GET /pacientes]', error);
    return res.status(500).json({ success: false, message: error.message || 'Error al obtener pacientes.' });
  }
});

// ============================================================
//  3. GET /api/asistente/citas/:userId
// ============================================================
router.get('/citas/:userId', async (req, res) => {
  const { userId } = req.params;
  if (req.user.id != userId) return res.status(403).json({ success: false, error: 'Acceso denegado' });

  try {
    const id_odontologo = await getIdOdontologoDeAsistente(userId);

    const [citas] = await pool.query(
      `SELECT c.id_cita, c.fecha_hora, c.motivo, c.estado,
              u.nombre_completo AS paciente_nombre,
              u.celular         AS paciente_celular,
              u.correo          AS paciente_correo
       FROM citas c
       INNER JOIN pacientes p ON c.id_paciente = p.id_paciente
       INNER JOIN usuarios  u ON p.id_usuario  = u.id_usuario
       WHERE p.id_odontologo = ?
       ORDER BY c.fecha_hora DESC`,
      [id_odontologo]
    );

    return res.json({ success: true, citas });
  } catch (error) {
    console.error('[GET /citas]', error);
    return res.status(500).json({ success: false, message: error.message || 'Error al obtener citas.' });
  }
});

// ============================================================
//  4. POST /api/asistente/citas
//  Recibe id_paciente (paciente existente) O paciente_nombre +
//  paciente_celular (paciente nuevo temporal)
// ============================================================
router.post('/citas', async (req, res) => {
  const { id_paciente, paciente_nombre, paciente_celular, fecha, hora, motivo } = req.body;
  const id_asistente = req.user.id;

  if (!fecha || !hora) {
    return res.status(400).json({ success: false, message: 'fecha y hora son obligatorios.' });
  }
  if (!id_paciente && !paciente_celular) {
    return res.status(400).json({ success: false, message: 'Selecciona un paciente o ingresa su celular.' });
  }

  const conn = await getConnection();
  try {
    await conn.beginTransaction();

    const id_odontologo = await getIdOdontologoDeAsistente(id_asistente);
    let pacienteId = id_paciente; // si viene del selector, usarlo directo

    if (!pacienteId) {
      // Buscar por celular o crear paciente temporal
      const [usuariosExistentes] = await conn.query(
        `SELECT u.id_usuario, p.id_paciente
         FROM usuarios u
         LEFT JOIN pacientes p ON u.id_usuario = p.id_usuario AND p.id_odontologo = ?
         WHERE u.celular = ? AND u.rol = 'paciente'`,
        [id_odontologo, paciente_celular]
      );

      if (usuariosExistentes.length > 0 && usuariosExistentes[0].id_paciente) {
        pacienteId = usuariosExistentes[0].id_paciente;

      } else if (usuariosExistentes.length > 0 && !usuariosExistentes[0].id_paciente) {
        const [resPaciente] = await conn.query(
          'INSERT INTO pacientes (id_usuario, id_odontologo, telefono) VALUES (?, ?, ?)',
          [usuariosExistentes[0].id_usuario, id_odontologo, paciente_celular]
        );
        pacienteId = resPaciente.insertId;

      } else {
        const nombreFinal    = paciente_nombre || `Paciente ${paciente_celular}`;
        const correoTemporal = `temp_${paciente_celular}@smartdent.temp`;
        const hashTemp       = await bcrypt.hash(paciente_celular, 10);

        const [resUsuario] = await conn.query(
          `INSERT INTO usuarios (nombre_completo, correo, celular, contraseña, rol, estado)
           VALUES (?, ?, ?, ?, 'paciente', 'activo')`,
          [nombreFinal, correoTemporal, paciente_celular, hashTemp]
        );
        const [resPaciente] = await conn.query(
          'INSERT INTO pacientes (id_usuario, id_odontologo, telefono) VALUES (?, ?, ?)',
          [resUsuario.insertId, id_odontologo, paciente_celular]
        );
        pacienteId = resPaciente.insertId;
      }
    }

    // ✅ INSERT corregido: incluye fecha y hora por separado
    const fecha_hora = `${fecha} ${hora}`;
    const [resCita] = await conn.query(
      `INSERT INTO citas (id_paciente, id_odontologo, fecha, hora, fecha_hora, motivo, estado)
       VALUES (?, ?, ?, ?, ?, ?, 'pendiente')`,
      [pacienteId, id_odontologo, fecha, hora, fecha_hora, motivo || null]
    );

    await conn.commit();

    return res.status(201).json({
      success: true,
      message: 'Cita registrada exitosamente.',
      id_cita: resCita.insertId,
    });

  } catch (error) {
    await conn.rollback();
    console.error('[POST /citas]', error);
    return res.status(500).json({ success: false, message: error.message || 'Error al registrar la cita.' });
  } finally {
    conn.release();
  }
});

// ============================================================
//  5. PUT /api/asistente/citas/:idCita/estado
// ============================================================
router.put('/citas/:idCita/estado', async (req, res) => {
  const { idCita } = req.params;
  const { estado } = req.body;

  const estadosValidos = ['pendiente', 'completada', 'cancelada'];
  if (!estadosValidos.includes(estado)) {
    return res.status(400).json({
      success: false,
      message: `Estado inválido. Valores permitidos: ${estadosValidos.join(', ')}`,
    });
  }

  try {
    const [result] = await pool.query(
      'UPDATE citas SET estado = ? WHERE id_cita = ?', [estado, idCita]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ success: false, message: 'Cita no encontrada.' });
    }
    return res.json({ success: true, message: 'Estado actualizado correctamente.' });
  } catch (error) {
    console.error('[PUT /citas/:idCita/estado]', error);
    return res.status(500).json({ success: false, message: 'Error al actualizar el estado de la cita.' });
  }
});

module.exports = router;