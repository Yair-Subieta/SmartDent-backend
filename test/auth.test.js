// tests/auth.test.js
const request = require('supertest');
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

// ─── Mock de la base de datos ───────────────────────────────────────────────
// Evita que los tests toquen la BD real
jest.mock('../config/database', () => ({
  pool: {
    execute: jest.fn(),
    query: jest.fn(),
  },
}));

const { pool } = require('../config/database');
const authRoutes = require('../routes/auth');

// ─── App de prueba ───────────────────────────────────────────────────────────
const app = express();
app.use(express.json());
app.use('/api/auth', authRoutes);

// ─── Variable de entorno para JWT ────────────────────────────────────────────
process.env.JWT_SECRET = 'test_secret_key';

// ─────────────────────────────────────────────────────────────────────────────
describe('POST /api/auth/login', () => {

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('✅ Login exitoso con credenciales correctas', async () => {
    const hashedPassword = await bcrypt.hash('password123', 10);

    // Simula que la BD devuelve un usuario
    pool.execute.mockResolvedValueOnce([[{
      id_usuario: 1,
      nombre_completo: 'Dr. Juan Pérez',
      correo: 'juan@test.com',
      celular: '70000001',
      rol: 'odontologo',
      contraseña: hashedPassword,
    }]]);

    const res = await request(app)
      .post('/api/auth/login')
      .send({ correo: 'juan@test.com', contraseña: 'password123' });

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.token).toBeDefined();
    expect(res.body.user.correo).toBe('juan@test.com');
    expect(res.body.user.contraseña).toBeUndefined(); // No debe exponer la contraseña
  });

  test('❌ Login falla si faltan campos', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ correo: 'juan@test.com' }); // falta contraseña

    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe('Correo y contraseña son requeridos');
  });

  test('❌ Login falla si el usuario no existe', async () => {
    pool.execute.mockResolvedValueOnce([[]]); // BD devuelve vacío

    const res = await request(app)
      .post('/api/auth/login')
      .send({ correo: 'noexiste@test.com', contraseña: '12345' });

    expect(res.statusCode).toBe(401);
    expect(res.body.error).toBe('Usuario no encontrado o inactivo');
  });

  test('❌ Login falla con contraseña incorrecta', async () => {
    const hashedPassword = await bcrypt.hash('password123', 10);

    pool.execute.mockResolvedValueOnce([[{
      id_usuario: 1,
      correo: 'juan@test.com',
      contraseña: hashedPassword,
      rol: 'odontologo',
    }]]);

    const res = await request(app)
      .post('/api/auth/login')
      .send({ correo: 'juan@test.com', contraseña: 'contraseña_mala' });

    expect(res.statusCode).toBe(401);
    expect(res.body.error).toBe('Contraseña incorrecta');
  });

  test('❌ Login falla si la BD lanza un error', async () => {
    pool.execute.mockRejectedValueOnce(new Error('DB connection failed'));

    const res = await request(app)
      .post('/api/auth/login')
      .send({ correo: 'juan@test.com', contraseña: 'password123' });

    expect(res.statusCode).toBe(500);
    expect(res.body.error).toBe('Error interno del servidor');
  });

});

// ─────────────────────────────────────────────────────────────────────────────
describe('POST /api/auth/register', () => {

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('✅ Registro exitoso de un odontólogo', async () => {
    pool.execute
      .mockResolvedValueOnce([[]])          // correo no existe
      .mockResolvedValueOnce([{ insertId: 5 }]); // INSERT usuario

    const res = await request(app)
      .post('/api/auth/register')
      .send({
        nombre_completo: 'Dra. Ana López',
        correo: 'ana@test.com',
        celular: '70000002',
        contraseña: 'segura123',
        rol: 'odontologo',
      });

    expect(res.statusCode).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.user.correo).toBe('ana@test.com');
  });

  test('✅ Registro exitoso de paciente con odontólogo asignado', async () => {
    pool.execute
      .mockResolvedValueOnce([[]])                   // correo no existe
      .mockResolvedValueOnce([{ insertId: 10 }])     // INSERT usuario
      .mockResolvedValueOnce([{}]);                  // INSERT paciente

    const res = await request(app)
      .post('/api/auth/register')
      .send({
        nombre_completo: 'Carlos Mamani',
        correo: 'carlos@test.com',
        celular: '70000003',
        contraseña: 'mipass123',
        rol: 'paciente',
        id_odontologo: 1,
      });

    expect(res.statusCode).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.user.rol).toBe('paciente');
  });

  test('❌ Registro falla si faltan campos obligatorios', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ correo: 'test@test.com', contraseña: '123' }); // faltan campos

    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe('Todos los campos son requeridos');
  });

  test('❌ Registro falla con rol inválido', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({
        nombre_completo: 'Test User',
        correo: 'test@test.com',
        celular: '70000000',
        contraseña: '123456',
        rol: 'admin', // rol no permitido
      });

    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe('Rol inválido');
  });

  test('❌ Registro falla si el correo ya está registrado', async () => {
    pool.execute.mockResolvedValueOnce([[{ id_usuario: 1 }]]); // correo ya existe

    const res = await request(app)
      .post('/api/auth/register')
      .send({
        nombre_completo: 'Otro User',
        correo: 'existe@test.com',
        celular: '70000005',
        contraseña: 'pass123',
        rol: 'odontologo',
      });

    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe('El correo ya está registrado');
  });

});

// ─────────────────────────────────────────────────────────────────────────────
describe('GET /api/auth/odontologos', () => {

  test('✅ Retorna lista de odontólogos activos', async () => {
    pool.execute.mockResolvedValueOnce([[
      { id_usuario: 1, nombre_completo: 'Dr. Juan Pérez' },
      { id_usuario: 2, nombre_completo: 'Dra. Ana López' },
    ]]);

    const res = await request(app).get('/api/auth/odontologos');

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.odontologos).toHaveLength(2);
  });

  test('✅ Retorna lista vacía si no hay odontólogos', async () => {
    pool.execute.mockResolvedValueOnce([[]]);

    const res = await request(app).get('/api/auth/odontologos');

    expect(res.statusCode).toBe(200);
    expect(res.body.odontologos).toHaveLength(0);
  });

});