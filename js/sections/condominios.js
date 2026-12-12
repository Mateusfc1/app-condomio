/* sections/condominios.js — CRUD de condomínios (super admin) */
import { esc, copyText, publicLink } from '../utils.js';
import {
  field, formModal, openModal, confirmDialog, toast, errorText, emptyState, skeletons, validationError
} from '../ui.js';
import { listCondominios, saveCondominio, deleteCondominio } from '../data.js';
import { mountEstrutura } from './estrutura.js';
import { normalizarConfig, TIPOS_ESTRUTURA, totalUnidades } from '../unidades.js';
import { openDivulgacao } from '../divulgacao.js';

export async function mountCondominios(root) {
  const st = { list: [], error: null };

  async function load() {
    root.innerHTML = skeletons(3);
    try { st.list = await listCondominios(); st.error = null; }
    catch (err) { console.error(err); st.error = errorText(err); }
    render();
  }

  function itemHTML(c) {
    const cfg = normalizarConfig(c);
    const resumo = cfg.configurado
      ? `${TIPOS_ESTRUTURA[cfg.tipo]} · ${totalUnidades(cfg)} unidades`
      : 'Estrutura não configurada';
    return `
      <div class="adm-item">
        <div class="adm-main">
          <div class="adm-title">${esc(c.nome)} ${cfg.configurado ? '' : '<span class="badge warn">Configurar unidades</span>'}</div>
          <div class="adm-sub">PIN: ${esc(c.codigo_pin)} · Acesso: ${esc(c.codigo_acesso)} · ${esc(resumo)}</div>
        </div>
        <div class="adm-actions">
          <button class="btn-sm" type="button" data-act="share" data-id="${esc(c.id)}">🖨️ Divulgação</button>
          <button class="btn-sm" type="button" data-act="copy" data-id="${esc(c.id)}">🔗 Link</button>
          <button class="btn-sm" type="button" data-act="estrutura" data-id="${esc(c.id)}">Unidades</button>
          <button class="btn-sm" type="button" data-act="edit" data-id="${esc(c.id)}">Editar</button>
          <button class="btn-sm danger" type="button" data-act="del" data-id="${esc(c.id)}">Excluir</button>
        </div>
      </div>`;
  }

  function render() {
    if (st.error) {
      root.innerHTML = emptyState('⚠️', st.error, '<button class="btn-primary" type="button" data-act="retry">Tentar de novo</button>');
      return;
    }
    root.innerHTML = `
      <div class="adm-head"><h3>Condomínios <span class="muted">(${st.list.length})</span></h3>
        <div class="adm-head-actions"><button class="btn-primary" type="button" data-act="new">+ Novo condomínio</button></div></div>
      <div class="adm-list">${st.list.length ? st.list.map(itemHTML).join('') : emptyState('🏢', 'Nenhum condomínio cadastrado.')}</div>`;
  }

  function openForm(row = null) {
    const editing = !!row;
    formModal({
      title: editing ? 'Editar condomínio' : 'Novo condomínio',
      submitLabel: editing ? 'Salvar alterações' : 'Cadastrar',
      fields: `
        ${field('Nome do condomínio *', `<input type="text" name="nome" required maxlength="100" value="${esc(row?.nome)}" placeholder="Ex.: Condomínio Jardim das Flores">`)}
        ${field('Código PIN *', `<input type="text" name="codigo_pin" required maxlength="20" inputmode="numeric" value="${esc(row?.codigo_pin)}" placeholder="Ex.: 123456">`,
          'Usado na tela de acesso quando o morador não tem o link.')}
        ${editing ? field('Código de acesso (link / QR Code)', `<input type="text" value="${esc(row.codigo_acesso)}" readonly>`,
          'Gerado automaticamente. Não pode ser alterado, para não invalidar QR Codes já impressos.') : ''}`,
      onSubmit: async (fd, form, m) => {
        const nome = String(fd.get('nome') || '').trim();
        const pin = String(fd.get('codigo_pin') || '').trim();
        if (!nome || !pin) throw validationError('Preencha o nome e o PIN.');
        const saved = await saveCondominio(row?.id ?? null, { nome, codigo_pin: pin });
        m.close();
        toast(editing ? '✅ Alterações salvas' : '✅ Condomínio cadastrado', 'success');
        await load();
        if (!editing && saved && !normalizarConfig(saved).configurado) openEstrutura(saved);
      }
    });
  }

  function openEstrutura(condo) {
    const m = openModal({ title: `Unidades · ${condo.nome}`, size: 'wide', content: '<div data-root></div>' });
    mountEstrutura(m.body.querySelector('[data-root]'), {
      condo,
      onSaved: (updated) => { st.list = st.list.map(c => c.id === updated.id ? updated : c); render(); }
    });
  }

  const find = (id) => st.list.find(c => c.id === id);

  root.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    const c = find(btn.dataset.id);

    if (act === 'retry') return load();
    if (act === 'new') return openForm();
    if (!c) return;

    if (act === 'edit') return openForm(c);
    if (act === 'estrutura') return openEstrutura(c);
    if (act === 'share') return openDivulgacao(c);
    if (act === 'copy') {
      toast(await copyText(publicLink(c.codigo_acesso)) ? '🔗 Link do catálogo copiado' : 'Não foi possível copiar', 'success');
      return;
    }
    if (act === 'del') {
      const ok = await confirmDialog({
        title: 'Excluir condomínio?',
        message: `"${c.nome}" será excluído. Só é possível se não houver vendedores ou produtos vinculados.\n\nEsta ação não pode ser desfeita.`,
        confirmLabel: 'Excluir', danger: true
      });
      if (!ok) return;
      try { await deleteCondominio(c.id); toast('🗑️ Condomínio excluído', 'success'); await load(); }
      catch (err) { toast(errorText(err), 'error'); }
    }
  });

  await load();
}
