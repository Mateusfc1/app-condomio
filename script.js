/* =====================================================================
   CondMarket — catálogo de condomínio + painel de gestão (Supabase)
   ===================================================================== */

const SUPABASE_URL = 'https://qzuhuxijsusfeburwkia.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_XtcJFg4aEtTiyrCISTBo8w__EaYfbbb';

const { createClient } = window.supabase;
const db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false } });

const LS_CONDO = 'hubbloco_condominio_id'; // mesma chave gravada pelo login.js

/* ---------------------------- Estado da vitrine ---------------------------- */
const state = {
  condos: [],
  condoId: null,
  vendedores: [],
  produtos: [],
  search: '',
  cat: 'todos',
  loading: true,
  error: null
};

/* ---------------------------- Helpers ---------------------------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function norm(s) {
  return String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

function fmtBRL(n) {
  return Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function digits(s) { return String(s ?? '').replace(/\D/g, ''); }

function validUrl(u) {
  try { const x = new URL(u); return x.protocol === 'http:' || x.protocol === 'https:'; }
  catch { return false; }
}

// Foto única do produto: usa foto_url; se vazia, aproveita a primeira de `fotos` (legado)
function getFoto(p) {
  if (p.foto_url && validUrl(p.foto_url)) return p.foto_url;
  let f = p.fotos;
  if (typeof f === 'string') { try { f = JSON.parse(f); } catch { f = []; } }
  return Array.isArray(f) && validUrl(f[0]) ? f[0] : '';
}

const sellerName = (v) => (v.nome_loja || '').trim() || v.bloco_ap || 'Loja';
const sellerLoc = (v) => String(v.bloco_ap || '').replace(/\s+-\s+/g, ' • ');

function initialsOf(v) {
  const base = (v.nome_loja || '').trim() || String(v.bloco_ap || '').trim();
  const words = base.split(/[\s-]+/).filter(Boolean);
  if (words.length >= 2 && v.nome_loja) return (words[0][0] + words[1][0]).toUpperCase();
  return (words[0] || '?').slice(0, 3).toUpperCase();
}

function hueOf(str) {
  let h = 0;
  for (const c of String(str)) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}

function waLink(number, text) {
  return `https://wa.me/${digits(number)}?text=${encodeURIComponent(text)}`;
}

const productMsg = (p) =>
  `Olá! Vi o anúncio de ${p.titulo} (${fmtBRL(p.preco)}) no CondMarket do condomínio e gostaria de fazer um pedido.`;

const ICON_BAG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 7h12l1 13H5L6 7z"/><path d="M9 7a3 3 0 0 1 6 0"/></svg>';
const ICON_WA = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.4 8.4 0 0 1-12.4 7.4L3 20.5l1.7-5.4A8.4 8.4 0 1 1 21 11.5z"/><path d="M9 9.5c.3 2 2.5 4.2 5 5l1.3-1.3-2-1-.9.7a4 4 0 0 1-1.8-1.8l.7-.9-1-2L9 9.5z" fill="currentColor" stroke="none"/></svg>';

function placeholderHTML(cls) {
  return `<div class="${cls} ph" aria-hidden="true">${ICON_BAG}</div>`;
}

function imgHTML(url, alt, cls) {
  return url
    ? `<img class="${cls}" src="${esc(url)}" alt="${esc(alt)}" loading="lazy" data-fallback>`
    : placeholderHTML(cls);
}

// Logo da loja: foto_url ou avatar com iniciais
function logoHTML(v, size = '') {
  if (v.foto_url && validUrl(v.foto_url)) {
    return `<img class="logo-img ${size}" src="${esc(v.foto_url)}" alt="${esc(sellerName(v))}" loading="lazy" data-fallback>`;
  }
  return `<div class="logo-ini ${size}" style="--h:${hueOf(v.bloco_ap || v.id)}">${esc(initialsOf(v))}</div>`;
}

// Se uma imagem quebrar, troca pelo placeholder
document.addEventListener('error', (e) => {
  const el = e.target;
  if (el.tagName === 'IMG' && el.hasAttribute('data-fallback')) {
    el.outerHTML = placeholderHTML(el.className);
  }
}, true);

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2800);
}

function errorText(err) {
  const msg = err?.message || 'Erro desconhecido';
  if (err?.code === '23503') {
    return 'Existem registros vinculados a este item (vendedores ou produtos). Exclua primeiro os itens dependentes.';
  }
  if (err?.code === '23505') return 'Já existe um registro com esse valor.';
  if (err?.code === '42703' || /column .* does not exist/i.test(msg)) {
    return `${msg} — rode o SQL de ALTER TABLE no Supabase.`;
  }
  if (err?.code === '42501' || /row-level security|permission denied/i.test(msg)) {
    return `${msg} — verifique as políticas de RLS no Supabase.`;
  }
  return msg;
}

/* ---------------------------- Sheets ---------------------------- */
const sheetStack = [];

function openSheet(id) {
  const el = $(`#sheet-${id}`);
  if (!el) return;
  if (!sheetStack.includes(id)) sheetStack.push(id);
  el.style.zIndex = 200 + sheetStack.length;
  void el.offsetWidth; // reflow para a transição funcionar
  el.classList.add('open');
  document.body.classList.add('no-scroll');
}

function closeTopSheet() {
  const id = sheetStack.pop();
  if (!id) return;
  $(`#sheet-${id}`).classList.remove('open');
  if (!sheetStack.length) document.body.classList.remove('no-scroll');
}

document.addEventListener('click', (e) => {
  if (e.target.closest('[data-close]')) { closeTopSheet(); return; }
  if (e.target.classList.contains('sheet-wrap')) closeTopSheet();
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeTopSheet(); });

/* ---------------------------- Dados da vitrine (Supabase) ---------------------------- */
async function loadCondos() {
  const { data, error } = await db
    .from('condominios')
    .select('id, nome')
    .order('criado_em', { ascending: true });
  if (error) throw error;
  state.condos = data || [];

  const saved = localStorage.getItem(LS_CONDO);
  const valid = state.condos.find(c => c.id === (state.condoId || saved));
  state.condoId = valid ? valid.id : (state.condos[0]?.id ?? null);
  if (state.condoId) localStorage.setItem(LS_CONDO, state.condoId);
}

async function loadCatalog() {
  if (!state.condoId) { state.vendedores = []; state.produtos = []; return; }

  const [v, p] = await Promise.all([
    db.from('vendedores')
      .select('id, condominio_id, nome_loja, bloco_ap, descricao, foto_url, whatsapp, plano, max_fotos, ativo')
      .eq('condominio_id', state.condoId)
      .eq('ativo', true)
      .order('criado_em', { ascending: true }),
    db.from('produtos')
      .select('id, condominio_id, vendedor_id, titulo, descricao, preco, categoria, foto_url, fotos, destaque, ativo')
      .eq('condominio_id', state.condoId)
      .eq('ativo', true)
      .order('criado_em', { ascending: false })
  ]);
  if (v.error) throw v.error;
  if (p.error) throw p.error;
  state.vendedores = v.data || [];
  state.produtos = p.data || [];
}

async function bootstrap() {
  state.loading = true;
  state.error = null;
  renderAll();
  try {
    await loadCondos();
    await loadCatalog();
  } catch (err) {
    console.error(err);
    state.error = errorText(err);
  }
  state.loading = false;
  renderAll();
}

async function reloadCatalog() {
  try { await loadCatalog(); state.error = null; }
  catch (err) { console.error(err); state.error = errorText(err); }
  renderAll();
}

/* ---------------------------- Derivados ---------------------------- */
const prodsOf = (vid) => state.produtos.filter(p => p.vendedor_id === vid);
const sellerById = (id) => state.vendedores.find(v => v.id === id);
const currentCondo = () => state.condos.find(c => c.id === state.condoId);

function categories() {
  return [...new Set(state.produtos.map(p => (p.categoria || '').trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

// Regra: a categoria selecionada filtra as LOJAS que tenham >= 1 produto ativo nela
function filteredSellers() {
  const q = norm(state.search.trim());
  return state.vendedores
    .map(v => ({ v, prods: prodsOf(v.id) }))
    .filter(({ v, prods }) => {
      const catOk = state.cat === 'todos' || prods.some(p => p.categoria === state.cat);
      const qOk = !q
        || norm(sellerName(v)).includes(q)
        || norm(v.bloco_ap).includes(q)
        || prods.some(p => norm(p.titulo).includes(q) || norm(p.categoria).includes(q));
      return catOk && qOk;
    });
}

/* ---------------------------- Render: home ---------------------------- */
function renderAll() {
  const c = currentCondo();
  $('#condoName').textContent = c ? c.nome : (state.loading ? 'Carregando…' : 'Escolher condomínio');
  renderChips();
  renderFeatured();
  renderSellers();
}

function renderChips() {
  const nav = $('#chips');
  const cats = categories();
  if (!cats.length) { nav.innerHTML = ''; nav.hidden = true; return; }
  nav.hidden = false;
  if (state.cat !== 'todos' && !cats.includes(state.cat)) state.cat = 'todos';
  nav.innerHTML = [
    `<button class="chip ${state.cat === 'todos' ? 'active' : ''}" data-cat="todos">Todos</button>`,
    ...cats.map(c => `<button class="chip ${state.cat === c ? 'active' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`)
  ].join('');
}

function featCardHTML(p) {
  const seller = sellerById(p.vendedor_id);
  return `
    <button class="feat-card" data-prod="${esc(p.id)}">
      ${imgHTML(getFoto(p), p.titulo, 'feat-img')}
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

function planBadge(v) {
  const plano = (v.plano || '').trim();
  return plano && plano.toLowerCase() !== 'free' ? `<span class="badge plan">${esc(plano)}</span>` : '';
}

function sellerCardHTML({ v, prods }) {
  const cats = [...new Set(prods.map(p => p.categoria).filter(Boolean))].slice(0, 3);
  const count = prods.length ? `${prods.length} produto${prods.length > 1 ? 's' : ''}` : 'Sem produtos ainda';
  const msg = `Olá! Vi sua loja ${sellerName(v)} no CondMarket do condomínio e gostaria de conversar.`;
  return `
    <article class="seller-card" data-seller="${esc(v.id)}" role="button" tabindex="0">
      ${logoHTML(v)}
      <div class="seller-main">
        <div class="seller-top"><h3 class="seller-name">${esc(sellerName(v))}</h3>${planBadge(v)}</div>
        <p class="seller-loc">📍 ${esc(sellerLoc(v))}</p>
        ${v.descricao ? `<p class="seller-desc">${esc(v.descricao)}</p>` : ''}
        <div class="seller-foot">
          <span class="muted">${count}</span>
          ${cats.map(c => `<span class="tag">${esc(c)}</span>`).join('')}
        </div>
      </div>
      <a class="wa-icon" target="_blank" rel="noopener" aria-label="Chamar no WhatsApp" href="${waLink(v.whatsapp, msg)}">${ICON_WA}</a>
    </article>`;
}

function stateBox(emoji, title, text, extra = '') {
  return `<div class="state" style="grid-column:1/-1"><span class="emoji">${emoji}</span><h3>${esc(title)}</h3><p>${esc(text)}</p>${extra}</div>`;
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
    list.innerHTML = stateBox('⚠️', 'Não foi possível carregar', state.error,
      '<button class="btn-primary" id="btnRetry" type="button">Tentar de novo</button>');
    return;
  }
  if (!state.condoId) {
    count.textContent = '';
    list.innerHTML = stateBox('🏢', 'Nenhum condomínio cadastrado', 'Cadastre o primeiro condomínio para começar.',
      '<button class="btn-primary" id="btnFirstCondo" type="button">⚙ Gerenciar</button>');
    return;
  }

  const items = filteredSellers();
  const filtering = state.search.trim() || state.cat !== 'todos';
  title.textContent = filtering ? 'Resultados' : 'Lojas do condomínio';
  count.textContent = `${items.length} ${items.length === 1 ? 'loja' : 'lojas'}`;

  if (!items.length) {
    list.innerHTML = stateBox(filtering ? '🔍' : '🛍️',
      filtering ? 'Nada encontrado' : 'Ainda não há lojas',
      filtering ? 'Tente outra busca ou categoria.' : 'Cadastre um vendedor para aparecer aqui.');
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
        <span class="p-cat">${esc(p.categoria)}</span>
        <h3 class="p-title">${esc(p.titulo)}</h3>
        ${p.descricao ? `<p class="p-desc">${esc(p.descricao)}</p>` : ''}
        <div class="p-bottom">
          <span class="p-price">${fmtBRL(p.preco)}</span>
          <a class="btn-wa-mini" target="_blank" rel="noopener" href="${waLink(v.whatsapp, productMsg(p))}">${ICON_WA} Pedir</a>
        </div>
      </div>
      ${imgHTML(getFoto(p), p.titulo, 'p-thumb')}
    </article>`;
}

function openStore(sellerId) {
  const v = sellerById(sellerId);
  if (!v) return;
  const body = $('#storeBody');
  body.dataset.seller = sellerId;
  const prods = prodsOf(v.id);
  const msg = `Olá! Vi sua loja ${sellerName(v)} no CondMarket do condomínio e gostaria de conversar.`;

  body.innerHTML = `
    <div class="store-head">
      <div class="store-id">
        ${logoHTML(v, 'lg')}
        <div>
          <h2 class="store-name">${esc(sellerName(v))}</h2>
          <p class="store-loc">📍 ${esc(sellerLoc(v))}</p>
          <div class="seller-foot">
            <span class="muted">${prods.length} produto${prods.length === 1 ? '' : 's'}</span>
            ${planBadge(v)}
          </div>
        </div>
      </div>
      ${v.descricao ? `<p class="store-desc">${esc(v.descricao)}</p>` : ''}
      <a class="btn-whatsapp small" target="_blank" rel="noopener" href="${waLink(v.whatsapp, msg)}">
        ${ICON_WA} Falar com a loja
      </a>
    </div>
    <div class="section-head"><h2>Produtos</h2></div>
    <div class="product-list">
      ${prods.length
        ? prods.map(p => productItemHTML(p, v)).join('')
        : stateBox('🛍️', 'Sem produtos ativos', 'Esta loja ainda não publicou nada.')}
    </div>`;
  body.scrollTop = 0;
  openSheet('store');
}

/* ---------------------------- Render: produto ---------------------------- */
function openProduct(productId) {
  const p = state.produtos.find(x => x.id === productId);
  if (!p) return;
  const v = sellerById(p.vendedor_id);

  $('#productBody').innerHTML = `
    ${imgHTML(getFoto(p), p.titulo, 'detail-img')}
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
    </div>`;
  $('#productBody').scrollTop = 0;

  $('#productFooter').innerHTML = v
    ? `<a class="btn-whatsapp" target="_blank" rel="noopener" href="${waLink(v.whatsapp, productMsg(p))}">${ICON_WA} Pedir pelo WhatsApp</a>`
    : '';
  openSheet('product');
}

/* ---------------------------- Troca de condomínio ---------------------------- */
function renderCondoList() {
  $('#condoList').innerHTML = state.condos.length
    ? state.condos.map(c => `
        <button class="condo-item ${c.id === state.condoId ? 'active' : ''}" data-condo="${esc(c.id)}" type="button">
          <span>${esc(c.nome)}</span>${c.id === state.condoId ? '<span>✓</span>' : ''}
        </button>`).join('')
    : '<p class="muted">Nenhum condomínio cadastrado.</p>';
}

async function selectCondo(id) {
  state.condoId = id;
  localStorage.setItem(LS_CONDO, id);
  state.cat = 'todos';
  state.search = '';
  $('#searchInput').value = '';
  $('#searchClear').hidden = true;
  state.loading = true;
  renderAll();
  try { await loadCatalog(); state.error = null; }
  catch (err) { console.error(err); state.error = errorText(err); }
  state.loading = false;
  renderAll();
}

/* =====================================================================
   PAINEL DE GESTÃO (CRUD): Condomínios → Vendedores → Produtos
   ===================================================================== */
const TABLES = { condo: 'condominios', vendedor: 'vendedores', produto: 'produtos' };

const adm = {
  tab: 'condo',
  loading: false,
  error: null,
  form: null,        // { type, row|null }
  busy: false,
  condos: [],
  condoId: null,     // filtro compartilhado: Vendedores e Produtos
  vendedores: [],
  vendId: null,      // filtro de Produtos
  produtos: []
};

/* ----- Carregamento ----- */
async function admLoadCondos() {
  const { data, error } = await db.from('condominios').select('*').order('criado_em', { ascending: true });
  if (error) throw error;
  adm.condos = data || [];
  if (!adm.condos.some(c => c.id === adm.condoId)) {
    adm.condoId = adm.condos.some(c => c.id === state.condoId) ? state.condoId : (adm.condos[0]?.id ?? null);
  }
}

async function admLoadVendedores() {
  if (!adm.condoId) { adm.vendedores = []; adm.vendId = null; return; }
  const { data, error } = await db.from('vendedores').select('*')
    .eq('condominio_id', adm.condoId).order('criado_em', { ascending: true });
  if (error) throw error;
  adm.vendedores = data || [];
  if (!adm.vendedores.some(v => v.id === adm.vendId)) adm.vendId = adm.vendedores[0]?.id ?? null;
}

async function admLoadProdutos() {
  if (!adm.vendId) { adm.produtos = []; return; }
  const { data, error } = await db.from('produtos').select('*')
    .eq('vendedor_id', adm.vendId).order('criado_em', { ascending: false });
  if (error) throw error;
  adm.produtos = data || [];
}

async function admReloadAll() {
  await admLoadCondos();
  await admLoadVendedores();
  await admLoadProdutos();
}

async function openAdmin() {
  adm.form = null;
  adm.error = null;
  adm.loading = true;
  syncTabs();
  renderAdmin();
  openSheet('admin');
  try { await admReloadAll(); }
  catch (err) { console.error(err); adm.error = errorText(err); }
  adm.loading = false;
  renderAdmin();
}

// Atualiza a vitrine pública depois de qualquer alteração
async function refreshPublic() {
  try { await loadCondos(); } catch (err) { console.error(err); }
  await reloadCatalog();
}

function syncTabs() {
  $$('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === adm.tab));
}

/* ----- Renderização ----- */
const fld = (label, inner, hint = '') =>
  `<label class="field"><span>${label}</span>${inner}${hint ? `<small class="hint">${hint}</small>` : ''}</label>`;

function admCondoSelect() {
  if (!adm.condos.length) return '';
  return fld('Condomínio', `<select data-adm-condo>${adm.condos.map(c =>
    `<option value="${esc(c.id)}" ${c.id === adm.condoId ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select>`);
}

function admVendedorSelect() {
  if (!adm.vendedores.length) return '';
  return fld('Vendedor', `<select data-adm-vend>${adm.vendedores.map(v =>
    `<option value="${esc(v.id)}" ${v.id === adm.vendId ? 'selected' : ''}>${esc(sellerName(v))} — ${esc(v.bloco_ap)}${v.ativo ? '' : ' (inativo)'}</option>`).join('')}</select>`);
}

function admEmpty(emoji, text) {
  return `<div class="state"><span class="emoji">${emoji}</span><p>${esc(text)}</p></div>`;
}

function actionsHTML(id) {
  return `<div class="adm-actions">
    <button class="btn-sm" type="button" data-adm-edit="${esc(id)}">Editar</button>
    <button class="btn-sm danger" type="button" data-adm-del="${esc(id)}">Excluir</button>
  </div>`;
}

function renderAdmin() {
  const body = $('#admBody');
  if (adm.loading) { body.innerHTML = '<div class="skeleton skeleton-card" style="margin-top:12px"></div>'; return; }
  if (adm.error) {
    body.innerHTML = admEmpty('⚠️', adm.error) +
      '<div style="text-align:center"><button class="btn-primary" data-adm-retry type="button">Tentar de novo</button></div>';
    return;
  }
  if (adm.form) { body.innerHTML = admFormHTML(); return; }
  body.innerHTML = { condo: admCondoTab, vendedor: admVendedorTab, produto: admProdutoTab }[adm.tab]();
}

function admCondoTab() {
  return `
    <div class="adm-head"><h3>Condomínios</h3>
      <button class="btn-primary" type="button" data-adm-new>+ Novo Condomínio</button></div>
    <div class="adm-list">
      ${adm.condos.length ? adm.condos.map(c => `
        <div class="adm-item">
          <div class="adm-main">
            <div class="adm-title">${esc(c.nome)}</div>
            <div class="adm-sub">PIN: ${esc(c.codigo_pin)}</div>
          </div>
          ${actionsHTML(c.id)}
        </div>`).join('') : admEmpty('🏢', 'Nenhum condomínio cadastrado.')}
    </div>`;
}

function admVendedorTab() {
  const noCondo = !adm.condos.length;
  return `
    <div class="adm-filters">${admCondoSelect()}</div>
    <div class="adm-head"><h3>Vendedores</h3>
      <button class="btn-primary" type="button" data-adm-new ${adm.condoId ? '' : 'disabled'}>+ Novo Vendedor</button></div>
    <div class="adm-list">
      ${noCondo ? admEmpty('🏢', 'Cadastre um condomínio primeiro.')
        : adm.vendedores.length ? adm.vendedores.map(v => `
        <div class="adm-item">
          ${logoHTML(v, 'sm')}
          <div class="adm-main">
            <div class="adm-title">${esc(sellerName(v))}${v.ativo ? '' : '<span class="badge off">Inativo</span>'}${planBadge(v)}</div>
            <div class="adm-sub">${esc(v.bloco_ap)} • ${esc(v.whatsapp)}</div>
          </div>
          ${actionsHTML(v.id)}
        </div>`).join('') : admEmpty('🛍️', 'Nenhum vendedor neste condomínio.')}
    </div>`;
}

function admProdutoTab() {
  const noCondo = !adm.condos.length;
  return `
    <div class="adm-filters two">${admCondoSelect()}${admVendedorSelect()}</div>
    <div class="adm-head"><h3>Produtos</h3>
      <button class="btn-primary" type="button" data-adm-new ${adm.vendId ? '' : 'disabled'}>+ Novo Produto</button></div>
    <div class="adm-list">
      ${noCondo ? admEmpty('🏢', 'Cadastre um condomínio primeiro.')
        : !adm.vendedores.length ? admEmpty('🛍️', 'Cadastre um vendedor neste condomínio para adicionar produtos.')
        : adm.produtos.length ? adm.produtos.map(p => `
        <div class="adm-item">
          ${imgHTML(getFoto(p), p.titulo, 'adm-thumb')}
          <div class="adm-main">
            <div class="adm-title">${esc(p.titulo)}
              ${p.destaque ? '<span class="badge star">⭐</span>' : ''}
              ${p.ativo ? '' : '<span class="badge off">Inativo</span>'}</div>
            <div class="adm-sub">${esc(p.categoria)} • ${fmtBRL(p.preco)}</div>
          </div>
          ${actionsHTML(p.id)}
        </div>`).join('') : admEmpty('🍽️', 'Este vendedor ainda não tem produtos.')}
    </div>`;
}

/* ----- Formulários ----- */
const chk = (name, label, checked) =>
  `<label class="check"><input type="checkbox" name="${name}" ${checked ? 'checked' : ''}> ${label}</label>`;

function admFormHTML() {
  const { type, row } = adm.form;
  const r = row || {};
  const editing = !!row;
  let title, fields;

  if (type === 'condo') {
    title = editing ? 'Editar condomínio' : 'Novo condomínio';
    fields = `
      ${fld('Nome do condomínio *', `<input type="text" name="nome" required value="${esc(r.nome)}" placeholder="Ex.: Condomínio Teste 1">`)}
      ${fld('Código PIN *', `<input type="text" name="codigo_pin" required inputmode="numeric" value="${esc(r.codigo_pin)}" placeholder="Ex.: 123456">`)}`;
  }

  if (type === 'vendedor') {
    const condo = adm.condos.find(c => c.id === adm.condoId);
    title = editing ? 'Editar vendedor' : 'Novo vendedor';
    fields = `
      <p class="hint">Condomínio: <strong>${esc(condo?.nome || '')}</strong></p>
      ${fld('Nome da loja *', `<input type="text" name="nome_loja" required value="${esc(r.nome_loja)}" placeholder="Ex.: Pizzaria da Ana">`)}
      ${fld('Bloco / Apto *', `<input type="text" name="bloco_ap" required value="${esc(r.bloco_ap)}" placeholder="Ex.: B03 - APTO 1010">`)}
      ${fld('Descrição', `<textarea name="descricao" rows="3" placeholder="Fale um pouco sobre a loja…">${esc(r.descricao)}</textarea>`)}
      ${fld('WhatsApp * (DDI 55 + DDD + número)', `<input type="tel" name="whatsapp" required inputmode="numeric" value="${esc(r.whatsapp)}" placeholder="5521971277448">`)}
      ${fld('URL da foto / logo', `<input type="url" name="foto_url" value="${esc(r.foto_url)}" placeholder="https://…">`)}
      <div class="grid-2">
        ${fld('Plano', `<input type="text" name="plano" value="${esc(editing ? r.plano : 'free')}">`)}
        ${fld('Máx. de fotos', `<input type="number" name="max_fotos" min="0" max="20" value="${esc(editing ? r.max_fotos : 3)}">`)}
      </div>
      ${chk('ativo', 'Vendedor ativo', editing ? r.ativo : true)}`;
  }

  if (type === 'produto') {
    const vend = adm.vendedores.find(v => v.id === adm.vendId);
    const cats = [...new Set([...categories(), ...adm.produtos.map(p => p.categoria)].filter(Boolean))];
    title = editing ? 'Editar produto' : 'Novo produto';
    fields = `
      <p class="hint">Vendedor: <strong>${esc(vend ? sellerName(vend) : '')}</strong></p>
      ${fld('Título *', `<input type="text" name="titulo" required value="${esc(r.titulo)}" placeholder="Ex.: Pizza">`)}
      ${fld('Descrição', `<textarea name="descricao" rows="3" placeholder="Ingredientes, tamanho, observações…">${esc(r.descricao)}</textarea>`)}
      <div class="grid-2">
        ${fld('Preço (R$) *', `<input type="text" name="preco" required inputmode="decimal" value="${editing ? esc(String(r.preco).replace('.', ',')) : ''}" placeholder="50,00">`)}
        ${fld('Categoria *', `<input type="text" name="categoria" required list="catList" value="${esc(r.categoria)}" placeholder="Ex.: Massas">`)}
      </div>
      <datalist id="catList">${cats.map(c => `<option value="${esc(c)}">`).join('')}</datalist>
      ${fld('URL da foto (1 foto por produto)', `<input type="url" name="foto_url" value="${esc(getFoto(r))}" placeholder="https://…">`)}
      ${chk('destaque', 'Marcar como destaque', editing ? r.destaque : false)}
      ${chk('ativo', 'Produto ativo', editing ? r.ativo : true)}`;
  }

  return `
    <form class="form" id="admForm" autocomplete="off">
      <h3 class="form-title">${title}</h3>
      ${fields}
      <p class="form-msg err" id="admMsg" role="alert"></p>
      <div class="form-actions">
        <button class="btn-secondary" type="button" data-adm-cancel>Cancelar</button>
        <button class="btn-primary" type="submit">${editing ? 'Salvar alterações' : 'Cadastrar'}</button>
      </div>
    </form>`;
}

/* ----- Construção/validação das linhas ----- */
function parsePreco(raw) {
  let s = String(raw ?? '').trim().replace(/[R$\s]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  return parseFloat(s);
}

function buildRow(type, fd) {
  const txt = (k) => String(fd.get(k) ?? '').trim();

  if (type === 'condo') {
    if (!txt('nome') || !txt('codigo_pin')) throw new Error('Preencha nome e PIN.');
    return { nome: txt('nome'), codigo_pin: txt('codigo_pin') };
  }

  if (type === 'vendedor') {
    const whatsapp = digits(fd.get('whatsapp'));
    if (!adm.condoId) throw new Error('Selecione um condomínio.');
    if (!txt('nome_loja') || !txt('bloco_ap')) throw new Error('Informe o nome da loja e o bloco/apto.');
    if (!/^55\d{10,11}$/.test(whatsapp)) throw new Error('WhatsApp inválido. Use DDI 55 + DDD + número (ex.: 5521971277448).');
    if (txt('foto_url') && !validUrl(txt('foto_url'))) throw new Error('A URL da foto precisa começar com http:// ou https://');
    return {
      condominio_id: adm.condoId,
      nome_loja: txt('nome_loja'),
      bloco_ap: txt('bloco_ap'),
      descricao: txt('descricao') || null,
      whatsapp,
      foto_url: txt('foto_url') || null,
      plano: txt('plano') || 'free',
      max_fotos: parseInt(fd.get('max_fotos'), 10) || 3,
      ativo: fd.get('ativo') === 'on'
    };
  }

  // produto
  const preco = parsePreco(fd.get('preco'));
  const foto = txt('foto_url');
  if (!adm.condoId || !adm.vendId) throw new Error('Selecione condomínio e vendedor.');
  if (!txt('titulo') || !txt('categoria')) throw new Error('Informe título e categoria.');
  if (!Number.isFinite(preco) || preco < 0) throw new Error('Preço inválido.');
  if (foto && !validUrl(foto)) throw new Error('A URL da foto precisa começar com http:// ou https://');
  return {
    condominio_id: adm.condoId,
    vendedor_id: adm.vendId,
    titulo: txt('titulo'),
    descricao: txt('descricao') || null,
    preco,
    categoria: txt('categoria'),
    foto_url: foto || null,
    fotos: foto ? [foto] : [],   // mantém a coluna legada coerente
    destaque: fd.get('destaque') === 'on',
    ativo: fd.get('ativo') === 'on'
  };
}

/* ----- Salvar (INSERT / UPDATE) e excluir (DELETE) ----- */
async function admSave(form) {
  const { type, row: current } = adm.form;
  const msg = $('#admMsg');
  msg.textContent = '';

  let row;
  try { row = buildRow(type, new FormData(form)); }
  catch (e) { msg.textContent = e.message; return; }

  const table = TABLES[type];
  const btn = $('button[type="submit"]', form);
  btn.disabled = true;

  let error = null;
  if (current) {
    // .select() devolve as linhas afetadas: vazio = RLS bloqueou o UPDATE em silêncio
    const res = await db.from(table).update(row).eq('id', current.id).select('id');
    error = res.error;
    if (!error && !(res.data && res.data.length)) {
      error = { message: 'Nenhuma linha foi alterada (provável bloqueio de RLS no UPDATE).', code: '42501' };
    }
  } else {
    const res = await db.from(table).insert([row]);
    error = res.error;
  }
  btn.disabled = false;

  if (error) { console.error(error); msg.textContent = errorText(error); return; }

  toast(current ? '✅ Alterações salvas' : '✅ Cadastrado com sucesso');
  adm.form = null;
  await admAfterChange();
}

async function admDelete(type, id) {
  const list = { condo: adm.condos, vendedor: adm.vendedores, produto: adm.produtos }[type];
  const item = list.find(x => x.id === id);
  if (!item) return;
  const label = item.nome || item.titulo || sellerName(item);
  if (!confirm(`Excluir "${label}"?\n\nEsta ação não pode ser desfeita.`)) return;

  const { data, error } = await db.from(TABLES[type]).delete().eq('id', id).select('id');
  if (error) { toast('❌ ' + errorText(error)); return; }
  if (!data || !data.length) { toast('❌ Nada foi excluído (verifique a política de DELETE no RLS).'); return; }

  toast('🗑️ Excluído');
  await admAfterChange();
}

async function admAfterChange() {
  adm.loading = true;
  renderAdmin();
  try { await admReloadAll(); adm.error = null; }
  catch (err) { console.error(err); adm.error = errorText(err); }
  adm.loading = false;
  renderAdmin();
  refreshPublic(); // atualiza a vitrine por trás do painel
}

/* ----- Eventos do painel ----- */
function bindAdmin() {
  const body = $('#admBody');

  $$('.tab').forEach(tab => tab.addEventListener('click', () => {
    adm.tab = tab.dataset.tab;
    adm.form = null;
    syncTabs();
    renderAdmin();
  }));

  body.addEventListener('click', (e) => {
    if (e.target.closest('[data-adm-retry]')) { openAdmin(); return; }
    if (e.target.closest('[data-adm-cancel]')) { adm.form = null; renderAdmin(); return; }
    if (e.target.closest('[data-adm-new]')) { adm.form = { type: adm.tab, row: null }; renderAdmin(); body.scrollTop = 0; return; }

    const edit = e.target.closest('[data-adm-edit]');
    if (edit) {
      const list = { condo: adm.condos, vendedor: adm.vendedores, produto: adm.produtos }[adm.tab];
      const row = list.find(x => x.id === edit.dataset.admEdit);
      if (row) { adm.form = { type: adm.tab, row }; renderAdmin(); body.scrollTop = 0; }
      return;
    }

    const del = e.target.closest('[data-adm-del]');
    if (del) admDelete(adm.tab, del.dataset.admDel);
  });

  body.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.matches('[data-adm-condo]')) {
      adm.condoId = t.value;
      adm.vendId = null;
      try { await admLoadVendedores(); await admLoadProdutos(); }
      catch (err) { toast('❌ ' + errorText(err)); }
      renderAdmin();
    }
    if (t.matches('[data-adm-vend]')) {
      adm.vendId = t.value;
      try { await admLoadProdutos(); }
      catch (err) { toast('❌ ' + errorText(err)); }
      renderAdmin();
    }
  });

  body.addEventListener('submit', (e) => {
    if (e.target.id !== 'admForm') return;
    e.preventDefault();
    admSave(e.target);
  });
}

/* ---------------------------- Eventos da vitrine ---------------------------- */
function bindUI() {
  // Busca
  let t;
  $('#searchInput').addEventListener('input', (e) => {
    clearTimeout(t);
    t = setTimeout(() => {
      state.search = e.target.value;
      $('#searchClear').hidden = !state.search;
      renderFeatured();
      renderSellers();
    }, 150);
  });
  $('#searchClear').addEventListener('click', () => {
    $('#searchInput').value = '';
    state.search = '';
    $('#searchClear').hidden = true;
    renderFeatured();
    renderSellers();
  });

  // Chips de categoria
  $('#chips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-cat]');
    if (!b) return;
    state.cat = b.dataset.cat;
    renderChips();
    renderFeatured();
    renderSellers();
  });

  // Cards de loja (o link do WhatsApp abre a conversa sem abrir a loja)
  $('#sellersList').addEventListener('click', (e) => {
    if (e.target.closest('a')) return;
    const card = e.target.closest('[data-seller]');
    if (card) { openStore(card.dataset.seller); return; }
    if (e.target.closest('#btnRetry')) bootstrap();
    if (e.target.closest('#btnFirstCondo')) openAdmin();
  });
  $('#sellersList').addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-seller]')) {
      e.preventDefault();
      openStore(e.target.dataset.seller);
    }
  });

  // Destaques e produtos
  $('#featuredRow').addEventListener('click', (e) => {
    const c = e.target.closest('[data-prod]');
    if (c) openProduct(c.dataset.prod);
  });
  $('#storeBody').addEventListener('click', (e) => {
    if (e.target.closest('a')) return;
    const c = e.target.closest('[data-prod]');
    if (c) openProduct(c.dataset.prod);
  });
  $('#productBody').addEventListener('click', (e) => {
    const c = e.target.closest('[data-seller-from-product]');
    if (!c) return;
    const id = c.dataset.sellerFromProduct;
    if (sheetStack.includes('store') && $('#storeBody').dataset.seller === id) { closeTopSheet(); return; }
    openStore(id);
  });

  // Condomínio (troca por lista ou PIN)
  $('#condoPill').addEventListener('click', () => { renderCondoList(); openSheet('condo'); });
  $('#condoList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-condo]');
    if (!b) return;
    closeTopSheet();
    if (b.dataset.condo !== state.condoId) selectCondo(b.dataset.condo);
  });
  $('#formPin').addEventListener('submit', async (e) => {
    e.preventDefault();
    const pin = $('#pinInput').value.trim();
    const msg = $('#pinMsg');
    if (!pin) return;
    msg.className = 'form-msg'; msg.textContent = 'Verificando…';
    const { data, error } = await db.from('condominios').select('id, nome').eq('codigo_pin', pin).limit(1);
    if (error) { msg.className = 'form-msg err'; msg.textContent = errorText(error); return; }
    if (!data || !data.length) { msg.className = 'form-msg err'; msg.textContent = 'PIN não encontrado.'; return; }
    if (!state.condos.some(c => c.id === data[0].id)) state.condos.push(data[0]);
    msg.textContent = '';
    $('#pinInput').value = '';
    closeTopSheet();
    toast(`Bem-vindo ao ${data[0].nome}`);
    selectCondo(data[0].id);
  });

  $('#btnAdmin').addEventListener('click', openAdmin);
}

/* ---------------------------- Init ---------------------------- */
document.addEventListener('DOMContentLoaded', () => {
  bindUI();
  bindAdmin();
  bootstrap();
}); 