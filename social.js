// ============================================
// SOCIAL — stories, perfil, notificações
// ============================================

const _isVideoUrl = (url) => /\.(mp4|webm|mov|ogg)(\?|$)/i.test(url || '');

const _timeAgo = (date) => {
  const min = Math.floor((Date.now() - new Date(date)) / 60000);
  if (min < 1)    return 'agora';
  if (min < 60)   return `há ${min} min`;
  if (min < 1440) return `há ${Math.floor(min / 60)} h`;
  if (min < 10080) return `há ${Math.floor(min / 1440)} d`;
  return new Date(date).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
};

// Reduz a imagem antes do envio. Com square=true, corta no centro (foto de perfil).
const _resizeImage = async (file, max, square = false) => {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const side  = Math.min(img.naturalWidth, img.naturalHeight);
    const srcW  = square ? side : img.naturalWidth;
    const srcH  = square ? side : img.naturalHeight;
    const scale = Math.min(1, max / Math.max(srcW, srcH));
    const canvas = document.createElement('canvas');
    canvas.width  = Math.round(srcW * scale);
    canvas.height = Math.round(srcH * scale);
    canvas.getContext('2d').drawImage(
      img,
      (img.naturalWidth - srcW) / 2, (img.naturalHeight - srcH) / 2, srcW, srcH,
      0, 0, canvas.width, canvas.height
    );
    const blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.85));
    if (!blob) throw new Error('Não foi possível ler a imagem.');
    return new File([blob], 'foto.jpg', { type: 'image/jpeg' });
  } finally {
    URL.revokeObjectURL(url);
  }
};

// ============================================
// STORIES
// ============================================

let _storyGroups = [];   // [{ user_id, profile, items: [...] }]
let _storyPos    = { group: 0, item: 0 };
let _storyTimer  = null;

const _seenStories = () => {
  try { return new Set(JSON.parse(localStorage.getItem('seenStories') || '[]')); }
  catch (_) { return new Set(); }
};
const _markStorySeen = (id) => {
  try {
    const seen = [..._seenStories()].filter(x => x !== id);
    seen.push(id);
    localStorage.setItem('seenStories', JSON.stringify(seen.slice(-200)));
  } catch (_) {}
};

const loadStories = async () => {
  const bar = document.getElementById('storiesBar');
  if (!bar) return;
  try {
    const user = await getUser();
    const { data, error } = await supabaseClient
      .from('stories')
      .select('id, user_id, media_url, caption, created_at, profiles:user_id(full_name, username, avatar_url)')
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: true });
    if (error) throw error;

    const groups = new Map();
    (data || []).forEach(s => {
      if (!groups.has(s.user_id)) groups.set(s.user_id, { user_id: s.user_id, profile: s.profiles, items: [] });
      groups.get(s.user_id).items.push(s);
    });
    const seen   = _seenStories();
    const unseen = (g) => g.items.some(s => !seen.has(s.id));
    // Próprio primeiro, depois quem tem novidade
    _storyGroups = [...groups.values()].sort((a, b) =>
      (b.user_id === user.id) - (a.user_id === user.id) || unseen(b) - unseen(a));

    const mine = groups.get(user.id);
    // Cada story aparece pela própria foto, em retrato
    const cover = (g) => {
      const url = sanitize(g.items[g.items.length - 1].media_url);
      return _isVideoUrl(url) ? `<video src="${url}#t=0.1" preload="metadata" muted playsinline></video>`
                              : `<img src="${url}" alt="">`;
    };
    bar.innerHTML = `
      <div class="story-item mine ${mine ? (unseen(mine) ? 'new' : '') : 'empty'}">
        ${mine ? `<button class="story-open" onclick="openStories('${user.id}')" aria-label="Ver seu story">${cover(mine)}</button>` : ''}
        <button class="story-add" onclick="pickStory()" aria-label="Adicionar story">${icon('plus')}</button>
        <span class="story-name">Seu story</span>
      </div>
      ${_storyGroups.filter(g => g.user_id !== user.id).map(g => `
        <div class="story-item ${unseen(g) ? 'new' : ''}">
          <button class="story-open" onclick="openStories('${g.user_id}')"
                  aria-label="Ver story de ${sanitize(g.profile?.full_name || '')}">${cover(g)}</button>
          <span class="story-name">${sanitize((g.profile?.full_name || '').split(' ')[0])}</span>
        </div>`).join('')}`;
  } catch (error) {
    console.error('Erro nos stories:', error);
    bar.innerHTML = '';
  }
};

window.pickStory = () => document.getElementById('storyInput')?.click();

document.getElementById('storyInput')?.addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const caption = prompt('Legenda do story (opcional, até 200 letras):', '');
  if (caption === null) return;

  const bar = document.getElementById('storiesBar');
  bar?.classList.add('busy');
  let url = null;
  try {
    const user  = await getUser();
    const media = file.type.startsWith('image/') ? await _resizeImage(file, 1440).catch(() => file) : file;
    url = await uploadMedia(media);
    const { error } = await supabaseClient.from('stories')
      .insert({ user_id: user.id, media_url: url, caption: caption.trim().slice(0, 200) || null });
    if (error) throw error;
    await loadStories();
  } catch (error) {
    if (url) removeMedia(url);
    alert(friendlyError(error));
  } finally {
    bar?.classList.remove('busy');
  }
});

// Apaga do banco e do armazenamento os próprios stories vencidos
const cleanupMyStories = async (userId) => {
  try {
    const { data } = await supabaseClient.from('stories').select('id, media_url')
      .eq('user_id', userId).lt('expires_at', new Date().toISOString());
    for (const s of data || []) {
      if (await removeMedia(s.media_url)) await supabaseClient.from('stories').delete().eq('id', s.id);
    }
  } catch (error) { console.warn('Limpeza de stories:', error.message); }
};

window.openStories = (userId) => {
  const group = _storyGroups.findIndex(g => g.user_id === userId);
  if (group < 0) return;
  const seen  = _seenStories();
  const first = _storyGroups[group].items.findIndex(s => !seen.has(s.id));
  _storyPos = { group, item: Math.max(first, 0) };
  document.body.style.overflow = 'hidden';
  _showStory();
};

const _showStory = () => {
  clearTimeout(_storyTimer);
  const group = _storyGroups[_storyPos.group];
  const story = group?.items[_storyPos.item];
  if (!story) { closeStories(); return; }

  let viewer = document.getElementById('storyViewer');
  if (!viewer) {
    viewer = document.createElement('div');
    viewer.id = 'storyViewer';
    document.body.appendChild(viewer);
  }
  const url = sanitize(story.media_url);
  viewer.innerHTML = `
    <div class="story-stage">
      <div class="story-progress">${group.items.map((_, i) =>
        `<span class="${i < _storyPos.item ? 'done' : i === _storyPos.item ? 'current' : ''}"><i></i></span>`).join('')}</div>
      <div class="story-head">
        ${avatarHtml(group.profile, 'entry-avatar')}
        <strong>${sanitize(group.profile?.full_name || '')}</strong>
        <span>${_timeAgo(story.created_at)}</span>
        ${story.user_id === currentUser?.id
          ? `<button onclick="deleteStory('${story.id}')" aria-label="Excluir story">${icon('trash-2')}</button>` : ''}
        <button onclick="closeStories()" aria-label="Fechar">${icon('x')}</button>
      </div>
      ${_isVideoUrl(story.media_url)
        ? `<video class="story-media" src="${url}" autoplay playsinline></video>`
        : `<img class="story-media" src="${url}" alt="Story">`}
      <button class="story-nav prev" onclick="stepStory(-1)" aria-label="Anterior"></button>
      <button class="story-nav next" onclick="stepStory(1)" aria-label="Próximo"></button>
      ${story.caption ? `<div class="story-caption">${sanitize(story.caption)}</div>` : ''}
    </div>`;

  const fill  = viewer.querySelector('.current i');
  const media = viewer.querySelector('.story-media');
  const run   = (seconds) => {
    clearTimeout(_storyTimer);
    if (fill) fill.style.animation = `storyFill ${seconds}s linear forwards`;
    _storyTimer = setTimeout(() => stepStory(1), seconds * 1000);
  };
  if (media.tagName === 'VIDEO') {
    media.onloadedmetadata = () => run(Number.isFinite(media.duration) ? media.duration : 15);
  } else {
    media.onload = () => run(5);
  }
  media.onerror = () => run(2);
  _markStorySeen(story.id);
};

window.stepStory = (step) => {
  _storyPos.item += step;
  if (_storyPos.item < 0) {
    if (_storyPos.group > 0) {
      _storyPos.group--;
      _storyPos.item = _storyGroups[_storyPos.group].items.length - 1;
    } else _storyPos.item = 0;
  } else if (_storyPos.item >= _storyGroups[_storyPos.group].items.length) {
    _storyPos = { group: _storyPos.group + 1, item: 0 };
  }
  _showStory();
};

window.closeStories = () => {
  clearTimeout(_storyTimer);
  document.getElementById('storyViewer')?.remove();
  document.body.style.overflow = '';
  loadStories();
};

window.deleteStory = async (id) => {
  clearTimeout(_storyTimer);
  if (!confirm('Excluir este story?')) { _showStory(); return; }
  try {
    const story = _storyGroups.flatMap(g => g.items).find(s => s.id === id);
    const { error } = await supabaseClient.from('stories').delete().eq('id', id);
    if (error) throw error;
    if (story) removeMedia(story.media_url);
  } catch (error) { alert('Erro ao excluir: ' + error.message); }
  closeStories();
};

document.addEventListener('keydown', (e) => {
  if (!document.getElementById('storyViewer')) return;
  if (e.key === 'Escape')     closeStories();
  if (e.key === 'ArrowRight') stepStory(1);
  if (e.key === 'ArrowLeft')  stepStory(-1);
});

// ============================================
// PERFIL
// ============================================

let _profileUserId = null; // null = o próprio

window.openProfile = (userId) => {
  _profileUserId = userId;
  switchView('profile');
};

// Primeiro nome; se duas pessoas têm o mesmo, junta a inicial seguinte ("Julianny S.")
const _shortNames = (members) => {
  const parts = members.map(m => (m.full_name || '').trim().split(/\s+/));
  const first = parts.map(p => p[0].toLowerCase());
  return parts.map((p, i) => first.filter(f => f === first[i]).length > 1 && p[1] ? `${p[0]} ${p[1][0]}.` : p[0]);
};

const loadProfileView = async () => {
  const box = document.getElementById('profileContent');
  if (!box) return;
  box.innerHTML = '<div class="loading">Carregando perfil...</div>';
  try {
    const me     = await getUser();
    const userId = _profileUserId || me.id;
    const isMe   = userId === me.id;
    const [profile, { data: posts, error }, { data: members }] = await Promise.all([
      getProfile(userId),
      supabaseClient.from('entries').select('id, content, media_urls, created_at')
        .eq('user_id', userId).eq('is_shared', true).order('created_at', { ascending: false }),
      supabaseClient.from('profiles').select('id, full_name, username, avatar_url').order('full_name')
    ]);
    if (error) throw error;

    const withMedia  = (posts || []).filter(p => p.media_urls?.length);
    const mediaCount = withMedia.reduce((n, p) => n + p.media_urls.length, 0);
    const postCount  = (posts || []).length;
    const names      = _shortNames(members || []);
    box.innerHTML = `
      <div class="family-strip">
        ${(members || []).map((m, i) => `
          <button class="${m.id === userId ? 'active' : ''}" onclick="openProfile('${m.id}')">
            ${avatarHtml(m, 'entry-avatar')}<span>${sanitize(names[i])}</span>
          </button>`).join('')}
      </div>
      <div class="profile-head">
        ${avatarHtml(profile, 'profile-avatar')}
        <div class="profile-info">
          <h1>${sanitize(profile.full_name || '')}</h1>
          <p class="profile-user">@${sanitize(profile.username || '')}</p>
          <div class="profile-stats">
            <span><strong>${postCount}</strong> ${postCount === 1 ? 'publicação' : 'publicações'}</span>
            <span><strong>${mediaCount}</strong> ${mediaCount === 1 ? 'foto ou vídeo' : 'fotos e vídeos'}</span>
          </div>
          ${isMe ? `<div class="profile-actions">
            <button class="btn-secondary" id="btnAvatar" onclick="document.getElementById('avatarInput').click()">Trocar foto</button>
            ${profile.avatar_url ? '<button class="btn-secondary" onclick="removeAvatar()">Remover foto</button>' : ''}</div>` : ''}
        </div>
      </div>
      ${withMedia.length ? `
        <h2 class="profile-section">Fotos e vídeos</h2>
        <div class="photo-grid">
          ${withMedia.map(p => {
            const url = sanitize(p.media_urls[0]);
            return `
              <button onclick="openPost('${p.id}')" aria-label="Abrir publicação">
                ${_isVideoUrl(p.media_urls[0])
                  ? `<video src="${url}#t=0.1" preload="metadata" muted playsinline></video><span class="tile-tag">▶</span>`
                  : `<img src="${url}" alt="" loading="lazy">`}
                ${p.media_urls.length > 1 ? `<span class="tile-tag">1/${p.media_urls.length}</span>` : ''}
              </button>`;
          }).join('')}
        </div>`
        : `<div class="empty-state"><h3>Nenhuma foto ainda</h3>
             <p>${isMe ? 'As fotos que você compartilhar aparecem aqui.' : 'Quando ela compartilhar fotos, aparecem aqui.'}</p></div>`}`;
    // Centraliza na fila a pessoa aberta
    const strip  = box.querySelector('.family-strip');
    const active = strip.querySelector('.active');
    if (active) strip.scrollLeft = active.offsetLeft - strip.offsetLeft - (strip.clientWidth - active.offsetWidth) / 2;
  } catch (error) {
    console.error('Erro no perfil:', error);
    box.innerHTML = '<div class="error-message">Erro ao carregar o perfil.</div>';
  }
};

const _setAvatar = async (url) => {
  const user = await getUser();
  const old  = (await getProfile(user.id)).avatar_url;
  const { error } = await supabaseClient.from('profiles').update({ avatar_url: url }).eq('id', user.id);
  if (error) throw error;
  if (old) removeMedia(old);
  invalidateProfile(user.id);
  currentProfile = await getProfile(user.id);
  await loadProfileView();
};

document.getElementById('avatarInput')?.addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const btn = document.getElementById('btnAvatar');
  if (btn) { btn.disabled = true; btn.textContent = 'Enviando...'; }
  try {
    const photo = await _resizeImage(file, 400, true)
      .catch(() => { throw new Error('não consegui ler essa imagem. Tente uma foto JPG ou PNG.'); });
    await _setAvatar(await uploadMedia(photo));
  } catch (error) {
    alert('Erro ao trocar a foto: ' + error.message);
    loadProfileView();
  }
});

window.removeAvatar = async () => {
  if (!confirm('Remover sua foto de perfil?')) return;
  try { await _setAvatar(null); } catch (error) { alert('Erro: ' + error.message); }
};

// Abre o feed na publicação pedida
window.openPost = async (entryId) => {
  closeNotifications();
  switchView('feed', { skipLoad: true });
  await loadFeed();
  const card = document.querySelector(`.social-card[data-entry-id="${entryId}"]`);
  if (!card) return;
  card.scrollIntoView({ block: 'center' });
  card.classList.add('highlight');
  setTimeout(() => card.classList.remove('highlight'), 1800);
};

// ============================================
// NOTIFICAÇÕES
// ============================================

const updateNotificationBadge = async () => {
  const badge = document.querySelector('.notification-badge');
  if (!badge) return;
  const user = await getUser();
  const { count, error } = await supabaseClient.from('notifications')
    .select('id', { count: 'exact', head: true }).eq('user_id', user.id).eq('is_read', false);
  if (error) { console.error('Erro nas notificações:', error); return; }
  badge.textContent   = count > 99 ? '99+' : count;
  badge.style.display = count > 0 ? 'flex' : 'none';
};

// "está chegando" conta os dias a partir de hoje, não de quando o aviso foi criado
const _birthdayText = (n) => {
  const [y, m, d] = n.birthday_date.split('-').map(Number);
  const now  = new Date();
  const days = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
  const date = `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
  const name = `<strong>${sanitize(n.birthday?.name || '')}</strong>`;
  if (days === 0) return `Hoje é o aniversário de ${name}!`;
  if (days === 1) return `O aniversário de ${name} é amanhã (${date})`;
  if (days > 1)   return `O aniversário de ${name} está chegando: faltam ${days} dias (${date})`;
  return `O aniversário de ${name} foi em ${date}`;
};

const _notificationHtml = (n) => {
  const cls = `notif-item ${n.is_read ? '' : 'unread'}`;
  if (n.birthday_date) return `
      <button class="${cls}" onclick="closeNotifications(); switchView('birthdays')">
        <div class="entry-avatar">${icon('cake')}</div>
        <span>${_birthdayText(n)}<small>${_timeAgo(n.created_at)}</small></span>
      </button>`;
  return `
      <button class="${cls}" onclick="openPost('${n.entry_id}')">
        ${avatarHtml(n.actor, 'entry-avatar')}
        <span><strong>${sanitize(n.actor?.full_name || 'Alguém')}</strong>
          ${n.reaction ? `reagiu ${sanitize(n.reaction.emoji)} à sua publicação`
            : n.comment ? `comentou: “${sanitize((n.comment.content || '').slice(0, 80))}”`
            : 'publicou no feed'}
          <small>${_timeAgo(n.created_at)}</small></span>
      </button>`;
};

const openNotifications = async () => {
  const panel = document.getElementById('notificationsPanel');
  const list  = document.getElementById('notificationsList');
  if (!panel || !list) return;
  panel.classList.add('active');
  list.innerHTML = '<div class="loading">Carregando...</div>';
  try {
    const user = await getUser();
    const { data, error } = await supabaseClient.from('notifications')
      .select('id, entry_id, is_read, created_at, birthday_date, birthday:birthday_id(name), actor:actor_id(full_name, username, avatar_url), reaction:reaction_id(emoji), comment:comment_id(content)')
      .eq('user_id', user.id).order('created_at', { ascending: false }).limit(50);
    if (error) throw error;

    list.innerHTML = data?.length ? data.map(_notificationHtml).join('')
      : '<div class="empty-state"><p>Nenhuma notificação ainda.</p></div>';

    if (data?.some(n => !n.is_read)) {
      await supabaseClient.from('notifications').update({ is_read: true })
        .eq('user_id', user.id).eq('is_read', false);
      updateNotificationBadge();
    }
  } catch (error) {
    console.error('Erro nas notificações:', error);
    list.innerHTML = '<div class="error-message">Erro ao carregar.</div>';
  }
};

const closeNotifications = () => document.getElementById('notificationsPanel')?.classList.remove('active');

document.getElementById('navNotifications')?.addEventListener('click', (e) => {
  e.stopPropagation();
  const open = document.getElementById('notificationsPanel')?.classList.contains('active');
  open ? closeNotifications() : openNotifications();
});
document.addEventListener('click', (e) => {
  if (!e.target.closest('#notificationsPanel')) closeNotifications();
});

// ============================================
// COLUNA AO LADO DO FEED (telas largas)
// ============================================

const loadFeedRail = async () => {
  const rail = document.getElementById('feedRail');
  if (!rail) return;
  try {
    const user = await getUser();
    const me   = await getProfile(user.id);
    document.getElementById('composerAvatar').innerHTML = avatarHtml(me, 'entry-avatar');

    const [{ data: members }, { data: birthdays }] = await Promise.all([
      supabaseClient.from('profiles').select('id, full_name, username, avatar_url, role').neq('id', user.id).order('full_name'),
      supabaseClient.from('birthdays').select('id, name, day, month').eq('user_id', user.id)
    ]);

    // Dias até o próximo aniversário de cada pessoa
    const now   = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const next  = (birthdays || []).map(b => {
      let date = new Date(today.getFullYear(), b.month - 1, b.day);
      if (date < today) date = new Date(today.getFullYear() + 1, b.month - 1, b.day);
      return { ...b, days: Math.round((date - today) / 86400000) };
    }).sort((a, b) => a.days - b.days).slice(0, 4);
    const when = (d) => d === 0 ? 'Hoje' : d === 1 ? 'Amanhã' : `Em ${d} dias`;

    rail.innerHTML = `
      <section class="rail-card rail-me">
        ${avatarHtml(me, 'profile-avatar')}
        <strong>${sanitize(me.full_name || '')}</strong>
        <span>@${sanitize(me.username || '')}</span>
        <button class="btn-secondary" onclick="openProfile('${user.id}')">Ver perfil</button>
      </section>
      ${members?.length ? `
        <section class="rail-card">
          <h2>Família</h2>
          ${members.map(m => `
            <button class="rail-row" onclick="openProfile('${m.id}')">
              ${avatarHtml(m, 'entry-avatar')}
              <span><strong>${sanitize(m.full_name || '')}</strong><small>@${sanitize(m.username || '')}</small></span>
            </button>`).join('')}
        </section>` : ''}
      <section class="rail-card">
        <h2>Próximos aniversários</h2>
        ${next.length ? next.map(b => `
          <div class="rail-row">
            <span class="rail-date"><b>${b.day}</b>${['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'][b.month - 1]}</span>
            <span><strong>${sanitize(b.name)}</strong><small>${when(b.days)}</small></span>
          </div>`).join('')
          : '<p>Nenhum cadastrado. Adicione em Aniversários.</p>'}
      </section>`;
  } catch (error) { console.error('Erro na coluna lateral:', error); }
};

// ============================================
// INICIALIZAÇÃO (chamada pelo app.js)
// ============================================

const initSocial = async (userId) => {
  supabaseClient.channel(`social-${userId}`)
    .on('postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
      () => updateNotificationBadge())
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'stories' }, () => {
      if (!document.getElementById('storyViewer')) loadStories();
    })
    .subscribe();
  cleanupMyStories(userId);
  await updateNotificationBadge();
};
