/* cadastro.js — ativação do lojista (link do convite) e definição de senha
   Fluxos:
   1. Com sessão + convite pendente  → formulário de cadastro do vendedor (senha + loja + termo).
   2. Com sessão + perfil existente  → só definir senha (recuperação de senha).
   3. Sem sessão                     → pedir o link de ativação pelo e-mail (?email= opcional).
   Ninguém cria conta de vendedor sem pré-cadastro: o banco só ativa quem tem convite (ativar_cadastro). */
import { db } from '../supabase.js';
import { getPerfil, homeFor } from '../auth.js';
import { PAGES } from '../config.js';
import { convitePendente, enviarConvite, meuConvite, ativarCadastro } from '../data.js';
import { $, digits, EMAIL_RE, WHATSAPP_RE } from '../utils.js';
import { toast, errorText, withBusy } from '../ui.js';
import { openTermo } from '../termo.js';

const MIN_SENHA = 8;
const views = {
  loading: $('#vLoading'), error: $('#vError'), request: $('#vRequest'),
  vendedor: $('#vVendedor'), senha: $('#vSenhaOnly')
};
const show = (name) => Object.entries(views).forEach(([k, el]) => { el.hidden = k !== name; });

function showError(title, message) {
  $('#errTitle').textContent = title;
  $('#errMsg').textContent = message;
  show('error');
}

const cleanUrl = () => { if (location.search || location.hash) history.replaceState(null, '', location.pathname); };

/* ---------- Erros de link devolvidos pelo Supabase (hash/query) ---------- */
function readUrlError() {
  const params = new URLSearchParams(location.hash.replace(/^#/, ''));
  new URLSearchParams(location.search).forEach((v, k) => { if (!params.has(k)) params.set(k, v); });
  const code = params.get('error_code');
  if (!params.get('error') && !code) return null;
  if (code === 'otp_expired') return 'Este link expirou ou já foi utilizado.';
  const desc = params.get('error_description');
  return desc ? `Não foi possível validar o link: ${desc.replace(/\+/g, ' ')}` : 'Não foi possível validar o link de acesso.';
}

/* ---------- Sessão vinda do link ---------- */
async function resolveSession() {
  const { data: { session } } = await db.auth.getSession();   // já processa #access_token / PKCE da URL
  if (session?.user) return { session };

  const q = new URLSearchParams(location.search);
  const tokenHash = q.get('token_hash');
  const type = q.get('type');
  if (tokenHash && type) {
    const { data, error } = await db.auth.verifyOtp({ token_hash: tokenHash, type });
    return error ? { error } : { session: data.session };
  }
  const code = q.get('code');
  if (code) {
    const { data, error } = await db.auth.exchangeCodeForSession(code);
    return error ? { error } : { session: data.session };
  }
  return { session: null };
}

/* ---------- Senha ---------- */
async function definirSenha(senha) {
  const { error } = await db.auth.updateUser({ password: senha });
  // same_password: reenvio depois de uma falha mais adiante; a senha já está correta
  if (error && error.code !== 'same_password') throw error;
}

function validarSenhas(a, b) {
  if (a.length < MIN_SENHA) return `A senha deve ter pelo menos ${MIN_SENHA} caracteres.`;
  if (a !== b) return 'As senhas não conferem.';
  return '';
}

/* ---------- 1. Formulário do vendedor ---------- */
function showVendedor(user, convite) {
  $('#infoEmail').textContent = user.email || convite.email || '';
  $('#infoCondo').textContent = convite.condominio_nome || '';
  $('#infoUnidade').textContent = convite.bloco_ap || '';
  $('#vNome').value = convite.nome_loja || '';
  $('#vDesc').value = convite.descricao || '';
  $('#vWhats').value = convite.whatsapp || '';
  show('vendedor');

  $('#openTermo').addEventListener('click', openTermo);
  $('#vWhats').addEventListener('blur', (e) => { e.target.value = digits(e.target.value); });

  $('#formVendedor').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = $('#msgVendedor');
    msg.textContent = '';

    const senha = $('#vSenha').value;
    const nome = $('#vNome').value.trim();
    const whats = digits($('#vWhats').value);
    const fail = (text, el) => { msg.textContent = text; el?.focus(); };

    const senhaErr = validarSenhas(senha, $('#vSenha2').value);
    if (senhaErr) return fail(senhaErr, $('#vSenha'));
    if (!nome) return fail('Informe o nome da loja.', $('#vNome'));
    if (!WHATSAPP_RE.test(whats)) return fail('WhatsApp inválido. Use 55 + DDD + número (ex.: 5521999998888).', $('#vWhats'));
    if (!$('#vTermo').checked) return fail('Para continuar, aceite o Termo de Autorização e Condições.', $('#vTermo'));

    await withBusy($('#btnVendedor'), async () => {
      try {
        await definirSenha(senha);
        await ativarCadastro({
          nomeLoja: nome, descricao: $('#vDesc').value.trim(), whatsapp: whats, aceite: true
        });
        toast('✅ Cadastro concluído! Abrindo seu painel…', 'success');
        setTimeout(() => location.replace(PAGES.vendedor), 1200);
      } catch (err) {
        console.error('[cadastro]', err);
        msg.textContent = errorText(err);
      }
    }, 'Salvando…');
  });
}

/* ---------- 2. Só senha ---------- */
function showSenhaOnly(perfil) {
  show('senha');
  $('#formSenha').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = $('#msgSenha');
    msg.textContent = '';
    const err = validarSenhas($('#sSenha').value, $('#sSenha2').value);
    if (err) { msg.textContent = err; return; }

    await withBusy($('#btnSenha'), async () => {
      try {
        await definirSenha($('#sSenha').value);
        toast('✅ Senha atualizada!', 'success');
        setTimeout(() => location.replace(homeFor(perfil.papel)), 1000);
      } catch (error) {
        console.error(error);
        msg.textContent = errorText(error);
      }
    }, 'Salvando…');
  });
}

/* ---------- 3. Pedir link ---------- */
function showRequest(prefill = '') {
  show('request');
  if (prefill) $('#reqEmail').value = prefill;
}

$('#goRequest').addEventListener('click', () => showRequest());

$('#formRequest').addEventListener('submit', async (e) => {
  e.preventDefault();
  const msg = $('#msgRequest');
  const email = $('#reqEmail').value.trim().toLowerCase();
  msg.className = 'form-msg';
  if (!EMAIL_RE.test(email)) { msg.className = 'form-msg err'; msg.textContent = 'Informe um e-mail válido.'; return; }

  await withBusy($('#btnRequest'), async () => {
    try {
      // Só envia se houver pré-cadastro pendente; a resposta é sempre a mesma (não revela cadastros)
      if (await convitePendente(email)) await enviarConvite(email);
      msg.className = 'form-msg ok';
      msg.textContent = 'Se existir um convite pendente para este e-mail, o link de ativação foi enviado. Confira também o spam.';
    } catch (err) {
      console.error(err);
      msg.className = 'form-msg err';
      msg.textContent = errorText(err);
    }
  }, 'Enviando…');
});

/* ---------- Início ---------- */
async function init() {
  show('loading');
  const prefill = new URLSearchParams(location.search).get('email') || '';

  const urlError = readUrlError();
  if (urlError) {
    cleanUrl();
    showError('Link inválido ou expirado', `${urlError} Você pode pedir um novo link abaixo.`);
    return;
  }

  try {
    const { session, error } = await resolveSession();
    if (error) {
      console.error('[auth]', error);
      cleanUrl();
      showError('Link inválido ou expirado', 'O link pode ter expirado ou já ter sido usado. Peça um novo link abaixo.');
      return;
    }
    if (!session?.user) { cleanUrl(); showRequest(prefill); return; }
    cleanUrl();

    const convite = await meuConvite();
    if (convite) { showVendedor(session.user, convite); return; }

    const perfil = await getPerfil(session.user.id);
    if (perfil) { showSenhaOnly(perfil); return; }

    showError('Convite não encontrado',
      'Não há convite pendente para este e-mail. Fale com a administração do seu condomínio.');
  } catch (err) {
    console.error('[init]', err);
    showError('Algo deu errado', errorText(err));
  }
}

init();
