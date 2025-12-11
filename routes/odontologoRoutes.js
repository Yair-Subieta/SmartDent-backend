// routes/odontologoRoutes.js
const express = require('express');
const router = express.Router();
const { pool } = require('../config/database');

// Obtener estadísticas del dashboard para un odontólogo específico
router.get('/dashboard-stats/:id_odontologo', async (req, res) => {
  const { id_odontologo } = req.params;

  try {
    // 1. Estadísticas de PACIENTES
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

    // 2. Estadísticas de CITAS
    const citasQuery = `
      SELECT 
        SUM(CASE WHEN DATE(c.fecha_hora) = CURDATE() THEN 1 ELSE 0 END) as citas_hoy,
        SUM(CASE WHEN c.estado = 'pendiente' THEN 1 ELSE 0 END) as pendientes,
        SUM(CASE WHEN c.estado = 'completada' THEN 1 ELSE 0 END) as completadas
      FROM citas c
      INNER JOIN pacientes p ON c.id_paciente = p.id_paciente
      WHERE p.id_odontologo = ?
    `;

    // 3. Estadísticas de DIAGNÓSTICOS
    const diagnosticosQuery = `
      SELECT 
        COUNT(*) as total
      FROM diagnosticos
      WHERE id_odontologo = ?
    `;

    // Ejecutar consultas
    const [pacientesResult] = await pool.query(pacientesQuery, [id_odontologo]);
    const [citasResult] = await pool.query(citasQuery, [id_odontologo]);
    const [diagnosticosResult] = await pool.query(diagnosticosQuery, [id_odontologo]);

    // Estructurar la respuesta
    const stats = {
      pacientes: {
        total: pacientesResult[0]?.total || 0,
        nuevos: pacientesResult[0]?.nuevos_mes || 0,
        activos: pacientesResult[0]?.activos || 0
      },
      citas: {
        hoy: citasResult[0]?.citas_hoy || 0,
        pendientes: citasResult[0]?.pendientes || 0,
        completadas: citasResult[0]?.completadas || 0
      },
      historiales: {
        total: diagnosticosResult[0]?.total || 0,
        completados: diagnosticosResult[0]?.total || 0,
        pendientes: 0
      }
    };

    res.json({
      success: true,
      stats
    });

  } catch (error) {
    console.error('Error al obtener estadísticas:', error);
    res.status(500).json({
      success: false,
      error: 'Error al obtener estadísticas del dashboard'
    });
  }
});

// Obtener lista de pacientes de un odontólogo
router.get('/pacientes/:id_odontologo', async (req, res) => {
  const { id_odontologo } = req.params;

  try {
    const query = `
      SELECT 
        u.id_usuario,
        p.id_paciente,
        u.nombre_completo,
        u.correo,
        u.celular,
        u.fecha_registro,
        DATE_FORMAT(u.fecha_registro, '%d/%m/%Y') as fecha_registro_formateada
      FROM usuarios u
      INNER JOIN pacientes p ON u.id_usuario = p.id_usuario
      WHERE u.rol = 'paciente' 
      AND p.id_odontologo = ?
      ORDER BY u.fecha_registro DESC
    `;

    const [pacientes] = await pool.query(query, [id_odontologo]);

    res.json({
      success: true,
      pacientes
    });

  } catch (error) {
    console.error('Error al obtener pacientes:', error);
    res.status(500).json({
      success: false,
      error: 'Error al obtener lista de pacientes'
    });
  }
});

// ===== NUEVAS RUTAS PARA CITAS ===== 

// Obtener todas las citas de un odontólogo
router.get('/citas/:id_odontologo', async (req, res) => {
  const { id_odontologo } = req.params;

  try {
    const query = `
      SELECT 
        c.id_cita,
        c.fecha_hora,
        c.motivo,
        c.estado,
        c.id_paciente,
        u.nombre_completo as paciente_nombre,
        u.celular as paciente_celular,
        u.correo as paciente_correo
      FROM citas c
      INNER JOIN pacientes p ON c.id_paciente = p.id_paciente
      INNER JOIN usuarios u ON p.id_usuario = u.id_usuario
      WHERE p.id_odontologo = ?
      ORDER BY c.fecha_hora DESC
    `;

    const [citas] = await pool.query(query, [id_odontologo]);

    res.json({
      success: true,
      citas
    });

  } catch (error) {
    console.error('Error al obtener citas:', error);
    res.status(500).json({
      success: false,
      error: 'Error al obtener las citas'
    });
  }
});

// Actualizar estado de una cita
router.put('/citas/:id_cita/estado', async (req, res) => {
  const { id_cita } = req.params;
  const { estado } = req.body;

  try {
    // Validar estado
    const estadosValidos = ['pendiente', 'completada', 'cancelada'];
    if (!estadosValidos.includes(estado)) {
      return res.status(400).json({
        success: false,
        error: 'Estado no válido'
      });
    }

    const query = 'UPDATE citas SET estado = ? WHERE id_cita = ?';
    const [result] = await pool.query(query, [estado, id_cita]);

    if (result.affectedRows === 0) {
      return res.status(404).json({
        success: false,
        error: 'Cita no encontrada'
      });
    }

    res.json({
      success: true,
      message: 'Estado de la cita actualizado correctamente'
    });

  } catch (error) {
    console.error('Error al actualizar estado de cita:', error);
    res.status(500).json({
      success: false,
      error: 'Error al actualizar el estado de la cita'
    });
  }
});

// ===== RUTAS PARA DIAGNÓSTICOS =====

// Obtener todos los diagnósticos del odontólogo
router.get('/diagnosticos/:id_odontologo', async (req, res) => {
  const { id_odontologo } = req.params;

  try {
    const query = `
      SELECT 
        d.id_diagnostico,
        d.diagnostico,
        d.tratamiento,
        d.fecha,
        DATE_FORMAT(d.fecha, '%d/%m/%Y') as fecha_formateada,
        d.id_paciente,
        u.nombre_completo as paciente_nombre,
        u.celular as paciente_celular
      FROM diagnosticos d
      INNER JOIN pacientes p ON d.id_paciente = p.id_paciente
      INNER JOIN usuarios u ON p.id_usuario = u.id_usuario
      WHERE d.id_odontologo = ?
      ORDER BY d.fecha DESC
    `;

    const [diagnosticos] = await pool.query(query, [id_odontologo]);

    res.json({
      success: true,
      diagnosticos
    });

  } catch (error) {
    console.error('Error al obtener diagnósticos:', error);
    res.status(500).json({
      success: false,
      error: 'Error al obtener los diagnósticos'
    });
  }
});

// Crear nuevo diagnóstico - CORREGIDO
router.post('/diagnosticos', async (req, res) => {
  const { id_usuario_paciente, id_odontologo, diagnostico, tratamiento } = req.body;

  console.log('📝 Recibiendo solicitud para crear diagnóstico:');
  console.log('   - id_usuario_paciente:', id_usuario_paciente);
  console.log('   - id_odontologo:', id_odontologo);
  console.log('   - diagnostico:', diagnostico?.substring(0, 50) + '...');
  console.log('   - tratamiento:', tratamiento?.substring(0, 50) + '...');

  try {
    // Validar que todos los campos estén presentes
    if (!id_usuario_paciente || !id_odontologo || !diagnostico || !tratamiento) {
      return res.status(400).json({
        success: false,
        message: 'Faltan campos requeridos'
      });
    }

    // Primero, obtener el id_paciente a partir del id_usuario
    const [pacienteResult] = await pool.query(
      'SELECT id_paciente FROM pacientes WHERE id_usuario = ? AND id_odontologo = ?',
      [id_usuario_paciente, id_odontologo]
    );

    console.log('🔍 Resultado de búsqueda de paciente:', pacienteResult);

    if (pacienteResult.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Paciente no encontrado o no pertenece a este odontólogo'
      });
    }

    const id_paciente = pacienteResult[0].id_paciente;
    const fecha = new Date().toISOString().split('T')[0]; // YYYY-MM-DD

    console.log('✅ Insertando diagnóstico con id_paciente:', id_paciente);

    await pool.execute(
      'INSERT INTO diagnosticos (id_paciente, id_odontologo, fecha, diagnostico, tratamiento) VALUES (?, ?, ?, ?, ?)',
      [id_paciente, id_odontologo, fecha, diagnostico, tratamiento]
    );

    console.log('✅ Diagnóstico creado exitosamente');

    res.json({
      success: true,
      message: 'Diagnóstico creado exitosamente'
    });

  } catch (error) {
    console.error('❌ Error al crear diagnóstico:', error);
    res.status(500).json({
      success: false,
      message: 'Error al crear el diagnóstico',
      error: error.message
    });
  }
});

// ===== RUTAS PARA CONFIGURACIÓN DE HORARIOS =====

// Obtener horarios configurados del odontólogo
router.get('/configuracion/horarios/:id_odontologo', async (req, res) => {
  const { id_odontologo } = req.params;

  try {
    const query = `
      SELECT 
        id,
        dia,
        hora_inicio,
        hora_fin,
        descanso_inicio,
        descanso_fin
      FROM horarios_odontologos
      WHERE id_odontologo = ?
      ORDER BY FIELD(dia, 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo')
    `;

    const [horarios] = await pool.query(query, [id_odontologo]);

    res.json({
      success: true,
      horarios
    });

  } catch (error) {
    console.error('Error al obtener horarios:', error);
    res.status(500).json({
      success: false,
      error: 'Error al obtener los horarios configurados'
    });
  }
});

// Guardar/Actualizar configuración de horarios
router.post('/configuracion/horarios/:id_odontologo', async (req, res) => {
  const { id_odontologo } = req.params;
  const { horarios } = req.body;

  console.log('📅 Guardando horarios para odontólogo:', id_odontologo);
  console.log('   - Horarios recibidos:', horarios);

  try {
    // Iniciar transacción
    await pool.query('START TRANSACTION');

    // Eliminar horarios existentes
    await pool.query('DELETE FROM horarios_odontologos WHERE id_odontologo = ?', [id_odontologo]);

    // Insertar nuevos horarios
    if (horarios && horarios.length > 0) {
      const values = horarios.map(h => [
        id_odontologo,
        h.dia,
        h.hora_inicio,
        h.hora_fin,
        h.descanso_inicio,
        h.descanso_fin
      ]);

      const placeholders = horarios.map(() => '(?, ?, ?, ?, ?, ?)').join(', ');
      const flatValues = values.flat();

      await pool.query(
        `INSERT INTO horarios_odontologos 
         (id_odontologo, dia, hora_inicio, hora_fin, descanso_inicio, descanso_fin) 
         VALUES ${placeholders}`,
        flatValues
      );
    }

    // Confirmar transacción
    await pool.query('COMMIT');

    console.log('✅ Horarios guardados exitosamente');

    res.json({
      success: true,
      message: 'Configuración de horarios guardada exitosamente'
    });

  } catch (error) {
    // Revertir transacción en caso de error
    await pool.query('ROLLBACK');
    console.error('❌ Error al guardar horarios:', error);
    res.status(500).json({
      success: false,
      message: 'Error al guardar la configuración de horarios',
      error: error.message
    });
  }
});

// ===== RUTA PARA OBTENER HORARIOS DISPONIBLES (para pacientes) =====

// Obtener horarios disponibles del odontólogo de un paciente
router.get('/horarios-disponibles/:id_usuario_paciente', async (req, res) => {
  const { id_usuario_paciente } = req.params;
  const { fecha } = req.query; // Formato: YYYY-MM-DD

  try {
    // Obtener el odontólogo del paciente usando id_usuario
    const [pacienteData] = await pool.query(
      'SELECT id_paciente, id_odontologo FROM pacientes WHERE id_usuario = ?',
      [id_usuario_paciente]
    );

    if (pacienteData.length === 0) {
      return res.status(404).json({
        success: false,
        error: 'Paciente no encontrado'
      });
    }

    const id_odontologo = pacienteData[0].id_odontologo;
    const id_paciente = pacienteData[0].id_paciente;

    // Obtener configuración de horarios del odontólogo
    const [horarios] = await pool.query(
      'SELECT dia, hora_inicio, hora_fin, descanso_inicio, descanso_fin FROM horarios_odontologos WHERE id_odontologo = ?',
      [id_odontologo]
    );

    // Obtener citas ya reservadas para esa fecha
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

    res.json({
      success: true,
      horarios,
      citasReservadas,
      id_odontologo
    });

  } catch (error) {
    console.error('Error al obtener horarios disponibles:', error);
    res.status(500).json({
      success: false,
      error: 'Error al obtener horarios disponibles'
    });
  }
});

module.exports = router;