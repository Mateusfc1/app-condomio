/* constants.js — categorias e imagens pré-definidas (pasta imagens/) */
export const CATEGORY_IMAGES = {
  'Açaí': 'imagens/acai.jpg',
  'Árabe': 'imagens/arabe.jpg',
  'Bebidas': 'imagens/bebidas.png',
  'Café': 'imagens/cafe.png',
  'Cervejas': 'imagens/cerveja.png',
  'Churrasco': 'imagens/churrasco.jpg',
  'Comida Brasileira': 'imagens/comidabrasileira.jpg',
  'Conveniência': 'imagens/conveniencia.png',
  'Doces': 'imagens/doces.jpg',
  'Frutos do Mar': 'imagens/frutosmar.jpg',
  'Hambúrguer': 'imagens/hamburguer.png',
  'Japonesa': 'imagens/japonesa.jpg',
  'Lanches': 'imagens/lanches.png',
  'Marmita': 'imagens/marmita.jpg',
  'Massas': 'imagens/massas.png',
  'Mexicana': 'imagens/mexicana.jpg',
  'Padaria': 'imagens/padaria.png',
  'Pastel': 'imagens/pastel.jpg',
  'Pizza': 'imagens/pizza.png',
  'Salgados': 'imagens/salgados.jpg',
  'Saudável': 'imagens/saudavel.png',
  'Sorvetes': 'imagens/sorvete.jpg',
  'Vegetariana/Vegana': 'imagens/vegetarianovegano.png',
};

export const CATEGORIES = Object.keys(CATEGORY_IMAGES);

// Caminho (relativo à raiz do site) da imagem da categoria; '' se a categoria não for conhecida
export const categoryImage = (categoria) => CATEGORY_IMAGES[String(categoria ?? '').trim()] || '';

export const PAPEIS = {
  super_admin: 'Super Admin',
  condominio: 'Condomínio',
  vendedor: 'Vendedor'
};

export const DEFAULT_MAX_FOTOS = 3;
export const MAX_VITRINE = 3;     // ordem 1..3 (limite do banco)
