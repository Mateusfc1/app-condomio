/* login.js — login por e-mail/senha (Supabase Auth) e redirecionamento por papel */
import { db } from '../supabase.js';
import { getSession, getPerfil, signIn, homeFor } from '../auth.js';
import { PAGES, appUrl } from '../config.js';
import { $, EMAIL_RE } from '../utils.js';
import { ICON_EYE, errorText, withBusy } from '../ui.js';

const views = { login: $('#viewLogin'), reset: $('#viewReset') };
const show = (name) => {
  Object.entries(views).forEach(([k, el]) => { el.hidden = k !== name; });
  $('#heroSub').textContent = name === 'login' ? 'Acesso para administração e lojistas' : 'Recuperação de acesso';
};

$('#togglePw').innerHTML = ICON_EYE;
$('#togglePw').addEventListener('click', () => {
  const i = $('#senha');
  i.type = i.type === 'password' ? 'text' : 'password';
});
$('#goReset').addEventListener('click', () => { $('#emailReset').value = $('#email').value; show('reset'); });
$('#goLogin').addEventListener('click', () => show('login'));

const msgLogin = $('#msgLogin');

async function redirectByPerfil(session) {
  const perfil = await getPerfil(session.user.id);
  if (!perfil) {
    await db.auth.signOut();
    msgLogin.textContent = 'Esta conta ainda não tem um perfil de acesso. Se você é lojista, conclua o cadastro pelo link enviado ao seu e-mail.';
    return;
  }
  location.replace(homeFor(perfil.papel));
}

$('#formLogin').addEventListener('submit', async (e) => {
  e.preventDefault();
  msgLogin.textContent = '';
  const email = $('#email').value.trim().toLowerCase();
  const senha = $('#senha').value;
  if (!EMAIL_RE.test(email)) { msgLogin.textContent = 'Informe um e-mail válido.'; $('#email').focus(); return; }
  if (!senha) { msgLogin.textContent = 'Informe sua senha.'; $('#senha').focus(); return; }

  await withBusy($('#btnLogin'), async () => {
    try {
      const session = await signIn(email, senha);
      await redirectByPerfil(session);
    } catch (err) {
      console.error(err);
      msgLogin.textContent = errorText(err);
    }
  }, 'Entrando…');
});

$('#formReset').addEventListener('submit', async (e) => {
  e.preventDefault();
  const msg = $('#msgReset');
  const email = $('#emailReset').value.trim().toLowerCase();
  msg.className = 'form-msg';
  if (!EMAIL_RE.test(email)) { msg.className = 'form-msg err'; msg.textContent = 'Informe um e-mail válido.'; return; }

  await withBusy($('#btnReset'), async () => {
    const { error } = await db.auth.resetPasswordForEmail(email, { redirectTo: appUrl(PAGES.cadastro) });
    if (error) { msg.className = 'form-msg err'; msg.textContent = errorText(error); return; }
    // Resposta genérica: não revela se o e-mail existe
    msg.className = 'form-msg ok';
    msg.textContent = 'Se este e-mail tiver cadastro, você receberá o link em instantes.';
  }, 'Enviando…');
});

(async function init() {
  const erro = new URLSearchParams(location.search).get('erro');
  if (erro === 'sem_perfil') {
    msgLogin.textContent = 'Esta conta não tem perfil de acesso. Fale com a administração do condomínio.';
  }
  try {
    const session = await getSession();
    if (session?.user && !erro) await redirectByPerfil(session);
  } catch (err) { console.error(err); }
})();
