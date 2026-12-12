/* sections/vendedores.js — pré-cadastro e gestão de vendedores (condomínio e super admin) */
import { $, esc, EMAIL_RE, copyText } from '../utils.js';
import {
  field, check, formModal, confirmDialog, toast, errorText, emptyState, skeletons,
  logoHTML, sellerName, validationError
} from '../ui.js';
import {
  listCondominios, getCondominio, listVendedores, saveVendedor, deleteVendedor, enviarConvite, linkAtivacao
} from '../data.js';
import { normalizarConfig, mountUnitPicker } from '../unidades.js';
import { DEFAULT_MAX_FOTOS, MAX_VITRINE } from '../constants.js';

const key = (s) => String(s ?? '').trim().toLowerCase();

export async function mountVendedores(root, { condoId = null, admin = false } = {}) {
  const st = { condos: [], condo: null, list: [], error: null };

  async function loadList() {
    st.list = st.condo ? await listVendedores(st.condo.id) : [];
  }

  async function load() {
    root.innerHTML = skeletons(3);
    try {
      st.condos = admin ? await listCondominios() : [await getCondominio(condoId)].filter(Boolean);
      st.condo = st.condos.find(c => c.id === (st.condo?.id || condoId)) || st.condos[0] || null;
      await loadList();
      st.error = null;
    } catch (err) {
      console.error(err);
      st.error = errorText(err);
    }
    render();
  }

  /* ---------- Render ---------- */
  function itemHTML(v) {
    const pendente = v.status_cadastro !== 'ativo';
    const nome = (v.nome_loja || '').trim();
    return `
      <div class="adm-item ${v.ativo ? '' : 'dim'}">
        ${logoHTML(v, 'sm')}
        <div class="adm-main">
          <div class="adm-title">${esc(nome || 'Loja ainda não ativada')}
            ${pendente ? '<span class="badge warn">Convite pendente</span>' : '<span class="badge ok">Ativo</span>'}
            ${v.ativo ? '' : '<span class="badge off">Desativado</span>'}
            ${!pendente && v.aberto === false ? '<span class="badge closed">Fechada</span>' : ''}
          </div>
          <div class="adm-sub">${esc(v.bloco_ap || 'Sem unidade')} • ${esc(v.email_convite || 'sem e-mail')}${v.whatsapp ? ` • ${esc(v.whatsapp)}` : ''}</div>
        </div>
        <div class="adm-actions">
          ${pendente && v.email_convite ? `
            <button class="btn-sm" type="button" data-act="resend" data-id="${esc(v.id)}">📧 Reenviar convite</button>
            <button class="btn-sm" type="button" data-act="copy" data-id="${esc(v.id)}">🔗 Copiar link</button>` : ''}
          <button class="btn-sm" type="button" data-act="edit" data-id="${esc(v.id)}">Editar</button>
          <button class="btn-sm ${v.ativo ? '' : 'ok'}" type="button" data-act="toggle" data-id="${esc(v.id)}">${v.ativo ? 'Desativar' : 'Ativar'}</button>
          <button class="btn-sm danger" type="button" data-act="del" data-id="${esc(v.id)}">Excluir</button>
        </div>
      </div>`;
  }

  function render() {
    if (st.error) {
      root.innerHTML = emptyState('⚠️', st.error, '<button class="btn-primary" type="button" data-act="retry">Tentar de novo</button>');
      return;
    }
    if (!st.condo) {
      root.innerHTML = emptyState('🏢', admin ? 'Cadastre um condomínio primeiro.' : 'Condomínio não encontrado.');
      return;
    }
    const configurado = normalizarConfig(st.condo).configurado;
    const ativos = st.list.filter(v => v.status_cadastro === 'ativo').length;

    root.innerHTML = `
      ${admin ? `<div class="adm-filters">${field('Condomínio', `<select data-act="condo">${st.condos.map(c =>
        `<option value="${esc(c.id)}" ${c.id === st.condo.id ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select>`)}</div>` : ''}
      <div class="adm-head">
        <h3>Vendedores <span class="muted">(${st.list.length} · ${ativos} ativos)</span></h3>
        <div class="adm-head-actions">
          <button class="btn-primary" type="button" data-act="new" ${configurado ? '' : 'disabled'}>+ Pré-cadastrar vendedor</button>
        </div>
      </div>
      ${configurado ? '' : '<div class="callout" style="margin-bottom:12px">Configure a <strong>estrutura de unidades</strong> do condomínio antes de pré-cadastrar vendedores.</div>'}
      <div class="adm-list">
        ${st.list.length ? st.list.map(itemHTML).join('') : emptyState('🛍️', 'Nenhum vendedor neste condomínio ainda.')}
      </div>`;
  }

  /* ---------- Formulário ---------- */
  function openForm(row = null) {
    const editing = !!row;
    const ativoNaLoja = editing && row.status_cadastro === 'ativo';
    const ocupadas = new Set(st.list.filter(v => v.ativo && v.id !== row?.id).map(v => key(v.bloco_ap)));
    let picker;

    formModal({
      title: editing ? 'Editar vendedor' : 'Pré-cadastrar vendedor',
      submitLabel: editing ? 'Salvar alterações' : 'Pré-cadastrar',
      fields: `
        <p class="hint">Condomínio: <strong>${esc(st.condo.nome)}</strong></p>
        ${field('E-mail do vendedor *', `<input type="email" name="email_convite" required inputmode="email" autocomplete="off"
          value="${esc(row?.email_convite)}" ${ativoNaLoja ? 'readonly' : ''} placeholder="vendedor@exemplo.com">`,
          ativoNaLoja ? 'O e-mail não pode ser alterado depois da ativação.' : 'Receberá o link para concluir o cadastro.')}
        <div data-unit></div>
        ${field('Nome da loja (opcional)', `<input type="text" name="nome_loja" maxlength="80" value="${esc(row?.nome_loja)}" placeholder="O vendedor também pode preencher">`)}
        <div class="grid-2 stack">
          ${field('Plano', `<input type="text" name="plano" maxlength="30" value="${esc(editing ? row.plano : 'free')}">`)}
          ${field('Limite de fotos da vitrine', `<input type="number" name="max_fotos" min="0" max="${MAX_VITRINE}" inputmode="numeric" value="${esc(editing ? row.max_fotos : DEFAULT_MAX_FOTOS)}">`, `Até ${MAX_VITRINE}.`)}
        </div>
        ${check('ativo', 'Vendedor ativo', editing ? row.ativo : true)}
        ${editing ? '' : check('enviar', 'Enviar convite por e-mail agora', true)}`,
      onMount: (form) => {
        picker = mountUnitPicker($('[data-unit]', form), st.condo, { current: row?.bloco_ap || '', ocupadas });
      },
      onSubmit: async (fd, form, m) => {
        const email = String(fd.get('email_convite') || '').trim().toLowerCase();
        const unidade = picker.get();
        const maxFotos = parseInt(fd.get('max_fotos'), 10);

        if (!EMAIL_RE.test(email)) throw validationError('Informe um e-mail válido.');
        if (!unidade) throw validationError('Selecione a unidade do vendedor.');
        if (fd.get('ativo') === 'on' && ocupadas.has(key(unidade))) throw validationError('Esta unidade já possui um vendedor ativo.');
        if (!Number.isInteger(maxFotos) || maxFotos < 0 || maxFotos > MAX_VITRINE) {
          throw validationError(`O limite de fotos deve ficar entre 0 e ${MAX_VITRINE}.`);
        }

        const payload = {
          email_convite: ativoNaLoja ? row.email_convite : email,
          bloco_ap: unidade,
          nome_loja: String(fd.get('nome_loja') || '').trim() || null,
          plano: String(fd.get('plano') || '').trim() || 'free',
          max_fotos: maxFotos,
          ativo: fd.get('ativo') === 'on'
        };
        if (!editing) payload.condominio_id = st.condo.id;

        await saveVendedor(row?.id ?? null, payload);
        m.close();
        toast(editing ? '✅ Alterações salvas' : '✅ Vendedor pré-cadastrado', 'success');
        if (!editing && fd.get('enviar') === 'on') await sendInvite(email);
        await loadList(); render();
      }
    });
  }

  async function sendInvite(email) {
    try {
      await enviarConvite(email);
      toast(`📧 Convite enviado para ${email}`, 'success');
    } catch (err) {
      console.error(err);
      toast(`O e-mail não foi enviado: ${errorText(err)} Use "Copiar link".`, 'error');
    }
  }

  /* ---------- Eventos ---------- */
  const find = (id) => st.list.find(v => v.id === id);

  root.addEventListener('change', async (e) => {
    if (!e.target.matches('[data-act="condo"]')) return;
    st.condo = st.condos.find(c => c.id === e.target.value);
    try { await loadList(); st.error = null; } catch (err) { st.error = errorText(err); }
    render();
  });

  root.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn || btn.tagName === 'SELECT') return;
    const act = btn.dataset.act;
    const v = find(btn.dataset.id);

    if (act === 'retry') return load();
    if (act === 'new') return openForm();
    if (!v) return;

    if (act === 'edit') return openForm(v);

    if (act === 'copy') {
      toast(await copyText(linkAtivacao(v.email_convite)) ? '🔗 Link de ativação copiado' : 'Não foi possível copiar', 'success');
      return;
    }
    if (act === 'resend') {
      btn.disabled = true;
      await sendInvite(v.email_convite);
      btn.disabled = false;
      return;
    }
    if (act === 'toggle') {
      btn.disabled = true;
      try {
        await saveVendedor(v.id, { ativo: !v.ativo });
        toast(v.ativo ? 'Vendedor desativado' : '✅ Vendedor ativado', 'success');
        await loadList();
      } catch (err) { toast(errorText(err), 'error'); }
      render();
      return;
    }
    if (act === 'del') {
      const ok = await confirmDialog({
        title: 'Excluir vendedor?',
        message: `"${sellerName(v)}" (${v.bloco_ap || 'sem unidade'}) será removido junto com os produtos e as fotos da loja.\n\nEsta ação não pode ser desfeita.`,
        confirmLabel: 'Excluir', danger: true
      });
      if (!ok) return;
      try {
        await deleteVendedor(v.id);
        toast('🗑️ Vendedor excluído', 'success');
        await loadList();
      } catch (err) { toast(errorText(err), 'error'); }
      render();
    }
  });

  await load();
}
