const { Resend } = require('resend');
require('dotenv').config();

const resend = new Resend(process.env.RESEND_API_KEY);

const EMAIL_REMITENTE = process.env.EMAIL_FROM || 'STRYV <onboarding@resend.dev>';
const CORREO_SOPORTE = 'striv.system@gmail.com';
const URL_FRONTEND = process.env.FRONTEND_URL || 'http://localhost:5173';

/**
 * Plantilla Base con diseño corporativo STRYV
 */
const generarPlantillaBase = ({ titulo, contenido, textoBoton, urlBoton, notaPie }) => `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${titulo}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #0B111E; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #FFFFFF;">
  <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #0B111E; padding: 40px 16px;">
    <tr>
      <td align="center">
        <!-- Tarjeta Contenedora -->
        <table width="100%" border="0" cellspacing="0" cellpadding="0" style="max-width: 540px; background-color: #162032; border: 1px solid #24324D; border-radius: 20px; overflow: hidden; box-shadow: 0 20px 40px rgba(0, 0, 0, 0.4);">
          
          <!-- Cabecera / Marca -->
          <tr>
            <td align="center" style="padding: 36px 32px 20px 32px; border-bottom: 1px solid #24324D;">
              <div style="width: 48px; height: 48px; border-radius: 50%; background-color: #0066FF; text-align: center; line-height: 48px; margin: 0 auto 12px auto;">
                <span style="font-size: 24px; color: #FFFFFF;">🏋️</span>
              </div>
              <h1 style="margin: 0; font-size: 20px; font-weight: 800; letter-spacing: 4px; color: #FFFFFF; text-transform: uppercase;">
                STRYV
              </h1>
              <p style="margin: 4px 0 0 0; font-size: 11px; color: #94A3B8; text-transform: uppercase; letter-spacing: 1px;">
                Gestión Integral de Gimnasios
              </p>
            </td>
          </tr>

          <!-- Contenido Central -->
          <tr>
            <td style="padding: 32px 36px;">
              <h2 style="margin: 0 0 16px 0; font-size: 18px; font-weight: 700; color: #FFFFFF; text-align: center;">
                ${titulo}
              </h2>
              <div style="font-size: 14px; line-height: 1.6; color: #CBD5E1; text-align: center;">
                ${contenido}
              </div>

              <!-- Botón de Llamado a la Acción -->
              <table width="100%" border="0" cellspacing="0" cellpadding="0" style="margin: 32px 0;">
                <tr>
                  <td align="center">
                    <a href="${urlBoton}" target="_blank" style="display: inline-block; background-color: #0066FF; color: #FFFFFF; text-decoration: none; font-size: 14px; font-weight: 700; padding: 14px 32px; border-radius: 12px; box-shadow: 0 4px 15px rgba(0, 102, 255, 0.35); text-align: center;">
                      ${textoBoton}
                    </a>
                  </td>
                </tr>
              </table>

              <p style="margin: 0; font-size: 12px; line-height: 1.5; color: #64748B; text-align: center;">
                Si el botón no funciona en tu gestor de correo, copia y pega este enlace en tu navegador:<br>
                <a href="${urlBoton}" style="color: #00D2FF; word-break: break-all; text-decoration: underline;">
                  ${urlBoton}
                </a>
              </p>
            </td>
          </tr>

          <!-- Pie de Página -->
          <tr>
            <td style="padding: 24px 36px; background-color: #0F172A; border-top: 1px solid #24324D; text-align: center;">
              <p style="margin: 0 0 6px 0; font-size: 11px; color: #64748B;">
                ${notaPie}
              </p>
              <p style="margin: 0; font-size: 11px; color: #475569;">
                Soporte y contacto: <a href="mailto:${CORREO_SOPORTE}" style="color: #94A3B8; text-decoration: none;">${CORREO_SOPORTE}</a>
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`;

/**
 * 1. Envío de Correo de Activación de Cuenta (Onboarding)
 */
const enviarCorreoActivacion = async ({ to, nombre, token }) => {
  const urlActivacion = `${URL_FRONTEND}/activar-cuenta?token=${token}`;
  
  const html = generarPlantillaBase({
    titulo: '¡Te damos la bienvenida a STRYV!',
    contenido: `
      Hola, <strong>${nombre || 'Usuario'}</strong>.<br><br>
      Has sido registrado en la plataforma. Para comenzar a operar, por favor activa tu cuenta y define tu contraseña personal de acceso.
    `,
    textoBoton: 'Activar Mi Cuenta',
    urlBoton: urlActivacion,
    notaPie: 'Este enlace es de uso único. Si tú no esperabas esta invitación, puedes ignorar este mensaje.',
  });

  return await resend.emails.send({
    from: EMAIL_REMITENTE,
    to,
    reply_to: CORREO_SOPORTE,
    subject: 'Activa tu cuenta en STRYV',
    html,
  });
};

/**
 * 2. Envío de Correo para Restablecer Contraseña
 */
const enviarCorreoRecuperacion = async ({ to, nombre, token }) => {
  const urlRecuperacion = `${URL_FRONTEND}/restablecer-password?token=${token}`;
  
  const html = generarPlantillaBase({
    titulo: 'Restablecimiento de Contraseña',
    contenido: `
      Hola, <strong>${nombre || 'Usuario'}</strong>.<br><br>
      Recibimos una solicitud para restablecer la contraseña de tu cuenta en <strong>STRYV</strong>. Haz clic en el botón de abajo para ingresar una nueva clave de acceso.
    `,
    textoBoton: 'Restablecer Contraseña',
    urlBoton: urlRecuperacion,
    notaPie: 'Por seguridad, este enlace expira en 24 horas. Si no solicitaste este cambio, ignora este correo; tu cuenta permanece segura.',
  });

  return await resend.emails.send({
    from: EMAIL_REMITENTE,
    to,
    reply_to: CORREO_SOPORTE,
    subject: 'Recuperación de contraseña - STRYV',
    html,
  });
};

module.exports = {
  resend,
  enviarCorreoActivacion,
  enviarCorreoRecuperacion,
};
