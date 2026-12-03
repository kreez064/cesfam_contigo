/**
 * OWASP A03 (Injection): Sanitización y validación de entradas de formularios.
 * Complementa las consultas SQL 100% parametrizadas para prevenir XSS almacenado
 * o caracteres de control peligrosos.
 */

/**
 * Limpia caracteres de control y etiquetas HTML potencialmente peligrosas.
 * @param {unknown} value
 * @param {number} maxLength
 * @returns {string}
 */
export function sanitizeText(value, maxLength = 500) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLength);
}

/**
 * Valida formato básico de correo electrónico.
 * @param {string} email
 * @returns {boolean}
 */
export function isValidEmail(email) {
  if (!email) return true; // opcional en registro si no se provee
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 120;
}

/**
 * Valida política mínima de contraseña segura (RNF01):
 * mínimo 8 caracteres, al menos 1 letra y 1 número.
 * @param {unknown} password
 * @returns {{ valid: boolean, error?: string }}
 */
export function validatePasswordStrength(password) {
  if (typeof password !== 'string') {
    return { valid: false, error: 'La contraseña es obligatoria.' };
  }
  if (password.length < 8 || password.length > 100) {
    return {
      valid: false,
      error: 'La contraseña debe tener entre 8 y 100 caracteres.',
    };
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return {
      valid: false,
      error: 'La contraseña debe incluir al menos una letra y un número.',
    };
  }
  return { valid: true };
}
