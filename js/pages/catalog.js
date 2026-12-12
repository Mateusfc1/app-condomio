/* catalog.js — vitrine pública (index.html?c=<codigo_acesso>) */
import { fetchCatalogo, resolverPin } from '../data.js';
import { LS_LAST_CODE, PAGES } from '../config.js';
import { CATEGORIES, categoryImage } from '../constants.js';
import {
  $, $$, esc, norm, fmtBRL, waLink, debounce, validUrl
} from '../utils.js';
import {
  openModal, toast, errorText, imgHTML, logoHTML, sellerName, sellerLoc,
  stateBoxHTML, ICON_WA, ICON_PIN
} from '../ui.js';

const state = {
  condo: null, vendedores: [], produtos: [],
  search: '', cat: 'todos', loading: true, error: null
};

const app = $('#app');

/* ---------------------------- Derivados ---------------------------- */
const prodsOf = (vid) => state.produtos.filter(p => p.vendedor_id === vid);
const sellerById = (id) => state.vendedores.find(v => v.id === id);
const isOpen = (v) => v.aberto !== false;

function categories() {
  const used = new Set(state.produtos.map(p => (p.categoria || '').trim()).filter(Boolean));
  const known = CATEGORIES.filter(c => used.has(c));
  const other = [...used].filter(c => !CATEGORIES.includes(c)).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  return [...known, ...other];
}

// A categoria filtra as LOJAS com >= 1 produto ativo nela; lojas abertas primeiro
function filteredSellers() {
  const q = norm(state.search.trim());
  return state.vendedores
    .map(v => ({ v, prods: prodsOf(v.id) }))
    .filter(({ v, prods }) => {
      const catOk = state.cat === 'todos' || prods.some(p => p.categoria === state.cat);
      const qOk = !q
        || norm(sellerName(v)).includes(q)
        || norm(v.bloco_ap).includes(q)
        || norm(v.descricao).includes(q)
        || prods.some(p => norm(p.titulo).includes(q) || norm(p.categoria).includes(q));
      return catOk && qOk;
    })
    .sort((a, b) => Number(isOpen(b.v)) - Number(isOpen(a.v)));
}

const productMsg = (p) =>
  `Olá! Vi o anúncio de ${p.titulo} (${fmtBRL(p.preco)}) no CondMarket do condomínio e gostaria de fazer um pedido.`;
const storeMsg = (v) =>
  `Olá! Vi sua loja ${sellerName(v)} no CondMarket do condomínio e gostaria de conversar.`;

// Imagem do produto = imagem padronizada da categoria
const prodImg = (p, cls) => imgHTML(categoryImage(p.categoria), p.titulo, cls);

/* ---------------------------- Tela de acesso (sem ?c= / código inválido) ---------------------------- */
function renderGate(invalid = false) {
  document.title = 'CondMarket';
  const saved = localStorage.getItem(LS_LAST_CODE);
  app.innerHTML = `
    <main class="gate">
      <h1 class="logo">Cond<span>Market</span></h1>
      <section class="gate-card">
        <span class="emoji">${invalid ? '🔗' : '📲'}</span>
        <h2>${invalid ? 'Link não reconhecido' : 'Acesse pelo link do seu condomínio'}</h2>
        <p>${invalid
          ? 'Este link ou QR Code não é válido. Peça à administração do seu condomínio o link correto.'
          : 'Use o link ou o QR Code divulgado pela administração do condomínio. Se preferir, digite o código PIN:'}</p>
        <form class="gate-pin" id="pinForm" autocomplete="off">
          <input type="text" id="pinInput" placeholder="Código PIN" inputmode="text" maxlength="30" aria-label="Código PIN do condomínio">
          <button class="btn-primary" type="submit">Entrar</button>
        </form>
        <p class="form-msg err" id="pinMsg" role="alert"></p>
        ${saved ? '<button class="btn-secondary" type="button" id="btnContinue">Continuar no último condomínio</button>' : ''}
      </section>
      <a class="gate-admin" href="${PAGES.login}">Área Administrativa / Lojista</a>
    </main>`;

  $('#pinForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const pin = $('#pinInput').value.trim();
    const msg = $('#pinMsg');
    const btn = $('button[type="submit"]', e.target);
    if (!pin) return;
    msg.textContent = '';
    btn.disabled = true;
    try {
      const codigo = await resolverPin(pin);
      if (!codigo) { msg.textContent = 'PIN não encontrado. Confira com a administração.'; return; }
      location.href = `${PAGES.catalogo}?c=${encodeURIComponent(codigo)}`;
    } catch (err) {
      console.error(err);
      msg.textContent = errorText(err);
    } finally { btn.disabled = false; }
  });
  $('#btnContinue')?.addEventListener('click', () => {
    location.href = `${PAGES.catalogo}?c=${encodeURIComponent(saved)}`;
  });
}

/* ---------------------------- Shell do catálogo ---------------------------- */
function renderShell() {
  document.title = `${state.condo?.nome || 'Catálogo'} · CondMarket`;
  app.innerHTML = `
    <header class="topbar">
      <div class="topbar-inner">
        <div class="topbar-row">
          <h1 class="logo">Cond<span>Market</span></h1>
          <div class="condo-badge" title="Seu condomínio">${ICON_PIN}<span id="condoName"></span></div>
        </div>
        <div class="search">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
          <input type="search" id="searchInput" placeholder="Buscar loja, produto ou categoria…" autocomplete="off" aria-label="Buscar">
          <button id="searchClear" class="search-clear" type="button" aria-label="Limpar busca" hidden>×</button>
        </div>
      </div>
    </header>
    <nav class="cats" id="cats" aria-label="Categorias" hidden></nav>
    <main class="container">
      <section id="featuredSection" hidden>
        <div class="section-head"><h2>⭐ Destaques</h2></div>
        <div class="featured-row" id="featuredRow"></div>
      </section>
      <div class="section-head">
        <h2 id="listTitle">Lojas do condomínio</h2>
        <span id="listCount" class="muted"></span>
      </div>
      <section class="sellers" id="sellersList" aria-live="polite"></section>
    </main>
    <footer class="footer"><p>CondMarket &copy; ${new Date().getFullYear()} · Conectando vizinhos</p></footer>`;

  bindShell();
}

/* ---------------------------- Render: home ---------------------------- */
function renderAll() {
  $('#condoName').textContent = state.condo?.nome || '';
  renderCats();
  renderFeatured();
  renderSellers();
}

function renderCats() {
  const nav = $('#cats');
  const cats = categories();
  if (!cats.length) { nav.innerHTML = ''; nav.hidden = true; return; }
  nav.hidden = false;
  if (state.cat !== 'todos' && !cats.includes(state.cat)) state.cat = 'todos';
  const item = (label, img, key) => `
    <button class="cat ${state.cat === key ? 'active' : ''}" data-cat="${esc(key)}" type="button" aria-pressed="${state.cat === key}">
      ${img || '<span class="cat-img all" aria-hidden="true">🍽️</span>'}
      <span class="cat-label">${esc(label)}</span>
    </button>`;
  nav.innerHTML = item('Todos', '', 'todos') + cats.map(c => {
    const src = categoryImage(c);
    return item(c, src ? `<img class="cat-img" src="${esc(src)}" alt="" loading="lazy">` : '', c);
  }).join('');
}

function featCardHTML(p) {
  const seller = sellerById(p.vendedor_id);
  return `
    <button class="feat-card" data-prod="${esc(p.id)}" type="button">
      ${prodImg(p, 'feat-img')}
      <div class="feat-info">
        <div class="feat-title">${esc(p.titulo)}</div>
        <div class="feat-seller">${esc(seller ? sellerName(seller) : '')}</div>
        <div class="feat-price">${fmtBRL(p.preco)}</div>
      </div>
    </button>`;
}

function renderFeatured() {
  const section = $('#featuredSection');
  const feats = state.produtos.filter(p => p.destaque && sellerById(p.vendedor_id));
  const show = !state.loading && !state.error && feats.length && !state.search.trim() && state.cat === 'todos';
  section.hidden = !show;
  if (show) $('#featuredRow').innerHTML = feats.map(featCardHTML).join('');
}

const planBadge = (v) => {
  const plano = (v.plano || '').trim();
  return plano && plano.toLowerCase() !== 'free' ? `<span class="badge plan">${esc(plano)}</span>` : '';
};
const openBadge = (v) => isOpen(v) ? '' : '<span class="badge closed">Fechado</span>';

function sellerCardHTML({ v, prods }) {
  const cats = [...new Set(prods.map(p => p.categoria).filter(Boolean))].slice(0, 3);
  const count = prods.length ? `${prods.length} produto${prods.length > 1 ? 's' : ''}` : 'Sem produtos ainda';
  return `
    <article class="seller-card ${isOpen(v) ? '' : 'closed'}" data-seller="${esc(v.id)}" role="button" tabindex="0" aria-label="Abrir loja ${esc(sellerName(v))}">
      ${logoHTML(v)}
      <div class="seller-main">
        <div class="seller-top"><h3 class="seller-name">${esc(sellerName(v))}</h3>${openBadge(v)}${planBadge(v)}</div>
        <p class="seller-loc">📍 ${esc(sellerLoc(v))}</p>
        ${v.descricao ? `<p class="seller-desc">${esc(v.descricao)}</p>` : ''}
        <div class="seller-foot">
          <span class="muted">${count}</span>
          ${cats.map(c => `<span class="tag">${esc(c)}</span>`).join('')}
        </div>
      </div>
      ${v.whatsapp ? `<a class="wa-icon" target="_blank" rel="noopener" aria-label="Chamar ${esc(sellerName(v))} no WhatsApp" href="${waLink(v.whatsapp, storeMsg(v))}">${ICON_WA}</a>` : ''}
    </article>`;
}

function renderSellers() {
  const list = $('#sellersList');
  const title = $('#listTitle');
  const count = $('#listCount');

  if (state.loading) {
    title.textContent = 'Lojas do condomínio';
    count.textContent = '';
    list.innerHTML = Array.from({ length: 4 }, () => '<div class="skeleton skeleton-card"></div>').join('');
    return;
  }
  if (state.error) {
    count.textContent = '';
    list.innerHTML = stateBoxHTML('⚠️', 'Não foi possível carregar', state.error,
      '<button class="btn-primary" id="btnRetry" type="button">Tentar de novo</button>');
    return;
  }

  const items = filteredSellers();
  const filtering = state.search.trim() || state.cat !== 'todos';
  title.textContent = filtering ? 'Resultados' : 'Lojas do condomínio';
  count.textContent = `${items.length} ${items.length === 1 ? 'loja' : 'lojas'}`;

  if (!items.length) {
    list.innerHTML = stateBoxHTML(filtering ? '🔍' : '🛍️',
      filtering ? 'Nada encontrado' : 'Ainda não há lojas',
      filtering ? 'Tente outra busca ou categoria.' : 'Em breve os vizinhos vão aparecer por aqui.');
    return;
  }
  list.innerHTML = items.map(sellerCardHTML).join('');
}

/* ---------------------------- Render: loja ---------------------------- */
function productItemHTML(p, v) {
  return `
    <article class="p-item" data-prod="${esc(p.id)}">
      <div class="p-body">
        ${p.destaque ? '<span class="badge star">⭐ Destaque</span>' : ''}
        <h4 class="p-title">${esc(p.titulo)}</h4>
        ${p.descricao ? `<p class="p-desc">${esc(p.descricao)}</p>` : ''}
        <div class="p-bottom">
          <span class="p-price">${fmtBRL(p.preco)}</span>
          ${v.whatsapp ? `<a class="btn-wa-mini" target="_blank" rel="noopener" href="${waLink(v.whatsapp, productMsg(p))}">${ICON_WA} Pedir</a>` : ''}
        </div>
      </div>
      ${prodImg(p, 'p-thumb')}
    </article>`;
}

function galleryHTML(v) {
  const fotos = (v.fotos || [])
    .filter(f => f.tipo === 'vitrine' && validUrl(f.foto_url))
    .sort((a, b) => a.ordem - b.ordem);
  if (!fotos.length) return `<div class="store-gallery"><span class="store-cover" style="--h:${(sellerName(v).length * 37) % 360}"></span></div>`;
  return `
    <div class="store-gallery">
      <div class="store-track" data-track>
        ${fotos.map((f, i) => `<img class="store-slide" src="${esc(f.foto_url)}" alt="Foto ${i + 1} de ${esc(sellerName(v))}" loading="${i ? 'lazy' : 'eager'}" data-zoom>`).join('')}
      </div>
      ${fotos.length > 1 ? `<div class="store-dots" aria-hidden="true">${fotos.map((_, i) => `<i class="${i ? '' : 'on'}"></i>`).join('')}</div>` : ''}
    </div>`;
}

function groupByCategory(prods) {
  const groups = new Map();
  for (const p of prods) {
    const k = (p.categoria || 'Outros').trim() || 'Outros';
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(p);
  }
  return [...groups.entries()];
}

function openStore(sellerId) {
  const v = sellerById(sellerId);
  if (!v) return;
  const prods = prodsOf(v.id);
  const groups = groupByCategory(prods);

  const m = openModal({
    title: sellerName(v),
    content: `
      ${galleryHTML(v)}
      <div class="store-head">
        <div class="store-id">
          ${logoHTML(v, 'lg')}
          <div>
            <h2 class="store-name">${esc(sellerName(v))}</h2>
            <p class="store-loc">📍 ${esc(sellerLoc(v))}</p>
            <div class="seller-foot">
              ${openBadge(v)}
              <span class="muted">${prods.length} produto${prods.length === 1 ? '' : 's'}</span>
              ${planBadge(v)}
            </div>
          </div>
        </div>
        ${v.descricao ? `<p class="store-desc">${esc(v.descricao)}</p>` : ''}
        ${v.whatsapp ? `<a class="btn-whatsapp small" target="_blank" rel="noopener" href="${waLink(v.whatsapp, storeMsg(v))}">${ICON_WA} Falar com a loja</a>` : ''}
      </div>
      ${prods.length
        ? groups.map(([cat, list]) => `
            <section class="product-group">
              <h3>${esc(cat)}</h3>
              <div class="product-list">${list.map(p => productItemHTML(p, v)).join('')}</div>
            </section>`).join('')
        : stateBoxHTML('🛍️', 'Sem produtos ativos', 'Esta loja ainda não publicou nada.')}`
  });
  m.body.dataset.seller = sellerId;

  m.body.addEventListener('click', (e) => {
    const zoom = e.target.closest('[data-zoom]');
    if (zoom) { openLightbox(zoom.src); return; }
    if (e.target.closest('a')) return;
    const c = e.target.closest('[data-prod]');
    if (c) openProduct(c.dataset.prod, m);
  });

  // Indicador (pontinhos) da galeria
  const track = $('[data-track]', m.body);
  const dots = $$('.store-dots i', m.body);
  if (track && dots.length) {
    track.addEventListener('scroll', () => {
      const i = Math.round(track.scrollLeft / track.clientWidth);
      dots.forEach((d, k) => d.classList.toggle('on', k === i));
    }, { passive: true });
  }
}

function openLightbox(src) {
  const box = document.createElement('div');
  box.className = 'lightbox';
  box.innerHTML = `<img src="${esc(src)}" alt="Foto ampliada">`;
  const close = () => { box.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  box.addEventListener('click', close);
  document.addEventListener('keydown', onKey, true);
  document.body.append(box);
}

/* ---------------------------- Render: produto ---------------------------- */
function openProduct(productId, fromStore = null) {
  const p = state.produtos.find(x => x.id === productId);
  if (!p) return;
  const v = sellerById(p.vendedor_id);

  const m = openModal({
    title: 'Produto',
    content: `
      ${prodImg(p, 'detail-img')}
      <div class="detail">
        <div class="detail-top">
          ${p.destaque ? '<span class="badge star">⭐ Destaque</span>' : ''}
          <span class="tag">${esc(p.categoria)}</span>
        </div>
        <h2>${esc(p.titulo)}</h2>
        <div class="price">${fmtBRL(p.preco)}</div>
        ${p.descricao ? `<p class="desc">${esc(p.descricao)}</p>` : ''}
        ${v ? `
          <button class="detail-seller" data-seller-from-product="${esc(v.id)}" type="button">
            ${logoHTML(v, 'sm')}
            <div><small>Vendido por</small><strong>${esc(sellerName(v))}</strong></div>
          </button>` : ''}
      </div>`,
    footer: v?.whatsapp
      ? `<a class="btn-whatsapp" target="_blank" rel="noopener" href="${waLink(v.whatsapp, productMsg(p))}">${ICON_WA} Pedir pelo WhatsApp</a>`
      : ''
  });

  $('[data-seller-from-product]', m.body)?.addEventListener('click', (e) => {
    const id = e.currentTarget.dataset.sellerFromProduct;
    if (fromStore && fromStore.body.dataset.seller === id) { m.close(); return; }
    openStore(id);
  });
}

/* ---------------------------- Eventos ---------------------------- */
function bindShell() {
  const input = $('#searchInput');
  const clear = $('#searchClear');
  const rerender = () => { renderFeatured(); renderSellers(); };

  input.addEventListener('input', debounce((e) => {
    state.search = e.target.value;
    clear.hidden = !state.search;
    rerender();
  }, 150));
  clear.addEventListener('click', () => {
    input.value = '';
    state.search = '';
    clear.hidden = true;
    rerender();
    input.focus();
  });

  $('#cats').addEventListener('click', (e) => {
    const b = e.target.closest('[data-cat]');
    if (!b) return;
    state.cat = b.dataset.cat;
    renderCats();
    rerender();
  });

  $('#sellersList').addEventListener('click', (e) => {
    if (e.target.closest('a')) return;           // o link do WhatsApp abre a conversa sem abrir a loja
    if (e.target.closest('#btnRetry')) { load(); return; }
    const card = e.target.closest('[data-seller]');
    if (card) openStore(card.dataset.seller);
  });
  $('#sellersList').addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-seller]')) {
      e.preventDefault();
      openStore(e.target.dataset.seller);
    }
  });

  $('#featuredRow').addEventListener('click', (e) => {
    const c = e.target.closest('[data-prod]');
    if (c) openProduct(c.dataset.prod);
  });
}

/* ---------------------------- Carregamento ---------------------------- */
let code = '';

async function load() {
  state.loading = true;
  state.error = null;
  renderAll();
  try {
    const data = await fetchCatalogo(code);
    if (!data) { renderGate(true); return; }
    state.condo = data.condominio;
    state.vendedores = data.vendedores || [];
    state.produtos = (data.produtos || []).map(p => ({ ...p, preco: Number(p.preco) }));
    localStorage.setItem(LS_LAST_CODE, code);
    document.title = `${state.condo.nome} · CondMarket`;
  } catch (err) {
    console.error(err);
    state.error = errorText(err);
  }
  state.loading = false;
  renderAll();
}

function init() {
  code = (new URLSearchParams(location.search).get('c') || '').trim();
  if (!code) { renderGate(false); return; }
  renderShell();
  load();
}

init();
