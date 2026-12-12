/* fotos.js — upload de fotos da loja (bucket `vendedores-fotos`) */
import { db } from './supabase.js';
import { BUCKET } from './config.js';
import { insertFoto, deleteFotoRow, storagePathFromUrl } from './data.js';

const MAX_INPUT_BYTES = 12 * 1024 * 1024;   // arquivo original
const ACCEPT = /^image\/(jpeg|png|webp|heic|heif|gif)$/i;

export const FOTO_ACCEPT = 'image/jpeg,image/png,image/webp';

/** Reduz e converte para JPEG (leve e padronizado). */
export async function compressImage(file, { maxDim = 1280, quality = 0.82 } = {}) {
  if (!file || !ACCEPT.test(file.type)) throw new Error('Envie uma imagem JPG, PNG ou WebP.');
  if (file.size > MAX_INPUT_BYTES) throw new Error('A imagem é grande demais (máx. 12 MB).');

  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('Não foi possível ler a imagem. Tente outro arquivo (JPG, PNG ou WebP).');
  }

  const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';               // PNG com transparência → fundo branco
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close?.();

  const blob = await new Promise(res => canvas.toBlob(res, 'image/jpeg', quality));
  if (!blob) throw new Error('Não foi possível processar a imagem.');
  return blob;
}

async function setLojaFoto(vendedorId, url) {
  const { data, error } = await db.from('vendedores').update({ foto_url: url }).eq('id', vendedorId).select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('Não foi possível atualizar a foto da loja.');
}

const removeFile = (url) => {
  const path = storagePathFromUrl(url);
  return path ? db.storage.from(BUCKET).remove([path]).catch(console.warn) : Promise.resolve();
};

/**
 * Envia (ou substitui) a foto de um slot.
 * tipo 'perfil' → ordem 1 (e atualiza vendedores.foto_url); 'vitrine' → ordem 1..3.
 * `existing` = linha atual de vendedores_fotos nesse slot (se houver).
 */
export async function uploadSlot({ vendedorId, tipo, ordem, file, existing = null }) {
  const blob = await compressImage(file, tipo === 'perfil' ? { maxDim: 600 } : { maxDim: 1280 });
  const path = `${vendedorId}/${tipo}-${ordem}-${Date.now()}.jpg`;

  const up = await db.storage.from(BUCKET).upload(path, blob, {
    contentType: 'image/jpeg', cacheControl: '31536000', upsert: false
  });
  if (up.error) throw up.error;
  const url = db.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;

  try {
    let row;
    if (existing) {
      // UPDATE (não INSERT): preserva o slot e não esbarra no limite de fotos do plano
      const { data, error } = await db.from('vendedores_fotos').update({ foto_url: url }).eq('id', existing.id).select();
      if (error) throw error;
      if (!data?.length) throw new Error('Não foi possível atualizar a foto.');
      row = data[0];
    } else {
      row = await insertFoto({ vendedor_id: vendedorId, tipo, ordem, foto_url: url });
    }
    if (tipo === 'perfil') await setLojaFoto(vendedorId, url);
    if (existing) removeFile(existing.foto_url);
    return row;
  } catch (err) {
    await removeFile(url);   // não deixa arquivo órfão
    throw err;
  }
}

export async function removeSlot(row) {
  await deleteFotoRow(row.id);
  await removeFile(row.foto_url);
  if (row.tipo === 'perfil') await setLojaFoto(row.vendedor_id, null);
}
