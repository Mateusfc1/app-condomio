/* condominio.js — painel da Administração do Condomínio (condominio.html)
   Gerencia APENAS o próprio condomínio: unidades e vendedores. Nunca acessa produtos. */
import { requireRole } from '../auth.js';
import { startPanel, bootError } from '../panel.js';
import { esc, copyText, publicLink } from '../utils.js';
import { toast, emptyState, skeletons, errorText } from '../ui.js';
import { getCondominio, listVendedores } from '../data.js';
import { mountEstrutura } from '../sections/estrutura.js';
import { mountVendedores } from '../sections/vendedores.js';
import { normalizarConfig, TIPOS_ESTRUTURA, totalUnidades } from '../unidades.js';
import { openDivulgacao } from '../divulgacao.js';

async function mountResumo(root, condoId, goTo) {
  root.innerHTML = skeletons(2);
  let condo; let vendedores;
  try {
    [condo, vendedores] = await Promise.all([getCondominio(condoId), listVendedores(condoId)]);
  } catch (err) {
    root.innerHTML = emptyState('⚠️', errorText(err));
    return;
  }
  if (!condo) { root.innerHTML = emptyState('🏢', 'Condomínio não encontrado.'); return; }

  const cfg = normalizarConfig(condo);
  const link = publicLink(condo.codigo_acesso);
  const ativos = vendedores.filter(v => v.status_cadastro === 'ativo' && v.ativo).length;
  const pendentes = vendedores.filter(v => v.status_cadastro !== 'ativo').length;

  root.innerHTML = `
    <div class="adm-head"><h3>${esc(condo.nome)}</h3></div>
    ${cfg.configurado ? '' : `<div class="callout" style="margin-bottom:12px">
      Falta configurar a <strong>estrutura de unidades</strong>. <button class="btn-link" type="button" data-go="unidades">Configurar agora</button></div>`}
    <div class="cards">
      <div class="stat"><strong>${ativos}</strong><span>Lojas ativas</span></div>
      <div class="stat"><strong>${pendentes}</strong><span>Convites pendentes</span></div>
      <div class="stat"><strong>${cfg.configurado ? totalUnidades(cfg) : '—'}</strong><span>${esc(TIPOS_ESTRUTURA[cfg.tipo])}</span></div>
    </div>

    <div class="panel-card">
      <h3>Divulgar o condomínio</h3>
      <p>Compartilhe o link com os moradores ou imprima a folha A4 com o QR Code para colocar no hall, elevador e murais.</p>
      <div class="link-box"><code>${esc(link)}</code><button class="btn-sm" type="button" data-copy>Copiar</button></div>
      <div class="row-actions">
        <button class="btn-primary" type="button" data-share>🖨️ Visualizar folha A4 com QR Code</button>
        <a class="btn-secondary" href="${esc(link)}" target="_blank" rel="noopener">Abrir catálogo</a>
      </div>
    </div>`;

  root.addEventListener('click', async (e) => {
    if (e.target.closest('[data-copy]')) toast(await copyText(link) ? '🔗 Link copiado' : 'Não foi possível copiar', 'success');
    if (e.target.closest('[data-share]')) openDivulgacao(condo);
    const go = e.target.closest('[data-go]');
    if (go) goTo(go.dataset.go);
  });
}

async function mountUnidades(root, condoId) {
  root.innerHTML = skeletons(2);
  const condo = await getCondominio(condoId);
  if (!condo) { root.innerHTML = emptyState('🏢', 'Condomínio não encontrado.'); return; }
  root.innerHTML = '';
  mountEstrutura(root, { condo });
}

async function init() {
  const auth = await requireRole(['condominio']);
  if (!auth) return;
  const condoId = auth.perfil.condominio_id;
  if (!condoId) throw new Error('Seu perfil não está vinculado a um condomínio. Fale com o suporte do CondMarket.');

  const panel = startPanel({
    papel: 'condominio',
    user: auth.user,
    tabs: [
      { id: 'resumo', label: 'Resumo', mount: (root) => mountResumo(root, condoId, (tab) => panel.select(tab)) },
      { id: 'unidades', label: 'Unidades', mount: (root) => mountUnidades(root, condoId) },
      { id: 'vendedores', label: 'Vendedores', mount: (root) => mountVendedores(root, { condoId }) }
    ]
  });
}

init().catch(bootError);
