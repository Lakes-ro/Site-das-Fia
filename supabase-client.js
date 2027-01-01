// ============================================
// CLIENTE SUPABASE + HELPERS GLOBAIS
// ============================================

let supabaseClient = null;

(function initSupabase() {
  try {
    const { createClient } = supabase;
    supabaseClient = createClient(
      window.SUPABASE_CONFIG.url,
      window.SUPABASE_CONFIG.anonKey
    );
    console.log('✅ Cliente Supabase inicializado');
  } catch (error) {
    console.error('❌ Erro ao inicializar Supabase:', error);
  }
})();

// ============================================
// SANITIZAÇÃO — PROTEÇÃO CONTRA XSS
// Escapa caracteres HTML antes de qualquer
// inserção via innerHTML. Usar em TODOS os
// dados vindos do banco ou do usuário.
// ============================================

const sanitize = (str) => {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g,  '&amp;')
    .replace(/</g,  '&lt;')
    .replace(/>/g,  '&gt;')
    .replace(/"/g,  '&quot;')
    .replace(/'/g,  '&#x27;')
    .replace(/\//g, '&#x2F;');
};

// ============================================
// CACHE DE PERFIL — EVITA ROUND-TRIPS
// Armazena perfis já buscados na sessão.
// Invalidado no logout via clearProfileCache().
// ============================================

const _profileCache = new Map();

const getProfile = async (userId) => {
  if (_profileCache.has(userId)) return _profileCache.get(userId);

  const { data, error } = await supabaseClient
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .single();

  if (error) throw error;
  _profileCache.set(userId, data);
  return data;
};

const clearProfileCache = () => _profileCache.clear();

// Invalida entrada específica do cache (ex: após atualizar tema)
const invalidateProfile = (userId) => _profileCache.delete(userId);

// ============================================
// HELPERS DE AUTH
// ============================================

const getUser = async () => {
  const { data: { user }, error } = await supabaseClient.auth.getUser();
  if (error) throw error;
  if (!user) throw new Error('Usuário não autenticado');
  return user;
};

// ============================================
// UPLOAD DE MÍDIA
// ============================================

const uploadMedia = async (file) => {
  const fileExt = file.name.split('.').pop().toLowerCase();
  const fileName = `${crypto.randomUUID()}_${Date.now()}.${fileExt}`;

  const { error: uploadError } = await supabaseClient.storage
    .from('family-media')
    .upload(fileName, file);

  if (uploadError) throw uploadError;

  const { data: { publicUrl } } = supabaseClient.storage
    .from('family-media')
    .getPublicUrl(fileName);

  return publicUrl;
};

// Remove do armazenamento um arquivo enviado pela própria pessoa
const removeMedia = async (url) => {
  const path = (url || '').split('/family-media/')[1];
  if (!path) return true;
  const { error } = await supabaseClient.storage
    .from('family-media').remove([decodeURIComponent(path.split('?')[0])]);
  if (error) console.warn('Arquivo não removido:', error.message);
  return !error;
};

// ============================================
// AVATAR — foto de perfil ou iniciais
// ============================================

const avatarHtml = (profile, className) => {
  const initials = (profile?.full_name || '?').trim().split(/\s+/).map(n => n[0]).join('').toUpperCase().slice(0, 2);
  return `<div class="${className}">${profile?.avatar_url
    ? `<img class="avatar-img" src="${sanitize(profile.avatar_url)}" alt="">`
    : sanitize(initials)}</div>`;
};

// ============================================
// ERROS — o banco recusa o que o pai pausou no painel
// ============================================

const friendlyError = (error) => error?.code === '42501'
  ? 'O pai pausou este recurso por enquanto.'
  : 'Erro: ' + error.message;

// ============================================
// EXPORTAR PARA USO GLOBAL
// ============================================

window.supabaseClient    = supabaseClient;
window.sanitize          = sanitize;
window.getUser           = getUser;
window.getProfile        = getProfile;
window.clearProfileCache = clearProfileCache;
window.invalidateProfile = invalidateProfile;
window.uploadMedia       = uploadMedia;
window.removeMedia       = removeMedia;
window.avatarHtml        = avatarHtml;
window.friendlyError     = friendlyError;
