// ============================================
// AVISOS NO CELULAR (Web Push)
// ============================================

const PUSH_SUPPORTED = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const _isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const _isStandalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

const _pushOff = (value) => {
  try {
    if (value === undefined) return localStorage.getItem('pushOff') === '1';
    value ? localStorage.setItem('pushOff', '1') : localStorage.removeItem('pushOff');
  } catch (_) {}
  return false;
};

const _keyBytes = (base64url) => {
  const raw = atob(base64url.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(base64url.length / 4) * 4, '='));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
};

const _subscribe = async () => {
  const reg = await navigator.serviceWorker.ready;
  const existing = await reg.pushManager.getSubscription();
  if (existing) return existing;
  const { data, error } = await supabaseClient.functions.invoke('push', { method: 'GET' });
  if (error) throw error;
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: _keyBytes(data.publicKey) });
};

const _saveSubscription = async (sub, userId) => {
  const { endpoint, keys } = sub.toJSON();
  await supabaseClient.from('push_subscriptions').delete().eq('endpoint', endpoint);
  return (await supabaseClient.from('push_subscriptions')
    .insert({ endpoint, user_id: userId, p256dh: keys.p256dh, auth: keys.auth })).error;
};

const enablePush = async (userId) => {
  let sub   = await _subscribe();
  let error = await _saveSubscription(sub, userId);
  if (error?.code === '23505') {
    // O aparelho estava ligado a outra conta: troca o registro para não misturar os avisos
    await sub.unsubscribe();
    sub   = await _subscribe();
    error = await _saveSubscription(sub, userId);
  }
  if (error) throw error;
};

// Também roda ao sair da conta, para o próximo usuário do aparelho não receber os avisos
const disablePush = async () => {
  if (!PUSH_SUPPORTED) return;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await supabaseClient.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
  await sub.unsubscribe();
};

const _pushState = async () => {
  if (_isIOS && !_isStandalone()) return 'instalar';
  if (!PUSH_SUPPORTED) return 'sem-suporte';
  if (Notification.permission === 'denied') return 'negado';
  const reg = await navigator.serviceWorker.getRegistration();
  return Notification.permission === 'granted' && await reg?.pushManager.getSubscription() ? 'ligado' : 'desligado';
};

const PUSH_TEXT = {
  'instalar':    'No iPhone, os avisos só funcionam pelo ícone na tela de início. Adicione o ícone primeiro: o passo a passo mostra como.',
  'sem-suporte': 'Este navegador não recebe avisos. No Android, use o Chrome. No iPhone, é preciso iOS 16.4 ou mais novo.',
  'negado':      'Os avisos foram bloqueados neste aparelho. O passo a passo mostra como liberar nos ajustes do celular.',
  'ligado':      'Ligado: este aparelho recebe os avisos, mesmo com o site fechado.',
  'desligado':   'Desligado: toque em Ativar avisos e depois em Permitir.'
};

const renderPush = async () => {
  const state  = await _pushState();
  const status = document.getElementById('pushStatus');
  status.textContent = PUSH_TEXT[state];
  status.className   = `push-status ${state}`;
  document.getElementById('btnPushOn').hidden   = state !== 'desligado';
  document.getElementById('btnPushTest').hidden = state !== 'ligado';
  document.getElementById('btnPushOff').hidden  = state !== 'ligado';
  const card = document.getElementById('pushCard');
  let hidden = false;
  try { hidden = localStorage.getItem('pushCardHidden') === '1'; } catch (_) {}
  card.hidden = hidden || _pushOff() || state === 'ligado' || state === 'sem-suporte';
};

const openPushModal = async () => {
  _toggleSidebar(false);
  await renderPush();
  document.getElementById('pushModal').classList.add('active');
};

const _pushAction = (id, busyText, action) => {
  const btn = document.getElementById(id);
  btn?.addEventListener('click', async () => {
    const label = btn.textContent;
    btn.disabled = true; btn.textContent = busyText;
    try { await action(); }
    catch (error) { console.error('Avisos no celular:', error); alert('Não deu certo: ' + error.message); }
    finally { btn.disabled = false; btn.textContent = label; renderPush(); }
  });
};

_pushAction('btnPushOn', 'Ativando...', async () => {
  // A permissão precisa ser o primeiro pedido depois do toque (regra do iPhone)
  if (await Notification.requestPermission() !== 'granted') return;
  await enablePush(currentUser.id);
  _pushOff(false);
});
_pushAction('btnPushOff', 'Desativando...', async () => { await disablePush(); _pushOff(true); });
_pushAction('btnPushTest', 'Enviando...', async () => {
  const { data, error } = await supabaseClient.functions.invoke('push', { method: 'POST' });
  if (error) throw error;
  if (!data.sent) throw new Error('o aviso não foi entregue. Desative e ative de novo.');
});

document.getElementById('navPush')?.addEventListener('click', openPushModal);
document.getElementById('btnPushCard')?.addEventListener('click', openPushModal);
document.getElementById('btnPushCardHide')?.addEventListener('click', () => {
  try { localStorage.setItem('pushCardHidden', '1'); } catch (_) {}
  document.getElementById('pushCard').hidden = true;
});
document.querySelector('#pushModal .modal-close')?.addEventListener('click', () =>
  document.getElementById('pushModal').classList.remove('active'));

// Toque no aviso: #chat, #birthdays ou #post=<id>
const openFromHash = (hash) => {
  const post = /^post=([0-9a-f-]{36})$/.exec(hash);
  if (post) openPost(post[1]);
  else if (['feed', 'chat', 'birthdays'].includes(hash)) switchView(hash);
};

const initPush = async (userId) => {
  try {
    if ('serviceWorker' in navigator) {
      await navigator.serviceWorker.register('sw.js');
      navigator.serviceWorker.addEventListener('message', (e) => { if (e.data?.openHash) openFromHash(e.data.openHash); });
    }
    // Já autorizado neste aparelho: confirma o registro para a conta que entrou
    if (PUSH_SUPPORTED && Notification.permission === 'granted' && !_pushOff()
        && !(_isIOS && !_isStandalone())) await enablePush(userId);
  } catch (error) { console.warn('Avisos no celular:', error.message); }
  renderPush();
};
