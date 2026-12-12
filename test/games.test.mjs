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
  effGame,
  filterGames,
  gameTitle,
  groupByLetter,
  hasEdits,
  metaLine,
  navLetters,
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
