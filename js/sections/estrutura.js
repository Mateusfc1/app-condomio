/* sections/estrutura.js — estrutura e padronização das unidades do condomínio */
import { $, esc } from '../utils.js';
import { field, toast, errorText, validationError } from '../ui.js';
import { updateEstrutura } from '../data.js';
import {
  TIPOS_ESTRUTURA, normalizarConfig, validarEstrutura, exemploUnidades, totalUnidades
} from '../unidades.js';

const num = (name, label, value, { min = 1, max = 9999, hint = '' } = {}) =>
  field(label, `<input type="number" name="${name}" min="${min}" max="${max}" inputmode="numeric" value="${esc(value)}">`, hint);

/**
 * Formulário de estrutura de um condomínio.
 * onSaved(condoAtualizado) é chamado após gravar com sucesso.
 */
export function mountEstrutura(root, { condo, onSaved }) {
  let current = condo;

  function render() {
    const c = normalizarConfig(current);
    root.innerHTML = `
      <div class="panel-card">
        <h3>Estrutura e padronização de unidades</h3>
        <p>Define como as unidades aparecem para todos (ex.: <strong>Bloco 01 - Apto 1010</strong> ou <strong>Casa 02</strong>).
        Cada unidade só pode ter <strong>1 vendedor ativo</strong>.</p>
        ${c.configurado ? '' : '<div class="callout" style="margin-bottom:12px">Este condomínio ainda não tem a estrutura configurada. Configure e salve para poder cadastrar vendedores.</div>'}
        <form class="form" id="estForm" autocomplete="off" novalidate>
          ${field('Tipo de condomínio', `<select name="tipo">${Object.entries(TIPOS_ESTRUTURA).map(([k, v]) =>
            `<option value="${k}" ${c.tipo === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>`)}

          <div data-group="blocos_aptos" class="form">
            <div class="grid-2 stack">
              ${field('Nome do bloco', `<input type="text" name="rotulo_bloco" maxlength="20" value="${esc(c.rotulo_bloco)}">`, 'Ex.: Bloco, Torre')}
              ${field('Nome da unidade', `<input type="text" name="rotulo_unidade" maxlength="20" value="${esc(c.rotulo_unidade)}">`, 'Ex.: Apto, Sala')}
            </div>
            ${num('qtd_blocos', 'Quantidade de blocos', c.qtd_blocos, { max: 99 })}
            ${field('Numeração dos apartamentos', `<select name="numeracao">
              <option value="andar" ${c.numeracao === 'andar' ? 'selected' : ''}>Por andar (101, 102 … 1010)</option>
              <option value="sequencial" ${c.numeracao === 'sequencial' ? 'selected' : ''}>Sequencial (1, 2, 3 …)</option></select>`)}
            <div class="grid-2 stack" data-sub="andar">
              ${num('andares', 'Andares por bloco', c.andares, { max: 99 })}
              ${num('aptos_por_andar', 'Aptos por andar', c.aptos_por_andar, { max: 99 })}
            </div>
            <div data-sub="sequencial">
              ${num('qtd_unidades', 'Apartamentos por bloco', c.qtd_unidades, { max: 9999 })}
            </div>
          </div>

          <div data-group="casas" class="form">
            <div class="grid-2 stack">
              ${field('Nome da unidade', `<input type="text" name="rotulo_casa" maxlength="20" value="${esc(c.rotulo_casa)}">`, 'Ex.: Casa, Lote')}
              ${num('qtd_casas', 'Quantidade de casas', c.tipo === 'casas' ? c.qtd_unidades : 20, { max: 5000 })}
            </div>
          </div>

          <div class="units-preview" id="estPreview" aria-live="polite"></div>
          <p class="form-msg err" id="estMsg" role="alert"></p>
          <div class="form-actions"><button class="btn-primary" type="submit">Salvar estrutura</button></div>
        </form>
      </div>`;

    const form = $('#estForm', root);
    const sync = () => {
      const fd = Object.fromEntries(new FormData(form));
      const casas = fd.tipo === 'casas';
      $('[data-group="blocos_aptos"]', form).hidden = casas;
      $('[data-group="casas"]', form).hidden = !casas;
      $('[data-sub="andar"]', form).hidden = fd.numeracao !== 'andar';
      $('[data-sub="sequencial"]', form).hidden = fd.numeracao !== 'sequencial';

      const r = validarEstrutura(fd);
      const box = $('#estPreview', form);
      if (r.error) { box.innerHTML = `<span style="color:var(--danger)">${esc(r.error)}</span>`; return; }
      const cfg = normalizarConfig(r.row);
      box.innerHTML = `<div>Total: <strong>${totalUnidades(cfg)} unidades</strong></div>
        <div>Exemplos: ${exemploUnidades(cfg, 3).map(esc).join(' · ')} …</div>`;
    };
    form.addEventListener('input', sync);
    form.addEventListener('change', sync);
    sync();

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const msg = $('#estMsg', form);
      const btn = $('button[type="submit"]', form);
      msg.textContent = '';
      try {
        const r = validarEstrutura(Object.fromEntries(new FormData(form)));
        if (r.error) throw validationError(r.error);
        btn.disabled = true;
        current = await updateEstrutura(current.id, r.row);
        toast('✅ Estrutura salva', 'success');
        onSaved?.(current);
        render();
      } catch (err) {
        msg.textContent = errorText(err);
        btn.disabled = false;
      }
    });
  }

  render();
}

