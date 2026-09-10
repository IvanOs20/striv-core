/**
 * Middleware centralizado para captura y formateo seguro de errores.
 */
function errorHandler(err, req, res, next) {
  // 1. Registro detallado en consola para trazabilidad interna
  console.error('❌ Error no controlado en la aplicación:', err);

  const isProduction = process.env.NODE_ENV === 'production';

  // 2. Manejo de Errores de Validación y Restricción Única de Sequelize
  if (err.name === 'SequelizeUniqueConstraintError') {
    const errorDetalle = err.errors && err.errors[0] ? err.errors[0] : null;
    let mensaje = 'El registro contiene un valor que ya existe en el sistema.';

    if (errorDetalle) {
      if (errorDetalle.path === 'email' || errorDetalle.path === 'correo') {
        mensaje = 'El correo electrónico ya se encuentra registrado en la plataforma.';
      } else {
        mensaje = `El campo '${errorDetalle.path}' ya se encuentra registrado con ese valor.`;
      }
    }

    return res.status(409).json({
      ok: false,
      error: mensaje,
    });
  }

  if (err.name === 'SequelizeValidationError') {
    const mensajes = err.errors
      ? err.errors.map((e) => e.message).join('. ')
      : 'Error de validación en los datos enviados.';

    return res.status(400).json({
      ok: false,
      error: mensajes,
    });
  }

  // 3. Manejo de errores de Sintaxis JSON en Body Parser
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      ok: false,
      error: 'Formato JSON inválido en el cuerpo de la petición.',
    });
  }

  // 4. Manejo de errores operacionales con código HTTP explícito
  const statusCode = err.status || err.statusCode || 500;

  // Si es un error de cliente (4xx), enviamos su mensaje
  if (statusCode >= 400 && statusCode < 500) {
    return res.status(statusCode).json({
      ok: false,
      error: err.message || 'Solicitud inválida.',
    });
  }

  // 5. Manejo de errores internos (500) con protección contra fuga de información
  if (isProduction) {
    return res.status(500).json({
      ok: false,
      error: 'Ocurrió un error interno en el servidor.',
    });
  }

  // En ambiente de desarrollo se retorna información útil para depuración
  return res.status(statusCode).json({
    ok: false,
    error: err.message || 'Error interno del servidor.',
    stack: err.stack,
    name: err.name,
  });
}

module.exports = errorHandler;
