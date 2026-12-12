/* sections/produtos.js — produtos de UMA loja (lojista e super admin). O perfil `condominio` nunca usa este módulo. */
import { $, esc, fmtBRL, parsePreco, priceToInput } from '../utils.js';
import {
  field, check, formModal, confirmDialog, toast, errorText, emptyState, skeletons, imgHTML, validationError
} from '../ui.js';
import { listProdutos, saveProduto, patchProduto, deleteProduto } from '../data.js';
import { CATEGORIES, categoryImage } from '../constants.js';

export async function mountProdutos(root, { vendedor }) {
  const st = { list: [], error: null };

  async function load() {
    root.innerHTML = skeletons(3);
    try { st.list = await listProdutos(vendedor.id); st.error = null; }
    catch (err) { console.error(err); st.error = errorText(err); }
    render();
  }

  function itemHTML(p) {
    return `
      <div class="adm-item ${p.ativo ? '' : 'dim'}">
        ${imgHTML(categoryImage(p.categoria), p.titulo, 'adm-thumb')}
        <div class="adm-main">
          <div class="adm-title">${esc(p.titulo)}
            ${p.destaque ? '<span class="badge star">⭐ Destaque</span>' : ''}
            ${p.ativo ? '' : '<span class="badge off">Inativo</span>'}</div>
          <div class="adm-sub">${esc(p.categoria)} • ${fmtBRL(p.preco)}</div>
        </div>
        <div class="adm-actions">
          <button class="btn-sm" type="button" data-act="star" data-id="${esc(p.id)}">${p.destaque ? '★ Tirar destaque' : '☆ Destacar'}</button>
          <button class="btn-sm" type="button" data-act="edit" data-id="${esc(p.id)}">Editar</button>
          <button class="btn-sm ${p.ativo ? '' : 'ok'}" type="button" data-act="toggle" data-id="${esc(p.id)}">${p.ativo ? 'Desativar' : 'Ativar'}</button>
          <button class="btn-sm danger" type="button" data-act="del" data-id="${esc(p.id)}">Excluir</button>
        </div>
      </div>`;
  }

  function render() {
    if (st.error) {
      root.innerHTML = emptyState('⚠️', st.error, '<button class="btn-primary" type="button" data-act="retry">Tentar de novo</button>');
      return;
    }
    root.innerHTML = `
      <div class="adm-head">
        <h3>Produtos <span class="muted">(${st.list.length})</span></h3>
        <div class="adm-head-actions"><button class="btn-primary" type="button" data-act="new">+ Novo produto</button></div>
      </div>
      <div class="adm-list">
        ${st.list.length ? st.list.map(itemHTML).join('') : emptyState('🍽️', 'Nenhum produto ainda. Cadastre o primeiro!')}
      </div>`;
  }

  function openForm(row = null) {
    const editing = !!row;
    const current = (row?.categoria || '').trim();
    const options = current && !CATEGORIES.includes(current) ? [current, ...CATEGORIES] : CATEGORIES;

    formModal({
      title: editing ? 'Editar produto' : 'Novo produto',
      submitLabel: editing ? 'Salvar alterações' : 'Cadastrar',
      fields: `
        ${field('Título *', `<input type="text" name="titulo" required maxlength="80" value="${esc(row?.titulo)}" placeholder="Ex.: Pizza de calabresa">`)}
        ${field('Descrição', `<textarea name="descricao" rows="3" maxlength="500" placeholder="Ingredientes, tamanho, observações…">${esc(row?.descricao)}</textarea>`)}
        <div class="grid-2 stack">
          ${field('Preço (R$) *', `<input type="text" name="preco" required inputmode="decimal" value="${editing ? esc(priceToInput(row.preco)) : ''}" placeholder="50,00">`)}
          ${field('Categoria *', `<select name="categoria" required>
            <option value="" disabled ${current ? '' : 'selected'}>Selecione…</option>
            ${options.map(c => `<option value="${esc(c)}" ${c === current ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>`)}
        </div>
        <div class="cat-preview" data-preview hidden>
          <img alt="" width="56" height="56">
          <small>A imagem do produto é padronizada pela categoria, para manter o catálogo leve e organizado.</small>
        </div>
        ${check('destaque', 'Marcar como destaque', editing ? row.destaque : false)}
        ${check('ativo', 'Produto ativo (visível no catálogo)', editing ? row.ativo : true)}`,
      onMount: (form) => {
        const sel = form.elements.categoria;
        const box = $('[data-preview]', form);
        const sync = () => {
          const src = categoryImage(sel.value);
          box.hidden = !src;
          if (src) $('img', box).src = src;
        };
        sel.addEventListener('change', sync);
        sync();
      },
      onSubmit: async (fd, form, m) => {
        const titulo = String(fd.get('titulo') || '').trim();
        const categoria = String(fd.get('categoria') || '').trim();
        const preco = parsePreco(fd.get('preco'));
        if (!titulo) throw validationError('Informe o título do produto.');
        if (!categoria) throw validationError('Selecione a categoria.');
        if (!Number.isFinite(preco) || preco < 0) throw validationError('Preço inválido. Use o formato 50,00.');

        const payload = {
          titulo,
          descricao: String(fd.get('descricao') || '').trim() || null,
          preco: Math.round(preco * 100) / 100,
          categoria,
          destaque: fd.get('destaque') === 'on',
          ativo: fd.get('ativo') === 'on'
        };
        if (!editing) Object.assign(payload, { vendedor_id: vendedor.id, condominio_id: vendedor.condominio_id, fotos: [] });

        await saveProduto(row?.id ?? null, payload);
        m.close();
        toast(editing ? '✅ Produto atualizado' : '✅ Produto cadastrado', 'success');
        await load();
      }
    });
  }

  const find = (id) => st.list.find(p => p.id === id);

  root.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    const p = find(btn.dataset.id);

    if (act === 'retry') return load();
    if (act === 'new') return openForm();
    if (!p) return;
    if (act === 'edit') return openForm(p);

    if (act === 'star' || act === 'toggle') {
      btn.disabled = true;
      try {
        const patch = act === 'star' ? { destaque: !p.destaque } : { ativo: !p.ativo };
        const updated = await patchProduto(p.id, patch);
        st.list = st.list.map(x => x.id === p.id ? updated : x);
      } catch (err) { toast(errorText(err), 'error'); }
      render();
      return;
    }
    if (act === 'del') {
      const ok = await confirmDialog({
        title: 'Excluir produto?', message: `"${p.titulo}" será removido do catálogo.`, confirmLabel: 'Excluir', danger: true
      });
      if (!ok) return;
      try { await deleteProduto(p.id); toast('🗑️ Produto excluído', 'success'); st.list = st.list.filter(x => x.id !== p.id); }
      catch (err) { toast(errorText(err), 'error'); }
      render();
    }
  });

  await load();
}
