/* termo.js — Termo de Autorização e Condições (lojista) */
import { openModal } from './ui.js';

export const TERMO_VERSAO = '1.0';

export const TERMO_HTML = `
<div class="termo-text">
  <p><strong>TERMO DE AUTORIZAÇÃO E CONDIÇÕES DE USO — LOJISTA CONDMARKET</strong> (versão ${TERMO_VERSAO})</p>

  <h3>1. O que é o CondMarket</h3>
  <p>O CondMarket é um catálogo digital de produtos e serviços dos moradores de um condomínio. Não há pagamento nem
  finalização de compra no aplicativo: o interessado visualiza o catálogo e inicia a conversa diretamente com o lojista
  pelo WhatsApp.</p>

  <h3>2. Autorização de exibição de dados</h3>
  <p>Ao aceitar este termo, o lojista <strong>autoriza expressamente</strong> a exibição pública, no catálogo do seu
  condomínio (acessível por link ou QR Code), dos seguintes dados comerciais:</p>
  <ul>
    <li>nome da loja, descrição e fotos (perfil e vitrine/cardápio);</li>
    <li>número de WhatsApp informado para contato comercial;</li>
    <li>bloco/apartamento ou casa (localização da loja no condomínio);</li>
    <li>produtos, descrições, categorias e preços cadastrados.</li>
  </ul>

  <h3>3. Finalidade e tratamento (LGPD)</h3>
  <p>Os dados são tratados com base no consentimento do titular, exclusivamente para divulgar a atividade comercial do
  lojista aos moradores e permitir o contato. Os dados não são vendidos nem usados para outras finalidades.</p>

  <h3>4. Responsabilidades do lojista</h3>
  <ul>
    <li>Informar dados verdadeiros e manter preços, descrições e disponibilidade atualizados;</li>
    <li>Cumprir a legislação aplicável à sua atividade (incluindo normas sanitárias, de consumo e as regras do condomínio);</li>
    <li>Responder pelos produtos/serviços oferecidos, pela entrega e por toda negociação feita fora do aplicativo;</li>
    <li>Enviar apenas imagens e textos de sua autoria ou que tenha direito de usar.</li>
  </ul>

  <h3>5. Papel do CondMarket e do condomínio</h3>
  <p>O CondMarket e a administração do condomínio atuam apenas como vitrine de divulgação e não participam, não
  garantem nem respondem pelas vendas realizadas. A administração do condomínio pode desativar a loja caso haja
  descumprimento destas condições.</p>

  <h3>6. Revogação</h3>
  <p>O lojista pode, a qualquer momento, fechar a loja ou solicitar à administração do condomínio a desativação ou
  exclusão do cadastro, o que interrompe a exibição pública dos seus dados.</p>

  <h3>7. Aceite</h3>
  <p>O aceite eletrônico (marcação da caixa de seleção) fica registrado com data e hora e equivale à assinatura deste
  termo.</p>
</div>`;

export function openTermo() {
  return openModal({ title: 'Termo de Autorização', size: 'auto', content: TERMO_HTML });
}
