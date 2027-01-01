// ============================================
// ORQUESTRADOR PRINCIPAL
// ============================================

let currentUser    = null;
let currentProfile = null;

// ---- Acesso secreto ao painel do pai ----
// Clique 3x no logo da navbar em < 2s
let _secretTapCount = 0;
let _secretTapTimer = null;

const _initSecretAccess = () => {
  // Método 1: clique 3x no logo da navbar em < 2s
  const brand = document.querySelector('.nav-brand');
  if (brand) {
    brand.addEventListener('click', () => {
      if (currentProfile?.role !== 'pai') return;
      _secretTapCount++;
      clearTimeout(_secretTapTimer);
      if (_secretTapCount >= 3) {
        _secretTapCount = 0;
        switchView('admin');
        return;
      }
      _secretTapTimer = setTimeout(() => { _secretTapCount = 0; }, 2000);
    });
  }

  // Método 2 (fallback): Ctrl+Shift+P abre o painel diretamente
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.shiftKey && e.key === 'P') {
      e.preventDefault();
      if (currentProfile?.role !== 'pai') return;
      switchView('admin');
    }
  });

  // Método 3 (mobile fallback): toque longo (2s) no nome do usuário na navbar
  const navUsername = document.getElementById('navUsername');
  if (navUsername) {
    let longPressTimer = null;
    navUsername.addEventListener('touchstart', () => {
      if (currentProfile?.role !== 'pai') return;
      longPressTimer = setTimeout(() => {
        switchView('admin');
      }, 2000);
    });
    navUsername.addEventListener('touchend',   () => clearTimeout(longPressTimer));
    navUsername.addEventListener('touchmove',  () => clearTimeout(longPressTimer));
  }
};

// ============================================
// INICIALIZAÇÃO
// ============================================

const initApp = async () => {
  try {
    const { data: { user }, error } = await supabaseClient.auth.getUser();
    if (error || !user) { window.location.href = 'index.html'; return; }

    currentUser    = user;
    currentProfile = await getProfile(user.id);
    if (!currentProfile) throw new Error('Perfil não encontrado.');

    document.getElementById('navUsername').textContent =
      currentProfile.username || currentProfile.full_name || 'Usuário';

    _initThemeToggle();           // primeiro o claro/escuro
    await loadUserTheme(user.id); // depois as cores que a pessoa escolheu
    setupMenu();
    _initSecretAccess();

    switchView('feed');

    subscribeToFeed();
    subscribeToChatMessages(user.id);
    await updateUnreadCount();
    await initSocial(user.id);

    console.log(`✅ App | ${currentProfile.username} | ${currentProfile.role}`);
  } catch (error) {
    console.error('❌', error);
    alert(`Erro: ${error.message}`);
    window.location.href = 'index.html';
  }
};

// ============================================
// MENU
// ============================================

const setupMenu = () => {
  const adminMenu     = document.getElementById('adminMenu');
  const chatMenuLabel = document.getElementById('chatMenuLabel');
  const myDiaryItems  = document.querySelectorAll('[data-view="my-space"]');

  if (currentProfile?.role === 'pai') {
    // Painel do pai COMPLETAMENTE oculto do menu
    // Acesso apenas pelo toque secreto no logo (3x)
    if (adminMenu)     adminMenu.style.display = 'none';
    if (chatMenuLabel) chatMenuLabel.textContent = 'Chat';
    myDiaryItems.forEach(i => { i.style.display = 'none'; });
  } else {
    if (adminMenu)     adminMenu.style.display = 'none';
    if (chatMenuLabel) chatMenuLabel.textContent = 'Chat';
    myDiaryItems.forEach(i => { i.style.display = ''; });
  }
};

// ============================================
// DARK / LIGHT MODE TOGGLE
// ============================================

const _initThemeToggle = () => {
  const btn = document.getElementById('navThemeToggle');
  if (!btn) return;

  const render = (scheme) => {
    _applyColorScheme(scheme);
    btn.innerHTML = `<span class="icon">${icon(scheme === 'dark' ? 'sun' : 'moon')}</span>
      <span>${scheme === 'dark' ? 'Modo claro' : 'Modo escuro'}</span>`;
  };
  render(getColorScheme());

  btn.addEventListener('click', () => {
    const next = getColorScheme() === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('colorScheme', next); } catch (_) {}
    render(next);
  });
};

// Escolha salva; sem escolha, segue o aparelho
const getColorScheme = () => {
  let saved = null;
  try { saved = localStorage.getItem('colorScheme'); } catch (_) {}
  return saved || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
};

// Paletas base — independentes do tema customizado (Chameleon Engine)
// O toggle dark/light redefine APENAS bg-color, bg-secondary, text-color e border-color.
// primary-color e font-family do usuário são preservados.
const COLOR_SCHEMES = {
  dark: {
    '--bg-color':       '#0F1228',
    '--bg-secondary':   '#1A1F3D',
    '--text-color':     '#F3F4FB',
    '--text-secondary': '#A9AFCF',
    '--border-color':   '#2D3461',
  },
  light: {
    '--bg-color':       '#F3F1FB',
    '--bg-secondary':   '#FFFFFF',
    '--text-color':     '#1B1836',
    '--text-secondary': '#625E82',
    '--border-color':   '#DFDBF0',
  }
};

const _applyColorScheme = (scheme) => {
  const root   = document.documentElement;
  const colors = COLOR_SCHEMES[scheme] || COLOR_SCHEMES.dark;

  // Aplica via setProperty para vencer qualquer inline style do Chameleon Engine
  Object.entries(colors).forEach(([prop, val]) => {
    root.style.setProperty(prop, val);
  });

  // Atributo para fallback CSS e debugging
  root.setAttribute('data-scheme', scheme);
};

// ============================================
// NAVEGAÇÃO
// ============================================

document.querySelector('.sidebar-menu')?.addEventListener('click', (e) => {
  const item = e.target.closest('.menu-item');
  if (!item) return;
  e.preventDefault();
  const viewName = item.getAttribute('data-view');
  if (viewName) _goTo(viewName);
});

document.querySelector('.bottom-nav')?.addEventListener('click', (e) => {
  const item = e.target.closest('[data-view]');
  if (item) _goTo(item.getAttribute('data-view'));
});

document.getElementById('bottomNewPost')?.addEventListener('click', () => {
  document.getElementById('btnShareEntry')?.click();
});

const _toggleSidebar = (open) => {
  document.querySelector('.sidebar')?.classList.toggle('active', open);
  document.querySelector('.sidebar-backdrop')?.classList.toggle('active', open);
};
document.getElementById('navSettings')?.addEventListener('click', () => _toggleSidebar(false));
document.getElementById('navMenu')?.addEventListener('click', () => _toggleSidebar(true));
document.querySelector('.sidebar-backdrop')?.addEventListener('click', () => _toggleSidebar(false));

// Navegação pelo menu: "Perfil" abre sempre o próprio
const _goTo = (viewName) => {
  if (viewName === 'profile') _profileUserId = null;
  _toggleSidebar(false);
  switchView(viewName);
};

const switchView = (viewName, { skipLoad = false } = {}) => {
  document.querySelectorAll('[data-view]').forEach(i =>
    i.classList.toggle('active', i.getAttribute('data-view') === viewName));
  window.scrollTo(0, 0);
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));

  const actions = {
    'my-space':   () => { showView('mySpaceView');  loadMyEntries(); },
    'feed':       () => { showView('feedView');     loadFeedRail(); if (!skipLoad) loadFeed(); },
    'profile':    () => { showView('profileView');  loadProfileView(); },
    'chat':       () => { showView('chatView');     initChatView(); },
    'birthdays':  () => { showView('birthdaysView'); loadBirthdays(); },
    'timecapsule':() => { showView('timecapsuleView'); loadTimeCapsules(); },
    'admin':      () => {
      if (currentProfile?.role !== 'pai') return;
      showView('adminView');
      loadAdminPanel();
    }
  };
  actions[viewName]?.();
};

const showView = (id) => {
  const el = document.getElementById(id);
  if (el) el.classList.add('active');
};

// ============================================
// CHAT LAYOUT
// ============================================

const initChatView = () => {
  const contactsPanel = document.getElementById('chatContactsPanel');
  if (currentProfile?.role === 'pai') {
    if (contactsPanel) contactsPanel.style.display = 'flex';
  } else {
    if (contactsPanel) contactsPanel.style.display = 'none';
  }
  loadChatSelector();
};


// ============================================
// ANIVERSÁRIOS
// ============================================

const loadBirthdays = async () => {
  const view = document.getElementById('birthdaysView');
  if (!view) return;

  const content = view.querySelector('.birthdays-content') || view;

  try {
    const user = await getUser();

    const { data: birthdays, error } = await supabaseClient
      .from('birthdays')
      .select('*')
      .eq('user_id', user.id)
      .order('month').order('day');

    if (error) throw error;

    const hoje   = new Date();
    const hojeMes = hoje.getMonth() + 1;
    const hojeDia = hoje.getDate();

    const hoje7 = new Date(hoje);
    hoje7.setDate(hoje7.getDate() + 7);

    const proximosIds = new Set(
      (birthdays || []).filter(b => {
        const bDate = new Date(hoje.getFullYear(), b.month - 1, b.day);
        return bDate >= hoje && bDate <= hoje7;
      }).map(b => b.id)
    );

    content.innerHTML = `
      <div class="birthdays-list">
        ${(birthdays || []).length === 0
          ? '<div class="empty-state"><p>Nenhum aniversário cadastrado.</p></div>'
          : (birthdays || []).map(b => {
              const isBday = b.month === hojeMes && b.day === hojeDia;
              const isProx = proximosIds.has(b.id);
              return `
                <div class="birthday-item ${isBday ? 'today' : ''} ${isProx && !isBday ? 'soon' : ''}">
                  <div class="birthday-avatar">${icon('cake')}</div>
                  <div class="birthday-info">
                    <div class="birthday-name">${sanitize(b.name)}</div>
                    <div class="birthday-date">${String(b.day).padStart(2,'0')}/${String(b.month).padStart(2,'0')}</div>
                  </div>
                  ${isBday ? '<span class="birthday-tag today-tag">Hoje</span>' : ''}
                  ${isProx && !isBday ? '<span class="birthday-tag soon-tag">Em breve</span>' : ''}
                  <button class="birthday-delete" onclick="deleteBirthday('${b.id}')" aria-label="Excluir">${icon('trash-2')}</button>
                </div>`;
            }).join('')}
      </div>
      <div class="birthday-form">
        <h3>Adicionar Aniversário</h3>
        <div class="birthday-input-row">
          <input type="text"    id="bdName"  placeholder="Nome" maxlength="60">
          <input type="number"  id="bdDay"   placeholder="Dia"   min="1" max="31" style="width:70px">
          <input type="number"  id="bdMonth" placeholder="Mês"   min="1" max="12" style="width:70px">
          <button class="btn-primary" style="width:auto;padding:.6rem 1.2rem" onclick="addBirthday()">Salvar</button>
        </div>
      </div>`;
  } catch (error) {
    content.innerHTML = `<div class="error-message">Erro: ${error.message}</div>`;
  }
};

window.addBirthday = async () => {
  const name  = document.getElementById('bdName')?.value.trim();
  const day   = parseInt(document.getElementById('bdDay')?.value);
  const month = parseInt(document.getElementById('bdMonth')?.value);

  if (!name || !day || !month || day < 1 || day > 31 || month < 1 || month > 12) {
    alert('Preencha todos os campos corretamente.'); return;
  }
  try {
    const user = await getUser();
    const { error } = await supabaseClient.from('birthdays')
      .insert({ user_id: user.id, name, day, month });
    if (error) throw error;
    loadBirthdays();
  } catch (e) { alert('Erro: ' + e.message); }
};

window.deleteBirthday = async (id) => {
  if (!confirm('Excluir este aniversário?')) return;
  try {
    const { error } = await supabaseClient.from('birthdays').delete().eq('id', id);
    if (error) throw error;
    loadBirthdays();
  } catch (e) { alert('Erro: ' + e.message); }
};

// ============================================
// CÁPSULA DO TEMPO
// ============================================

const loadTimeCapsules = async () => {
  const view = document.getElementById('timecapsuleView');
  if (!view) return;
  const content = view.querySelector('.capsule-content') || view;

  try {
    const user = await getUser();
    const hoje = new Date().toISOString().split('T')[0];

    const { data: capsules, error } = await supabaseClient
      .from('time_capsules')
      .select('*')
      .eq('user_id', user.id)
      .order('reveal_date', { ascending: true });

    if (error) throw error;

    const locked   = (capsules || []).filter(c => c.reveal_date > hoje);
    const unlocked = (capsules || []).filter(c => c.reveal_date <= hoje);

    content.innerHTML = `
      ${unlocked.length ? `
        <div class="capsule-section">
          <h3>Prontas para abrir</h3>
          ${unlocked.map(c => `
            <div class="capsule-card unlocked">
              <div class="capsule-date">Criada para: ${new Date(c.reveal_date + 'T12:00:00').toLocaleDateString('pt-BR')}</div>
              <div class="capsule-content-text">${sanitize(c.content)}</div>
              <button class="btn-secondary" style="width:auto;margin-top:.75rem;padding:.4rem .9rem;font-size:.85rem"
                onclick="deleteCapsule('${c.id}')">Arquivar</button>
            </div>`).join('')}
        </div>` : ''}

      <div class="capsule-section">
        <h3>Lacradas</h3>
        ${locked.length
          ? locked.map(c => `
            <div class="capsule-card locked">
              <div class="capsule-icon">${icon('lock')}</div>
              <div class="capsule-info">
                <div class="capsule-label">Mensagem lacrada</div>
                <div class="capsule-date">Abre em: ${new Date(c.reveal_date + 'T12:00:00').toLocaleDateString('pt-BR')}</div>
              </div>
              <button class="capsule-delete" onclick="deleteCapsule('${c.id}')" aria-label="Excluir">${icon('trash-2')}</button>
            </div>`).join('')
          : '<div class="empty-state" style="padding:1rem 0"><p>Nenhuma cápsula lacrada.</p></div>'}
      </div>

      <div class="capsule-form">
        <h3>Criar nova cápsula</h3>
        <div class="form-group">
          <label>Mensagem (só você lerá, na data que escolher)</label>
          <textarea id="capsuleContent" rows="4" placeholder="Querida eu do futuro..."></textarea>
        </div>
        <div class="form-group">
          <label>Revelar em:</label>
          <input type="date" id="capsuleDate" min="${hoje}">
        </div>
        <button class="btn-primary" style="width:auto;padding:.7rem 1.5rem" onclick="saveCapsule()">Lacrar</button>
      </div>`;
  } catch (error) {
    content.innerHTML = `<div class="error-message">Erro: ${error.message}</div>`;
  }
};

window.saveCapsule = async () => {
  const content     = document.getElementById('capsuleContent')?.value.trim();
  const reveal_date = document.getElementById('capsuleDate')?.value;
  const hoje        = new Date().toISOString().split('T')[0];

  if (!content || !reveal_date) { alert('Preencha todos os campos.'); return; }
  if (reveal_date <= hoje)       { alert('A data deve ser no futuro.'); return; }

  try {
    const user = await getUser();
    const { error } = await supabaseClient.from('time_capsules')
      .insert({ user_id: user.id, content, reveal_date });
    if (error) throw error;
    loadTimeCapsules();
  } catch (e) { alert('Erro: ' + e.message); }
};

window.deleteCapsule = async (id) => {
  if (!confirm('Excluir esta cápsula permanentemente?')) return;
  try {
    await supabaseClient.from('time_capsules').delete().eq('id', id);
    loadTimeCapsules();
  } catch (e) { alert('Erro: ' + e.message); }
};

// ============================================
// PAINEL ADMIN (acesso secreto — título neutro)
// ============================================

const _renderReadingSwitch = (on) => {
  const input = document.getElementById('sisterChatReading');
  input.checked  = on;
  input.disabled = false;
  document.getElementById('sisterChatReadingHelp').textContent = on
    ? 'Ligado: você lê em Chat, e elas veem o aviso na conversa.'
    : 'Desligado: você não lê, e o aviso some. O que escreverem agora continua fechado se você ligar depois.';
};

const _loadReadingSwitch = async () => {
  try { _renderReadingSwitch(await getSisterChatReading()); }
  catch (error) { document.getElementById('sisterChatReadingHelp').textContent = 'Erro ao carregar: ' + error.message; }
};

document.getElementById('sisterChatReading')?.addEventListener('change', async (e) => {
  const on = e.target.checked;
  e.target.disabled = true;
  const { error } = await supabaseClient.from('app_settings')
    .update({ sister_chat_reading: on }).eq('id', true);
  if (error) alert('Erro ao salvar: ' + error.message);
  _renderReadingSwitch(error ? !on : on);
});

const loadAdminPanel = async () => {
  if (currentProfile?.role !== 'pai') return;

  const familyMembersList = document.getElementById('familyMembersList');
  const allEntriesList    = document.getElementById('allEntriesList');
  if (!familyMembersList || !allEntriesList) return;

  _loadReadingSwitch();

  familyMembersList.innerHTML = '<div class="loading">Carregando...</div>';
  allEntriesList.innerHTML    = '<div class="loading">Carregando...</div>';

  try {
    const { data: members, error: membersError } = await supabaseClient
      .from('profiles')
      .select('id, full_name, username, role, avatar_url')
      .order('role', { ascending: false })
      .order('full_name', { ascending: true });

    if (membersError) throw membersError;

    const totalFilhas = members.filter(m => m.role === 'filha').length;

    familyMembersList.innerHTML = `
      <p style="color:var(--text-secondary);margin-bottom:1rem;font-size:0.9rem;">
        ${members.length} membro(s) — ${totalFilhas} filha(s)
      </p>
      ${members.map(m => {
        return `
          <div class="family-member">
            ${avatarHtml(m, 'member-avatar')}
            <div class="member-info">
              <div class="member-name">${sanitize(m.full_name || '—')}</div>
              <div class="member-username">@${sanitize(m.username || '—')}</div>
            </div>
            <span class="member-role">${m.role === 'pai' ? 'Pai' : 'Filha'}</span>
          </div>`;
      }).join('')}`;

    const { data: entries, error: entriesError } = await supabaseClient
      .from('entries')
      .select('*, profiles:user_id(username, full_name, avatar_url)')
      .order('created_at', { ascending: false });

    if (entriesError) throw entriesError;

    allEntriesList.innerHTML = entries?.length
      ? entries.map(e => createEntryCard(e, false)).join('')
      : '<div class="empty-state"><p>Nenhuma entrada ainda.</p></div>';

  } catch (error) {
    console.error('Erro no admin:', error);
    familyMembersList.innerHTML = `<div class="error-message">Erro: ${error.message}</div>`;
  }
};

// ============================================
// LOGOUT
// ============================================

document.getElementById('navLogout')?.addEventListener('click', async () => {
  if (!confirm('Deseja realmente sair?')) return;
  try { await supabaseClient.auth.signOut(); } finally {
    window.location.href = 'index.html';
  }
});

document.addEventListener('DOMContentLoaded', initApp);
