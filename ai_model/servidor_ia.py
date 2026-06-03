# ai_model/servidor_ia.py
# Microservicio FastAPI para análisis de radiografías con YOLOv8

from fastapi import FastAPI, File, UploadFile
from fastapi.middleware.cors import CORSMiddleware
import uvicorn
import cv2
import numpy as np
from ultralytics import YOLO
import tempfile
import os

app = FastAPI(title="SmartDent AI")

# Permitir requests desde el backend Node.js
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Cargar modelo al iniciar
MODEL_PATH = os.path.join(os.path.dirname(__file__), 'best.pt')
model = YOLO(MODEL_PATH)
print(f'✅ Modelo SmartDent AI cargado desde: {MODEL_PATH}')

DESCRIPCIONES = {
    'caries_grado1':      'Caries en esmalte — tratamiento conservador',
    'caries_grado2':      'Caries en dentina superficial — restauración directa',
    'caries_grado3':      'Caries en dentina profunda — protección pulpar recomendada',
    'caries_grado4':      'Caries con afectación pulpar — evaluar endodoncia',
    'absceso_periapical': 'Lesión periapical — tratamiento urgente recomendado',
    'periodontitis':      'Pérdida ósea periodontal — tratamiento periodontal necesario',
    'diente_retenido':    'Diente totalmente retenido — evaluación quirúrgica',
    'diente_semiretenido':'Diente semiretenido — vigilancia o intervención quirúrgica',
    'endodoncia':         'Tratamiento endodóntico previo observado',
    'restauracion':       'Restauración previa presente',
    'protesis_fija':      'Prótesis fija presente (corona/puente/implante)',
    'protesis_removible': 'Prótesis removible detectada',
    'exodoncia_simple':   'Diente con indicación de extracción simple',
}

URGENCIA = {
    'caries_grado1':      'baja',
    'caries_grado2':      'moderada',
    'caries_grado3':      'alta',
    'caries_grado4':      'urgente',
    'absceso_periapical': 'urgente',
    'periodontitis':      'alta',
    'diente_retenido':    'moderada',
    'diente_semiretenido':'moderada',
    'endodoncia':         'informativo',
    'restauracion':       'informativo',
    'protesis_fija':      'informativo',
    'protesis_removible': 'informativo',
    'exodoncia_simple':   'alta',
}

def aplicar_clahe(img):
    lab = cv2.cvtColor(img, cv2.COLOR_BGR2LAB)
    l, a, b = cv2.split(lab)
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8,8))
    lab2 = cv2.merge([clahe.apply(l), a, b])
    res = cv2.cvtColor(lab2, cv2.COLOR_LAB2BGR)
    return cv2.bilateralFilter(res, 5, 35, 35)

@app.get('/')
def health_check():
    return {'status': 'ok', 'modelo': 'SmartDent AI v1'}

@app.post('/analizar')
async def analizar_radiografia(imagen: UploadFile = File(...)):
    try:
        # Leer imagen
        contenido = await imagen.read()
        nparr = np.frombuffer(contenido, np.uint8)
        img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)

        if img is None:
            return {'success': False, 'error': 'No se pudo leer la imagen'}

        # Preprocesar con CLAHE
        img_proc = aplicar_clahe(img)

        # Inferencia
        results = model.predict(img_proc, conf=0.25, iou=0.45, verbose=False)

        hallazgos = []
        niveles = {'informativo': 0, 'baja': 1, 'moderada': 2, 'alta': 3, 'urgente': 4}
        max_urgencia = 0

        for box in results[0].boxes:
            cls_id  = int(box.cls[0])
            clase   = model.names[cls_id]
            conf    = round(float(box.conf[0]), 3)
            bbox    = [round(v, 1) for v in box.xyxy[0].cpu().numpy().tolist()]
            urgencia = URGENCIA.get(clase, 'informativo')

            hallazgos.append({
                'clase':       clase,
                'descripcion': DESCRIPCIONES.get(clase, clase),
                'confianza':   conf,
                'urgencia':    urgencia,
                'bbox':        bbox,
            })
            max_urgencia = max(max_urgencia, niveles.get(urgencia, 0))

        hallazgos.sort(key=lambda x: x['confianza'], reverse=True)
        urgencia_max = [k for k, v in niveles.items() if v == max_urgencia][0]

        if not hallazgos:
            resumen = 'No se detectaron patologías significativas en la radiografía.'
        else:
            clases_unicas = list(set(h['clase'] for h in hallazgos))
            resumen = f'Se detectaron {len(hallazgos)} hallazgo(s) en {len(clases_unicas)} categoría(s). '
            if urgencia_max == 'urgente':
                resumen += 'Se requiere atención URGENTE.'
            elif urgencia_max == 'alta':
                resumen += 'Se recomienda atención prioritaria.'
            else:
                resumen += 'Consulte con el especialista para confirmación.'

        return {
            'success':         True,
            'total_hallazgos': len(hallazgos),
            'urgencia_maxima': urgencia_max,
            'hallazgos':       hallazgos,
            'resumen':         resumen,
        }

    except Exception as e:
        return {'success': False, 'error': str(e)}

if __name__ == '__main__':
    uvicorn.run(app, host='0.0.0.0', port=8000)