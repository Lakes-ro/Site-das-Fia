// Envia os avisos para o celular (Web Push).
// GET  -> chave pública, que o navegador usa para autorizar o aparelho
// POST -> chamado pelo banco a cada aviso ou mensagem (x-hook-secret),
//         ou pela própria pessoa, com login, para enviar um teste a si mesma
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false } });

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const loadConfig = async () => {
  const read = async () => {
    const { data, error } = await db.from('push_config').select('*').single();
    if (error) throw error;
    return data;
  };
  let config = await read();
  if (!config.vapid_public) {
    // Primeira vez: cria o par de chaves. O filtro evita que duas chamadas gravem pares diferentes.
    const keys = webpush.generateVAPIDKeys();
    const { error } = await db.from('push_config')
      .update({ vapid_public: keys.publicKey, vapid_private: keys.privateKey }).eq('id', true).is('vapid_public', null);
    if (error) throw error;
    config = await read();
  }
  return config;
};

type Notice = { userId: string; title: string; body: string; hash: string; tag: string };

const fromNotification = async (id: string): Promise<Notice | null> => {
  const { data: n, error } = await db.from('notifications')
    .select('id, user_id, entry_id, birthday_date, birthday_stage, actor:actor_id(full_name), birthday:birthday_id(name), reaction:reaction_id(emoji), comment:comment_id(id)')
    .eq('id', id).maybeSingle();
  if (error) throw error;
  if (!n) return null;
  // deno-lint-ignore no-explicit-any
  const row = n as any;
  if (row.birthday_date) {
    const [, m, d] = row.birthday_date.split('-');
    const when = row.birthday_stage === 0 ? 'é hoje!' : row.birthday_stage === 1 ? `é amanhã (${d}/${m})` : `está chegando: ${d}/${m}`;
    return { userId: row.user_id, title: 'Aniversário', body: `O aniversário de ${row.birthday?.name} ${when}`, hash: 'birthdays', tag: `bday-${id}` };
  }
  const what = row.reaction ? `reagiu ${row.reaction.emoji} à sua publicação`
    : row.comment ? 'comentou na sua publicação' : 'publicou no feed';
  return { userId: row.user_id, title: row.actor?.full_name || 'Cápsula do Tempo', body: what, hash: `post=${row.entry_id}`, tag: `post-${row.entry_id}` };
};

// O texto da mensagem não vai no aviso: ele aparece com a tela bloqueada
const fromMessage = async (id: string): Promise<Notice | null> => {
  const { data, error } = await db.from('messages')
    .select('to_user_id, from_user_id, sender:from_user_id(full_name)').eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  // deno-lint-ignore no-explicit-any
  const row = data as any;
  return { userId: row.to_user_id, title: row.sender?.full_name || 'Nova mensagem', body: 'Enviou uma mensagem para você', hash: 'chat', tag: `chat-${row.from_user_id}` };
};

const send = async (notice: Notice, config: { vapid_public: string; vapid_private: string }) => {
  const { data: blocked } = await db.from('blocked_accounts').select('user_id').eq('user_id', notice.userId).maybeSingle();
  if (blocked) return { sent: 0, failed: 0 };
  const { data: subs, error } = await db.from('push_subscriptions').select('endpoint, p256dh, auth').eq('user_id', notice.userId);
  if (error) throw error;

  const payload = JSON.stringify({ title: notice.title, body: notice.body, hash: notice.hash, tag: notice.tag });
  const results = await Promise.all((subs || []).map(async (s) => {
    try {
      const request = webpush.generateRequestDetails(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload,
        {
          TTL: 86400, urgency: 'high',
          vapidDetails: {
            subject: 'https://github.com/Lakes-ro/Site-das-Fia',
            publicKey: config.vapid_public, privateKey: config.vapid_private
          }
        });
      const headers = { ...request.headers } as Record<string, string>;
      delete headers['Content-Length'];
      const res = await fetch(request.endpoint, { method: 'POST', headers, body: request.body, signal: AbortSignal.timeout(10000) });
      await res.body?.cancel();
      // Aparelho que desinstalou ou desautorizou: sai da lista
      if (res.status === 404 || res.status === 410) await db.from('push_subscriptions').delete().eq('endpoint', s.endpoint);
      if (!res.ok) console.error('push recusado', res.status, new URL(s.endpoint).host);
      return res.ok;
    } catch (error) {
      console.error('push falhou', (error as Error).message);
      return false;
    }
  }));
  return { sent: results.filter(Boolean).length, failed: results.filter((ok) => !ok).length };
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  try {
    const config = await loadConfig();
    if (req.method === 'GET') return json({ publicKey: config.vapid_public });
    if (req.method !== 'POST') return json({ error: 'método inválido' }, 405);

    const secret = req.headers.get('x-hook-secret');
    if (secret) {
      if (secret !== config.hook_secret) return json({ error: 'não autorizado' }, 401);
      const { table, id } = await req.json();
      const notice = table === 'messages' ? await fromMessage(id) : table === 'notifications' ? await fromNotification(id) : null;
      return json(notice ? await send(notice, config) : { sent: 0, failed: 0 });
    }

    const token = (req.headers.get('authorization') || '').replace(/^Bearer /i, '');
    const { data: { user } } = await db.auth.getUser(token);
    if (!user) return json({ error: 'não autorizado' }, 401);
    return json(await send({
      userId: user.id, title: 'Deu certo!', body: 'Os avisos estão funcionando neste celular.', hash: 'feed', tag: 'teste'
    }, config));
  } catch (error) {
    console.error(error);
    return json({ error: 'erro interno' }, 500);
  }
});
