/**
 * As oito paletas do Catálogo Pro da calculadora, no vocabulário de variáveis
 * daqui. Quem monta o catálogo pela calculadora e abre o gerador encontra a
 * mesma cor — e, com o acabamento profissional, o mesmo desenho.
 */

/*
 * `tinta` e `suave` escrevem no cartão; `titulo` e `apoio`, no fundo da página
 * (em Royal e Esmeralda o cartão é branco sobre fundo escuro). Pares de cor são
 * sempre [fundo, tinta].
 */
const PALETAS = [
  {
    id: 'noite', nome: 'Noite executivo', curto: 'Noite',
    fundo: ['#0b1220', '#16233d'], brilho: 'rgba(56,189,248,.16)',
    cartao: '#121c30', borda: 'rgba(148,163,184,.22)', tinta: '#f8fafc', suave: '#94a3b8',
    destaque: '#38bdf8', pilula: ['#1a3049', '#7dd3fc'], caixa: ['#16a34a', '#ffffff'], segundo: '#cbd5e1',
    titulo: '#f8fafc', apoio: '#94a3b8', etiqueta: ['#15324a', '#7dd3fc'],
  },
  {
    id: 'estudio', nome: 'Estúdio claro', curto: 'Estúdio',
    fundo: ['#f5f7fb', '#e9eef6'], brilho: 'rgba(21,128,61,.08)',
    cartao: '#ffffff', borda: 'rgba(15,23,42,.10)', tinta: '#0f172a', suave: '#64748b',
    destaque: '#15803d', pilula: ['#e2e8f0', '#334155'], caixa: ['#15803d', '#ffffff'], segundo: '#475569',
    titulo: '#0f172a', apoio: '#64748b', etiqueta: ['#d9eae1', '#14532d'],
  },
  {
    id: 'grafite', nome: 'Grafite premium', curto: 'Grafite',
    fundo: ['#111317', '#1c2028'], brilho: 'rgba(34,197,94,.14)',
    cartao: '#181c23', borda: 'rgba(255,255,255,.12)', tinta: '#f9fafb', suave: '#9ca3af',
    destaque: '#22c55e', pilula: ['#2f3339', '#e5e7eb'], caixa: ['#16a34a', '#ffffff'], segundo: '#d1d5db',
    titulo: '#f9fafb', apoio: '#9ca3af', etiqueta: ['#143324', '#86efac'],
  },
  {
    id: 'royal', nome: 'Azul royal', curto: 'Royal',
    fundo: ['#0a1c42', '#15377d'], brilho: 'rgba(96,165,250,.22)',
    cartao: '#ffffff', borda: 'rgba(15,23,42,.08)', tinta: '#0f172a', suave: '#64748b',
    destaque: '#3b82f6', pilula: ['#dbeafe', '#1e40af'], caixa: ['#1d4ed8', '#ffffff'], segundo: '#475569',
    titulo: '#ffffff', apoio: '#bfdbfe', etiqueta: ['#2f4170', '#e0f2fe'],
  },
  {
    id: 'esmeralda', nome: 'Esmeralda', curto: 'Esmeralda',
    fundo: ['#06261c', '#0e4735'], brilho: 'rgba(52,211,153,.20)',
    cartao: '#ffffff', borda: 'rgba(6,78,59,.12)', tinta: '#064e3b', suave: '#4b5563',
    destaque: '#10b981', pilula: ['#d1fae5', '#065f46'], caixa: ['#059669', '#ffffff'], segundo: '#4b5563',
    titulo: '#ffffff', apoio: '#a7f3d0', etiqueta: ['#28493e', '#d1fae5'],
  },
  {
    id: 'vitrine', nome: 'Vitrine quente', curto: 'Vitrine',
    fundo: ['#fbf6f0', '#f2e6d8'], brilho: 'rgba(194,65,12,.10)',
    cartao: '#ffffff', borda: 'rgba(120,53,15,.12)', tinta: '#1c1917', suave: '#78716c',
    destaque: '#c2410c', pilula: ['#ffedd5', '#9a3412'], caixa: ['#c2410c', '#ffffff'], segundo: '#57534e',
    titulo: '#1c1917', apoio: '#78716c', etiqueta: ['#f5dfd2', '#8a2c0d'],
  },
  {
    id: 'violeta', nome: 'Tech violeta', curto: 'Tech',
    fundo: ['#150d29', '#2b1654'], brilho: 'rgba(192,132,252,.22)',
    cartao: '#1e1338', borda: 'rgba(192,132,252,.24)', tinta: '#faf5ff', suave: '#c4b5fd',
    destaque: '#a855f7', pilula: ['#3c2263', '#e9d5ff'], caixa: ['#9333ea', '#ffffff'], segundo: '#ddd6fe',
    titulo: '#faf5ff', apoio: '#c4b5fd', etiqueta: ['#38205c', '#f3e8ff'],
  },
  {
    id: 'ouro', nome: 'Preto e ouro', curto: 'Ouro',
    fundo: ['#0b0b0d', '#191714'], brilho: 'rgba(212,162,56,.20)',
    cartao: '#151412', borda: 'rgba(212,162,56,.34)', tinta: '#faf7f0', suave: '#b5aa94',
    destaque: '#d4a238', pilula: ['#372d19', '#f5d78e'], caixa: ['#d4a238', '#111111'], segundo: '#d6cbb8',
    titulo: '#faf7f0', apoio: '#b5aa94', etiqueta: ['#332915', '#f5d78e'],
  },
];

const veu = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
};

/** 10% de `tinta` sobre `fundo`, já opaco: translúcido dependeria do que há atrás. */
const leve = (tinta, fundo) => {
  const canal = (hex, i) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2]
    .map((i) => Math.round(canal(tinta, i) * 0.1 + canal(fundo, i) * 0.9).toString(16).padStart(2, '0'))
    .join('')}`;
};

export const GRUPO_PROFISSIONAL = 'Profissionais (calculadora)';

/** @type {Record<string, import('./temas.js').Tema & {curto: string}>} */
export const TEMAS_PROFISSIONAIS = Object.fromEntries(
  PALETAS.map((p) => {
    const id = `pro-${p.id}`;
    const [topo, base] = p.fundo;
    return [id, {
      id,
      nome: p.nome,
      curto: p.curto,
      grupo: GRUPO_PROFISSIONAL,
      vars: {
        '--fundo': `linear-gradient(180deg, ${topo} 0%, ${base} 100%)`,
        // Duas luzes nos cantos opostos: dão profundidade sem competir com o texto.
        '--fundo-brilho':
          `radial-gradient(circle 780px at 85% 6%, ${p.brilho}, transparent), ` +
          `radial-gradient(circle 700px at 12% 94%, ${p.brilho}, transparent)`,
        '--foto-veu': `linear-gradient(180deg, ${veu(topo, 0.88)} 0%, ${veu(topo, 0.78)} 45%, ${veu(base, 0.9)} 100%)`,
        '--tinta': p.titulo,
        '--tinta-suave': p.apoio,
        '--destaque': p.destaque,
        '--titulo': p.titulo,
        '--titulo-realce': p.destaque,
        '--secao-fundo': p.etiqueta[0],
        '--secao-tinta': p.etiqueta[1],
        '--linha-tinta': p.tinta,
        '--linha-tinta-suave': p.suave,
        '--linha-a': p.cartao,
        '--linha-b': p.cartao,
        '--linha-borda': p.borda,
        '--pilula-fundo': p.pilula[0],
        '--pilula-tinta': p.pilula[1],
        '--preco-parcelado-fundo': leve(p.segundo, p.cartao),
        '--preco-parcelado-tinta': p.segundo,
        '--preco-avista-fundo': p.caixa[0],
        '--preco-avista-tinta': p.caixa[1],
        '--selo-fundo': p.etiqueta[0],
        '--selo-tinta': p.etiqueta[1],
        '--rodape-tinta': p.apoio,
      },
    }];
  }),
);

/** Tema da calculadora → tema daqui, para quem chega pelo botão "Gerador completo". */
export const TEMA_DA_CALCULADORA = {
  noite: 'pro-noite',
  limpo: 'pro-estudio',
  grafite: 'pro-grafite',
  royal: 'pro-royal',
  esmeralda: 'pro-esmeralda',
  terracota: 'pro-vitrine',
  roxo: 'pro-violeta',
  ouro: 'pro-ouro',
};
