/* BRG-PROCESAR-TURNO · Asistente IA de Brugali (subbot piloto)
 * Una llamada HTTP por mensaje. Deja brg_respuesta, brg_salida, brg_nota y brg_cola.
 * La caja de Botmaker que sigue muestra ${brg_respuesta}.
 * Variables a crear a mano en Botmaker: brg_respuesta, brg_salida, brg_nota, brg_cola, brg_ultimo_id.
 * La credencial viaja como Secret de Botmaker (bmSecret) en el header X-BRG-Integration.
 */
const CONFIG = {
  url: 'https://rrqusgazglpypzruoaxt.supabase.co/functions/v1/brg-bot',
};
const ERROR_MESSAGE = 'Disculpá, no pude procesar tu mensaje. Probá de nuevo en un momento 🙏';

function show(salida, texto, nota, cola) {
  user.set('brg_respuesta', texto || '');
  user.set('brg_salida', salida);
  user.set('brg_nota', nota || '');
  user.set('brg_cola', cola || '');
}

function urls(value, type) {
  if (!Array.isArray(value)) return [];
  return value.filter(v => typeof v === 'string' && v.startsWith('https://') && v.length < 2048).map(url => ({ type, url }));
}

async function main() {
  show('IGNORAR', '');
  const native = context.userData || {};
  const message = context.message || {};
  const contact = String(native.PLATFORM_CONTACT_ID || '').replace(/\D/g, '');
  if (!contact) return;
  const text = typeof message.MESSAGE === 'string' ? message.MESSAGE : '';
  const attachments = [...urls(message.AUDIOS_URLS, 'audio'), ...urls(message.IMAGES_URLS, 'image'), ...urls(message.FILES_URLS, 'file'), ...urls(message.VIDEOS_URLS, 'video')].slice(0, 3);
  if (!text.trim() && !attachments.length) return;
  const id = String(message._id_ || native.variables?.lastUserMessageID || '');
  if (id && user.get('brg_ultimo_id') === id) return;

  let response;
  try {
    response = await rp({
      uri: CONFIG.url, method: 'POST', bmSecret: true, json: true, timeout: 25000,
      simple: false, resolveWithFullResponse: true,
      headers: { 'Content-Type': 'application/json' },
      body: { contact_id: contact, channel_id: String(native.CHAT_CHANNEL_ID || ''), message_id: id, text, attachments },
    });
  } catch (e) {
    bmconsole.log('BRG: sin respuesta del servidor');
    return show('RESPONDER', ERROR_MESSAGE);
  }
  const body = response && response.body;
  if (!response || response.statusCode !== 200 || !body || typeof body.salida !== 'string') {
    bmconsole.log('BRG: respuesta inválida http=' + (response && response.statusCode));
    return show('RESPONDER', ERROR_MESSAGE);
  }
  if (id) user.set('brg_ultimo_id', id);
  if (body.salida === 'IGNORAR') return;
  show(body.salida === 'DERIVAR' ? 'DERIVAR' : 'RESPONDER', body.respuesta, body.nota, body.cola);
}

main().catch(() => show('RESPONDER', ERROR_MESSAGE)).finally(() => result.done());
