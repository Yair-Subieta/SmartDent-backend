// tests/middleware.test.js
const jwt = require('jsonwebtoken');
const { authenticateToken, authorizeRole } = require('../middleware/auth');

process.env.JWT_SECRET = 'test_secret_key';

// ─── Helpers para simular req/res/next de Express ────────────────────────────
const mockResponse = () => {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
};

const mockRequest = (headers = {}, user = null) => ({
  headers,
  user,
});

// ─────────────────────────────────────────────────────────────────────────────
describe('Middleware: authenticateToken', () => {

  test('✅ Permite el acceso con token válido', () => {
    const token = jwt.sign({ id: 1, rol: 'odontologo' }, process.env.JWT_SECRET);
    const req = mockRequest({ authorization: `Bearer ${token}` });
    const res = mockResponse();
    const next = jest.fn();

    authenticateToken(req, res, next);

    expect(next).toHaveBeenCalled();         // pasó al siguiente middleware
    expect(req.user).toBeDefined();
    expect(req.user.rol).toBe('odontologo');
    expect(res.status).not.toHaveBeenCalled();
  });

  test('❌ Rechaza la petición si no hay token', () => {
    const req = mockRequest({});             // sin header Authorization
    const res = mockResponse();
    const next = jest.fn();

    authenticateToken(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ error: 'Token de acceso requerido' });
  });

  test('❌ Rechaza la petición con token inválido', () => {
    const req = mockRequest({ authorization: 'Bearer token_falso_12345' });
    const res = mockResponse();
    const next = jest.fn();

    authenticateToken(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({ error: 'Token inválido' });
  });

  test('❌ Rechaza token expirado', () => {
    // Token que expiró hace 1 segundo
    const token = jwt.sign(
      { id: 1, rol: 'paciente' },
      process.env.JWT_SECRET,
      { expiresIn: '-1s' }
    );
    const req = mockRequest({ authorization: `Bearer ${token}` });
    const res = mockResponse();
    const next = jest.fn();

    authenticateToken(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(403);
  });

});

// ─────────────────────────────────────────────────────────────────────────────
describe('Middleware: authorizeRole', () => {

  test('✅ Permite acceso si el rol está autorizado', () => {
    const req = mockRequest({}, { id: 1, rol: 'odontologo' });
    const res = mockResponse();
    const next = jest.fn();

    authorizeRole(['odontologo'])(req, res, next);

    expect(next).toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });

  test('✅ Permite acceso si el usuario tiene uno de varios roles permitidos', () => {
    const req = mockRequest({}, { id: 2, rol: 'paciente' });
    const res = mockResponse();
    const next = jest.fn();

    authorizeRole(['odontologo', 'paciente'])(req, res, next);

    expect(next).toHaveBeenCalled();
  });

  test('❌ Bloquea acceso si el rol no está autorizado', () => {
    const req = mockRequest({}, { id: 3, rol: 'paciente' });
    const res = mockResponse();
    const next = jest.fn();

    authorizeRole(['odontologo'])(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({
      error: 'No tienes permisos para realizar esta acción',
    });
  });

});