/* divulgacao.js — visualização A4 para impressão com QR Code do condomínio */
import { $, esc, publicLink, copyText } from './utils.js';
import { toast } from './ui.js';

const QR_LIB = 'https://cdn.jsdelivr.net/npm/qrcode@1.5.4/+esm';

async function qrDataUrl(text) {
  const mod = await import(QR_LIB);
  const QRCode = mod.default || mod;
  return QRCode.toDataURL(text, { width: 720, margin: 1, errorCorrectionLevel: 'M', color: { dark: '#1c1c28', light: '#ffffff' } });
}

export async function openDivulgacao(condo) {
  const link = publicLink(condo.codigo_acesso);
  document.querySelector('.print-overlay')?.remove();

  const overlay = document.createElement('div');
  overlay.className = 'print-overlay';
  overlay.innerHTML = `
    <div class="print-toolbar">
      <button class="btn-primary" type="button" data-print>🖨️ Imprimir</button>
      <button class="btn-secondary" type="button" data-copy>🔗 Copiar link</button>
      <button class="btn-secondary" type="button" data-close-print>Fechar</button>
    </div>
    <article class="a4" aria-label="Folha de divulgação">
      <div class="a4-logo">Cond<span>Market</span></div>
      <div class="a4-condo">${esc(condo.nome)}</div>
      <h1>Peça dos seus vizinhos,<br>sem sair do condomínio</h1>
      <p class="a4-lead">Conheça as lojas, os produtos e os serviços de quem mora aqui e converse direto pelo WhatsApp.</p>
      <div class="a4-qr" id="a4Qr"><span>Gerando QR Code…</span></div>
      <ol class="a4-steps">
        <li>Abra a câmera do celular e aponte para o QR Code</li>
        <li>Escolha a loja ou o produto que você quer</li>
        <li>Toque em “Pedir pelo WhatsApp” e combine com o vendedor</li>
      </ol>
      <p class="a4-link">${esc(link)}</p>
      <p class="a4-foot">CondMarket · Conectando vizinhos</p>
    </article>`;
  document.body.append(overlay);
  document.body.classList.add('no-scroll');

  const close = () => {
    overlay.remove();
    document.body.classList.remove('no-scroll');
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);

  overlay.addEventListener('click', async (e) => {
    if (e.target.closest('[data-close-print]')) close();
    if (e.target.closest('[data-print]')) window.print();
    if (e.target.closest('[data-copy]')) toast(await copyText(link) ? '🔗 Link copiado' : 'Não foi possível copiar', 'success');
  });

  const box = $('#a4Qr', overlay);
  try {
    const url = await qrDataUrl(link);
    box.innerHTML = `<img src="${url}" alt="QR Code para acessar o catálogo de ${esc(condo.nome)}">`;
  } catch (err) {
    console.error('QR Code', err);
    box.innerHTML = '<span>Não foi possível gerar o QR Code. Verifique a conexão e tente novamente.</span>';
  }
}
