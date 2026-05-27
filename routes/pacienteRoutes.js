// routes/pacienteRoutes.js
const express = require('express');
const router = express.Router();
const { pool } = require('../config/database');
const { authenticateToken, authorizeRole } = require('../middleware/auth');

// Obtener información del odontólogo del paciente
router.get('/mi-odontologo/:id_paciente', authenticateToken, authorizeRole(['paciente']), async (req, res) => {
  const { id_paciente } = req.params;

  if (req.user.id != id_paciente) {
    return res.status(403).json({ success: false, error: 'No tienes acceso a esta información' });
  }

  try {
    const query = `
      SELECT 
        u.id_usuario,
        u.nombre_completo,
        u.correo,
        u.celular
      FROM usuarios u
      INNER JOIN pacientes p ON u.id_usuario = p.id_odontologo
      WHERE p.id_usuario = ?
      LIMIT 1
    `;

    const [odontologos] = await pool.query(query, [id_paciente]);

    if (odontologos.length === 0) {
      return res.json({
        success: true,
        odontologo: null
      });
    }

    res.json({
      success: true,
      odontologo: odontologos[0]
    });

  } catch (error) {
    console.error('Error al obtener odontólogo:', error);
    res.status(500).json({
      success: false,
      error: 'Error al obtener información del odontólogo'
    });
  }
});

// Obtener citas del paciente
router.get('/mis-citas/:id_paciente', authenticateToken, authorizeRole(['paciente']), async (req, res) => {
  const { id_paciente } = req.params;

  if (req.user.id != id_paciente) {
    return res.status(403).json({ success: false, error: 'No tienes acceso a estas citas' });
  }

  try {
    const query = `
      SELECT 
        c.id_cita,
        c.fecha_hora,
        c.motivo,
        c.estado,
        DATE_FORMAT(c.fecha_hora, '%d/%m/%Y %H:%i') as fecha_formateada,
        u.nombre_completo as nombre_odontologo
      FROM citas c
      INNER JOIN pacientes p ON c.id_paciente = p.id_paciente
      INNER JOIN usuarios u ON p.id_odontologo = u.id_usuario
      WHERE p.id_usuario = ?
      ORDER BY c.fecha_hora DESC
    `;

    const [citas] = await pool.query(query, [id_paciente]);

    const ahora = new Date();
    const programadas = citas.filter(c => new Date(c.fecha_hora) > ahora && c.estado === 'pendiente').length;
    const completadas = citas.filter(c => c.estado === 'completada').length;
    const proximaCita = citas.find(c => new Date(c.fecha_hora) > ahora && c.estado === 'pendiente');

    res.json({
      success: true,
      citas,
      stats: {
        programadas,
        completadas,
        proxima: proximaCita ? proximaCita.fecha_formateada : 'No hay citas'
      }
    });

  } catch (error) {
    console.error('Error al obtener citas:', error);
    res.json({
      success: true,
      citas: [],
      stats: {
        programadas: 0,
        completadas: 0,
        proxima: 'No hay citas'
      }
    });
  }
});

// Obtener diagnósticos del paciente
router.get('/mis-diagnosticos/:id_paciente', authenticateToken, authorizeRole(['paciente']), async (req, res) => {
  const { id_paciente } = req.params;

  if (req.user.id != id_paciente) {
    return res.status(403).json({ success: false, error: 'No tienes acceso a estos diagnósticos' });
  }

  try {
    const query = `
      SELECT 
        d.id_diagnostico,
        d.diagnostico,
        d.tratamiento,
        d.fecha,
        DATE_FORMAT(d.fecha, '%d/%m/%Y') as fecha_formateada,
        u.nombre_completo as nombre_odontologo
      FROM diagnosticos d
      INNER JOIN pacientes p ON d.id_paciente = p.id_paciente
      INNER JOIN usuarios u ON d.id_odontologo = u.id_usuario
      WHERE p.id_usuario = ?
      ORDER BY d.fecha DESC
    `;

    const [diagnosticos] = await pool.query(query, [id_paciente]);

    const total = diagnosticos.length;

    res.json({
      success: true,
      diagnosticos,
      stats: {
        total,
        recientes: diagnosticos.slice(0, 3).length
      }
    });

  } catch (error) {
    console.error('Error al obtener diagnósticos:', error);
    res.json({
      success: true,
      diagnosticos: [],
      stats: {
        total: 0,
        recientes: 0
      }
    });
  }
});

// Crear nueva cita - CORREGIDO ✅
router.post('/reservarcita', authenticateToken, authorizeRole(['paciente']), async (req, res) => {
  const { id_paciente, fecha_hora, motivo } = req.body;

  if (req.user.id != id_paciente) {
    return res.status(403).json({ success: false, error: 'No puedes reservar citas para otro paciente' });
  }

  try {
    console.log('📅 Reservando cita:', { id_paciente, fecha_hora, motivo });

    const [pacienteData] = await pool.query(
      'SELECT id_paciente, id_odontologo FROM pacientes WHERE id_usuario = ?',
      [id_paciente]
    );

    if (pacienteData.length === 0) {
      return res.status(404).json({
        success: false,
        error: 'Paciente no encontrado'
      });
    }

    const idPacienteTabla = pacienteData[0].id_paciente;
    const idOdontologo = pacienteData[0].id_odontologo;

    // ✅ SOLUCIÓN: Separar fecha y hora SIN usar new Date()
    // El frontend envía: "2025-12-08T09:00" (formato ISO local)
    const [fecha, hora] = fecha_hora.split('T');
    const horaCompleta = hora.includes(':') ? `${hora}:00` : hora; // Agregar segundos si falta

    console.log('✅ Datos a guardar:', {
      fecha,           // "2025-12-08"
      hora: horaCompleta,  // "09:00:00"
      fecha_hora       // "2025-12-08T09:00" (se guarda tal cual)
    });

    await pool.execute(
      `INSERT INTO citas (id_paciente, id_odontologo, fecha, hora, fecha_hora, motivo, estado) 
       VALUES (?, ?, ?, ?, ?, ?, 'pendiente')`,
      [idPacienteTabla, idOdontologo, fecha, horaCompleta, fecha_hora, motivo]
    );

    console.log('✅ Cita guardada exitosamente');

    res.json({
      success: true,
      message: 'Cita reservada exitosamente'
    });

  } catch (error) {
    console.error('❌ Error al reservar cita:', error);
    res.status(500).json({
      success: false,
      error: 'Error al reservar la cita',
      detalle: error.message
    });
  }
});

module.exports = router;