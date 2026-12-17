// Catálogo de gestiones según la propuesta funcional "NUEVO_FLUJO_BOT ACTUALIZADO" (dic 2026):
// menú Franquiciados y encargados (4 opciones) y menú Local / colaboradores (2 opciones).
// El bot nuevo sólo carga tickets y comunica con la ejecutiva o Administración: no responde contenido.
// La tabla brg_gestiones es la que manda; este archivo genera la carga inicial y alimenta las pruebas.
// Los responsables son claves de brg_responsables (nombres y owners de HubSpot quedan fuera del repo).
import type { Campo, Gestion, Prioridad, Rol } from './tipos.ts';

const AMBOS: Rol[] = ['Franquiciados', 'Colaborador'];
const FRANQ: Rol[] = ['Franquiciados'];

export const MENUS: Record<Rol, string[]> = {
  Franquiciados: ['Reclamos y solicitudes', 'Portal', 'Gestiones franquiciado', 'Contactar a un representante'],
  Colaborador: ['Reclamos y solicitudes', 'Portal'],
};
export const MENU_DETALLE: Record<string, string> = {
  'Reclamos y solicitudes': 'sistemas, mercadería y marketing',
  'Portal': 'reclamos del portal, pedido de mercadería y Power BI',
  'Gestiones franquiciado': 'compromiso de pago, mystery, auditoría, revisar un ticket, ticket a tu ejecutiva y propuestas de mejora',
  'Contactar a un representante': 'hablar con tu ejecutiva o con Administración',
};

// Embudos (pipeline y etapa inicial) que ya usa el bot actual en HubSpot.
const P = {
  sistemas: ['778101333', '1136629050'],
  logistica: ['779395653', '1138326917'],
  calidad: ['811636614', '1195345714'],
  marketing: ['779098922', '1138319738'],
  operaciones: ['779095400', '1138265239'],
  administracion: ['779123273', '1138276219'],
} as const;
const SLA: Record<Prioridad, string> = { URGENTE: 'En el día', ALTA: '24 hs', MEDIA: '48 hs', BAJA: '7 días' };

const sucursal: Campo = { id: 'sucursal', etiqueta: 'Sucursal', pregunta: '¿Cuál es tu id de sucursal?', tipo: 'sucursal' };
const texto = (id: string, etiqueta: string, pregunta: string, extra: Partial<Campo> = {}): Campo => ({ id, etiqueta, pregunta, tipo: 'texto', ...extra });
const descripcion = (pregunta = 'Realizá una breve descripción.', etiqueta = 'Descripción'): Campo => texto('descripcion', etiqueta, pregunta);
const opcion = (id: string, etiqueta: string, pregunta: string, opciones: string[], extra: Partial<Campo> = {}): Campo => ({ id, etiqueta, pregunta, tipo: 'opcion', opciones, ...extra });
const fecha = (id: string, etiqueta: string, pregunta: string): Campo => ({ id, etiqueta, pregunta, tipo: 'fecha' });
const adjunto = (etiqueta: string, pregunta: string): Campo => ({ id: 'adjunto', etiqueta, pregunta, tipo: 'adjunto' });
const adjuntos = (pregunta = 'Si querés, mandame fotos o archivos (hasta 3, de a uno por vez). Cuando termines escribí "listo".'): Campo =>
  ({ id: 'adjuntos', etiqueta: 'Adjuntos', pregunta, tipo: 'adjuntos', requerido: false });
const producto: Campo = { id: 'producto', etiqueta: 'Código de producto', pregunta: '¿Cuál es el código del producto? Son 8 caracteres e incluyen la letra L inicial.', tipo: 'producto', propiedad: 'nombre_producto' };
const nroFactura = texto('nro_factura', 'Nro. de factura o remito', '¿Cuál es el número de factura o remito?');
const lote = texto('lote', 'Lote o fecha de elaboración', '¿Cuál es el lote o la fecha de elaboración?');
const llegaProx = opcion('llega_prox_pedido', 'Llega al próximo pedido', '¿Llegás al próximo pedido con el faltante?', ['Si', 'No']);
const plataforma = (franq: string[], local: string[]): Campo => ({
  id: 'plataforma', etiqueta: 'Plataforma', pregunta: '¿En qué plataforma?', tipo: 'opcion',
  opciones: [...new Set([...franq, ...local])], opciones_rol: { Franquiciados: franq, Colaborador: local },
});
const TODAS = plataforma(['Thinkion', 'PedidosYa', 'Pedix'], ['Thinkion', 'PedidosYa', 'Canal propio']);
const DELIVERY = plataforma(['PedidosYa', 'Pedix'], ['PedidosYa', 'Canal propio']);

type Def = Omit<Gestion, 'pipeline' | 'etapa' | 'sla' | 'menu' | 'area'> & { sla?: string };
const g = (menu: string, area: string, embudo: keyof typeof P, x: Def): Gestion =>
  ({ menu, area, pipeline: P[embudo][0], etapa: P[embudo][1], sla: x.sla || SLA[x.prioridad], ...x });

const RS = 'Reclamos y solicitudes', PORTAL = 'Portal', GF = 'Gestiones franquiciado';

export const GESTIONES: Gestion[] = [
  // ───── Reclamos y solicitudes › Sistemas
  g(RS, 'Sistemas', 'sistemas', { id: 'sis_nuevo_usuario', nombre: 'Nuevo usuario', roles: AMBOS, prioridad: 'ALTA', responsable: 'sistemas', asunto: 'Sistemas - Nuevo usuario',
    cuando: 'Dar de alta un usuario nuevo en PedidosYa o en Pedix / canal propio.',
    campos: [sucursal, DELIVERY, { id: 'nombre', etiqueta: 'Nombre y apellido', pregunta: '¿Cuál es el nombre y apellido del nuevo usuario?', tipo: 'nombre' },
      { id: 'email', etiqueta: 'Correo', pregunta: '¿Cuál es el correo electrónico del usuario?', tipo: 'email' }, texto('permiso', 'Permisos', '¿Qué permisos necesitás que tenga?')] }),
  g(RS, 'Sistemas', 'sistemas', { id: 'sis_error_precio', nombre: 'Error de precios en producto', roles: AMBOS, prioridad: 'ALTA', responsable: 'sistemas', asunto: 'Sistemas - Error de precios en producto',
    cuando: 'Un producto tiene mal el precio en Thinkion, PedidosYa o Pedix / canal propio.',
    campos: [sucursal, TODAS, texto('producto_nombre', 'Producto con precio incorrecto', '¿Qué producto tiene el precio incorrecto?'), adjuntos()] }),
  g(RS, 'Sistemas', 'sistemas', { id: 'sis_problema_menu', nombre: 'Problemas con el menú', roles: AMBOS, prioridad: 'ALTA', responsable: 'sistemas', asunto: 'Sistemas - Problemas con el menú',
    cuando: 'Productos que faltan, sobran o se ven mal en el menú de Thinkion, PedidosYa o Pedix / canal propio.',
    campos: [sucursal, TODAS, descripcion('Contame el detalle del reclamo.', 'Detalle del reclamo'),
      texto('producto_nombre', 'Productos', 'Escribí el o los nombres de los productos, en un solo mensaje.'),
      texto('nro_pedido', 'Nro. de pedido', '¿Cuál es el número de pedido?'), adjunto('Adjunto', 'Mandame una captura o foto del problema (obligatorio).')] }),
  g(RS, 'Sistemas', 'sistemas', { id: 'sis_integracion', nombre: 'Problemas de integración', roles: AMBOS, prioridad: 'ALTA', responsable: 'sistemas', asunto: 'Sistemas - Problemas de integración',
    cuando: 'Pedidos de PedidosYa o Pedix / canal propio que no entran o se integran mal en Thinkion.',
    campos: [sucursal, DELIVERY, texto('nro_soporte', 'Nro. de ticket de soporte Thinkion', '¿Cuál es el número de ticket que te dio soporte Thinkion?'),
      descripcion('Contame cuál es el problema.', 'Descripción del problema'), adjunto('Adjunto', 'Mandame una captura o foto del problema (obligatorio).')] }),
  g(RS, 'Sistemas', 'sistemas', { id: 'sis_costo_envio', nombre: 'Nuevo costo de envío', roles: AMBOS, prioridad: 'ALTA', responsable: 'sistemas', asunto: 'Sistemas - Nuevo costo de envío',
    cuando: 'Cambiar el costo de envío.',
    campos: [sucursal, texto('costo_envio', 'Costo nuevo a aplicar', '¿Cuál es el costo nuevo que querés aplicar?')] }),
  g(RS, 'Sistemas', 'sistemas', { id: 'sis_zona_pedix', nombre: 'Modificación de zona en Pedix', roles: AMBOS, prioridad: 'ALTA', responsable: 'sistemas', asunto: 'Sistemas - Modificación de zona en Pedix',
    cuando: 'Cambiar la zona de reparto en Pedix.',
    campos: [sucursal, adjunto('Mapa con nuevas zonas', 'Mandame el mapa con las nuevas zonas marcadas (imagen obligatoria).')] }),
  g(RS, 'Sistemas', 'sistemas', { id: 'sis_reclamo', nombre: 'Reclamo y solicitud de sistemas', roles: AMBOS, prioridad: 'URGENTE', responsable: 'sistemas', asunto: 'Sistemas - Reclamo y solicitud',
    cuando: 'Cualquier otro problema o pedido sobre Thinkion, PedidosYa o Pedix / canal propio.',
    campos: [sucursal, TODAS, descripcion(), adjuntos()] }),

  // ───── Reclamos y solicitudes › Mercadería
  g(RS, 'Mercadería', 'logistica', { id: 'mer_solicitud', nombre: 'Solicitud de mercadería', roles: AMBOS, prioridad: 'URGENTE', responsable: 'logistica', asunto: 'Logística - Solicitud de mercadería',
    cuando: 'Pedir un refuerzo de mercadería ya cargado en el portal.',
    campos: [sucursal, opcion('pedido_portal', '¿Hizo el pedido en el portal?', '¿Hiciste tu pedido en el portal?', ['Si', 'No'], { requisito: 'Si', si_no: 'Primero cargá el pedido en el portal y después volvé a escribirme con el número de sincronización.' }),
      opcion('retiro', 'Forma de entrega', '¿Retirás en depósito o enviamos por encomienda?', ['Deposito', 'Encomienda']),
      { id: 'ult_digitos', etiqueta: 'Últimos 5 dígitos de la sincronización', pregunta: '¿Cuáles son los últimos 5 dígitos de la sincronización del pedido?', tipo: 'entero' }] }),
  g(RS, 'Mercadería', 'logistica', { id: 'mer_arrocera', nombre: 'Préstamo de arrocera', roles: AMBOS, prioridad: 'URGENTE', responsable: 'logistica', asunto: 'Logística - Préstamo de arrocera',
    cuando: 'Pedir prestada una arrocera.',
    aviso: 'Antes de pedir el préstamo tené en cuenta: el plazo máximo de uso es de 15 días corridos desde la entrega; la arrocera se entrega limpia y revisada técnicamente; al finalizar el préstamo se cobra el costo de limpieza; en caso de daños no reportados o mal uso se cobra la reparación. El préstamo está sujeto a stock en depósito.',
    campos: [sucursal, descripcion('Detallanos la solicitud de préstamo.', 'Detalle de la solicitud')] }),
  g(RS, 'Mercadería', 'logistica', { id: 'mer_entrega', nombre: 'Problema de entrega', roles: AMBOS, prioridad: 'MEDIA', responsable: 'logistica', asunto: 'Logística - Problema de entrega',
    cuando: 'Faltante o error en la mercadería recibida.',
    campos: [sucursal, producto, texto('cantidad', 'Cantidad o peso', '¿Qué cantidad o peso?'), descripcion('Contame el detalle del problema.', 'Detalle del problema'),
      opcion('facturado', 'Producto facturado', '¿El producto está facturado?', ['Si', 'No']), nroFactura, adjunto('Remito', 'Mandame una foto del remito.'), llegaProx] }),
  g(RS, 'Mercadería', 'calidad', { id: 'cal_falla', nombre: 'Problema de calidad: falla del producto', roles: AMBOS, prioridad: 'URGENTE', responsable: 'calidad_falla', asunto: 'Calidad - Falla del producto',
    cuando: 'Discrepancias en un producto recibido: cantidad, peso, presentación o empaque.',
    campos: [sucursal, producto, texto('problema', 'Detalle del problema', 'Contame el detalle del problema.'), nroFactura,
      texto('cantidad', 'Cantidad o peso fallado', 'Especificá la cantidad o peso que está fallado.'), descripcion('¿Cuál es la falla detectada?', 'Falla detectada'), lote,
      adjunto('Fotos o video', 'Mandame fotos o un video del problema.')] }),
  g(RS, 'Mercadería', 'calidad', { id: 'cal_estado', nombre: 'Problema de calidad: estado del producto', roles: AMBOS, prioridad: 'URGENTE', responsable: 'calidad_estado', asunto: 'Calidad - Estado del producto',
    cuando: 'Un producto llegó en mal estado: color, textura, olor o condiciones.',
    campos: [sucursal, producto, descripcion('Describí el estado observado (color, textura, olor, condiciones, otros).', 'Estado observado'), llegaProx, nroFactura,
      texto('cantidad', 'Cantidad o peso afectado', 'Especificá la cantidad o peso que está afectado.'), lote,
      opcion('devolucion', 'Devolución', '¿Se devolvió en el momento o se coordina nota de devolución?', ['En el momento', 'Nota de devolución']),
      adjunto('Fotos o video', 'Mandame fotos o un video del problema.')] }),

  // ───── Reclamos y solicitudes › Marketing
  g(RS, 'Marketing', 'marketing', { id: 'mkt_carteleria', nombre: 'Solicitud de diseño: cartelería o material gráfico', roles: AMBOS, prioridad: 'BAJA', responsable: 'marketing', asunto: 'Marketing - Solicitud de diseño',
    cuando: 'Pedir cartelería o material gráfico: QR, promociones, métodos de pago, machetes, señalizaciones.',
    campos: [sucursal, texto('tipo', 'Tipo de cartel o material', '¿Qué tipo de cartel o material gráfico querés pedir?'), texto('ubicacion', 'Dónde colocarlo', '¿Dónde lo querés colocar?'),
      adjunto('Foto del espacio', 'Mandame una foto del espacio a intervenir.')] }),
  g(RS, 'Marketing', 'marketing', { id: 'mkt_vinilos', nombre: 'Solicitud de diseño: vinilos', roles: AMBOS, prioridad: 'BAJA', responsable: 'marketing', asunto: 'Marketing - Vinilos',
    cuando: 'Pedir vinilos para el local.',
    campos: [sucursal, texto('tipo', 'Tipo de vinilo', '¿Qué tipo de vinilo querés pedir?'), texto('ubicacion', 'Dónde colocarlo', '¿Dónde lo querés colocar?'),
      adjunto('Foto del espacio', 'Mandame una foto del espacio a intervenir.')] }),
  g(RS, 'Marketing', 'marketing', { id: 'mkt_error_tv', nombre: 'Error de contenido: pantallas TV', roles: AMBOS, prioridad: 'URGENTE', responsable: 'marketing', asunto: 'Marketing - Error en pantallas TV',
    cuando: 'Un error en lo que muestran las pantallas de TV del local.',
    campos: [sucursal, descripcion('¿Cuál es el error que detectás?', 'Error detectado'), adjunto('Foto de la pantalla', 'Mandame una foto de la pantalla con el error.')] }),
  g(RS, 'Marketing', 'marketing', { id: 'mkt_error_material', nombre: 'Error de contenido: material gráfico', roles: AMBOS, prioridad: 'URGENTE', responsable: 'marketing', asunto: 'Marketing - Error en material gráfico',
    cuando: 'Un error en un material gráfico del local.',
    campos: [sucursal, descripcion('¿Cuál es el error que detectás?', 'Error detectado'), adjunto('Foto del material', 'Mandame una foto del material con el error.')] }),
  g(RS, 'Marketing', 'marketing', { id: 'mkt_error_redes', nombre: 'Error de contenido: redes', roles: FRANQ, prioridad: 'URGENTE', responsable: 'marketing', asunto: 'Marketing - Error en redes',
    cuando: 'Un error en Instagram, Google u otras redes del local.',
    campos: [sucursal, descripcion('¿Cuál es el error que detectás?', 'Error detectado'), adjunto('Foto del error', 'Mandame una captura o foto del error.')] }),

  // ───── Portal
  g(PORTAL, 'Portal', 'sistemas', { id: 'portal_reclamo', nombre: 'Reclamo y solicitud del portal', roles: AMBOS, prioridad: 'BAJA', responsable: 'sistemas', asunto: 'Portal - Reclamo y solicitud',
    cuando: 'Un problema con el portal de Brugali (ingreso, errores, módulos).',
    campos: [sucursal, descripcion(), opcion('tipo_usuario', 'Usuario', '¿Con qué usuario ingresaste?', ['Franquiciado', 'Colaborador']),
      texto('modulo', 'Módulo', '¿En qué módulo tenés el inconveniente?'), adjuntos()] }),
  g(PORTAL, 'Portal', 'administracion', { id: 'portal_gestion_pago', nombre: 'Reclamo de gestión de pago en el portal', roles: FRANQ, prioridad: 'ALTA', responsable: 'administracion', asunto: 'Portal - Reclamo gestión de pago',
    cuando: 'Un problema con la gestión de pagos dentro del portal.',
    campos: [sucursal, descripcion(), opcion('tipo_usuario', 'Usuario', '¿Con qué usuario ingresaste?', ['Franquiciado', 'Colaborador']), adjuntos()] }),
  g(PORTAL, 'Portal', 'operaciones', { id: 'portal_pedido_mercaderia', nombre: 'Pedido de mercadería (no puedo cargarlo en el portal)', roles: AMBOS, prioridad: 'URGENTE', responsable: 'ejecutiva', asunto: 'Portal - Pedido de mercadería',
    cuando: 'No puede ingresar al portal para cargar el pedido de mercadería y lo manda en la planilla.',
    aviso: 'Si no podés ingresar al portal para subir tu pedido, hacé una COPIA de este archivo, completala y mandámela: https://botm.cc/l/8DwbvMd',
    campos: [sucursal, adjunto('Planilla de pedido', 'Adjuntá la planilla completa cuando la tengas.')] }),
  g(PORTAL, 'Power BI', 'sistemas', { id: 'bi_dato_incorrecto', nombre: 'Power BI: dato incorrecto', roles: AMBOS, prioridad: 'MEDIA', responsable: 'bi', asunto: 'Power BI - Dato incorrecto',
    cuando: 'Un dato que se ve mal en el Power BI.',
    campos: [sucursal, texto('modulo', 'Módulo', '¿En qué módulo se encuentra el dato incorrecto?'), descripcion('Contame el detalle del reclamo.', 'Detalle del reclamo'),
      adjunto('Imagen del error', 'Adjuntá una imagen del error (obligatorio).')] }),
  g(PORTAL, 'Power BI', 'sistemas', { id: 'bi_nueva_info', nombre: 'Power BI: solicitud de nueva información', roles: AMBOS, prioridad: 'BAJA', responsable: 'bi', asunto: 'Power BI - Solicitud de nueva información',
    cuando: 'Pedir que se sume información nueva al Power BI.',
    campos: [sucursal, texto('info', 'Información solicitada', '¿Qué información te gustaría sumar al Power BI?')] }),

  // ───── Gestiones franquiciado
  g(GF, 'Administración', 'administracion', { id: 'adm_compromiso_pago', nombre: 'Compromiso de pago', roles: FRANQ, prioridad: 'ALTA', responsable: 'administracion', asunto: 'Administración - Compromiso de pago',
    cuando: 'La cuenta está suspendida o tiene deuda y quiere generar un compromiso de pago.',
    aviso: 'Generar un compromiso de pago no habilita la cuenta automáticamente: se reactiva si el compromiso se aprueba y se cumple en tiempo y forma.',
    campos: [sucursal, fecha('fecha_factura', 'Vencimiento de la factura', '¿Cuál es la fecha de vencimiento de la factura? (dd/mm/aaaa)'),
      { id: 'monto', etiqueta: 'Monto adeudado', pregunta: '¿Cuál es el monto adeudado? (sin símbolos, puntos ni comas)', tipo: 'entero' },
      opcion('tipo_deuda', 'Tipo de deuda', '¿Qué tipo de deuda es?', ['Fee', 'Mercadería']),
      opcion('metodo', 'Método de cancelación', '¿Con qué método la vas a cancelar?', ['Efectivo', 'Transferencia']),
      fecha('fecha_pago', 'Día de cancelación', '¿Qué día la vas a cancelar? (dd/mm/aaaa)')] }),
  g(GF, 'Mystery', 'operaciones', { id: 'op_mystery', nombre: 'Mystery: reclamo o consulta', roles: FRANQ, prioridad: 'MEDIA', responsable: 'ejecutiva', asunto: 'Operaciones - Mystery',
    cuando: 'Reclamo o consulta sobre un informe de mystery shopper.',
    campos: [sucursal, descripcion('Realizá una breve descripción detallada.'), adjuntos('¿Tenés evidencia para adjuntar? Mandala (hasta 3 archivos) o escribí "no".')] }),
  g(GF, 'Auditoría', 'operaciones', { id: 'op_auditoria', nombre: 'Auditoría: reclamo o consulta', roles: FRANQ, prioridad: 'MEDIA', responsable: 'ejecutiva', asunto: 'Operaciones - Auditoría',
    cuando: 'Reclamo o consulta sobre un informe de auditoría.',
    campos: [sucursal, descripcion('Realizá una breve descripción detallada.'), adjuntos('¿Tenés evidencia para adjuntar? Mandala (hasta 3 archivos) o escribí "no".')] }),
  g(GF, 'Operaciones', 'operaciones', { id: 'op_revisar_ticket', nombre: 'Revisar un ticket cerrado', roles: FRANQ, prioridad: 'MEDIA', responsable: 'ejecutiva', asunto: 'Operaciones - Revisar ticket cerrado',
    cuando: 'No está de acuerdo con la resolución de un ticket ya cerrado.',
    campos: [sucursal, texto('nro_ticket', 'Ticket a revisar', '¿Cuál es el número del ticket que querés revisar?'),
      texto('motivo', 'Motivo del desacuerdo', '¿Por qué no estás de acuerdo con la resolución?'),
      adjuntos('¿Tenés información o evidencia adicional? Mandala (hasta 3 archivos) o escribí "no".')] }),
  g(GF, 'Operaciones', 'operaciones', { id: 'op_ticket_ejecutiva', nombre: 'Generar un ticket a tu ejecutiva', roles: FRANQ, prioridad: 'MEDIA', responsable: 'ejecutiva', asunto: 'Operaciones - Ticket a ejecutiva',
    cuando: 'Dejarle un pedido o reclamo a su ejecutiva de cuenta, por ejemplo fuera de horario.',
    campos: [sucursal, descripcion('Contame el detalle del reclamo.', 'Detalle del reclamo'), adjuntos()] }),
  g(GF, 'Operaciones', 'operaciones', { id: 'op_propuesta_mejora', nombre: 'Propuesta de mejora', roles: FRANQ, prioridad: 'BAJA', responsable: 'ejecutiva', asunto: 'Operaciones - Propuesta de mejora', sla: 'Sin plazo',
    cuando: 'Enviar una propuesta o idea de mejora.',
    campos: [sucursal, texto('propuesta', 'Propuesta', '¿Qué propuesta de mejora te gustaría enviarnos?'), adjuntos()] }),
];
