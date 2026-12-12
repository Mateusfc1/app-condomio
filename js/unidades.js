/* unidades.js — estrutura e padronização de unidades do condomínio
   Gera sempre nomes no mesmo formato:
     blocos_aptos → "Bloco 01 - Apto 1010"     casas → "Casa 02"
   A configuração fica em condominios.tipo_estrutura / qtd_blocos / qtd_unidades / config_unidades. */
import { esc } from './utils.js';
import { field } from './ui.js';

export const MAX_UNIDADES_TOTAL = 5000;

export const TIPOS_ESTRUTURA = {
  blocos_aptos: 'Blocos e apartamentos',
  casas: 'Casas'
};

const toInt = (v, fallback) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : fallback;
};

/** Lê a configuração do condomínio (com padrões seguros). */
export function normalizarConfig(condo) {
  const raw = condo?.config_unidades && typeof condo.config_unidades === 'object' ? condo.config_unidades : {};
  const tipo = condo?.tipo_estrutura === 'casas' ? 'casas' : 'blocos_aptos';
  return {
    configurado: raw.versao === 1,
    tipo,
    qtd_blocos: toInt(condo?.qtd_blocos, 1),
    qtd_unidades: toInt(condo?.qtd_unidades, 100),
    numeracao: raw.numeracao === 'sequencial' ? 'sequencial' : 'andar',
    andares: toInt(raw.andares, 10),
    aptos_por_andar: toInt(raw.aptos_por_andar, 4),
    rotulo_bloco: String(raw.rotulo_bloco || 'Bloco').trim(),
    rotulo_unidade: String(raw.rotulo_unidade || 'Apto').trim(),
    rotulo_casa: String(raw.rotulo_casa || 'Casa').trim()
  };
}

/** Valida o formulário e devolve as colunas a gravar: { row } ou { error }. */
export function validarEstrutura(input) {
  const tipo = input.tipo === 'casas' ? 'casas' : 'blocos_aptos';
  const rotulo_bloco = String(input.rotulo_bloco || 'Bloco').trim() || 'Bloco';
  const rotulo_unidade = String(input.rotulo_unidade || 'Apto').trim() || 'Apto';
  const rotulo_casa = String(input.rotulo_casa || 'Casa').trim() || 'Casa';

  if (tipo === 'casas') {
    const total = toInt(input.qtd_casas, 0);
    if (total < 1 || total > MAX_UNIDADES_TOTAL) return { error: `Informe de 1 a ${MAX_UNIDADES_TOTAL} casas.` };
    return {
      row: {
        tipo_estrutura: 'casas', qtd_blocos: 1, qtd_unidades: total,
        config_unidades: { versao: 1, rotulo_casa }
      }
    };
  }

  const blocos = toInt(input.qtd_blocos, 0);
  if (blocos < 1 || blocos > 99) return { error: 'Informe de 1 a 99 blocos.' };
  const numeracao = input.numeracao === 'sequencial' ? 'sequencial' : 'andar';

  let porBloco; let cfg;
  if (numeracao === 'andar') {
    const andares = toInt(input.andares, 0);
    const porAndar = toInt(input.aptos_por_andar, 0);
    if (andares < 1 || andares > 99) return { error: 'Informe de 1 a 99 andares.' };
    if (porAndar < 1 || porAndar > 99) return { error: 'Informe de 1 a 99 apartamentos por andar.' };
    porBloco = andares * porAndar;
    cfg = { numeracao, andares, aptos_por_andar: porAndar };
  } else {
    porBloco = toInt(input.qtd_unidades, 0);
    if (porBloco < 1 || porBloco > 9999) return { error: 'Informe a quantidade de apartamentos por bloco.' };
    cfg = { numeracao };
  }
  if (blocos * porBloco > MAX_UNIDADES_TOTAL) {
    return { error: `Estrutura grande demais (máx. ${MAX_UNIDADES_TOTAL} unidades no total).` };
  }
  return {
    row: {
      tipo_estrutura: 'blocos_aptos', qtd_blocos: blocos, qtd_unidades: porBloco,
      config_unidades: { versao: 1, ...cfg, rotulo_bloco, rotulo_unidade }
    }
  };
}

const padWidth = (total) => Math.max(2, String(total).length);
const pad = (n, w) => String(n).padStart(w, '0');

function numerosDoBloco(c) {
  const nums = [];
  if (c.numeracao === 'andar') {
    for (let a = 1; a <= c.andares; a++) for (let k = 1; k <= c.aptos_por_andar; k++) nums.push(a * 100 + k);
  } else {
    for (let n = 1; n <= c.qtd_unidades; n++) nums.push(n);
  }
  return nums;
}

export const totalUnidades = (c) =>
  c.tipo === 'casas' ? c.qtd_unidades : c.qtd_blocos * numerosDoBloco(c).length;

/** Lista padronizada: [{ value, bloco, unidade }] */
export function gerarUnidades(c) {
  if (c.tipo === 'casas') {
    const w = padWidth(c.qtd_unidades);
    return Array.from({ length: c.qtd_unidades }, (_, i) => {
      const value = `${c.rotulo_casa} ${pad(i + 1, w)}`;
      return { value, bloco: null, unidade: value };
    });
  }
  const w = padWidth(c.qtd_blocos);
  const nums = numerosDoBloco(c);
  const out = [];
  for (let b = 1; b <= c.qtd_blocos; b++) {
    const bloco = `${c.rotulo_bloco} ${pad(b, w)}`;
    for (const n of nums) {
      const unidade = `${c.rotulo_unidade} ${n}`;
      out.push({ value: `${bloco} - ${unidade}`, bloco, unidade });
    }
  }
  return out;
}

export const exemploUnidades = (c, n = 3) => gerarUnidades(c).slice(0, n).map(u => u.value);

const key = (s) => String(s ?? '').trim().toLowerCase();

/**
 * Seletor padronizado de unidade. Renderiza em `root` e devolve { get() }.
 * - `ocupadas`: Set de valores já usados por vendedores ativos (ficam desabilitados).
 * - `current`: valor atual (edição); se estiver fora do padrão, aparece como "(atual)".
 */
export function mountUnitPicker(root, condo, { current = '', ocupadas = new Set() } = {}) {
  const c = normalizarConfig(condo);
  const units = gerarUnidades(c);
  const occ = new Set([...ocupadas].map(key));
  const cur = key(current);
  const inList = units.some(u => key(u.value) === cur);
  const legacyOpt = current && !inList
    ? `<option value="${esc(current)}" selected>${esc(current)} (atual, fora do padrão)</option>` : '';

  const unitOpt = (u) => {
    const busy = occ.has(key(u.value)) && key(u.value) !== cur;
    return `<option value="${esc(u.value)}" ${key(u.value) === cur ? 'selected' : ''} ${busy ? 'disabled' : ''}>`
      + `${esc(c.tipo === 'casas' ? u.value : u.unidade)}${busy ? ' — ocupada' : ''}</option>`;
  };

  if (c.tipo === 'casas') {
    root.innerHTML = field('Unidade *', `<select name="unidade" required>
      <option value="" disabled ${cur ? '' : 'selected'}>Selecione a casa…</option>${legacyOpt}${units.map(unitOpt).join('')}</select>`);
  } else {
    const blocos = [...new Set(units.map(u => u.bloco))];
    const curBloco = units.find(u => key(u.value) === cur)?.bloco || '';
    root.innerHTML = `<div class="grid-2 stack">
      ${field('Bloco *', `<select name="bloco" required>
        <option value="" disabled ${curBloco ? '' : 'selected'}>Selecione…</option>
        ${blocos.map(b => `<option value="${esc(b)}" ${b === curBloco ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select>`)}
      ${field('Apartamento *', `<select name="unidade" required></select>`)}
    </div>`;
    const selBloco = root.querySelector('[name="bloco"]');
    const selUni = root.querySelector('[name="unidade"]');
    const fill = () => {
      const list = units.filter(u => u.bloco === selBloco.value);
      selUni.innerHTML = `<option value="" disabled ${cur && list.some(u => key(u.value) === cur) ? '' : 'selected'}>`
        + `${selBloco.value ? 'Selecione…' : 'Escolha o bloco'}</option>`
        + (legacyOpt && !selBloco.value ? legacyOpt : '') + list.map(unitOpt).join('');
    };
    selBloco.addEventListener('change', fill);
    fill();
    if (legacyOpt) { selBloco.required = false; selUni.innerHTML = `<option value="" disabled>Escolha o bloco</option>${legacyOpt}`; }
  }

  return { get: () => root.querySelector('[name="unidade"]').value };
}
