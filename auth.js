// ============================================
// SISTEMA DE AUTENTICAÇÃO
// Role definida pelo trigger no banco — nunca pelo cliente.
// ============================================

const loginForm      = document.getElementById('loginForm');
const signupForm     = document.getElementById('signupForm');
const showSignupLink = document.getElementById('showSignup');
const showLoginLink  = document.getElementById('showLogin');
const loginSection   = document.getElementById('loginSection');
const signupSection  = document.getElementById('signupSection');
const authMessage    = document.getElementById('authMessage');

const showMessage = (text, type) => {
  if (!authMessage) return;
  authMessage.textContent = text;
  authMessage.className   = `auth-message ${type}`;
};

const setLoading = (form, isLoading) => {
  const btn = form?.querySelector('button[type="submit"]');
  if (!btn) return;
  btn.disabled    = isLoading;
  btn.textContent = isLoading ? 'Aguarde...' : (form.id === 'loginForm' ? 'Entrar' : 'Criar Conta');
};

// ---- Cadastro aberto ou fechado (controle no painel do pai) ----

const SIGNUP_CLOSED = 'Novas contas estão fechadas. Fale com o pai para liberar.';

const isSignupOpen = async () => {
  const { data, error } = await supabaseClient.from('app_settings').select('signups_open').single();
  return error ? true : data.signups_open; // se a consulta falhar, quem decide é o banco
};

isSignupOpen().then((open) => {
  if (!open && showSignupLink) showSignupLink.parentElement.textContent = SIGNUP_CLOSED;
}).catch(() => {});

// ---- Toggle ----

showSignupLink?.addEventListener('click', (e) => {
  e.preventDefault();
  loginSection.style.display  = 'none';
  signupSection.style.display = 'block';
  authMessage.className = 'auth-message';
  authMessage.textContent = '';
});

showLoginLink?.addEventListener('click', (e) => {
  e.preventDefault();
  signupSection.style.display = 'none';
  loginSection.style.display  = 'block';
  authMessage.className = 'auth-message';
  authMessage.textContent = '';
});

// ---- Login ----

loginForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const email    = document.getElementById('loginEmail').value.trim();
  const password = document.getElementById('loginPassword').value;
  if (!email || !password) { showMessage('Preencha todos os campos.', 'error'); return; }

  setLoading(loginForm, true);
  try {
    const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (error) throw error;
    if (!data?.user) throw new Error('Falha na autenticação.');
    showMessage('Login realizado! Redirecionando...', 'success');
    setTimeout(() => { window.location.href = 'app.html'; }, 800);
  } catch (error) {
    const msgs = {
      'Invalid login credentials': 'E-mail ou senha incorretos.',
      'Email not confirmed':        'Confirme seu e-mail antes de entrar.',
      'Too many requests':          'Muitas tentativas. Aguarde alguns minutos.'
    };
    showMessage(`${msgs[error.message] || error.message}`, 'error');
    setLoading(loginForm, false);
  }
});

// ---- Signup ----

signupForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const fullName = document.getElementById('signupName').value.trim();
  const username = document.getElementById('signupUsername').value.trim().replace(/^@/, '');
  const email    = document.getElementById('signupEmail').value.trim().toLowerCase();
  const password = document.getElementById('signupPassword').value;

  if (!fullName || !username || !email || !password) {
    showMessage('Preencha todos os campos.', 'error'); return;
  }
  if (password.length < 6) {
    showMessage('Senha: mínimo 6 caracteres.', 'error'); return;
  }
  if (!/^[a-zA-Z0-9_]+$/.test(username)) {
    showMessage('Usuário: apenas letras, números e _.', 'error'); return;
  }

  setLoading(signupForm, true);
  try {
    if (!await isSignupOpen()) throw new Error(SIGNUP_CLOSED);
    const { data, error } = await supabaseClient.auth.signUp({
      email, password,
      options: {
        data: {
          full_name: fullName,
          username:  username.toLowerCase()
          // role NÃO é enviada — definida pelo trigger no banco pelo e-mail
        }
      }
    });
    if (error) throw error;
    // Com a confirmação de e-mail ligada, o Supabase não devolve sessão no cadastro
    const needsConfirmation = !data?.session;
    showMessage(
      needsConfirmation
        ? 'Conta criada! Abra o link que enviamos para o seu e-mail (veja também o spam) e depois faça login.'
        : 'Conta criada! Você já pode fazer login.',
      'success'
    );
    setTimeout(() => {
      signupSection.style.display = 'none';
      loginSection.style.display  = 'block';
      signupForm.reset();
      setLoading(signupForm, false);
      // O aviso de confirmação continua na tela até a próxima ação
      if (!needsConfirmation) {
        authMessage.className = 'auth-message';
        authMessage.textContent = '';
      }
    }, 2500);
  } catch (error) {
    const msgs = {
      'User already registered':                    'Este e-mail já está cadastrado.',
      'Password should be at least 6 characters':  'Senha muito curta (mínimo 6 caracteres).'
    };
    showMessage(`${msgs[error.message] || error.message}`, 'error');
    setLoading(signupForm, false);
  }
});

if (location.hash === '#bloqueada') showMessage('Sua conta está bloqueada. Fale com o pai.', 'error');

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

// ---- Guard ----

(async () => {
  try {
    const { data: { user } } = await supabaseClient.auth.getUser();
    if (user) window.location.href = 'app.html';
  } catch (_) {}
})();
