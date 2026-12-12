/* vendedor.js — painel do Lojista (vendedor.html): só a própria loja e os próprios produtos */
import { requireRole } from '../auth.js';
import { startPanel, bootError } from '../panel.js';
import { getVendedor, getCondominio } from '../data.js';
import { mountLoja } from '../sections/loja.js';
import { mountProdutos } from '../sections/produtos.js';

async function init() {
  const auth = await requireRole(['vendedor']);
  if (!auth) return;
  const vendedorId = auth.perfil.vendedor_id;
  if (!vendedorId) throw new Error('Seu perfil não está vinculado a uma loja. Fale com a administração do condomínio.');

  let vendedor = await getVendedor(vendedorId);
  if (!vendedor) throw new Error('Sua loja não foi encontrada. Fale com a administração do condomínio.');
  const condo = await getCondominio(vendedor.condominio_id).catch(() => null);

  const aviso = vendedor.ativo
    ? ''
    : '<span class="badge off" title="A administração do condomínio desativou sua loja">Loja desativada</span>';

  startPanel({
    papel: 'vendedor',
    user: auth.user,
    extraHeader: aviso,
    tabs: [
      {
        id: 'loja', label: 'Minha loja',
        // `vendedor` é atualizado a cada alteração para que reabrir a aba mostre os dados novos
        mount: (root) => mountLoja(root, { vendedor, condo, email: auth.user.email, onChange: (v) => { vendedor = v; } })
      },
      { id: 'produtos', label: 'Produtos', mount: (root) => mountProdutos(root, { vendedor }) }
    ]
  });
}

init().catch(bootError);
