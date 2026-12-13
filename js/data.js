/* data.js — acesso a dados (Supabase). Cada função lança o erro do Supabase; a UI traduz com errorText(). */
import { db, dbPublic, dbInvite } from './supabase.js';
import { BUCKET, PAGES, appUrl } from './config.js';

const unwrap = ({ data, error }) => { if (error) throw error; return data; };

// Um UPDATE/DELETE bloqueado por RLS não dá erro: volta 0 linhas. Tratamos como erro.
function mustAffect({ data, error }) {
  if (error) throw error;
  if (!data || !data.length) {
    const e = new Error('Nenhuma linha foi alterada (sem permissão ou registro inexistente).');
    e.code = '42501';
    throw e;
  }
  return data;
}

/* ---------------------------- Público (anon) ---------------------------- */
export const fetchCatalogo = async (codigo) =>
  unwrap(await dbPublic.rpc('catalogo_publico', { p_codigo: codigo }));

export const resolverPin = async (pin) =>
  unwrap(await dbPublic.rpc('resolver_pin', { p_pin: pin }));

/* ---------------------------- Condomínios ---------------------------- */
export const listCondominios = async () =>
  unwrap(await db.from('condominios').select('*').order('criado_em', { ascending: true }));

export const getCondominio = async (id) =>
  unwrap(await db.from('condominios').select('*').eq('id', id).maybeSingle());

export async function saveCondominio(id, row) {
  if (id) return mustAffect(await db.from('condominios').update(row).eq('id', id).select())[0];
  return unwrap(await db.from('condominios').insert([row]).select().single());
}

export const updateEstrutura = async (id, row) =>
  mustAffect(await db.from('condominios').update(row).eq('id', id).select())[0];

export async function deleteCondominio(id) {
  mustAffect(await db.from('condominios').delete().eq('id', id).select('id'));
}

/* ---------------------------- Vendedores ---------------------------- */
export const listVendedores = async (condominioId) =>
  unwrap(await db.from('vendedores').select('*').eq('condominio_id', condominioId).order('criado_em', { ascending: true }));

export const getVendedor = async (id) =>
  unwrap(await db.from('vendedores').select('*').eq('id', id).maybeSingle());

export async function saveVendedor(id, row) {
  if (id) return mustAffect(await db.from('vendedores').update(row).eq('id', id).select())[0];
  return unwrap(await db.from('vendedores').insert([row]).select().single());
}

export async function deleteVendedor(id) {
  // Remove os arquivos do Storage antes (o trigger do banco apaga as linhas de fotos/produtos/perfil)
  const { data: fotos } = await db.from('vendedores_fotos').select('foto_url').eq('vendedor_id', id);
  const paths = (fotos || []).map(f => storagePathFromUrl(f.foto_url)).filter(Boolean);
  if (paths.length) await db.storage.from(BUCKET).remove(paths).catch(console.warn);
  mustAffect(await db.from('vendedores').delete().eq('id', id).select('id'));
}

/* ---------------------------- Produtos ---------------------------- */
export const listProdutos = async (vendedorId) =>
  unwrap(await db.from('produtos').select('*').eq('vendedor_id', vendedorId).order('criado_em', { ascending: false }));

export async function saveProduto(id, row) {
  if (id) return mustAffect(await db.from('produtos').update(row).eq('id', id).select())[0];
  return unwrap(await db.from('produtos').insert([row]).select().single());
}

export const patchProduto = async (id, patch) =>
  mustAffect(await db.from('produtos').update(patch).eq('id', id).select())[0];

export async function deleteProduto(id) {
  mustAffect(await db.from('produtos').delete().eq('id', id).select('id'));
}

/* ---------------------------- Fotos (tabela) ---------------------------- */
export const listFotos = async (vendedorId) =>
  unwrap(await db.from('vendedores_fotos').select('*').eq('vendedor_id', vendedorId).order('ordem', { ascending: true }));

export const insertFoto = async (row) =>
  unwrap(await db.from('vendedores_fotos').insert([row]).select().single());

export async function deleteFotoRow(id) {
  mustAffect(await db.from('vendedores_fotos').delete().eq('id', id).select('id'));
}

// Extrai "<vendedor_id>/arquivo.ext" de uma URL pública do bucket
export function storagePathFromUrl(url) {
  const marker = `/object/public/${BUCKET}/`;
  const i = String(url || '').indexOf(marker);
  return i < 0 ? '' : decodeURIComponent(String(url).slice(i + marker.length).split('?')[0]);
}

/* ---------------------------- Perfis (super admin) ---------------------------- */
export const adminListarPerfis = async () => unwrap(await db.rpc('admin_listar_perfis'));

export async function adminVincularPerfil(email, papel, condominioId = null) {
  unwrap(await db.rpc('admin_vincular_perfil', { p_email: email, p_papel: papel, p_condominio_id: condominioId }));
}

export async function deletePerfil(userId) {
  mustAffect(await db.from('perfis_acesso').delete().eq('user_id', userId).select('user_id'));
}

/* ---------------------------- Convites ---------------------------- */
// Envia o link de acesso por e-mail (cliente descartável: não troca a sessão de quem está logado)
export async function enviarConvite(email) {
  const { error } = await dbInvite.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: true, emailRedirectTo: appUrl(PAGES.cadastro) }
  });
  if (error) throw error;
}

// Link que o condomínio pode copiar e mandar (WhatsApp etc.): o lojista informa o e-mail e recebe o link de acesso
export const linkAtivacao = (email) => appUrl(PAGES.cadastro, new URLSearchParams({ email }).toString());

/* ---------------------------- Ativação do lojista ---------------------------- */
// Existe pré-cadastro pendente para este e-mail? (anon; só devolve true/false)
export const convitePendente = async (email) =>
  unwrap(await dbPublic.rpc('convite_pendente', { p_email: email })) === true;

export const meuConvite = async () => unwrap(await db.rpc('meu_convite'));

export async function ativarCadastro({ nomeLoja, descricao, whatsapp, aceite }) {
  unwrap(await db.rpc('ativar_cadastro', {
    p_nome_loja: nomeLoja, p_descricao: descricao, p_whatsapp: whatsapp, p_aceite: aceite
  }));
}
