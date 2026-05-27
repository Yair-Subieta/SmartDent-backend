// routes/odontologoRoutes.js
const express = require('express');
const router = express.Router();
const { pool } = require('../config/database');
const { authenticateToken, authorizeRole } = require('../middleware/auth');

// ============================================================
//  GET /api/odontologo/dashboard-stats/:id_odontologo
// ============================================================
router.get('/dashboard-stats/:id_odontologo', authenticateToken, authorizeRole(['odontologo']), async (req, res) => {
  const { id_odontologo } = req.params;

  if (req.user.id != id_odontologo) {
    return res.status(403).json({ success: false, error: 'No tienes acceso a este dashboard' });
  }

  try {
    const pacientesQuery = `
      SELECT 
        COUNT(*) as total,
        SUM(CASE 
          WHEN MONTH(u.fecha_registro) = MONTH(CURRENT_DATE()) 
          AND YEAR(u.fecha_registro) = YEAR(CURRENT_DATE()) 
          THEN 1 ELSE 0 
        END) as nuevos_mes,
        COUNT(*) as activos
      FROM usuarios u
      INNER JOIN pacientes p ON u.id_usuario = p.id_usuario
      WHERE u.rol = 'paciente' 
      AND p.id_odontologo = ?
    `;

    const citasQuery = `
      SELECT 
        SUM(CASE WHEN DATE(c.fecha_hora) = CURDATE() THEN 1 ELSE 0 END) as citas_hoy,
        SUM(CASE WHEN c.estado = 'pendiente' THEN 1 ELSE 0 END) as pendientes,
        SUM(CASE WHEN c.estado = 'completada' THEN 1 ELSE 0 END) as completadas
      FROM citas c
      INNER JOIN pacientes p ON c.id_paciente = p.id_paciente
      WHERE p.id_odontologo = ?
    `;

    const diagnosticosQuery = `
      SELECT COUNT(*) as total
      FROM diagnosticos
      WHERE id_odontologo = ?
    `;

    const [pacientesResult]    = await pool.query(pacientesQuery,    [id_odontologo]);
    const [citasResult]        = await pool.query(citasQuery,        [id_odontologo]);
    const [diagnosticosResult] = await pool.query(diagnosticosQuery, [id_odontologo]);

    res.json({
      success: true,
      stats: {
        pacientes: {
          total:   pacientesResult[0]?.total     || 0,
          nuevos:  pacientesResult[0]?.nuevos_mes || 0,
          activos: pacientesResult[0]?.activos    || 0
        },
        citas: {
          hoy:        citasResult[0]?.citas_hoy   || 0,
          pendientes: citasResult[0]?.pendientes   || 0,
          completadas:citasResult[0]?.completadas  || 0
        },
        historiales: {
          total:      diagnosticosResult[0]?.total || 0,
          completados:diagnosticosResult[0]?.total || 0,
          pendientes: 0
        }
      }
    });

  } catch (error) {
    console.error('Error al obtener estadísticas:', error);
    res.status(500).json({ success: false, error: 'Error al obtener estadísticas del dashboard' });
  }
});

// ============================================================
//  GET /api/odontologo/pacientes/:id_odontologo
// ============================================================
router.get('/pacientes/:id_odontologo', authenticateToken, authorizeRole(['odontologo']), async (req, res) => {
  const { id_odontologo } = req.params;

  if (req.user.id != id_odontologo) {
    return res.status(403).json({ success: false, error: 'No tienes acceso a estos pacientes' });
  }

  try {
    const [pacientes] = await pool.query(
      `SELECT 
         u.id_usuario,
         p.id_paciente,
         u.nombre_completo,
         u.correo,
         u.celular,
         u.fecha_registro,
         DATE_FORMAT(u.fecha_registro, '%d/%m/%Y') as fecha_registro_formateada
       FROM usuarios u
       INNER JOIN pacientes p ON u.id_usuario = p.id_usuario
       WHERE u.rol = 'paciente' AND p.id_odontologo = ?
       ORDER BY u.fecha_registro DESC`,
      [id_odontologo]
    );

    res.json({ success: true, pacientes });

  } catch (error) {
    console.error('Error al obtener pacientes:', error);
    res.status(500).json({ success: false, error: 'Error al obtener lista de pacientes' });
  }
});

// ============================================================
//  GET /api/odontologo/mis-asistentes/:userId   ← NUEVA RUTA
//  Retorna los asistentes vinculados al odontólogo
// ============================================================
router.get('/mis-asistentes/:userId', authenticateToken, authorizeRole(['odontologo']), async (req, res) => {
  const { userId } = req.params;

  if (req.user.id != userId) {
    return res.status(403).json({ success: false, error: 'No tienes acceso a estos asistentes' });
  }

  try {
    const [asistentes] = await pool.query(
      `SELECT
         u.id_usuario,
         u.nombre_completo,
         u.correo,
         u.celular,
         u.estado,
         DATE_FORMAT(u.fecha_registro, '%d/%m/%Y') AS fecha_registro
       FROM odontologo_asistentes oa
       INNER JOIN usuarios u ON oa.id_asistente = u.id_usuario
       WHERE oa.id_odontologo = ?
       ORDER BY u.nombre_completo ASC`,
      [userId]
    );

    res.json({ success: true, asistentes });

  } catch (error) {
    console.error('Error al obtener asistentes:', error);
    res.status(500).json({ success: false, error: 'Error al obtener la lista de asistentes' });
  }
});

// ============================================================
//  GET /api/odontologo/citas/:id_odontologo
// ============================================================
router.get('/citas/:id_odontologo', authenticateToken, authorizeRole(['odontologo']), async (req, res) => {
  const { id_odontologo } = req.params;

  if (req.user.id != id_odontologo) {
    return res.status(403).json({ success: false, error: 'No tienes acceso a estas citas' });
  }

  try {
    const [citas] = await pool.query(
      `SELECT 
         c.id_cita,
         c.fecha_hora,
         c.motivo,
         c.estado,
         c.id_paciente,
         u.nombre_completo as paciente_nombre,
         u.celular        as paciente_celular,
         u.correo         as paciente_correo
       FROM citas c
       INNER JOIN pacientes p ON c.id_paciente = p.id_paciente
       INNER JOIN usuarios  u ON p.id_usuario  = u.id_usuario
       WHERE p.id_odontologo = ?
       ORDER BY c.fecha_hora DESC`,
      [id_odontologo]
    );

    res.json({ success: true, citas });

  } catch (error) {
    console.error('Error al obtener citas:', error);
    res.status(500).json({ success: false, error: 'Error al obtener las citas' });
  }
});

// ============================================================
//  PUT /api/odontologo/citas/:id_cita/estado
// ============================================================
router.put('/citas/:id_cita/estado', authenticateToken, authorizeRole(['odontologo']), async (req, res) => {
  const { id_cita } = req.params;
  const { estado }  = req.body;

  const estadosValidos = ['pendiente', 'completada', 'cancelada'];
  if (!estadosValidos.includes(estado)) {
    return res.status(400).json({ success: false, error: 'Estado no válido' });
  }

  try {
    const [result] = await pool.query(
      'UPDATE citas SET estado = ? WHERE id_cita = ?',
      [estado, id_cita]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ success: false, error: 'Cita no encontrada' });
    }

    res.json({ success: true, message: 'Estado de la cita actualizado correctamente' });

  } catch (error) {
    console.error('Error al actualizar estado de cita:', error);
    res.status(500).json({ success: false, error: 'Error al actualizar el estado de la cita' });
  }
});

// ============================================================
//  GET /api/odontologo/diagnosticos/:id_odontologo
// ============================================================
router.get('/diagnosticos/:id_odontologo', authenticateToken, authorizeRole(['odontologo']), async (req, res) => {
  const { id_odontologo } = req.params;

  if (req.user.id != id_odontologo) {
    return res.status(403).json({ success: false, error: 'No tienes acceso a estos diagnósticos' });
  }

  try {
    const [diagnosticos] = await pool.query(
      `SELECT 
         d.id_diagnostico,
         d.diagnostico,
         d.tratamiento,
         d.fecha,
         DATE_FORMAT(d.fecha, '%d/%m/%Y') as fecha_formateada,
         d.id_paciente,
         u.nombre_completo as paciente_nombre,
         u.celular         as paciente_celular
       FROM diagnosticos d
       INNER JOIN pacientes p ON d.id_paciente  = p.id_paciente
       INNER JOIN usuarios  u ON p.id_usuario   = u.id_usuario
       WHERE d.id_odontologo = ?
       ORDER BY d.fecha DESC`,
      [id_odontologo]
    );

    res.json({ success: true, diagnosticos });

  } catch (error) {
    console.error('Error al obtener diagnósticos:', error);
    res.status(500).json({ success: false, error: 'Error al obtener los diagnósticos' });
  }
});

// ============================================================
//  POST /api/odontologo/diagnosticos
// ============================================================
router.post('/diagnosticos', authenticateToken, authorizeRole(['odontologo']), async (req, res) => {
  const { id_usuario_paciente, id_odontologo, diagnostico, tratamiento } = req.body;

  if (req.user.id != id_odontologo) {
    return res.status(403).json({ success: false, error: 'No puedes crear diagnósticos para otro odontólogo' });
  }

  if (!id_usuario_paciente || !id_odontologo || !diagnostico || !tratamiento) {
    return res.status(400).json({ success: false, message: 'Faltan campos requeridos' });
  }

  try {
    const [pacienteResult] = await pool.query(
      'SELECT id_paciente FROM pacientes WHERE id_usuario = ? AND id_odontologo = ?',
      [id_usuario_paciente, id_odontologo]
    );

    if (pacienteResult.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Paciente no encontrado o no pertenece a este odontólogo'
      });
    }

    const id_paciente = pacienteResult[0].id_paciente;
    const fecha = new Date().toISOString().split('T')[0];

    await pool.execute(
      'INSERT INTO diagnosticos (id_paciente, id_odontologo, fecha, diagnostico, tratamiento) VALUES (?, ?, ?, ?, ?)',
      [id_paciente, id_odontologo, fecha, diagnostico, tratamiento]
    );

    res.json({ success: true, message: 'Diagnóstico creado exitosamente' });

  } catch (error) {
    console.error('❌ Error al crear diagnóstico:', error);
    res.status(500).json({ success: false, message: 'Error al crear el diagnóstico', error: error.message });
  }
});

// ============================================================
//  GET /api/odontologo/configuracion/horarios/:id_odontologo
// ============================================================
router.get('/configuracion/horarios/:id_odontologo', authenticateToken, authorizeRole(['odontologo']), async (req, res) => {
  const { id_odontologo } = req.params;

  if (req.user.id != id_odontologo) {
    return res.status(403).json({ success: false, error: 'No tienes acceso a esta configuración' });
  }

  try {
    const [horarios] = await pool.query(
      `SELECT id, dia, hora_inicio, hora_fin, descanso_inicio, descanso_fin
       FROM horarios_odontologos
       WHERE id_odontologo = ?
       ORDER BY FIELD(dia, 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo')`,
      [id_odontologo]
    );

    res.json({ success: true, horarios });

  } catch (error) {
    console.error('Error al obtener horarios:', error);
    res.status(500).json({ success: false, error: 'Error al obtener los horarios configurados' });
  }
});

// ============================================================
//  POST /api/odontologo/configuracion/horarios/:id_odontologo
// ============================================================
router.post('/configuracion/horarios/:id_odontologo', authenticateToken, authorizeRole(['odontologo']), async (req, res) => {
  const { id_odontologo } = req.params;
  const { horarios }      = req.body;

  if (req.user.id != id_odontologo) {
    return res.status(403).json({ success: false, error: 'No puedes modificar la configuración de otro odontólogo' });
  }

  try {
    await pool.query('START TRANSACTION');
    await pool.query('DELETE FROM horarios_odontologos WHERE id_odontologo = ?', [id_odontologo]);

    if (horarios && horarios.length > 0) {
      const values       = horarios.map(h => [id_odontologo, h.dia, h.hora_inicio, h.hora_fin, h.descanso_inicio, h.descanso_fin]);
      const placeholders = horarios.map(() => '(?, ?, ?, ?, ?, ?)').join(', ');

      await pool.query(
        `INSERT INTO horarios_odontologos (id_odontologo, dia, hora_inicio, hora_fin, descanso_inicio, descanso_fin)
         VALUES ${placeholders}`,
        values.flat()
      );
    }

    await pool.query('COMMIT');
    res.json({ success: true, message: 'Configuración de horarios guardada exitosamente' });

  } catch (error) {
    await pool.query('ROLLBACK');
    console.error('❌ Error al guardar horarios:', error);
    res.status(500).json({ success: false, message: 'Error al guardar la configuración de horarios', error: error.message });
  }
});

// ============================================================
//  GET /api/odontologo/horarios-disponibles/:id_usuario_paciente
//  Ruta pública — sin autenticación (para uso desde el dashboard paciente)
// ============================================================
router.get('/horarios-disponibles/:id_usuario_paciente', async (req, res) => {
  const { id_usuario_paciente } = req.params;
  const { fecha } = req.query;

  try {
    const [pacienteData] = await pool.query(
      'SELECT id_paciente, id_odontologo FROM pacientes WHERE id_usuario = ?',
      [id_usuario_paciente]
    );

    if (pacienteData.length === 0) {
      return res.status(404).json({ success: false, error: 'Paciente no encontrado' });
    }

    const { id_odontologo, id_paciente } = pacienteData[0];

    const [horarios] = await pool.query(
      'SELECT dia, hora_inicio, hora_fin, descanso_inicio, descanso_fin FROM horarios_odontologos WHERE id_odontologo = ?',
      [id_odontologo]
    );

    let citasReservadas = [];
    if (fecha) {
      const [citas] = await pool.query(
        `SELECT DATE_FORMAT(fecha_hora, '%H:%i') as hora
         FROM citas
         WHERE id_paciente IN (SELECT id_paciente FROM pacientes WHERE id_odontologo = ?)
         AND DATE(fecha_hora) = ?
         AND estado != 'cancelada'`,
        [id_odontologo, fecha]
      );
      citasReservadas = citas.map(c => c.hora);
    }

    res.json({ success: true, horarios, citasReservadas, id_odontologo });

  } catch (error) {
    console.error('Error al obtener horarios disponibles:', error);
    res.status(500).json({ success: false, error: 'Error al obtener horarios disponibles' });
  }
});

module.exports = router;