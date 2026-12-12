/* admin.js — painel do Super Admin (admin.html) */
import { requireRole } from '../auth.js';
import { startPanel, bootError } from '../panel.js';
import { esc } from '../utils.js';
import { field, emptyState, skeletons, errorText, sellerName } from '../ui.js';
import { listCondominios, listVendedores } from '../data.js';
import { mountCondominios } from '../sections/condominios.js';
import { mountVendedores } from '../sections/vendedores.js';
import { mountProdutos } from '../sections/produtos.js';
import { mountPerfis } from '../sections/perfis.js';

// Produtos: escolhe condomínio → vendedor e reaproveita a mesma tela do lojista
async function mountProdutosAdmin(root) {
  root.innerHTML = skeletons(2);
  const st = { condos: [], vendedores: [], condoId: null, vendId: null };

  try {
    st.condos = await listCondominios();
    st.condoId = st.condos[0]?.id ?? null;
    st.vendedores = st.condoId ? await listVendedores(st.condoId) : [];
    st.vendId = st.vendedores[0]?.id ?? null;
  } catch (err) {
    root.innerHTML = emptyState('⚠️', errorText(err));
    return;
  }

  function render() {
    const v = st.vendedores.find(x => x.id === st.vendId);
    root.innerHTML = `
      <div class="adm-filters two">
        ${field('Condomínio', `<select data-sel="condo">${st.condos.map(c =>
          `<option value="${esc(c.id)}" ${c.id === st.condoId ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select>`)}
        ${field('Vendedor', st.vendedores.length
          ? `<select data-sel="vend">${st.vendedores.map(x =>
              `<option value="${esc(x.id)}" ${x.id === st.vendId ? 'selected' : ''}>${esc(sellerName(x))} — ${esc(x.bloco_ap || 'sem unidade')}${x.ativo ? '' : ' (inativo)'}</option>`).join('')}</select>`
          : '<select disabled><option>Nenhum vendedor</option></select>')}
      </div>
      <div data-produtos></div>`;

    const box = root.querySelector('[data-produtos]');
    if (!st.condos.length) box.innerHTML = emptyState('🏢', 'Cadastre um condomínio primeiro.');
    else if (!v) box.innerHTML = emptyState('🛍️', 'Este condomínio ainda não tem vendedores.');
    else mountProdutos(box, { vendedor: v }).catch(err => { box.innerHTML = emptyState('⚠️', errorText(err)); });
  }

  root.addEventListener('change', async (e) => {
    const sel = e.target.dataset.sel;
    if (sel === 'condo') {
      st.condoId = e.target.value;
      try {
        st.vendedores = await listVendedores(st.condoId);
        st.vendId = st.vendedores[0]?.id ?? null;
      } catch (err) { console.error(err); st.vendedores = []; st.vendId = null; }
    }
    if (sel === 'vend') st.vendId = e.target.value;
    if (sel) render();
  });

  render();
}

async function init() {
  const auth = await requireRole(['super_admin']);
  if (!auth) return;

  startPanel({
    papel: 'super_admin',
    user: auth.user,
    tabs: [
      { id: 'condominios', label: 'Condomínios', mount: (root) => mountCondominios(root) },
      { id: 'vendedores', label: 'Vendedores', mount: (root) => mountVendedores(root, { admin: true }) },
      { id: 'produtos', label: 'Produtos', mount: mountProdutosAdmin },
      { id: 'perfis', label: 'Perfis de acesso', mount: (root) => mountPerfis(root, { currentUserId: auth.user.id }) }
    ]
  });
}

init().catch(bootError);
