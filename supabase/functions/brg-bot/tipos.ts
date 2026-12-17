// Tipos compartidos del cerebro de Brugali.

export type Rol = 'Franquiciados' | 'Colaborador';

export type TipoCampo =
  | 'sucursal'   // id de sucursal, validado contra las sucursales habilitadas del contacto
  | 'texto'
  | 'entero'
  | 'fecha'      // dd/mm/aaaa
  | 'opcion'     // una de `opciones`
  | 'email'
  | 'nombre'     // nombre y apellido
  | 'producto'   // código de 8 caracteres que empieza con L, validado en Apps Script
  | 'adjunto'    // al menos un archivo
  | 'adjuntos';  // opcionales, hasta 3

export type Campo = {
  id: string;
  etiqueta: string;          // cómo aparece en la descripción del ticket
  pregunta: string;          // texto aprobado con el que el bot lo pide
  tipo: TipoCampo;
  opciones?: string[];
  opciones_rol?: Partial<Record<Rol, string[]>>;   // opciones distintas según el menú (franquiciado o local)
  requisito?: string;        // valor necesario para seguir; con otro valor se corta con el texto `si_no`
  si_no?: string;
  requerido?: boolean;       // por defecto true (adjuntos: siempre opcional)
  propiedad?: string;        // propiedad extra de HubSpot que recibe el valor
};

export type Prioridad = 'URGENTE' | 'ALTA' | 'MEDIA' | 'BAJA';

export type Gestion = {
  id: string;
  menu: string;              // opción del menú principal (nivel 1)
  area: string;              // nivel 2
  prioridad: Prioridad;
  sla: string;               // tiempo de resolución comprometido
  responsable: string;       // clave de brg_responsables; "ejecutiva" = la de la sucursal
  nombre: string;
  cuando: string;            // cuándo corresponde: lo lee la IA para elegir la gestión
  roles: Rol[];
  asunto: string;
  pipeline: string;
  etapa: string;
  aviso?: string;            // texto aprobado que se muestra antes de pedir datos
  campos: Campo[];
  activa?: boolean;
};

export type Tema = {
  id: string;
  area: string;
  tema: string;
  palabras_clave: string;
  respuesta: string;
  roles: Rol[];
};

export type Sucursal = { id: string; nombre: string };

export type Adjunto = { tipo: string; url: string };

export type Estado = {
  rol: Rol | null;
  sucursales: Sucursal[];
  identificado_en: string | null;    // ISO; se refresca cada IDENT_HORAS
  flujo: null | 'gestion' | 'confirmar' | 'derivar' | 'ticket';   // derivar/ticket: esperan sucursal o número
  gestion: string | null;
  datos: Record<string, string>;
  adjuntos: Adjunto[];
  pedido: string | null;             // id del campo que se le está pidiendo
  intentos: number;                  // respuestas inválidas seguidas al mismo campo
  ultimo_tema: string | null;
  destino: string | null;            // a quién derivar cuando falta la sucursal
  candidatos?: string[];             // opciones numeradas ofrecidas: "g:<gestion>", "m:<menu>", "h:<destino>"
};

export type Caso = {
  gestion: Gestion;
  sucursal: string | null;
  datos: Record<string, string>;
  adjuntos: Adjunto[];
  descripcion: string;
  propiedades: Record<string, string>;
};

export type Salida = {
  salida: 'RESPONDER' | 'DERIVAR' | 'IGNORAR';
  respuesta: string;
  estado: Estado;
  nota?: string;
  cola?: string;        // clave de cola para el flujo de Botmaker (clave de ejecutiva, administracion, general)
  caso?: Caso;          // el servidor lo registra y completa la respuesta con el número
  consulta_ticket?: string;
  derivacion?: { destino: string; sucursal: string | null };
  evento?: string;      // punto del recorrido, para el registro de uso
};

export const estadoInicial = (): Estado => ({
  rol: null, sucursales: [], identificado_en: null,
  flujo: null, gestion: null, datos: {}, adjuntos: [], pedido: null, intentos: 0, ultimo_tema: null, destino: null,
});
