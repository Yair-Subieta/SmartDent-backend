// services/ollamaService.js
const axios = require('axios');

const OLLAMA_URL = 'http://localhost:11434/api/generate';
const MODEL = 'gemma3:latest'; 

class OllamaService {
  async generateResponse(prompt, context = '') {
    try {
      const fullPrompt = context 
        ? `${context}\n\nPregunta del usuario: ${prompt}\n\nRespuesta:`
        : prompt;

      const response = await axios.post(OLLAMA_URL, {
        model: MODEL,
        prompt: fullPrompt,
        stream: false,
        options: {
          temperature: 0.7,
          top_p: 0.9,
          max_tokens: 500
        }
      });

      return response.data.response;
    } catch (error) {
      console.error('Error al generar respuesta con Ollama:', error.message);
      throw new Error('Error al comunicarse con el servicio de IA');
    }
  }

  async chat(messages, systemPrompt = '') {
    try {
      // Convertir mensajes a formato de prompt para Gemma 3
      let prompt = systemPrompt ? `${systemPrompt}\n\n` : '';
      
      messages.forEach(msg => {
        const role = msg.role === 'user' ? 'Usuario' : 'Asistente';
        prompt += `${role}: ${msg.content}\n`;
      });
      
      prompt += 'Asistente:';

      const response = await axios.post(OLLAMA_URL, {
        model: MODEL,
        prompt: prompt,
        stream: false,
        options: {
          temperature: 0.7,
          top_p: 0.9,
          max_tokens: 500,
          num_predict: 500,
          repeat_penalty: 1.1
        }
      });

      return response.data.response;
    } catch (error) {
      console.error('Error en chat con Ollama:', error.message);
      throw new Error('Error al comunicarse con el servicio de IA');
    }
  }

  buildSystemPrompt(patientContext) {
    const { 
      nombrePaciente, 
      nombreOdontologo, 
      emailOdontologo,
      celularOdontologo,
      horarios, 
      citasPendientes 
    } = patientContext;

    let prompt = `Eres un asistente virtual del consultorio dental Smart Dent. Tu trabajo es ayudar a los pacientes con información sobre su odontólogo y sus citas.

INFORMACIÓN DEL PACIENTE:
- Nombre: ${nombrePaciente}

INFORMACIÓN DEL ODONTÓLOGO:
- Nombre: ${nombreOdontologo}
- Email: ${emailOdontologo}
- Teléfono: ${celularOdontologo}

HORARIOS DE ATENCIÓN:\n`;

    if (horarios && horarios.length > 0) {
      horarios.forEach(h => {
        const descanso = h.descanso_inicio && h.descanso_fin 
          ? ` (Descanso: ${h.descanso_inicio.substring(0,5)} - ${h.descanso_fin.substring(0,5)})`
          : '';
        prompt += `- ${h.dia.charAt(0).toUpperCase() + h.dia.slice(1)}: ${h.hora_inicio.substring(0,5)} - ${h.hora_fin.substring(0,5)}${descanso}\n`;
      });
    } else {
      prompt += '- No hay horarios configurados\n';
    }

    prompt += '\nCITAS PENDIENTES:\n';
    if (citasPendientes && citasPendientes.length > 0) {
      citasPendientes.forEach((cita, index) => {
        prompt += `${index + 1}. Fecha: ${cita.fecha_formateada}, Hora: ${cita.hora}, Motivo: ${cita.motivo}\n`;
      });
    } else {
      prompt += '- No hay citas pendientes\n';
    }

    prompt += `\nINSTRUCCIONES:
- Responde de manera amigable, clara y concisa en español
- Si te preguntan sobre horarios, citas o información del odontólogo, usa ÚNICAMENTE la información proporcionada arriba
- Si te preguntan algo que no está en el contexto, admítelo amablemente y sugiere que contacten al odontólogo
- NO inventes información que no esté en el contexto
- Mantén un tono profesional pero cercano y empático
- Si hay citas pendientes, puedes mencionar detalles como la fecha y hora
- Si preguntan por el horario, detalla los días y horas de atención
- Sé breve pero informativo (máximo 3-4 oraciones por respuesta)`;

    return prompt;
  }
}

module.exports = new OllamaService();