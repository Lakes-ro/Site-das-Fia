// ============================================
// THE CHAMELEON ENGINE — SISTEMA DE TEMAS
// ============================================

// Tema vazio, ou o roxo antigo que vinha gravado em toda conta = visual padrão
const _isDefaultTheme = (t) => !t?.primary_color ||
  (t.primary_color.toLowerCase() === '#8b5cf6' && t.bg_color?.toLowerCase() === '#0f172a' &&
   (!t.font_family || t.font_family === 'Inter'));

let _themeIsDefault = true;

// Cores em uso agora, no formato que o seletor de cor aceita (#rrggbb)
const _currentColors = () => {
  const css = getComputedStyle(document.documentElement);
  const v   = (name) => css.getPropertyValue(name).trim();
  return { primary_color: v('--primary-color'), bg_color: v('--bg-color'), text_color: v('--text-color') };
};

let currentFont = 'Inter';

let _themeUserId = null;
let _savedTheme  = null; // cores personalizadas gravadas no perfil

// Um fundo claro pede o modo claro; um fundo escuro, o modo escuro
const _schemeOf = (bg) => {
  const c = hexToRgb(bg);
  return c && (c.r * 299 + c.g * 587 + c.b * 114) / 1000 >= 128 ? 'light' : 'dark';
};

// Aplica o tema gravado sem contrariar o modo claro/escuro escolhido:
// se o fundo personalizado é do outro modo, valem só a cor principal e a fonte
const applySavedTheme = () => {
  if (!_savedTheme) return;
  let chosen = null;
  try { chosen = localStorage.getItem('colorScheme'); } catch (_) {}
  applyTheme(_savedTheme);
  if (chosen && chosen !== _schemeOf(_savedTheme.bg_color)) _applyColorScheme(chosen);
};

const applyTheme = (theme) => {
  const root = document.documentElement;
  _applyColorScheme(_schemeOf(theme.bg_color));
  root.style.setProperty('--primary-color', theme.primary_color);
  root.style.setProperty('--bg-color',      theme.bg_color);
  root.style.setProperty('--text-color',    theme.text_color);
  // 'Inter' é o valor gravado para a fonte padrão do site
  if (!theme.font_family || theme.font_family === 'Inter') root.style.removeProperty('--font-family');
  else root.style.setProperty('--font-family', `'${theme.font_family}', sans-serif`);

  const rgb = hexToRgb(theme.bg_color);
  if (rgb) {
    const clamp = v => Math.min(255, Math.max(0, v));
    root.style.setProperty(
      '--bg-secondary',
      `rgb(${clamp(rgb.r+20)},${clamp(rgb.g+20)},${clamp(rgb.b+20)})`
    );
  }
  currentFont     = theme.font_family || 'Inter';
  _themeIsDefault = false;
};

const applyDefaultTheme = () => {
  ['--primary-color', '--font-family'].forEach(p => document.documentElement.style.removeProperty(p));
  _applyColorScheme(getColorScheme());
  currentFont     = 'Inter';
  _themeIsDefault = true;
};

const hexToRgb = (hex) => {
  const r = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return r ? { r: parseInt(r[1],16), g: parseInt(r[2],16), b: parseInt(r[3],16) } : null;
};

const loadUserTheme = async (userId) => {
  try {
    _themeUserId = userId;
    const profile = await getProfile(userId);
    _savedTheme = _isDefaultTheme(profile?.theme_settings) ? null : profile.theme_settings;
    applySavedTheme();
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
  _savedTheme = _isDefaultTheme(theme) ? null : theme;
  if (_savedTheme) {
    _saveColorScheme(_schemeOf(theme.bg_color));
    applyTheme(theme);
  }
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

const _fillThemeInputs = () => {
  const c = _currentColors();
  primaryColorInput.value = c.primary_color;
  bgColorInput.value      = c.bg_color;
  textColorInput.value    = c.text_color;
  fontFamilySelect.value  = currentFont;
};

navSettings?.addEventListener('click', () => {
  if (!themeModal) return;
  _fillThemeInputs();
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
  const newTheme = _themeIsDefault ? {} : {
    primary_color: primaryColorInput.value,
    bg_color:      bgColorInput.value,
    text_color:    textColorInput.value,
    font_family:   fontFamilySelect.value
  };
  try {
    await saveTheme(newTheme);
    // Feedback visual sem alert()
    btnSaveTheme.textContent = 'Salvo';
    setTimeout(() => {
      btnSaveTheme.textContent = 'Salvar Tema';
      themeModal.classList.remove('active');
    }, 1200);
  } catch (error) {
    btnSaveTheme.textContent = 'Erro ao salvar';
    setTimeout(() => { btnSaveTheme.textContent = 'Salvar Tema'; }, 2000);
  }
});

btnResetTheme?.addEventListener('click', () => {
  applyDefaultTheme();
  _fillThemeInputs();
});

window.loadUserTheme = loadUserTheme;
window.applyTheme    = applyTheme;
window.saveTheme     = saveTheme;
