// routes/iaRoutes.js
const express = require('express');
const router = express.Router();
const multer = require('multer');
const axios = require('axios');
const FormData = require('form-data');
const fs = require('fs');
const { authenticateToken, authorizeRole } = require('../middleware/auth');

// Configurar multer — guarda imagen temporalmente
const upload = multer({
  dest: 'uploads_temp/',
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB máximo
  fileFilter: (req, file, cb) => {
    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Solo se permiten imágenes JPG, PNG o WEBP'));
    }
  }
});

// ============================================================
//  POST /api/ia/analizar
//  Recibe una radiografía y retorna el diagnóstico IA
//  Protegida: solo odontólogo
// ============================================================
router.post('/analizar',
  authenticateToken,
  authorizeRole(['odontologo']),
  upload.single('imagen'),
  async (req, res) => {
    const archivoTemp = req.file?.path;

    try {
      if (!req.file) {
        return res.status(400).json({
          success: false,
          error: 'No se recibió ninguna imagen'
        });
      }

      // Enviar imagen al microservicio Python
      const formData = new FormData();
      formData.append('imagen', fs.createReadStream(archivoTemp), {
        filename: req.file.originalname,
        contentType: req.file.mimetype,
      });

      const response = await axios.post('http://localhost:8000/analizar', formData, {
        headers: formData.getHeaders(),
        timeout: 30000, // 30 segundos
      });

      return res.json(response.data);

    } catch (error) {
      console.error('[POST /ia/analizar]', error.message);

      if (error.code === 'ECONNREFUSED') {
        return res.status(503).json({
          success: false,
          error: 'El servicio de IA no está disponible. Asegúrate de que el servidor Python esté corriendo.'
        });
      }

      return res.status(500).json({
        success: false,
        error: 'Error al analizar la radiografía'
      });

    } finally {
      // Eliminar archivo temporal siempre
      if (archivoTemp && fs.existsSync(archivoTemp)) {
        fs.unlinkSync(archivoTemp);
      }
    }
  }
);

module.exports = router;