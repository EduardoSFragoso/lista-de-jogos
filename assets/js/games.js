/* ============================================================
   Lista de Jogos — funções puras de lista (sem DOM, sem estado).
   Movidas literalmente de main.js: as expressões (trim, caixa,
   NFD, localeCompare 'pt-br') são contratos de comportamento —
   não "simplifique" sem uma prova de equivalência por DOM.
   ============================================================ */

/**
 * Título exibido do jogo conforme a língua.
 * 'title' é o título ORIGINAL do jogo (em geral em inglês/lançamento).
 * 'title_pt' é opcional: título existente no Brasil, mostrado em pt-br.
 */
export function gameTitle(game, lang) {
  if (lang === 'pt-br' && game.title_pt) return game.title_pt;
  return game.title;
}

/** Linha secundária (ano · plataforma), na ordem ano → plataforma. */
export function metaLine(game) {
  const parts = [];
  if (game.year) parts.push(game.year);
  if (game.platform) parts.push(game.platform);
  return parts;
}

/** Aplica as edições locais do jogo; sem edição, devolve a MESMA referência. */
export function effGame(game, edits) {
  const ed = edits.get(game.title);
  return ed ? { ...game, ...ed } : game;
}

/** O jogo tem edições locais? Usa o título ORIGINAL (chave das edições). */
export function hasEdits(game, edits) {
  return edits.has(game.title);
}

/** Letra da seção: 1º caractere aparado, sem acento (NFD), maiúsculo;
    fora de A-Z/0-9 cai em '#'. */
export function sectionLetter(title) {
  const c = (title || '?').trim().charAt(0).normalize('NFD')[0].toUpperCase();
  return /[A-Z0-9]/.test(c) ? c : '#';
}

/**
 * Filtra a lista pela busca: caixa ignorada, acento NÃO ignorado
 * (comportamento atual). Sem texto útil, devolve a MESMA referência.
 */
export function filterGames(games, query, titleOf) {
  const q = String(query ?? '')
    .trim()
    .toLowerCase();
  return q ? games.filter((g) => titleOf(g).toLowerCase().includes(q)) : games;
}

/**
 * Agrupa por letra inicial, em ordem alfabética dentro de cada seção
 * (localeCompare 'pt-br') e entre seções (localeCompare simples).
 * Devolve [[letra, [jogos ordenados]], ...] já na ordem de exibição.
 */
export function groupByLetter(games, titleOf) {
  const sections = new Map();
  for (const game of games) {
    const letter = sectionLetter(titleOf(game));
    if (!sections.has(letter)) sections.set(letter, []);
    sections.get(letter).push(game);
  }
  for (const group of sections.values()) {
    group.sort((a, b) => titleOf(a).localeCompare(titleOf(b), 'pt-br'));
  }
  return [...sections.entries()].sort(([a], [b]) => a.localeCompare(b));
}

/** Letras presentes na lista (Set), para o índice A-Z. */
export function navLetters(games, titleOf) {
  return new Set(games.map((g) => sectionLetter(titleOf(g))));
}

/** Texto de estrelas do rating: n cheias + (5 - n) vazias. */
export function starsText(rating) {
  return '★'.repeat(rating) + '☆'.repeat(5 - rating);
}

/**
 * Regra do botão salvar, extraída do openModal.
 * Modo API: compara com o estado ATUAL do jogo (game.rating/game.review)
 * e manda null para LIMPAR; review é aparada (trim).
 * Modo local: grava só o que está preenchido (rating verdadeiro,
 * review com trim não vazia).
 */
export function computeEdits(game, rating, reviewText, apiMode) {
  const ed = {};
  if (apiMode) {
    if (game.rating !== rating) ed.rating = rating;
    const review = reviewText.trim();
    if ((game.review || '') !== review) ed.review = review || null;
  } else {
    if (rating) ed.rating = rating;
    if (reviewText.trim()) ed.review = reviewText.trim();
  }
  return ed;
}

/**
 * Texto do botão "copiar notas": uma linha por jogo com edição,
 * `título — <bits>` onde bits são 'nota: N estrela(s)', 'review: …' e
 * 'campos: k: v; …', unidos por ' — '; linhas unidas por '\n\n'.
 * Sem nenhuma edição: '(nenhuma nota salva)'.
 */
export function notesText(games, edits) {
  const lines = games
    .filter((g) => edits.has(g.title))
    .map((g) => {
      const e = edits.get(g.title);
      const bits = [];
      if (e.rating) bits.push(`nota: ${e.rating} estrela(s)`);
      if (e.review) bits.push(`review: ${e.review}`);
      const fixes = Object.entries(e)
        .filter(([k]) => !['rating', 'review'].includes(k))
        .map(([k, v]) => `${k}: ${v}`);
      if (fixes.length) bits.push(`campos: ${fixes.join('; ')}`);
      return `${g.title} — ${bits.join(' — ')}`;
    });
  return lines.length ? lines.join('\n\n') : '(nenhuma nota salva)';
}
