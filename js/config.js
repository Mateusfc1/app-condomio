/* config.js — configuração do projeto (a anon key é pública por design; a segurança está no RLS) */
export const SUPABASE_URL = 'https://qzuhuxijsusfeburwkia.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_XtcJFg4aEtTiyrCISTBo8w__EaYfbbb';

export const BUCKET = 'vendedores-fotos';
export const LS_LAST_CODE = 'condmarket_ultimo_codigo';   // atalho "continuar" na tela de acesso

export const PAGES = {
  catalogo: 'index.html',
  login: 'login.html',
  cadastro: 'cadastro.html',
  admin: 'admin.html',
  condominio: 'condominio.html',
  vendedor: 'vendedor.html'
};

// Pasta do app (funciona na raiz da Vercel e em subpastas locais)
export const appUrl = (page, query = '') => {
  const base = new URL(page, location.href);
  base.search = query;
  base.hash = '';
  return base.href;
};
