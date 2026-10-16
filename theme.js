// ============================================
// THE CHAMELEON ENGINE — SISTEMA DE TEMAS
// ============================================

let currentTheme = {
  primary_color: '#8B5CF6',
  bg_color:      '#0F172A',
  text_color:    '#F8FAFC',
  font_family:   'Inter'
};

let _themeUserId = null;

const applyTheme = (theme) => {
  const root = document.documentElement;
  root.style.setProperty('--primary-color', theme.primary_color);
  root.style.setProperty('--bg-color',      theme.bg_color);
  root.style.setProperty('--text-color',    theme.text_color);
  root.style.setProperty('--font-family',   theme.font_family + ', sans-serif');

  const rgb = hexToRgb(theme.bg_color);
  if (rgb) {
    const clamp = v => Math.min(255, Math.max(0, v));
    root.style.setProperty(
      '--bg-secondary',
      `rgb(${clamp(rgb.r+20)},${clamp(rgb.g+20)},${clamp(rgb.b+20)})`
    );
  }
  currentTheme = { ...theme };
};

const hexToRgb = (hex) => {
  const r = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return r ? { r: parseInt(r[1],16), g: parseInt(r[2],16), b: parseInt(r[3],16) } : null;
};

const loadUserTheme = async (userId) => {
  try {
    _themeUserId = userId;
    const profile = await getProfile(userId);
    if (profile?.theme_settings) applyTheme(profile.theme_settings);
  } catch (error) {
    console.error('Erro ao carregar tema:', error);
  }
};

const saveTheme = async (theme) => {
  if (!_themeUserId) return;
  const { error } = await supabaseClient
    .from('profiles')
    .update({ theme_settings: theme })
    .eq('id', _themeUserId);
  if (error) throw error;
  // Invalida cache para que getProfile retorne tema atualizado
  if (typeof invalidateProfile === 'function') invalidateProfile(_themeUserId);
  applyTheme(theme);
};

// ---- UI do Modal ----
const themeModal        = document.getElementById('themeModal');
const navSettings       = document.getElementById('navSettings');
const primaryColorInput = document.getElementById('primaryColor');
const bgColorInput      = document.getElementById('bgColor');
const textColorInput    = document.getElementById('textColor');
const fontFamilySelect  = document.getElementById('fontFamily');
const btnSaveTheme      = document.getElementById('btnSaveTheme');
const btnResetTheme     = document.getElementById('btnResetTheme');

navSettings?.addEventListener('click', () => {
  if (!themeModal) return;
  primaryColorInput.value = currentTheme.primary_color;
  bgColorInput.value      = currentTheme.bg_color;
  textColorInput.value    = currentTheme.text_color;
  fontFamilySelect.value  = currentTheme.font_family;
  themeModal.classList.add('active');
});

themeModal?.querySelectorAll('.modal-close').forEach(btn => {
  btn.addEventListener('click', () => themeModal.classList.remove('active'));
});

[primaryColorInput, bgColorInput, textColorInput, fontFamilySelect].forEach(input => {
  input?.addEventListener('input', () => {
    applyTheme({
      primary_color: primaryColorInput.value,
      bg_color:      bgColorInput.value,
      text_color:    textColorInput.value,
      font_family:   fontFamilySelect.value
    });
  });
});

btnSaveTheme?.addEventListener('click', async () => {
  const newTheme = {
    primary_color: primaryColorInput.value,
    bg_color:      bgColorInput.value,
    text_color:    textColorInput.value,
    font_family:   fontFamilySelect.value
  };
  try {
    await saveTheme(newTheme);
    // Feedback visual sem alert()
    btnSaveTheme.textContent = '✅ Salvo!';
    setTimeout(() => {
      btnSaveTheme.textContent = 'Salvar Tema';
      themeModal.classList.remove('active');
    }, 1200);
  } catch (error) {
    btnSaveTheme.textContent = '❌ Erro';
    setTimeout(() => { btnSaveTheme.textContent = 'Salvar Tema'; }, 2000);
  }
});

btnResetTheme?.addEventListener('click', () => {
  const def = { primary_color:'#8B5CF6', bg_color:'#0F172A', text_color:'#F8FAFC', font_family:'Inter' };
  primaryColorInput.value = def.primary_color;
  bgColorInput.value      = def.bg_color;
  textColorInput.value    = def.text_color;
  fontFamilySelect.value  = def.font_family;
  applyTheme(def);
});

window.loadUserTheme = loadUserTheme;
window.applyTheme    = applyTheme;
window.saveTheme     = saveTheme;
