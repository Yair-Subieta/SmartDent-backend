// tests/paciente.test.js
const request = require('supertest');
const express = require('express');

jest.mock('../config/database', () => ({
  pool: {
    execute: jest.fn(),
    query: jest.fn(),
  },
}));

const { pool } = require('../config/database');
const pacienteRoutes = require('../routes/pacienteRoutes');

const app = express();
app.use(express.json());
app.use('/api/paciente', pacienteRoutes);

// ─────────────────────────────────────────────────────────────────────────────
describe('GET /api/paciente/mi-odontologo/:id_paciente', () => {

  beforeEach(() => jest.clearAllMocks());

  test('✅ Retorna el odontólogo del paciente', async () => {
    pool.query.mockResolvedValueOnce([[{
      id_usuario: 1,
      nombre_completo: 'Dr. Juan Pérez',
      correo: 'juan@test.com',
      celular: '70000001',
    }]]);

    const res = await request(app).get('/api/paciente/mi-odontologo/5');

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.odontologo.nombre_completo).toBe('Dr. Juan Pérez');
  });

  test('✅ Retorna null si el paciente no tiene odontólogo asignado', async () => {
    pool.query.mockResolvedValueOnce([[]]);

    const res = await request(app).get('/api/paciente/mi-odontologo/99');

    expect(res.statusCode).toBe(200);
    expect(res.body.odontologo).toBeNull();
  });

});

// ─────────────────────────────────────────────────────────────────────────────
describe('GET /api/paciente/mis-citas/:id_paciente', () => {

  beforeEach(() => jest.clearAllMocks());

  test('✅ Retorna citas con estadísticas correctas', async () => {
    const ahora = new Date();
    const futuro = new Date(ahora.getTime() + 86400000).toISOString(); // mañana

    pool.query.mockResolvedValueOnce([[
      { id_cita: 1, fecha_hora: futuro, motivo: 'Limpieza', estado: 'pendiente', fecha_formateada: '23/04/2026 10:00', nombre_odontologo: 'Dr. Juan' },
      { id_cita: 2, fecha_hora: '2024-01-01T10:00:00', motivo: 'Revisión', estado: 'completada', fecha_formateada: '01/01/2024 10:00', nombre_odontologo: 'Dr. Juan' },
    ]]);

    const res = await request(app).get('/api/paciente/mis-citas/5');

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.citas).toHaveLength(2);
    expect(res.body.stats.programadas).toBe(1);
    expect(res.body.stats.completadas).toBe(1);
  });

  test('✅ Retorna lista vacía si el paciente no tiene citas', async () => {
    pool.query.mockResolvedValueOnce([[]]);

    const res = await request(app).get('/api/paciente/mis-citas/5');

    expect(res.statusCode).toBe(200);
    expect(res.body.citas).toHaveLength(0);
    expect(res.body.stats.programadas).toBe(0);
  });

});

// ─────────────────────────────────────────────────────────────────────────────
describe('GET /api/paciente/mis-diagnosticos/:id_paciente', () => {

  beforeEach(() => jest.clearAllMocks());

  test('✅ Retorna diagnósticos con estadísticas', async () => {
    pool.query.mockResolvedValueOnce([[
      { id_diagnostico: 1, diagnostico: 'Caries', tratamiento: 'Empaste', fecha: '2024-01-10', fecha_formateada: '10/01/2024', nombre_odontologo: 'Dr. Juan' },
      { id_diagnostico: 2, diagnostico: 'Gingivitis', tratamiento: 'Limpieza', fecha: '2024-02-15', fecha_formateada: '15/02/2024', nombre_odontologo: 'Dr. Juan' },
    ]]);

    const res = await request(app).get('/api/paciente/mis-diagnosticos/5');

    expect(res.statusCode).toBe(200);
    expect(res.body.diagnosticos).toHaveLength(2);
    expect(res.body.stats.total).toBe(2);
  });

  test('✅ Retorna vacío si no hay diagnósticos', async () => {
    pool.query.mockResolvedValueOnce([[]]);

    const res = await request(app).get('/api/paciente/mis-diagnosticos/5');

    expect(res.statusCode).toBe(200);
    expect(res.body.diagnosticos).toHaveLength(0);
    expect(res.body.stats.total).toBe(0);
  });

});

// ─────────────────────────────────────────────────────────────────────────────
describe('POST /api/paciente/reservar-cita', () => {

  beforeEach(() => jest.clearAllMocks());

  test('✅ Reserva una cita exitosamente', async () => {
    pool.query.mockResolvedValueOnce([[{ id_paciente: 3, id_odontologo: 1 }]]);
    pool.execute.mockResolvedValueOnce([{}]);

    const res = await request(app)
      .post('/api/paciente/reservar-cita')
      .send({
        id_paciente: 5,
        fecha_hora: '2026-12-08T09:00',
        motivo: 'Control mensual',
      });

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toBe('Cita reservada exitosamente');
  });

  test('❌ Falla si el paciente no existe en la BD', async () => {
    pool.query.mockResolvedValueOnce([[]]); // paciente no encontrado

    const res = await request(app)
      .post('/api/paciente/reservar-cita')
      .send({
        id_paciente: 999,
        fecha_hora: '2026-12-08T09:00',
        motivo: 'Control',
      });

    expect(res.statusCode).toBe(404);
    expect(res.body.error).toBe('Paciente no encontrado');
  });

  test('❌ Falla si la BD lanza un error al guardar', async () => {
    pool.query.mockResolvedValueOnce([[{ id_paciente: 3, id_odontologo: 1 }]]);
    pool.execute.mockRejectedValueOnce(new Error('BD error'));

    const res = await request(app)
      .post('/api/paciente/reservar-cita')
      .send({
        id_paciente: 5,
        fecha_hora: '2026-12-08T09:00',
        motivo: 'Control',
      });

    expect(res.statusCode).toBe(500);
    expect(res.body.success).toBe(false);
  });

});