/* ui.js — toast, modais (sheets), confirmação, helpers de HTML e tradução de erros */
import { $, esc, hueOf, validUrl } from './utils.js';

/* ---------------------------- Ícones ---------------------------- */
export const ICON_BAG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 7h12l1 13H5L6 7z"/><path d="M9 7a3 3 0 0 1 6 0"/></svg>';
export const ICON_WA = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.4 8.4 0 0 1-12.4 7.4L3 20.5l1.7-5.4A8.4 8.4 0 1 1 21 11.5z"/><path d="M9 9.5c.3 2 2.5 4.2 5 5l1.3-1.3-2-1-.9.7a4 4 0 0 1-1.8-1.8l.7-.9-1-2L9 9.5z" fill="currentColor" stroke="none"/></svg>';
export const ICON_EYE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
export const ICON_PIN = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>';

/* ---------------------------- Toast ---------------------------- */
let toastTimer;
export function toast(msg, type = '') {
  let t = $('#toast');
  if (!t) {
    t = document.createElement('div');
    t.id = 'toast';
    t.className = 'toast';
    t.setAttribute('role', 'status');
    t.setAttribute('aria-live', 'polite');
    document.body.append(t);
  }
  t.textContent = msg;
  t.className = `toast show ${type}`.trim();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
}

/* ---------------------------- Modais (pilha) ---------------------------- */
const stack = [];

/**
 * Abre um sheet/modal. Retorna { el, body, footer, close, setTitle }.
 * `size`: '' | 'wide' | 'auto'.  `dialog: true` = caixa de confirmação centralizada.
 */
export function openModal({ title = '', content = '', footer = '', size = '', dialog = false, onClose } = {}) {
  const wrap = document.createElement('div');
  wrap.className = `sheet-wrap${dialog ? ' dialog-wrap' : ''}`;
  wrap.innerHTML = `
    <div class="sheet ${dialog ? 'dialog' : size}" role="dialog" aria-modal="true" aria-label="${esc(title || 'Janela')}" tabindex="-1">
      <div class="sheet-handle"></div>
      <div class="sheet-bar">
        <button class="back-btn" type="button" data-close>← Voltar</button>
        <span class="sheet-title">${esc(title)}</span>
      </div>
      <div class="sheet-body"></div>
      <div class="sheet-footer"></div>
    </div>`;
  const body = $('.sheet-body', wrap);
  const footerEl = $('.sheet-footer', wrap);
  body.innerHTML = content;
  footerEl.innerHTML = footer;

  let closed = false;
  const ctrl = {
    el: wrap, body, footer: footerEl,
    setTitle(t) { $('.sheet-title', wrap).textContent = t; },
    close() {
      if (closed) return;
      closed = true;
      const i = stack.indexOf(ctrl);
      if (i >= 0) stack.splice(i, 1);
      wrap.classList.remove('open');
      setTimeout(() => wrap.remove(), 300);
      if (!stack.length) document.body.classList.remove('no-scroll');
      onClose?.();
    }
  };

  wrap.addEventListener('click', (e) => {
    if (e.target === wrap || e.target.closest('[data-close]')) ctrl.close();
  });

  document.body.append(wrap);
  wrap.style.zIndex = 200 + stack.length * 2;
  stack.push(ctrl);
  document.body.classList.add('no-scroll');
  void wrap.offsetWidth; // reflow para a transição funcionar
  wrap.classList.add('open');
  $('.sheet', wrap).focus({ preventScroll: true });
  return ctrl;
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && stack.length) stack[stack.length - 1].close();
});

export const closeAllModals = () => [...stack].reverse().forEach(m => m.close());

/** Confirmação assíncrona (substitui window.confirm). */
export function confirmDialog({ title = 'Confirmar', message = '', confirmLabel = 'Confirmar', danger = false } = {}) {
  return new Promise((resolve) => {
    let answer = false;
    const m = openModal({
      dialog: true,
      title,
      content: `<h3>${esc(title)}</h3><p>${esc(message)}</p>`,
      footer: `<div class="dialog-actions" style="padding:0">
        <button class="btn-secondary" type="button" data-no>Cancelar</button>
        <button class="btn-primary ${danger ? 'danger' : ''}" type="button" data-yes>${esc(confirmLabel)}</button>
      </div>`,
      onClose: () => resolve(answer)
    });
    $('[data-yes]', m.el).addEventListener('click', () => { answer = true; m.close(); });
    $('[data-no]', m.el).addEventListener('click', () => m.close());
    $('[data-yes]', m.el).focus();
  });
}

/* ---------------------------- Helpers de HTML ---------------------------- */
export const field = (label, inner, hint = '') =>
  `<div class="field"><label>${label}</label>${inner}${hint ? `<small>${hint}</small>` : ''}</div>`;

export const check = (name, label, checked) =>
  `<label class="check"><input type="checkbox" name="${name}" ${checked ? 'checked' : ''}> ${label}</label>`;

export const emptyState = (emoji, text, extra = '') =>
  `<div class="state"><span class="emoji">${emoji}</span><p>${esc(text)}</p>${extra}</div>`;

// Estado vazio/erro com título (ocupa a grade inteira quando dentro de um grid)
export const stateBoxHTML = (emoji, title, text, extra = '') =>
  `<div class="state" style="grid-column:1/-1"><span class="emoji">${emoji}</span><h3>${esc(title)}</h3><p>${esc(text)}</p>${extra}</div>`;

export const skeletons = (n = 3) =>
  Array.from({ length: n }, () => '<div class="skeleton skeleton-card" style="margin-top:12px"></div>').join('');

export const placeholderHTML = (cls) => `<div class="${cls} ph" aria-hidden="true">${ICON_BAG}</div>`;

export function imgHTML(url, alt, cls) {
  return url
    ? `<img class="${cls}" src="${esc(url)}" alt="${esc(alt)}" loading="lazy" data-fallback>`
    : placeholderHTML(cls);
}

// Se uma imagem quebrar, troca pelo placeholder
document.addEventListener('error', (e) => {
  const el = e.target;
  if (el.tagName === 'IMG' && el.hasAttribute('data-fallback')) {
    el.outerHTML = placeholderHTML(el.className);
  }
}, true);

/* ---- Identidade visual da loja ---- */
export const sellerName = (v) => (v.nome_loja || '').trim() || v.bloco_ap || 'Loja';
export const sellerLoc = (v) => String(v.bloco_ap || '').replace(/\s+-\s+/g, ' • ');

function initialsOf(v) {
  const base = (v.nome_loja || '').trim() || String(v.bloco_ap || '').trim();
  const words = base.split(/[\s-]+/).filter(Boolean);
  if (words.length >= 2 && v.nome_loja) return (words[0][0] + words[1][0]).toUpperCase();
  return (words[0] || '?').slice(0, 3).toUpperCase();
}

// Logo da loja: foto_url ou avatar com iniciais
export function logoHTML(v, size = '') {
  if (v.foto_url && validUrl(v.foto_url)) {
    return `<img class="logo-img ${size}" src="${esc(v.foto_url)}" alt="${esc(sellerName(v))}" loading="lazy" data-fallback>`;
  }
  return `<div class="logo-ini ${size}" style="--h:${hueOf(v.bloco_ap || v.id)}">${esc(initialsOf(v))}</div>`;
}

/* ---------------------------- Botão ocupado ---------------------------- */
export async function withBusy(btn, fn, busyLabel = 'Aguarde…') {
  if (!btn) return fn();
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = busyLabel;
  try { return await fn(); }
  finally { btn.disabled = false; btn.textContent = label; }
}

/* ---------------------------- Tradução de erros ---------------------------- */
const RPC_ERRORS = {
  nao_autenticado: 'Sua sessão expirou. Abra novamente o link recebido por e-mail.',
  email_nao_confirmado: 'O e-mail ainda não foi confirmado. Use o link enviado para a sua caixa de entrada.',
  termo_obrigatorio: 'É necessário aceitar o Termo de Autorização e Condições.',
  nome_loja_obrigatorio: 'Informe o nome da loja.',
  whatsapp_invalido: 'WhatsApp inválido. Use DDI 55 + DDD + número (ex.: 5521999998888).',
  perfil_ja_existe: 'Esta conta já possui um perfil de acesso. Entre pela tela de login.',
  convite_nao_encontrado: 'Não encontramos um convite pendente para este e-mail. Fale com a administração do condomínio.',
  usuario_nao_encontrado: 'Este e-mail ainda não tem conta. Envie o convite para que a pessoa crie o acesso.',
  papel_invalido: 'Perfil de acesso inválido.',
  condominio_obrigatorio: 'Selecione o condomínio deste perfil.',
  acesso_negado: 'Você não tem permissão para esta ação.',
  limite_fotos_atingido: 'Limite de fotos do plano atingido.',
  ordem_foto_invalida: 'Posição de foto inválida.'
};

export function errorText(err) {
  if (err?.name === 'ValidationError') return err.message;
  const msg = String(err?.message || '');
  const low = msg.toLowerCase();

  for (const key of Object.keys(RPC_ERRORS)) if (msg.includes(key)) return RPC_ERRORS[key];

  if (err?.code === '23505' || low.includes('duplicate key')) {
    if (low.includes('uq_vendedores_unidade_ativa')) return 'Esta unidade já possui um vendedor ativo.';
    if (low.includes('uq_vendedores_email_convite')) return 'Este e-mail já está pré-cadastrado como vendedor.';
    if (low.includes('uq_condominios_codigo_acesso')) return 'Já existe um condomínio com esse código de acesso.';
    if (low.includes('uq_vendedores_fotos_slot')) return 'Esta posição de foto já está ocupada. Atualize a página.';
    return 'Já existe um registro com esse valor.';
  }
  if (err?.code === '23503') return 'Existem registros vinculados a este item. Exclua primeiro os itens dependentes.';
  if (err?.code === '42501' || low.includes('row-level security') || low.includes('permission denied')) {
    return 'Você não tem permissão para esta ação.';
  }
  if (err?.code === '42703' || err?.code === 'PGRST204' || /column .* does not exist/i.test(msg)) {
    return 'O banco ainda não está atualizado. Execute o supabase_migration.sql no Supabase.';
  }
  if (err?.code === 'PGRST202' || low.includes('could not find the function')) {
    return 'O banco ainda não está atualizado (função ausente). Execute o supabase_migration.sql no Supabase.';
  }
  if (low.includes('invalid login credentials')) return 'E-mail ou senha incorretos.';
  if (low.includes('email not confirmed')) return 'E-mail ainda não confirmado. Use o link enviado para a sua caixa de entrada.';
  if (err?.code === 'over_email_send_rate_limit' || low.includes('rate limit') || err?.status === 429) {
    return 'Muitas tentativas ou limite de e-mails atingido. Aguarde alguns minutos e tente novamente.';
  }
  if (err?.code === 'weak_password' || low.includes('password should')) return 'Senha muito fraca. Use pelo menos 6 caracteres.';
  if (err?.code === 'same_password') return 'A nova senha precisa ser diferente da atual.';
  if (low.includes('failed to fetch') || low.includes('network')) return 'Falha de conexão. Verifique sua internet e tente novamente.';
  if (low.includes('payload too large') || low.includes('exceeded the maximum')) return 'A imagem é grande demais.';
  return msg || 'Erro inesperado. Tente novamente.';
}

/* ---------------------------- Formulário em modal ---------------------------- */
export const validationError = (message) => Object.assign(new Error(message), { name: 'ValidationError' });

let formSeq = 0;

/**
 * Modal com <form>. `onSubmit(formData, form, modal)` deve validar (lance validationError)
 * e fechar o modal em caso de sucesso. Qualquer erro vira mensagem no rodapé do formulário.
 */
export function formModal({ title, fields, submitLabel = 'Salvar', size = '', onSubmit, onMount }) {
  const id = `fm${++formSeq}`;
  const m = openModal({
    title, size,
    content: `<form class="form" id="${id}" autocomplete="off" novalidate>${fields}<p class="form-msg err" data-msg role="alert"></p></form>`,
    footer: `<div class="form-actions">
      <button class="btn-secondary" type="button" data-close>Cancelar</button>
      <button class="btn-primary" type="submit" form="${id}">${esc(submitLabel)}</button>
    </div>`
  });
  const form = $(`#${id}`, m.el);
  const msg = $('[data-msg]', m.el);
  const btn = $('button[type="submit"]', m.el);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    msg.textContent = '';
    btn.disabled = true;
    try { await onSubmit(new FormData(form), form, m); }
    catch (err) {
      if (err?.name !== 'ValidationError') console.error(err);
      msg.textContent = errorText(err);
    } finally { btn.disabled = false; }
  });
  onMount?.(form, m);
  return m;
}
