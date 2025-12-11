// routes/chatRoutes.js
const express = require('express');
const router = express.Router();
const { pool } = require('../config/database');
const ollamaService = require('../services/ollamaService');

// Obtener contexto del paciente para el chat
router.get('/contexto/:id_usuario_paciente', async (req, res) => {
  const { id_usuario_paciente } = req.params;

  try {
    console.log('🔍 Obteniendo contexto para usuario:', id_usuario_paciente);

    // Obtener información del paciente
    const [pacienteInfo] = await pool.query(
      `SELECT 
        u.nombre_completo as nombre_paciente,
        u.id_usuario,
        p.id_paciente,
        p.id_odontologo
      FROM usuarios u
      INNER JOIN pacientes p ON u.id_usuario = p.id_usuario
      WHERE u.id_usuario = ? AND u.rol = 'paciente'`,
      [id_usuario_paciente]
    );

    if (pacienteInfo.length === 0) {
      console.log('❌ Paciente no encontrado');
      return res.status(404).json({
        success: false,
        error: 'Paciente no encontrado'
      });
    }

    console.log('✅ Paciente encontrado:', pacienteInfo[0].nombre_paciente);

    const id_odontologo = pacienteInfo[0].id_odontologo;

    // Obtener información del odontólogo
    const [odontologoInfo] = await pool.query(
      `SELECT 
        u.nombre_completo as nombre_odontologo,
        u.correo as email_odontologo,
        u.celular as celular_odontologo
      FROM usuarios u
      WHERE u.id_usuario = ? AND u.rol = 'odontologo'`,
      [id_odontologo]
    );

    if (odontologoInfo.length === 0) {
      console.log('❌ Odontólogo no encontrado');
      return res.status(404).json({
        success: false,
        error: 'Odontólogo no encontrado'
      });
    }

    console.log('✅ Odontólogo encontrado:', odontologoInfo[0].nombre_odontologo);

    // Obtener horarios del odontólogo
    const [horarios] = await pool.query(
      `SELECT dia, hora_inicio, hora_fin, descanso_inicio, descanso_fin 
       FROM horarios_odontologos 
       WHERE id_odontologo = ?
       ORDER BY FIELD(dia, 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo')`,
      [id_odontologo]
    );

    console.log('✅ Horarios encontrados:', horarios.length);

    // Obtener citas pendientes del paciente
    const [citas] = await pool.query(
      `SELECT 
        c.id_cita,
        DATE_FORMAT(c.fecha_hora, '%d/%m/%Y') as fecha_formateada,
        DATE_FORMAT(c.fecha_hora, '%H:%i') as hora,
        c.motivo,
        c.estado
      FROM citas c
      WHERE c.id_paciente = ? 
      AND c.estado = 'pendiente'
      AND c.fecha_hora >= NOW()
      ORDER BY c.fecha_hora ASC`,
      [pacienteInfo[0].id_paciente]
    );

    console.log('✅ Citas pendientes encontradas:', citas.length);

    const contexto = {
      nombrePaciente: pacienteInfo[0].nombre_paciente,
      nombreOdontologo: odontologoInfo[0].nombre_odontologo,
      emailOdontologo: odontologoInfo[0].email_odontologo,
      celularOdontologo: odontologoInfo[0].celular_odontologo,
      horarios: horarios,
      citasPendientes: citas
    };

    res.json({
      success: true,
      contexto
    });

  } catch (error) {
    console.error('❌ Error al obtener contexto:', error);
    res.status(500).json({
      success: false,
      error: 'Error al obtener contexto del chat',
      detalle: error.message
    });
  }
});

// Enviar mensaje al chat
router.post('/mensaje', async (req, res) => {
  const { id_usuario_paciente, mensaje, historial = [] } = req.body;

  try {
    console.log('📨 Mensaje recibido:', mensaje);
    console.log('👤 Usuario:', id_usuario_paciente);

    // Obtener información del paciente directamente
    const [pacienteInfo] = await pool.query(
      `SELECT 
        u.nombre_completo as nombre_paciente,
        u.id_usuario,
        p.id_paciente,
        p.id_odontologo
      FROM usuarios u
      INNER JOIN pacientes p ON u.id_usuario = p.id_usuario
      WHERE u.id_usuario = ? AND u.rol = 'paciente'`,
      [id_usuario_paciente]
    );

    if (pacienteInfo.length === 0) {
      return res.status(404).json({
        success: false,
        error: 'Paciente no encontrado'
      });
    }

    const id_odontologo = pacienteInfo[0].id_odontologo;

    // Obtener información del odontólogo
    const [odontologoInfo] = await pool.query(
      `SELECT 
        u.nombre_completo as nombre_odontologo,
        u.correo as email_odontologo,
        u.celular as celular_odontologo
      FROM usuarios u
      WHERE u.id_usuario = ? AND u.rol = 'odontologo'`,
      [id_odontologo]
    );

    if (odontologoInfo.length === 0) {
      return res.status(404).json({
        success: false,
        error: 'Odontólogo no encontrado'
      });
    }

    // Obtener horarios del odontólogo
    const [horarios] = await pool.query(
      `SELECT dia, hora_inicio, hora_fin, descanso_inicio, descanso_fin 
       FROM horarios_odontologos 
       WHERE id_odontologo = ?
       ORDER BY FIELD(dia, 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo')`,
      [id_odontologo]
    );

    // Obtener citas pendientes
    const [citas] = await pool.query(
      `SELECT 
        c.id_cita,
        DATE_FORMAT(c.fecha_hora, '%d/%m/%Y') as fecha_formateada,
        DATE_FORMAT(c.fecha_hora, '%H:%i') as hora,
        c.motivo,
        c.estado
      FROM citas c
      WHERE c.id_paciente = ? 
      AND c.estado = 'pendiente'
      AND c.fecha_hora >= NOW()
      ORDER BY c.fecha_hora ASC`,
      [pacienteInfo[0].id_paciente]
    );

    const contexto = {
      nombrePaciente: pacienteInfo[0].nombre_paciente,
      nombreOdontologo: odontologoInfo[0].nombre_odontologo,
      emailOdontologo: odontologoInfo[0].email_odontologo,
      celularOdontologo: odontologoInfo[0].celular_odontologo,
      horarios: horarios,
      citasPendientes: citas
    };

    // Construir el system prompt con el contexto
    const systemPrompt = ollamaService.buildSystemPrompt(contexto);

    // Agregar el nuevo mensaje al historial
    const messages = [
      ...historial,
      { role: 'user', content: mensaje }
    ];

    console.log('🤖 Generando respuesta con Ollama...');

    // Generar respuesta con Ollama
    const respuesta = await ollamaService.chat(messages, systemPrompt);

    console.log('✅ Respuesta generada:', respuesta.substring(0, 100) + '...');

    res.json({
      success: true,
      respuesta: respuesta.trim(),
      contexto: contexto
    });

  } catch (error) {
    console.error('❌ Error al procesar mensaje:', error);
    res.status(500).json({
      success: false,
      error: 'Error al procesar el mensaje',
      detalle: error.message
    });
  }
});

module.exports = router;