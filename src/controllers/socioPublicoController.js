const { Socio, Gimnasio } = require('../models');

/**
 * Helper para calcular días restantes de vigencia.
 */
function calcularDiasRestantes(fechaVencimiento) {
  if (!fechaVencimiento) return 0;
  const hoy = new Date(new Date().toISOString().split('T')[0]);
  const venc = new Date(fechaVencimiento);
  const diffTiempo = venc - hoy;
  const diffDias = Math.ceil(diffTiempo / (1000 * 60 * 60 * 24));
  return diffDias >= 0 ? diffDias : 0;
}

/**
 * Controlador de Solo Lectura para el Carnet Digital del Socio.
 * Acceso público mediante el token QR único (Sin contraseñas ni permisos de mutación).
 */
const SocioPublicoController = {
  /**
   * Consulta los datos del carnet digital mediante el token QR.
   * GET /api/public/socio/:token_qr
   */
  async obtenerCarnetSocio(req, res) {
    try {
      const { token_qr } = req.params;

      if (!token_qr) {
        return res.status(400).json({
          ok: false,
          error: 'Código o token QR no proporcionado.',
        });
      }

      const socio = await Socio.findOne({
        where: { token_qr: token_qr.trim() },
        include: [
          {
            model: Gimnasio,
            as: 'gimnasio',
            attributes: ['id', 'nombre', 'telefono', 'estado_saas'],
          },
        ],
      });

      if (!socio) {
        return res.status(404).json({
          ok: false,
          error: 'Credencial o código QR no encontrado en el sistema.',
        });
      }

      const hoy = new Date().toISOString().split('T')[0];
      const estaVigente = Boolean(
        socio.estado === 'activo' && socio.fecha_vencimiento && socio.fecha_vencimiento >= hoy
      );
      const diasRestantes = estaVigente ? calcularDiasRestantes(socio.fecha_vencimiento) : 0;

      return res.status(200).json({
        ok: true,
        data: {
          nombre: socio.nombre,
          gimnasio_nombre: socio.gimnasio ? socio.gimnasio.nombre : 'Gimnasio',
          telefono_gimnasio: socio.gimnasio ? socio.gimnasio.telefono : null,
          fecha_vencimiento: socio.fecha_vencimiento,
          esta_vigente: estaVigente,
          dias_restantes: diasRestantes,
          token_qr: socio.token_qr,
          estado_socio: socio.estado,
        },
      });
    } catch (error) {
      console.error('Error en obtenerCarnetSocio:', error);
      return res.status(500).json({
        ok: false,
        error: 'Error al consultar el carnet digital.',
      });
    }
  },
};

// Alias para compatibilidad
SocioPublicoController.obtenerCarnetDigital = SocioPublicoController.obtenerCarnetSocio;

module.exports = SocioPublicoController;
