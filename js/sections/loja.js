/* sections/loja.js — dados da loja + fotos (perfil e vitrine) do lojista */
import { $, esc, digits, WHATSAPP_RE, publicLink } from '../utils.js';
import { field, toast, errorText, skeletons, validationError } from '../ui.js';
import { saveVendedor, listFotos } from '../data.js';
import { uploadSlot, removeSlot, FOTO_ACCEPT } from '../fotos.js';
import { MAX_VITRINE } from '../constants.js';

/**
 * vendedor: linha de `vendedores` do lojista logado. condo: linha de `condominios` (pode ser null).
 * onChange(vendedorAtualizado): para o painel atualizar o cabeçalho, se quiser.
 */
export async function mountLoja(root, { vendedor, condo, email, onChange }) {
  let v = { ...vendedor };
  let fotos = [];
  let pending = null;         // slot aguardando o arquivo escolhido

  root.innerHTML = skeletons(3);
  try { fotos = await listFotos(v.id); }
  catch (err) { console.error(err); toast(errorText(err), 'error'); }

  const perfil = () => fotos.find(f => f.tipo === 'perfil');
  const vitrine = (ordem) => fotos.find(f => f.tipo === 'vitrine' && f.ordem === ordem);
  const limite = () => Math.min(Number(v.max_fotos ?? 3), MAX_VITRINE);

  function slotHTML(tipo, ordem, row, locked = false) {
    const attrs = `data-tipo="${tipo}" data-ordem="${ordem}"`;
    if (locked) {
      return `<div class="photo-slot locked" title="O limite de fotos do seu plano foi atingido"><span>🔒 Plano</span></div>`;
    }
    if (row) {
      return `<div class="photo-slot filled" ${attrs}>
        <img src="${esc(row.foto_url)}" alt="${tipo === 'perfil' ? 'Foto de perfil' : `Foto da vitrine ${ordem}`}" loading="lazy">
        <div class="slot-btns">
          <button type="button" data-act="replace" ${attrs}>Trocar</button>
          <button type="button" class="danger" data-act="remove" ${attrs}>Remover</button>
        </div></div>`;
    }
    return `<div class="photo-slot" ${attrs}>
      <button type="button" class="slot-add" data-act="add" ${attrs}><b>+</b><span>${tipo === 'perfil' ? 'Logo / perfil' : `Foto ${ordem}`}</span></button></div>`;
  }

  function render() {
    const slots = Array.from({ length: MAX_VITRINE }, (_, i) => i + 1);
    root.innerHTML = `
      <div class="status-bar">
        <div>
          <strong>${v.aberto === false ? '🔴 Loja fechada' : '🟢 Loja aberta'}</strong>
          <div class="hint">${v.aberto === false ? 'Aparece como "Fechado" no catálogo.' : 'Os moradores veem que você está atendendo.'}</div>
        </div>
        <label class="switch" title="Abrir/fechar loja">
          <input type="checkbox" id="swAberto" ${v.aberto === false ? '' : 'checked'} aria-label="Loja aberta">
          <i></i>
        </label>
      </div>

      <div class="panel-card">
        <h3>Dados da loja</h3>
        <p>Estas informações aparecem publicamente no catálogo do condomínio.</p>
        <form class="form" id="lojaForm" autocomplete="off" novalidate>
          ${field('Nome da loja *', `<input type="text" name="nome_loja" required maxlength="80" value="${esc(v.nome_loja)}">`)}
          ${field('Descrição', `<textarea name="descricao" rows="3" maxlength="500" placeholder="O que você vende, horários, entregas…">${esc(v.descricao)}</textarea>`)}
          ${field('WhatsApp *', `<input type="tel" name="whatsapp" required inputmode="numeric" value="${esc(v.whatsapp)}" placeholder="5521999998888">`, '55 + DDD + número')}
          <div class="grid-2 stack">
            ${field('Condomínio', `<input type="text" value="${esc(condo?.nome || '')}" readonly>`)}
            ${field('Unidade', `<input type="text" value="${esc(v.bloco_ap || '')}" readonly>`)}
          </div>
          <p class="hint">E-mail da conta: <strong>${esc(email)}</strong> · Plano: <strong>${esc(v.plano || 'free')}</strong> · Fotos de vitrine: até <strong>${limite()}</strong></p>
          <p class="form-msg err" id="lojaMsg" role="alert"></p>
          <div class="form-actions">
            ${condo?.codigo_acesso ? `<a class="btn-secondary" href="${esc(publicLink(condo.codigo_acesso))}" target="_blank" rel="noopener">Ver no catálogo</a>` : ''}
            <button class="btn-primary" type="submit">Salvar dados</button>
          </div>
        </form>
      </div>

      <div class="panel-card">
        <h3>Fotos</h3>
        <p>Imagens JPG, PNG ou WebP. Redimensionamos automaticamente para o catálogo carregar rápido.</p>
        <div class="photo-section">
          <h4>Foto de perfil / logo</h4>
          <div class="photo-grid photo-profile">${slotHTML('perfil', 1, perfil())}</div>
        </div>
        <div class="photo-section">
          <h4>Vitrine / cardápio <span class="muted">(até ${limite()})</span></h4>
          <div class="photo-grid">${slots.map(o => slotHTML('vitrine', o, vitrine(o), o > limite() && !vitrine(o))).join('')}</div>
        </div>
        <input type="file" id="fileInput" accept="${FOTO_ACCEPT}" hidden>
      </div>`;
  }

  /* ---------- Eventos ---------- */
  root.addEventListener('change', async (e) => {
    if (e.target.id === 'swAberto') {
      const aberto = e.target.checked;
      e.target.disabled = true;
      try {
        v = await saveVendedor(v.id, { aberto });
        onChange?.(v);
        toast(aberto ? '🟢 Loja aberta' : '🔴 Loja fechada', 'success');
      } catch (err) { toast(errorText(err), 'error'); }
      render();
      return;
    }

    if (e.target.id === 'fileInput') {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file || !pending) return;
      const { tipo, ordem } = pending;
      const existing = tipo === 'perfil' ? perfil() : vitrine(ordem);
      const slot = root.querySelector(`.photo-slot[data-tipo="${tipo}"][data-ordem="${ordem}"]`);
      slot?.classList.add('busy');
      try {
        const row = await uploadSlot({ vendedorId: v.id, tipo, ordem, file, existing });
        fotos = existing ? fotos.map(f => f.id === existing.id ? row : f) : [...fotos, row];
        if (tipo === 'perfil') { v = { ...v, foto_url: row.foto_url }; onChange?.(v); }
        toast('✅ Foto salva', 'success');
      } catch (err) { console.error(err); toast(errorText(err), 'error'); }
      pending = null;
      render();
    }
  });

  root.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const { act, tipo } = btn.dataset;
    const ordem = Number(btn.dataset.ordem);

    if (act === 'add' || act === 'replace') {
      pending = { tipo, ordem };
      $('#fileInput', root).click();
      return;
    }
    if (act === 'remove') {
      const row = tipo === 'perfil' ? perfil() : vitrine(ordem);
      if (!row) return;
      btn.disabled = true;
      try {
        await removeSlot(row);
        fotos = fotos.filter(f => f.id !== row.id);
        if (tipo === 'perfil') { v = { ...v, foto_url: null }; onChange?.(v); }
        toast('🗑️ Foto removida', 'success');
      } catch (err) { console.error(err); toast(errorText(err), 'error'); }
      render();
    }
  });

  root.addEventListener('submit', async (e) => {
    if (e.target.id !== 'lojaForm') return;
    e.preventDefault();
    const form = e.target;
    const msg = $('#lojaMsg', root);
    const btn = $('button[type="submit"]', form);
    msg.textContent = '';
    try {
      const nome = form.elements.nome_loja.value.trim();
      const whatsapp = digits(form.elements.whatsapp.value);
      if (!nome) throw validationError('Informe o nome da loja.');
      if (!WHATSAPP_RE.test(whatsapp)) throw validationError('WhatsApp inválido. Use 55 + DDD + número (ex.: 5521999998888).');
      btn.disabled = true;
      v = await saveVendedor(v.id, {
        nome_loja: nome,
        descricao: form.elements.descricao.value.trim() || null,
        whatsapp
      });
      onChange?.(v);
      toast('✅ Dados salvos', 'success');
      render();
    } catch (err) {
      msg.textContent = errorText(err);
      btn.disabled = false;
    }
  });

  render();
}

