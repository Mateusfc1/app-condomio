/* panel.js — casca comum dos painéis (cabeçalho, abas, sair) */
import { $, $$, esc } from './utils.js';
import { PAPEIS } from './constants.js';
import { signOut } from './auth.js';
import { toast, errorText } from './ui.js';

/**
 * tabs: [{ id, label, mount(root) }] — mount recebe um <div> novo a cada troca de aba.
 * A aba ativa fica no hash da URL (#id), então F5 volta para a mesma aba.
 */
export function startPanel({ papel, user, tabs, extraHeader = '' }) {
  const app = $('#app');
  app.innerHTML = `
    <header class="panel-top">
      <div class="panel-top-inner">
        <div class="panel-brand">
          <h1 class="logo">Cond<span>Market</span></h1>
          <span class="role">${esc(PAPEIS[papel] || papel)}</span>
        </div>
        <div class="panel-user">
          ${extraHeader}
          <span class="who" title="${esc(user.email)}">${esc(user.email)}</span>
          <button class="btn-ghost" type="button" id="btnSignOut">Sair</button>
        </div>
      </div>
    </header>
    <nav class="panel-nav"><div class="panel-tabs" role="tablist">
      ${tabs.map(t => `<button class="tab" type="button" role="tab" data-tab="${esc(t.id)}">${esc(t.label)}</button>`).join('')}
    </div></nav>
    <main class="panel-main" id="panelMain"></main>`;

  const main = $('#panelMain');

  function select(id) {
    const tab = tabs.find(t => t.id === id) || tabs[0];
    $$('.tab', app).forEach(b => {
      const on = b.dataset.tab === tab.id;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on);
    });
    history.replaceState(null, '', `#${tab.id}`);
    const root = document.createElement('div');
    main.replaceChildren(root);
    Promise.resolve(tab.mount(root)).catch(err => {
      console.error(err);
      root.innerHTML = `<div class="state"><span class="emoji">⚠️</span><p>${esc(errorText(err))}</p></div>`;
    });
  }

  $('.panel-tabs', app).addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (b) select(b.dataset.tab);
  });
  $('#btnSignOut').addEventListener('click', async () => {
    try { await signOut(); } catch (err) { toast(errorText(err), 'error'); }
  });

  select(location.hash.replace('#', ''));
  return { select, main };
}

/** Mostra erro fatal de inicialização do painel (ex.: migração não aplicada). */
export function bootError(err) {
  console.error(err);
  $('#app').innerHTML = `<div class="panel-boot"><div class="state"><span class="emoji">⚠️</span>
    <h3>Não foi possível abrir o painel</h3><p>${esc(errorText(err))}</p>
    <button class="btn-primary" onclick="location.reload()">Tentar de novo</button></div></div>`;
}
