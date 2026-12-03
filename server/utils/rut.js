/**
 * Utilidades para validación y normalización de RUT chileno (Módulo 11).
 * Acepta formatos como "12.345.678-5", "12345678-5" o "123456785".
 */

/**
 * Limpia caracteres no válidos y normaliza a formato "CUERPO-DV" en mayúscula.
 * @param {string} rawRut
 * @returns {string}
 */
export function normalizeRut(rawRut) {
  if (typeof rawRut !== 'string') return '';
  const cleaned = rawRut.replace(/[^0-9kK]/g, '').toUpperCase();
  if (cleaned.length < 2) return '';
  const body = cleaned.slice(0, -1);
  const dv = cleaned.slice(-1);
  return `${body}-${dv}`;
}

/**
 * Formatea un RUT normalizado con puntos y guion (ej. 12.345.678-5).
 * @param {string} rawRut
 * @returns {string}
 */
export function formatRutDisplay(rawRut) {
  const norm = normalizeRut(rawRut);
  if (!norm) return '';
  const [body, dv] = norm.split('-');
  const formattedBody = body.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${formattedBody}-${dv}`;
}

/**
 * Calcula el dígito verificador esperado para el cuerpo numérico de un RUT.
 * @param {string} body
 * @returns {string}
 */
export function computeRutDv(body) {
  let sum = 0;
  let multiplier = 2;
  for (let i = body.length - 1; i >= 0; i -= 1) {
    sum += Number(body[i]) * multiplier;
    multiplier = multiplier === 7 ? 2 : multiplier + 1;
  }
  const remainder = 11 - (sum % 11);
  if (remainder === 11) return '0';
  if (remainder === 10) return 'K';
  return String(remainder);
}

/**
 * Valida formato y dígito verificador de un RUT chileno.
 * @param {string} rawRut
 * @returns {{ valid: boolean, normalized: string, error?: string }}
 */
export function validateRut(rawRut) {
  if (typeof rawRut !== 'string' || !rawRut.trim()) {
    return { valid: false, normalized: '', error: 'El RUT es obligatorio.' };
  }

  // Verificar que solo contenga dígitos, puntos, guion o K/k
  if (!/^[0-9.\-kK\s]+$/.test(rawRut)) {
    return {
      valid: false,
      normalized: '',
      error: 'El RUT contiene caracteres no permitidos.',
    };
  }

  const normalized = normalizeRut(rawRut);
  if (!normalized) {
    return {
      valid: false,
      normalized: '',
      error: 'Formato de RUT inválido. Ejemplo válido: 12.345.678-5.',
    };
  }

  const [body, dv] = normalized.split('-');
  if (!/^\d{7,8}$/.test(body)) {
    return {
      valid: false,
      normalized: '',
      error: 'El cuerpo del RUT debe tener entre 7 y 8 dígitos.',
    };
  }

  const expectedDv = computeRutDv(body);
  if (dv !== expectedDv) {
    return {
      valid: false,
      normalized: '',
      error: 'El dígito verificador del RUT no es válido.',
    };
  }

  return { valid: true, normalized };
}
