// Catálogo inicial de gestiones (las que hoy terminan en ticket de HubSpot).
// Fuente: relevamiento del bot actual (dic 2026). La tabla brg_gestiones es la que manda;
// este archivo sólo genera la carga inicial (scripts/generar-semilla.ts) y alimenta las pruebas.
import type { Campo, Gestion, Rol } from './tipos.ts';

const AMBOS: Rol[] = ['Franquiciados', 'Colaborador'];
const FRANQ: Rol[] = ['Franquiciados'];

// Pipelines y etapa inicial que usa hoy el bot (ids de HubSpot).
const P = {
  sistemas: ['778101333', '1136629050'],
  operativa: ['779095400', '1138265239'],
  marketing: ['779098922', '1138319738'],
  administracion: ['779123273', '1138276219'],
  centro: ['779395653', '1138326917'],
  calidad: ['811636614', '1195345714'],
} as const;

// Campos frecuentes, con la pregunta que ya usa el bot.
const sucursal: Campo = { id: 'sucursal', etiqueta: 'Sucursal', pregunta: '¿Cuál es tu id sucursal?', tipo: 'sucursal' };
const descripcion = (pregunta = 'Contanos qué pasó exactamente.', etiqueta = 'Descripción'): Campo => ({ id: 'descripcion', etiqueta, pregunta, tipo: 'texto' });
const texto = (id: string, etiqueta: string, pregunta: string, extra: Partial<Campo> = {}): Campo => ({ id, etiqueta, pregunta, tipo: 'texto', ...extra });
const entero = (id: string, etiqueta: string, pregunta: string): Campo => ({ id, etiqueta, pregunta, tipo: 'entero' });
const fecha = (id: string, etiqueta: string, pregunta: string): Campo => ({ id, etiqueta, pregunta, tipo: 'fecha' });
const opcion = (id: string, etiqueta: string, pregunta: string, opciones: string[], extra: Partial<Campo> = {}): Campo => ({ id, etiqueta, pregunta, tipo: 'opcion', opciones, ...extra });
const adjunto = (etiqueta: string, pregunta: string): Campo => ({ id: 'adjunto', etiqueta, pregunta, tipo: 'adjunto' });
const adjuntos: Campo = { id: 'adjuntos', etiqueta: 'Adjuntos', pregunta: 'Si querés, mandame fotos o archivos (hasta 3). Cuando termines escribí "listo".', tipo: 'adjuntos', requerido: false };
const producto: Campo = { id: 'producto', etiqueta: 'Código de producto', pregunta: '¿Cuál es el código del producto? Son 8 caracteres e incluyen la letra L inicial.', tipo: 'producto', propiedad: 'nombre_producto' };
const nroSoporte = texto('nro_soporte', 'Nro. de ticket de soporte Thinkion', '¿Cuál es el número de ticket que te dieron en soporte Thinkion?');
const fechaOrden = fecha('fecha_orden', 'Fecha de la orden', '¿Qué fecha tiene la orden? (dd/mm/aaaa)');
const nroFactura = texto('nro_factura', 'Nro. de factura o remito', '¿Cuál es el número de factura o remito?');
const cantidad = texto('cantidad', 'Cantidad o peso', '¿Qué cantidad o peso?');
const lote = texto('lote', 'Lote o fecha de elaboración', '¿Cuál es el lote o la fecha de elaboración?');
const llegaProx = opcion('llega_prox_pedido', 'Llega al próximo pedido', '¿Llegás al próximo pedido con el faltante?', ['Si', 'No']);
const problema = texto('problema', 'Motivo', '¿Cuál es el motivo de tu solicitud?');

const g = (area: keyof typeof P, x: Omit<Gestion, 'pipeline' | 'etapa' | 'area'> & { area?: string }): Gestion =>
  ({ area: x.area || area, pipeline: P[area][0], etapa: P[area][1], ...x });

export const GESTIONES: Gestion[] = [
  // ───── Sistemas: Thinkion
  g('sistemas', { id: 'thinkion_reclamo', area: 'Thinkion', nombre: 'Reclamo de Thinkion', roles: AMBOS, asunto: 'Thinkion-Generar reclamo',
    cuando: 'Un problema con Thinkion que ya reportó a soporte Thinkion y tiene número de ticket de soporte.',
    campos: [sucursal, nroSoporte, descripcion('Hacé una breve descripción del problema.'), adjunto('Adjunto', 'Mandame una captura o foto del problema.')] }),
  g('sistemas', { id: 'thinkion_nuevo_usuario', area: 'Thinkion', nombre: 'Alta de usuario en Thinkion', roles: AMBOS, asunto: 'Thinkion-Nuevo usuario',
    cuando: 'Dar de alta un usuario nuevo en Thinkion.',
    campos: [sucursal, { id: 'nombre', etiqueta: 'Nombre y apellido', pregunta: 'Nombre y apellido del nuevo usuario:', tipo: 'nombre' },
      texto('permiso', 'Permiso', '¿Qué permiso necesitás que tenga?'), opcion('fichaje', 'Fichaje', '¿Necesita fichaje?', ['Si', 'No'])] }),
  g('sistemas', { id: 'thinkion_error_precio', area: 'Thinkion', nombre: 'Error de precio en Thinkion', roles: AMBOS, asunto: 'Thinkion-Error de precios en productos',
    cuando: 'Un producto tiene mal el precio en Thinkion.',
    campos: [sucursal, texto('producto_nombre', 'Producto con precio incorrecto', 'Indicanos el producto con precio incorrecto.')] }),
  g('sistemas', { id: 'thinkion_costo_envio', area: 'Thinkion', nombre: 'Nuevo costo de envío en Thinkion', roles: AMBOS, asunto: 'Thinkion-Nuevo costo envio',
    cuando: 'Cambiar el costo de envío configurado en Thinkion.',
    campos: [sucursal, texto('costo_envio', 'Costo nuevo a aplicar', '¿Cuál es el nuevo costo de envío que querés aplicar?')] }),
  g('sistemas', { id: 'thinkion_descuentos', area: 'Thinkion', nombre: 'Problema con descuentos en Thinkion', roles: AMBOS, asunto: 'Thinkion-Descuentos',
    cuando: 'Problema con los descuentos cargados en el sistema Thinkion.',
    campos: [sucursal, nroSoporte, fechaOrden, descripcion('Contanos brevemente cuál fue el problema con el descuento.'), adjuntos] }),
  g('sistemas', { id: 'thinkion_integracion_peya', area: 'Thinkion', nombre: 'Integración Thinkion con PedidosYa', roles: AMBOS, asunto: 'Thinkion-Integracion Peya',
    cuando: 'Pedidos de PedidosYa que no entran o se integran mal en Thinkion.',
    aviso: 'Para poder ayudarte, primero tenés que hacer el reclamo a soporte Thinkion por WhatsApp. Si ya lo hiciste, te pido unos datos 👇',
    campos: [sucursal, nroSoporte, texto('nro_orden_peya', 'Nro. de orden PedidosYa', '¿Cuál es el número de orden de PedidosYa?'),
      texto('marca', 'Marca del pedido', '¿De qué marca es el pedido?'), fechaOrden, descripcion('Contanos brevemente qué ocurrió.'), adjuntos] }),
  g('sistemas', { id: 'thinkion_integracion_pedix', area: 'Thinkion', nombre: 'Integración Thinkion con Pedix', roles: AMBOS, asunto: 'Thinkion-Integracion Pedix',
    cuando: 'Pedidos de Pedix que no entran o se integran mal en Thinkion.',
    campos: [sucursal, entero('nro_orden_pedix', 'Nro. de orden Pedix', '¿Cuál es el número de orden en Pedix?'), fechaOrden,
      descripcion('Contanos brevemente qué pasó con la integración.'), adjuntos] }),

  // ───── Sistemas: PedidosYa
  g('sistemas', { id: 'peya_reclamo', area: 'PedidosYa', nombre: 'Reclamo de PedidosYa', roles: AMBOS, asunto: 'PeYa-Generar reclamo',
    cuando: 'Reclamo sobre una orden de PedidosYa (producto, entrega, cargo).',
    campos: [sucursal, entero('nro_orden_peya', 'Nro. de orden PedidosYa', '¿Cuál es el número de orden de PedidosYa?'), descripcion(), adjuntos] }),
  g('sistemas', { id: 'peya_nuevo_usuario', area: 'PedidosYa', nombre: 'Alta de usuario en el portal de PedidosYa', roles: AMBOS, asunto: 'Peya-Nuevo usuario',
    cuando: 'Dar de alta un usuario nuevo en el portal de PedidosYa.',
    campos: [sucursal, { id: 'nombre', etiqueta: 'Nombre y apellido', pregunta: '¿Cuál es el nombre y apellido del nuevo usuario?', tipo: 'nombre' },
      { id: 'email', etiqueta: 'Correo', pregunta: '¿Cuál es el correo electrónico del usuario?', tipo: 'email' }, texto('permiso', 'Permisos', '¿Qué permiso necesitás que tenga?')] }),
  g('sistemas', { id: 'peya_error_precio', area: 'PedidosYa', nombre: 'Error de precio en PedidosYa', roles: AMBOS, asunto: 'PEYA-Error de precios en productos',
    cuando: 'Un producto tiene mal el precio en PedidosYa.',
    campos: [sucursal, texto('producto_nombre', 'Producto con precio incorrecto', 'Indicanos el producto con precio incorrecto.'),
      texto('tienda', 'Tienda', '¿Qué tienda?'), adjunto('Adjunto', 'Mandame una captura del problema.')] }),
  g('sistemas', { id: 'peya_menu', area: 'PedidosYa', nombre: 'Problema con el menú de PedidosYa', roles: AMBOS, asunto: 'PeYa-Problemas con el menu',
    cuando: 'Productos que faltan, sobran o se ven mal en el menú de PedidosYa.',
    campos: [sucursal, descripcion(), texto('producto_nombre', 'Productos', 'Escribí el o los nombres de los productos, en un solo mensaje.'), adjuntos] }),
  g('sistemas', { id: 'peya_zona', area: 'PedidosYa', nombre: 'Modificar zona de reparto en PedidosYa', roles: AMBOS, asunto: 'Peya-Modificar zona',
    cuando: 'Cambiar la zona de reparto en PedidosYa.',
    campos: [sucursal, texto('marca', 'Marca', '¿De qué marca es la zona que querés modificar?'), adjunto('Mapa con nuevas zonas', 'Mandame un mapa con las nuevas zonas marcadas.'),
      texto('aclaracion', 'Aclaración', '¿Querés agregar alguna aclaración sobre los cambios?', { requerido: false })] }),

  // ───── Sistemas: Pedix
  g('sistemas', { id: 'pedix_integracion', area: 'Pedix', nombre: 'Problema de integración de Pedix', roles: AMBOS, asunto: 'Pedix-Problema integracion',
    cuando: 'Un producto de Pedix no se integra o una orden de Pedix no entra.',
    campos: [sucursal, entero('nro_orden_pedix', 'Nro. de orden Pedix', '¿Cuál es el número de orden en Pedix?'), texto('producto_nombre', 'Producto que no se integró', 'Ingresá el nombre del producto.'), adjuntos] }),
  g('sistemas', { id: 'pedix_error_precio', area: 'Pedix', nombre: 'Error de precio en Pedix', roles: AMBOS, asunto: 'Pedix-Error de Precios',
    cuando: 'Un producto tiene mal el precio en Pedix.',
    aviso: 'Si un producto tiene un error en el precio, también podés corregirlo vos desde el admin de Pedix. Si preferís que lo veamos nosotros, te pido unos datos 👇',
    campos: [sucursal, texto('producto_nombre', 'Producto', 'Ingresá el nombre del producto.'), adjuntos] }),
  g('sistemas', { id: 'pedix_zona', area: 'Pedix', nombre: 'Modificar zona de reparto en Pedix', roles: AMBOS, asunto: 'Pedix-Modificacion de zona',
    cuando: 'Cambiar la zona de reparto en Pedix.',
    campos: [sucursal, adjunto('Mapa nuevo', 'Mandame el mapa con las nuevas zonas marcadas.')] }),
  g('sistemas', { id: 'pedix_costo_envio', area: 'Pedix', nombre: 'Nuevo costo de envío en Pedix', roles: AMBOS, asunto: 'Pedix-Nuevo costo envio',
    cuando: 'Cambiar el costo de envío en Pedix.',
    campos: [sucursal, texto('costo_envio', 'Nuevo costo de envío', '¿Cuál es el nuevo costo de envío que querés aplicar?')] }),

  // ───── Sistemas: Power BI, Portal, SiPedidos
  g('sistemas', { id: 'bi_dato_incorrecto', area: 'Power BI', nombre: 'Dato incorrecto en Power BI', roles: AMBOS, asunto: 'Power BI-Dato incorrecto',
    cuando: 'Un dato que se ve mal en el Power BI.',
    campos: [sucursal, texto('modulo', 'Módulo con dato incorrecto', '¿En qué módulo se encuentra el dato incorrecto?'), descripcion('Contame el detalle del reclamo.', 'Detalle del reclamo'),
      adjunto('Adjunto', 'Mandame una imagen del error (obligatorio).')] }),
  g('sistemas', { id: 'bi_nueva_info', area: 'Power BI', nombre: 'Nueva información en Power BI', roles: AMBOS, asunto: 'Power BI-Solicitud de nueva informacion',
    cuando: 'Pedir que se sume información nueva al Power BI.',
    campos: [sucursal, texto('info', 'Información', '¿Qué información te gustaría sumar al Power BI?')] }),
  g('sistemas', { id: 'portal_reclamo', area: 'Portal', nombre: 'Reclamo del Portal', roles: AMBOS, asunto: 'Portal - Reclamo',
    cuando: 'Un problema con el Portal de Brugali (no poder ingresar, errores del portal).',
    campos: [sucursal, descripcion(), opcion('tipo_usuario', 'Tipo de usuario', '¿Con qué usuario ingresaste?', ['Franquiciado', 'Colaborador']), adjuntos] }),
  g('sistemas', { id: 'sipedidos_problema', area: 'Pedido de mercadería', nombre: 'No puedo cargar el pedido en SiPedidos', roles: AMBOS, asunto: 'SiPedidos-Problema',
    cuando: 'No puede ingresar o cargar el pedido de mercadería en el portal SiPedidos.',
    aviso: 'Si no podés ingresar al portal para subir tu pedido, hacé una copia de la planilla de pedido, completala y mandámela por acá.',
    campos: [sucursal, adjunto('Planilla de pedido', 'Adjuntá la planilla completa cuando la tengas.')] }),

  // ───── Gestión operativa
  g('operativa', { id: 'go_ticket', area: 'Gestión operativa', nombre: 'Ticket de gestión operativa', roles: AMBOS, asunto: 'G.O - Generar un ticket',
    cuando: 'Cualquier pedido o reclamo para el equipo de gestión operativa que no encaje en otra gestión.',
    campos: [sucursal, descripcion('Contanos qué pasó exactamente:', 'Detalle del reclamo'), adjuntos] }),
  g('operativa', { id: 'go_auditoria', area: 'Gestión operativa', nombre: 'Consulta sobre auditoría o mystery', roles: AMBOS, asunto: 'Auditorias y Mystery',
    cuando: 'Consulta o reclamo sobre un informe de auditoría o mystery shopper.',
    campos: [sucursal, opcion('tipo_informe', 'Tipo de informe', '¿Sobre qué informe es tu consulta?', ['Auditoria', 'Mystery']), descripcion('Contanos qué pasó exactamente:', 'Detalle del reclamo'), adjuntos] }),
  g('operativa', { id: 'ejecutiva_no_disponible', area: 'Gestión operativa', nombre: 'Mensaje para la ejecutiva de cuenta', roles: AMBOS, asunto: 'Ejecutiva No disponible',
    cuando: 'Quiere dejarle un mensaje a su ejecutiva de cuenta porque no está disponible.',
    campos: [sucursal, problema] }),

  // ───── Marketing
  g('marketing', { id: 'mkt_carteleria', area: 'Marketing', nombre: 'Pedido de cartelería', roles: AMBOS, asunto: 'MKT-Diseño',
    cuando: 'Pedir cartelería para el local, de fachada o de mostrador.',
    campos: [sucursal, texto('tipo', 'Tipo de cartel', '¿Qué tipo de cartel querés pedir?'), texto('ubicacion', 'Dónde colocar', '¿Dónde lo querés colocar?'),
      texto('medidas', 'Medidas del espacio', '¿Qué medidas tiene el espacio en donde lo querés colocar?'), adjuntos] }),
  g('marketing', { id: 'mkt_vinilos', area: 'Marketing', nombre: 'Pedido de vinilos', roles: AMBOS, asunto: 'MKT-Diseño',
    cuando: 'Pedir vinilos para el local, de fachada o de mostrador.',
    campos: [sucursal, texto('tipo', 'Tipo de vinilo', '¿Qué tipo de vinilo querés pedir?'), texto('ubicacion', 'Dónde colocar', '¿Dónde lo querés colocar?'),
      texto('medidas', 'Medidas del espacio', '¿Qué medidas tiene el espacio en donde lo querés colocar?'), adjuntos] }),
  g('marketing', { id: 'mkt_material_impreso', area: 'Marketing', nombre: 'Pedido de material gráfico impreso', roles: AMBOS, asunto: 'MKT-Diseño',
    cuando: 'Pedir material gráfico impreso para el local.',
    campos: [sucursal, texto('tipo', 'Tipo de material gráfico', '¿Qué tipo de material gráfico necesitás?')] }),
  g('marketing', { id: 'mkt_campana', area: 'Marketing', nombre: 'Campaña exclusiva', roles: AMBOS, asunto: 'MKT-Campañas',
    cuando: 'Pedir una campaña de marketing personalizada para el local (fecha especial, acción local).',
    campos: [sucursal, texto('campana', 'Campaña a realizar', '¿Qué campaña querés realizar?')] }),
  g('marketing', { id: 'mkt_tv', area: 'Marketing', nombre: 'Error en pantallas de TV', roles: AMBOS, asunto: 'MKT-TV',
    cuando: 'Un error en los contenidos que se muestran en las pantallas de TV del local.',
    campos: [sucursal, descripcion('¿Cuál es el error que detectás?', 'Error detectado'), adjunto('Foto de la pantalla', 'Mandame una foto de la pantalla con el error.')] }),
  g('marketing', { id: 'mkt_error_material', area: 'Marketing', nombre: 'Error en material gráfico', roles: AMBOS, asunto: 'MKT-Error material grafico',
    cuando: 'Un error en un material gráfico ya entregado.',
    campos: [sucursal, descripcion('¿Cuál es el error que detectás?', 'Error detectado'), texto('material', 'Material con error', '¿En qué material está el error?'),
      adjunto('Foto del material', 'Mandame una foto del material con el error.')] }),
  g('marketing', { id: 'mkt_busqueda_personal', area: 'Marketing', nombre: 'Pauta de búsqueda de personal', roles: AMBOS, asunto: 'MKT-Búsqueda personal',
    cuando: 'Publicar una pauta para buscar personal (repartidor, cocinero, encargado, etc.).',
    aviso: 'La pauta dura como mínimo 15 días, se activa dentro de las 72 hs y no se puede cancelar antes. Los CVs llegan al mail del franquiciado registrado en Brugali. El costo lo informa Administración al cerrar el ticket.',
    campos: [sucursal, opcion('puesto', 'Puesto', '¿Qué puesto estás buscando?',
      ['Repartidor', 'Jefe de cocina', 'Cocinero', 'Ayudante de cocina', 'Encargado de mostrador', 'Venta/atención al cliente', 'Encargado de sucursal'],
      { propiedad: 'busqueda_labora__nombre_puesto' })] }),

  // ───── Centro de atención (mercadería)
  g('centro', { id: 'ca_solicitud_mercaderia', area: 'Mercadería', nombre: 'Solicitud de mercadería (refuerzo)', roles: AMBOS, asunto: 'Solicitud de refuerzo',
    cuando: 'Pedir un refuerzo de mercadería ya cargado en el portal SiPedidos.',
    aviso: 'Recordá que primero tenés que cargar el pedido en SiPedidos. Si ya lo hiciste, te pido unos datos 👇',
    campos: [sucursal, opcion('retiro', 'Forma de entrega', '¿Retirás en depósito o enviamos por encomienda?', ['Deposito', 'Encomienda']),
      entero('ult_digitos', 'Últimos 5 dígitos de la sincronización', '¿Cuáles son los últimos 5 dígitos de la sincronización del pedido?')] }),
  g('centro', { id: 'ca_entrega', area: 'Mercadería', nombre: 'Problema en la entrega', roles: AMBOS, asunto: 'Entrega incorrecta',
    cuando: 'Faltante o error en la mercadería recibida (cantidad, producto equivocado).',
    campos: [sucursal, producto, cantidad, descripcion('Contanos brevemente el detalle del problema.', 'Detalle del problema'),
      opcion('facturado', 'Producto facturado', '¿El producto está facturado?', ['Si', 'No']), nroFactura, llegaProx,
      adjunto('Remito', 'Mandame una foto del remito.')] }),
  g('centro', { id: 'ca_devolucion', area: 'Mercadería', nombre: 'Devolución de producto', roles: AMBOS, asunto: 'Devolucion producto',
    cuando: 'Informar un producto que devolvió.',
    campos: [sucursal, producto, texto('cantidad', 'Cantidad o peso devuelto', '¿Qué cantidad o peso devolviste?'),
      texto('nro_remito', 'Nro. de remito', '¿Cuál es el número de remito?'), descripcion('¿Por qué lo devolviste?', 'Motivo de la devolución'), adjuntos] }),
  g('centro', { id: 'ca_arrocera', area: 'Mercadería', nombre: 'Préstamo de arrocera', roles: AMBOS, asunto: 'Prestamo Arrocera',
    cuando: 'Pedir prestada una arrocera.',
    aviso: 'Antes de pedir el préstamo tené en cuenta: el plazo máximo es de 15 días corridos; se entrega limpia y revisada; al finalizar se cobra la limpieza; los daños no reportados o el mal uso se cobran; está sujeto a stock en depósito. Una vez autorizado, tu Ejecutiva de Cuentas coordina el retiro.',
    campos: [sucursal, descripcion('Detallanos el motivo de la solicitud del préstamo.', 'Motivo del préstamo')] }),

  // ───── Calidad
  g('calidad', { id: 'cal_falla', area: 'Calidad', nombre: 'Falla del producto', roles: AMBOS, asunto: 'Reclamo proveedor',
    cuando: 'Discrepancias en un producto recibido: cantidad, peso, presentación o empaque.',
    campos: [sucursal, producto, texto('problema', 'Detalle del problema', 'Detallá brevemente el problema.'), nroFactura,
      texto('cantidad', 'Cantidad o peso fallado', 'Especificá la cantidad o peso que está fallado.'), descripcion('¿Cuál es la falla detectada?', 'Falla detectada'), lote,
      adjunto('Foto del problema', 'Mandame una foto o archivo del problema.')] }),
  g('calidad', { id: 'cal_estado', area: 'Calidad', nombre: 'Estado del producto (inocuidad)', roles: AMBOS, asunto: 'Inocuidad',
    cuando: 'Un producto llegó en mal estado: color, textura, olor o condiciones.',
    campos: [sucursal, producto, descripcion('Describí el estado observado (color, textura, olor, condiciones).', 'Estado observado'), llegaProx, nroFactura,
      texto('cantidad', 'Cantidad o peso fallado', 'Especificá la cantidad o peso que está fallado.'), lote,
      opcion('devolucion', 'Tipo de devolución', '¿Se devolvió en el momento o se coordina nota de devolución?', ['En el momento', 'Coordinar nota']),
      adjunto('Foto del problema', 'Mandame una foto o archivo del problema.')] }),

  // ───── Administración (sólo franquiciados)
  g('administracion', { id: 'adm_cuenta_bloqueada', area: 'Administración', nombre: 'Cuenta bloqueada / compromiso de pago', roles: FRANQ, asunto: 'Bloqueo Cuenta',
    cuando: 'La cuenta está suspendida por deuda y quiere generar un compromiso de pago.',
    aviso: 'Tu cuenta puede suspenderse si hay saldo adeudado al vencimiento. Para reactivarla podés pagar el total o pedir un compromiso de pago. Generar el compromiso no habilita la cuenta automáticamente: se reactiva si se aprueba y se cumple.',
    campos: [sucursal, fecha('fecha_factura', 'Vencimiento de la factura', '¿Cuál es la fecha de vencimiento de la factura? (dd/mm/aaaa)'),
      entero('monto', 'Monto adeudado', '¿Cuál es el monto adeudado? (sin símbolos, puntos ni comas)'),
      opcion('tipo_deuda', 'Tipo de deuda', '¿Qué tipo de deuda es?', ['Fee', 'Mercadería']),
      opcion('metodo', 'Método de pago', '¿Con qué método vas a cancelarla?', ['Efectivo', 'Transferencia']),
      fecha('fecha_pago', 'Fecha de cancelación', '¿Qué día la vas a cancelar? (dd/mm/aaaa)')] }),
  g('administracion', { id: 'adm_comprobante', area: 'Administración', nombre: 'Envío de comprobante de pago', roles: FRANQ, asunto: 'Enviar comprobante',
    cuando: 'Mandar un comprobante de pago para que Administración lo impute.',
    campos: [sucursal, adjunto('Comprobante', 'Adjuntá el comprobante.'),
      texto('imputacion', 'A qué comprobante imputar', '¿A qué comprobante imputamos el pago? Si tenés más de una sucursal, indicá a cuál.')] }),
  g('administracion', { id: 'adm_factura', area: 'Administración', nombre: 'Reclamo sobre una factura', roles: FRANQ, asunto: 'Reclamo - En tu factura',
    cuando: 'Detectó una diferencia o error en una factura.',
    campos: [sucursal, texto('nro_factura', 'Nro. de factura', '¿Cuál es el número de factura?'), descripcion('¿Cuál es el detalle del reclamo?', 'Detalle del reclamo')] }),
  g('administracion', { id: 'adm_imputacion', area: 'Administración', nombre: 'Reclamo por imputación de pagos', roles: FRANQ, asunto: 'Reclamo - Imputacion de pagos',
    cuando: 'Un pago que no se imputó bien en la cuenta corriente.',
    campos: [sucursal, fecha('fecha_pago', 'Fecha del pago', '¿Cuál es la fecha del pago? (dd/mm/aaaa)'), descripcion('¿Qué diferencia detectaste?', 'Diferencia detectada'),
      texto('aclaracion', 'Aclaración', '¿Querés agregar alguna aclaración?', { requerido: false })] }),
  g('administracion', { id: 'adm_no_disponible', area: 'Administración', nombre: 'Mensaje para Administración', roles: FRANQ, asunto: 'Administracion No disponible',
    cuando: 'Quiere dejarle un mensaje a Administración porque no está disponible.',
    campos: [sucursal, texto('problema', 'Consulta', 'Contanos en qué podemos ayudarte.')] }),
];
