// @vitest-environment jsdom
/* Testes das funções puras de assets/js/games.js (extraídas de main.js).
   Ambiente jsdom (docblock): o arquivo é puro, exceto o último describe,
   que caracteriza a estrutura do DOM montado pelo main.js (ordem capa→body,
   preventDefault do Espaço e selo "missing") e precisa do jsdom.
   Descrevem o comportamento ATUAL. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { JSDOM } from 'jsdom';

vi.mock('../assets/js/db.js', () => ({
  apiConfigured: vi.fn(() => false),
  fetchGames: vi.fn(),
  getApiUrl: vi.fn(() => ''),
  login: vi.fn(),
  logout: vi.fn(),
  patchGame: vi.fn(),
  setApiUrl: vi.fn(),
}));

import {
  computeEdits,
  effGame,
  filterGames,
  gameTitle,
  groupByLetter,
  hasEdits,
  metaLine,
  navLetters,
  notesText,
  sectionLetter,
  starsText,
} from '../assets/js/games.js';

const JOGO_BASE = {
  id: 1,
  title: 'Zelda: A Link to the Past',
  title_pt: 'Zelda: Um Link para o Passado',
  year: 1992,
  platform: 'Super Nintendo',
};

describe('gameTitle', () => {
  it('em pt-br usa title_pt quando existe', () => {
    expect(gameTitle(JOGO_BASE, 'pt-br')).toBe('Zelda: Um Link para o Passado');
  });

  it('em en usa o título original', () => {
    expect(gameTitle(JOGO_BASE, 'en')).toBe('Zelda: A Link to the Past');
  });

  it('sem title_pt devolve o título original nas duas línguas', () => {
    const jogo = { title: 'Okami' };
    expect(gameTitle(jogo, 'pt-br')).toBe('Okami');
    expect(gameTitle(jogo, 'en')).toBe('Okami');
  });
});

describe('sectionLetter', () => {
  it('aparado: espaço no início cai na letra do título', () => {
    expect(sectionLetter(' zelda')).toBe('Z');
  });

  it('acento removido por NFD', () => {
    expect(sectionLetter('Árvore')).toBe('A');
    expect(sectionLetter('élan')).toBe('E');
    // COMPORTAMENTO ATUAL: NFD decompõe ñ e Ç, então caem em N e C
    expect(sectionLetter('ñandú')).toBe('N');
    expect(sectionLetter('Ç')).toBe('C');
  });

  it('dígito vira seção numérica', () => {
    expect(sectionLetter('3D Pinball')).toBe('3');
  });

  it('fora de A-Z/0-9 cai em #', () => {
    expect(sectionLetter('!Exclamação')).toBe('#');
    expect(sectionLetter('Ж')).toBe('#');
    expect(sectionLetter('🚀 Zelda')).toBe('#');
  });

  it('vazio e null caem em #', () => {
    expect(sectionLetter('')).toBe('#');
    expect(sectionLetter(null)).toBe('#');
  });
});

describe('metaLine', () => {
  it('ano e plataforma, nessa ordem', () => {
    expect(metaLine(JOGO_BASE)).toEqual([1992, 'Super Nintendo']);
  });

  it('só com ano', () => {
    expect(metaLine({ title: 'X', year: 2000, platform: null })).toEqual([2000]);
  });

  it('só com plataforma', () => {
    expect(metaLine({ title: 'X', year: null, platform: 'PC' })).toEqual(['PC']);
  });

  it('sem nada devolve array vazio', () => {
    expect(metaLine({ title: 'X' })).toEqual([]);
  });
});

describe('effGame', () => {
  it('sem edição devolve a MESMA referência', () => {
    const edits = new Map();
    expect(effGame(JOGO_BASE, edits)).toBe(JOGO_BASE);
  });

  it('com edição sobrescreve os campos editados e preserva o resto', () => {
    const edits = new Map([['Zelda: A Link to the Past', { rating: 5 }]]);
    const eff = effGame(JOGO_BASE, edits);
    expect(eff).not.toBe(JOGO_BASE);
    expect(eff.rating).toBe(5);
    expect(eff.year).toBe(1992);
    expect(JOGO_BASE.rating).toBeUndefined(); /* original não é mutado */
  });
});

describe('hasEdits', () => {
  it('usa o título ORIGINAL, não o title_pt', () => {
    const porTituloOriginal = new Map([['Zelda: A Link to the Past', { rating: 5 }]]);
    expect(hasEdits(JOGO_BASE, porTituloOriginal)).toBe(true);

    const porTitlePt = new Map([['Zelda: Um Link para o Passado', { rating: 5 }]]);
    expect(hasEdits(JOGO_BASE, porTitlePt)).toBe(false);
  });
});

describe('filterGames', () => {
  const jogos = [
    { title: 'Pokémon Emerald' },
    { title: 'Zelda: A Link to the Past' },
    { title: 'bioshock' },
  ];
  const titleOf = (g) => g.title;

  it('busca vazia, só espaços e null devolvem a MESMA referência', () => {
    expect(filterGames(jogos, '', titleOf)).toBe(jogos);
    expect(filterGames(jogos, '   ', titleOf)).toBe(jogos);
    expect(filterGames(jogos, null, titleOf)).toBe(jogos);
  });

  it('ignora caixa', () => {
    expect(filterGames(jogos, 'ZELDA', titleOf)).toEqual([jogos[1]]);
    expect(filterGames(jogos, 'BIOSHOCK', titleOf)).toEqual([jogos[2]]);
  });

  it('COMPORTAMENTO ATUAL: acento NÃO é ignorado (pokemon ≠ Pokémon)', () => {
    expect(filterGames(jogos, 'pokemon', titleOf)).toEqual([]);
    expect(filterGames(jogos, 'pokémon', titleOf)).toEqual([jogos[0]]);
  });
});

describe('groupByLetter', () => {
  const jogos = [
    { title: 'Zelda II' },
    { title: 'Bioshock' },
    { title: '1942' },
    { title: 'Área 51' },
    { title: '!Exclamação' },
    { title: 'Chrono Trigger' },
  ];
  const titleOf = (g) => g.title;

  it('agrupa por letra, ordena dentro do grupo (pt-br) e as seções entre si', () => {
    const grupos = groupByLetter(jogos, titleOf);
    expect(grupos.map(([letra]) => letra)).toEqual(['#', '1', 'A', 'B', 'C', 'Z']);
    expect(grupos.map(([, gs]) => gs.map(titleOf))).toEqual([
      ['!Exclamação'],
      ['1942'],
      ['Área 51'],
      ['Bioshock'],
      ['Chrono Trigger'],
      ['Zelda II'],
    ]);
  });

  it('ordem interna usa localeCompare pt-br (Zelda II antes de Zelda: A Link...)', () => {
    const grupo = groupByLetter(
      [{ title: 'Zelda: A Link to the Past' }, { title: 'Zelda II' }],
      titleOf
    );
    expect(grupo[0][1].map(titleOf)).toEqual(['Zelda II', 'Zelda: A Link to the Past']);
  });
});

describe('navLetters', () => {
  it('devolve o Set das letras presentes, sem repetição', () => {
    const letras = navLetters(
      [{ title: 'A' }, { title: 'b' }, { title: 'Área 51' }, { title: '!x' }],
      (g) => g.title
    );
    expect(letras).toBeInstanceOf(Set);
    expect([...letras].sort()).toEqual(['#', 'A', 'B']);
  });

  it('segue o título EXIBIDO (titleOf), não o title bruto', () => {
    const jogos = [
      { title: 'The Witcher', title_pt: 'O Bruxo' },
      { title: 'Alpha', title_pt: 'Zeta' },
    ];
    const pt = navLetters(jogos, (g) => gameTitle(g, 'pt-br'));
    expect([...pt].sort()).toEqual(['O', 'Z']);
    const en = navLetters(jogos, (g) => gameTitle(g, 'en'));
    expect([...en].sort()).toEqual(['A', 'T']);
  });
});

describe('starsText', () => {
  it('0 → cinco vazias', () => {
    expect(starsText(0)).toBe('☆☆☆☆☆');
  });

  it('1 → uma cheia e quatro vazias', () => {
    expect(starsText(1)).toBe('★☆☆☆☆');
  });

  it('3 → três cheias e duas vazias', () => {
    expect(starsText(3)).toBe('★★★☆☆');
  });

  it('5 → cinco cheias', () => {
    expect(starsText(5)).toBe('★★★★★');
  });

  /* COMPORTAMENTO ATUAL: '★'.repeat(undefined) === '' e '☆'.repeat(NaN) === '' */
  it('undefined → string vazia (repeat trata como 0)', () => {
    expect(starsText(undefined)).toBe('');
  });

  /* COMPORTAMENTO ATUAL: repeat com número negativo lança RangeError */
  it('negativo lança RangeError', () => {
    expect(() => starsText(-1)).toThrow(RangeError);
  });
});

/* ---------- estrutura do card montado pelo main.js (jsdom) ---------- */

const raizRepo = join(dirname(fileURLToPath(import.meta.url)), '..');

/* Jogo COM rating e SEM meta/sub: com dados reais não existe (todas as
   linhas têm ano/plataforma ou sublinha), então o selo "missing" nele só
   aparece se a condição do selo estiver errada (ex.: ignorar o rating). */
const JOGO_SEM_META = {
  id: 1,
  title: 'Jogo de Teste',
  year: null,
  platform: null,
  engine: null,
  company: null,
  genre: null,
  mode: null,
  rating: 3,
  review: null,
};

describe('estrutura do card montado pelo main.js', () => {
  it('capa antes do body, sem selo missing com nota e Espaço com preventDefault', async () => {
    const html = readFileSync(join(raizRepo, 'index.html'), 'utf8');
    const domIndex = new JSDOM(html);
    domIndex.window.document.querySelectorAll('script').forEach((s) => s.remove());
    document.body.innerHTML = domIndex.window.document.body.innerHTML;
    domIndex.window.close();
    localStorage.clear();
    localStorage.setItem('lang', 'pt-br');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ games: [structuredClone(JOGO_SEM_META)] }),
      }))
    );
    try {
      await import('../assets/js/main.js');
      for (let i = 0; i < 10; i++) await Promise.resolve();

      const li = document.querySelector('#game-list .game-item');
      expect(li).not.toBeNull();
      /* capa anexada ao li ANTES do body (ordem no DOM) */
      expect(li.children[0].className).toBe('cover');
      expect(li.children[1].className).toBe('game-body');
      /* rating presente e NENHUM selo missing */
      expect(li.querySelector('.rating')?.textContent).toBe('★★★☆☆');
      expect(li.querySelector('.missing')).toBeNull();

      /* Espaço abre o modal E chama preventDefault */
      const ev = new KeyboardEvent('keydown', { key: ' ', cancelable: true, bubbles: true });
      li.dispatchEvent(ev);
      expect(ev.defaultPrevented).toBe(true);
      expect(document.getElementById('game-modal')).not.toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('atributos e classes do card montado pelo main.js', () => {
  /* Matriz de jogos sintéticos (rating/review) e uma edição local no
     'Jogo Neutro' (chave das edições = título ORIGINAL). Cobre:
     tabindex="0", .missing filho direto do .title-row depois do .title,
     has-review só por review e edited só com edição. */
  const CASOS = [
    { titulo: 'Só Rating', rating: 4, review: null },
    { titulo: 'Só Review', rating: null, review: 'bom', year: 2000 },
    { titulo: 'Nota e Review', rating: 5, review: 'ótimo', platform: 'PC' },
    { titulo: 'Jogo Neutro', rating: null, review: null },
    { titulo: 'Jogo Vazio', rating: null, review: null },
  ];

  function jogoSintetico(c, id) {
    return {
      id,
      title: c.titulo,
      year: c.year ?? null,
      platform: c.platform ?? null,
      engine: null,
      company: null,
      genre: null,
      mode: null,
      rating: c.rating,
      review: c.review,
    };
  }

  function liDo(titulo) {
    const li = [...document.querySelectorAll('#game-list .game-item')].find(
      (el) => el.querySelector('.title')?.textContent === titulo
    );
    expect(li, `card não renderizado: ${titulo}`).toBeTruthy();
    return li;
  }

  it('tabindex="0"; .missing dentro do .title-row; matrizes has-review e edited', async () => {
    const html = readFileSync(join(raizRepo, 'index.html'), 'utf8');
    const domIndex = new JSDOM(html);
    domIndex.window.document.querySelectorAll('script').forEach((s) => s.remove());
    document.body.innerHTML = domIndex.window.document.body.innerHTML;
    domIndex.window.close();
    localStorage.clear();
    localStorage.setItem('lang', 'pt-br');
    localStorage.setItem(
      'edits-jogos',
      JSON.stringify([['Jogo Neutro', { rating: null, review: null }]])
    );
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ games: CASOS.map(jogoSintetico) }),
      }))
    );
    try {
      vi.resetModules(); /* o 1º teste jsdom já importou o main.js */
      await import('../assets/js/main.js');
      for (let i = 0; i < 10; i++) await Promise.resolve();

      /* tabIndex: todo card é alcançável por Tab */
      for (const c of CASOS) {
        expect(liDo(c.titulo).getAttribute('tabindex')).toBe('0');
      }

      /* .missing é filho DIRETO do .title-row e vem depois do .title
         (o 'Jogo Vazio' é o único sem rating, meta, sub e edição) */
      const vazio = liDo('Jogo Vazio');
      const miss = vazio.querySelector('.missing');
      expect(miss).not.toBeNull();
      expect(miss.parentElement).toBe(vazio.querySelector('.title-row'));
      expect(miss.previousElementSibling?.className).toBe('title');
      for (const c of CASOS.filter((x) => x.titulo !== 'Jogo Vazio')) {
        expect(liDo(c.titulo).querySelector('.missing')).toBeNull();
      }

      /* has-review: só quando há review (rating sozinho NÃO conta) */
      expect(liDo('Só Rating').classList.contains('has-review')).toBe(false);
      expect(liDo('Só Review').classList.contains('has-review')).toBe(true);
      expect(liDo('Nota e Review').classList.contains('has-review')).toBe(true);
      expect(liDo('Jogo Neutro').classList.contains('has-review')).toBe(false);
      expect(liDo('Jogo Vazio').classList.contains('has-review')).toBe(false);

      /* edited: só o jogo com edição local */
      expect(liDo('Jogo Neutro').classList.contains('edited')).toBe(true);
      for (const c of CASOS.filter((x) => x.titulo !== 'Jogo Neutro')) {
        expect(liDo(c.titulo).classList.contains('edited')).toBe(false);
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('computeEdits (regra do botão salvar, extraída do openModal)', () => {
  const jogo = { title: 'Jogo X', rating: 3, review: 'bom' };

  it('modo API: nota igual e review igual → edição vazia', () => {
    expect(computeEdits(jogo, 3, 'bom', true)).toEqual({});
  });

  it('modo API: nota alterada → só o rating novo', () => {
    expect(computeEdits(jogo, 4, 'bom', true)).toEqual({ rating: 4 });
  });

  it('modo API: nota apagada (null) vai no corpo do PATCH', () => {
    expect(computeEdits(jogo, null, 'bom', true)).toEqual({ rating: null });
  });

  it('modo API: review só com espaços é aparada e LIMPA (null)', () => {
    expect(computeEdits(jogo, 3, '   ', true)).toEqual({ review: null });
  });

  it('modo API: review alterada → texto aparado', () => {
    expect(computeEdits(jogo, 3, '  ótimo  ', true)).toEqual({ review: 'ótimo' });
  });

  it('modo API: nota e review alterados juntos', () => {
    expect(computeEdits(jogo, 5, 'novo', true)).toEqual({ rating: 5, review: 'novo' });
  });

  it('modo API: jogo sem review e texto vazio → nada a salvar', () => {
    expect(computeEdits({ title: 'Y', rating: 3, review: null }, 3, '', true)).toEqual({});
  });

  it('modo API: review null para texto vazio quando o jogo tinha review', () => {
    expect(computeEdits(jogo, 3, '', true)).toEqual({ review: null });
  });

  it('modo local: rating só entra se preenchido (não grava 0 nem null); review do textarea entra', () => {
    expect(computeEdits(jogo, null, 'bom', false)).toEqual({ review: 'bom' });
    expect(computeEdits(jogo, 0, 'bom', false)).toEqual({ review: 'bom' });
    expect(computeEdits(jogo, null, '   ', false)).toEqual({});
  });

  it('modo local: review só com espaços não é gravada', () => {
    expect(computeEdits(jogo, null, '   ', false)).toEqual({});
  });

  it('modo local: review preenchida é aparada', () => {
    expect(computeEdits(jogo, 4, '  x  ', false)).toEqual({ rating: 4, review: 'x' });
  });
});

describe('notesText (texto do botão copiar notas, extraído do openModal)', () => {
  it('sem edições → (nenhuma nota salva)', () => {
    expect(notesText([{ title: 'A' }], new Map())).toBe('(nenhuma nota salva)');
  });

  it('só nota', () => {
    const edits = new Map([['A', { rating: 4 }]]);
    expect(notesText([{ title: 'A' }], edits)).toBe('A — nota: 4 estrela(s)');
  });

  it('só review', () => {
    const edits = new Map([['A', { review: 'bom' }]]);
    expect(notesText([{ title: 'A' }], edits)).toBe('A — review: bom');
  });

  it('nota + review, separados por " — "', () => {
    const edits = new Map([['A', { rating: 4, review: 'bom' }]]);
    expect(notesText([{ title: 'A' }], edits)).toBe('A — nota: 4 estrela(s) — review: bom');
  });

  it('campos extras entram como "campos: k: v; …" (sem rating/review)', () => {
    const edits = new Map([['A', { year: 1999, platform: 'PC' }]]);
    expect(notesText([{ title: 'A' }], edits)).toBe('A — campos: year: 1999; platform: PC');
  });

  it('vários jogos, separados por linha em branco; jogo sem edição ignorado', () => {
    const edits = new Map([
      ['A', { rating: 2 }],
      ['B', { review: 'x' }],
      ['C', { rating: 5 }] /* C não está na lista de jogos */,
    ]);
    const jogos = [{ title: 'A' }, { title: 'B' }];
    expect(notesText(jogos, edits)).toBe('A — nota: 2 estrela(s)\n\nB — review: x');
  });

  it('rating 0 e review vazia não geram bits (linha só com o título)', () => {
    const edits = new Map([['A', { rating: 0, review: '' }]]);
    expect(notesText([{ title: 'A' }], edits)).toBe('A — ');
  });
});

describe('modal montado pelo main.js (jsdom)', () => {
  const JOGO = {
    id: 1,
    title: 'Jogo de Teste',
    year: 1999,
    platform: null,
    engine: null,
    company: null,
    genre: null,
    mode: null,
    rating: null,
    review: null,
  };

  /* Monta o DOM, configura os mocks do db.js e importa o main.js. */
  async function montarModal({ api = false, edits = [], jogos = null } = {}) {
    const lista = jogos ?? [JOGO];
    const html = readFileSync(join(raizRepo, 'index.html'), 'utf8');
    const domIndex = new JSDOM(html);
    domIndex.window.document.querySelectorAll('script').forEach((s) => s.remove());
    document.body.innerHTML = domIndex.window.document.body.innerHTML;
    domIndex.window.close();
    localStorage.clear();
    localStorage.setItem('lang', 'pt-br');
    if (edits.length) localStorage.setItem('edits-jogos', JSON.stringify(edits));
    const db = await import('../assets/js/db.js');
    db.apiConfigured.mockReturnValue(api);
    db.getApiUrl.mockReturnValue(api ? 'https://api.exemplo.dev' : '');
    db.fetchGames.mockResolvedValue(structuredClone(lista));
    db.patchGame.mockImplementation(async (id, ed) => ({
      ...lista.find((g) => g.id === id),
      ...ed,
    }));
    if (edits.length) vi.stubGlobal('confirm', () => false);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => ({ games: structuredClone(lista) }) }))
    );
    vi.resetModules(); /* cada teste recarrega o main.js do zero */
    await import('../assets/js/main.js');
    for (let i = 0; i < 10; i++) await Promise.resolve();
    return db;
  }

  function abrirCard() {
    const li = document.querySelector('#game-list .game-item');
    expect(li).toBeTruthy();
    li.click();
    const modal = document.getElementById('game-modal');
    expect(modal).not.toBeNull();
    return modal;
  }

  it('textarea vem ANTES do contador no panel (ordem no DOM)', async () => {
    try {
      await montarModal();
      const modal = abrirCard();
      const textarea = modal.querySelector('textarea');
      const contador = modal.querySelector('.review-count');
      expect(textarea.nextElementSibling).toBe(contador);
      expect(contador.previousElementSibling).toBe(textarea);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('flash do botão salvar volta ao texto original em 1200 ms', async () => {
    try {
      await montarModal();
      const modal = abrirCard();
      const saveBtn = modal.querySelector('.btn-neon');
      const textoOriginal = saveBtn.textContent;
      modal.querySelectorAll('.star')[4].click(); /* nota 5 */
      vi.useFakeTimers();
      saveBtn.click();
      const textoSalvo = saveBtn.textContent;
      expect(textoSalvo).not.toBe(textoOriginal);
      vi.advanceTimersByTime(1199);
      expect(saveBtn.textContent).toBe(textoSalvo);
      vi.advanceTimersByTime(1);
      expect(saveBtn.textContent).toBe(textoOriginal);
      vi.useRealTimers();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('API: após salvar com sucesso a edição local do jogo sai do EDITS', async () => {
    try {
      const db = await montarModal({ api: true, edits: [['Jogo de Teste', { rating: 4 }]] });
      const modal = abrirCard();
      modal.querySelectorAll('.star')[4].click(); /* muda a nota para 5 */
      modal.querySelector('.btn-neon').click();
      for (let i = 0; i < 10; i++) await Promise.resolve();

      expect(db.patchGame).toHaveBeenCalledWith(1, { rating: 5 });
      const edits = JSON.parse(localStorage.getItem('edits-jogos'));
      expect(edits).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('comportamento do modal montado pelo main.js (jsdom)', () => {
  const JOGO = {
    id: 1,
    title: 'Jogo de Teste',
    year: 1999,
    platform: null,
    engine: null,
    company: null,
    genre: null,
    mode: null,
    rating: null,
    review: null,
  };

  async function montarModal({ api = false, jogos = null } = {}) {
    const lista = jogos ?? [JOGO];
    const html = readFileSync(join(raizRepo, 'index.html'), 'utf8');
    const domIndex = new JSDOM(html);
    domIndex.window.document.querySelectorAll('script').forEach((s) => s.remove());
    document.body.innerHTML = domIndex.window.document.body.innerHTML;
    domIndex.window.close();
    localStorage.clear();
    localStorage.setItem('lang', 'pt-br');
    const db = await import('../assets/js/db.js');
    db.apiConfigured.mockReturnValue(api);
    db.getApiUrl.mockReturnValue(api ? 'https://api.exemplo.dev' : '');
    db.fetchGames.mockResolvedValue(structuredClone(lista));
    db.patchGame.mockImplementation(async (id, ed) => ({
      ...lista.find((g) => g.id === id),
      ...ed,
    }));
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => ({ games: structuredClone(lista) }) }))
    );
    vi.resetModules(); /* cada teste recarrega o main.js do zero */
    await import('../assets/js/main.js');
    for (let i = 0; i < 10; i++) await Promise.resolve();
    return db;
  }

  function abrirCard(indice = 0) {
    const li = document.querySelectorAll('#game-list .game-item')[indice];
    expect(li).toBeTruthy();
    li.click();
    return document.getElementById('game-modal');
  }

  it('API: falha do PATCH mostra o erro no botão e volta ao normal em exatamente 1800 ms', async () => {
    try {
      const db = await montarModal({ api: true });
      db.patchGame.mockRejectedValue(new Error('conexão recusada'));
      const modal = abrirCard();
      const saveBtn = modal.querySelector('.btn-neon');
      const textoOriginal = saveBtn.textContent;
      modal.querySelectorAll('.star')[4].click(); /* nota 5 → ed não vazio */
      vi.useFakeTimers();
      saveBtn.click();
      for (let i = 0; i < 10; i++) await Promise.resolve();
      const textoFalha = saveBtn.textContent;
      expect(textoFalha).not.toBe(textoOriginal);
      vi.advanceTimersByTime(1799);
      expect(saveBtn.textContent).toBe(textoFalha);
      vi.advanceTimersByTime(1);
      expect(saveBtn.textContent).toBe(textoOriginal);
      vi.useRealTimers();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('copiar com clipboard ok mostra "copiado" por exatamente 1200 ms', async () => {
    try {
      await montarModal();
      const modal = abrirCard();
      const copyBtn = modal.querySelector('.btn-ghost');
      const textoOriginal = copyBtn.textContent;
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: vi.fn().mockResolvedValue(undefined) },
        configurable: true,
      });
      vi.useFakeTimers();
      copyBtn.click();
      for (let i = 0; i < 10; i++) await Promise.resolve();
      const textoCopiado = copyBtn.textContent;
      expect(textoCopiado).not.toBe(textoOriginal);
      vi.advanceTimersByTime(1199);
      expect(copyBtn.textContent).toBe(textoCopiado);
      vi.advanceTimersByTime(1);
      expect(copyBtn.textContent).toBe(textoOriginal);
      vi.useRealTimers();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('API: botão fica desabilitado durante o PATCH pendente e volta após o sucesso', async () => {
    try {
      const db = await montarModal({ api: true });
      let resolver;
      db.patchGame.mockImplementation(
        (id, ed) =>
          new Promise((res) => {
            resolver = () => res({ ...JOGO, ...ed });
          })
      );
      const modal = abrirCard();
      const saveBtn = modal.querySelector('.btn-neon');
      modal.querySelectorAll('.star')[4].click(); /* nota 5 → ed não vazio */
      saveBtn.click();
      for (let i = 0; i < 10; i++) await Promise.resolve();
      expect(saveBtn.disabled).toBe(true);
      resolver();
      for (let i = 0; i < 10; i++) await Promise.resolve();
      expect(saveBtn.disabled).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('abrir outro jogo com modal aberto deixa exatamente UM #game-modal (o do 2º)', async () => {
    try {
      await montarModal({ jogos: [JOGO, { ...JOGO, id: 2, title: 'Segundo Jogo' }] });
      abrirCard(0);
      expect(document.querySelectorAll('#game-modal').length).toBe(1);
      abrirCard(1);
      const modais = document.querySelectorAll('#game-modal');
      expect(modais.length).toBe(1);
      expect(modais[0].querySelector('h2').textContent).toBe('Segundo Jogo');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
