/* Infra compartilhada dos testes de caracterização do frontend (main.js).
   Monta o DOM com o <body> real do index.html, mocks do db.js e fetch global.
   Este diretório é o único com jsdom (via docblock nos arquivos de teste). */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { vi } from 'vitest';

const raizRepo = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

const URL_API = 'https://lista-api.eduardosfragoso.workers.dev';

/** <body> real do index.html do repositório, sem as tags <script>.
    A extração é feita pelo jsdom (parse de verdade, sem regex sobre HTML). */
export function corpoDoIndex() {
  const html = readFileSync(join(raizRepo, 'index.html'), 'utf8');
  const dom = new JSDOM(html);
  dom.window.document.querySelectorAll('script').forEach((s) => s.remove());
  const corpo = dom.window.document.body.innerHTML;
  dom.window.close();
  return corpo;
}

/* Fixture pequena (10 jogos): letras variadas, acento, título com title_pt,
   jogo sem engine, com e sem rating/review. A ordem NÃO é alfabética de
   propósito — o render agrupa por seção e ordena dentro de cada grupo. */
export const JOGOS = [
  {
    id: 9,
    title: 'Super Metroid',
    year: 1994,
    platform: 'Super Nintendo',
    engine: null,
    company: 'Nintendo',
    genre: 'Ação/Aventura',
    mode: '1 jogador',
    rating: null,
    review: null,
  },
  {
    id: 3,
    title: '1942',
    year: 1984,
    platform: 'Arcade',
    engine: null,
    company: 'Capcom',
    genre: "Shoot 'em up",
    mode: '1 jogador',
    rating: null,
    review: null,
  },
  {
    id: 8,
    title: 'Pokémon Emerald',
    title_pt: 'Pokémon Esmeralda',
    year: 2004,
    platform: 'Game Boy Advance',
    engine: null,
    company: 'Game Freak',
    genre: 'RPG',
    mode: '1 jogador',
    rating: null,
    review: null,
  },
  {
    id: 10,
    title: 'Zelda: A Link to the Past',
    title_pt: 'Zelda: Um Link para o Passado',
    year: 1992,
    platform: 'Super Nintendo',
    engine: null,
    company: 'Nintendo',
    genre: 'Ação/Aventura',
    mode: '1 jogador',
    rating: 5,
    review: 'clássico absoluto',
  },
  {
    id: 4,
    title: 'Bioshock',
    year: 2007,
    platform: 'PC',
    engine: 'Unreal Engine 3',
    company: '2K Boston',
    genre: 'FPS',
    mode: '1 jogador',
    rating: null,
    review: null,
  },
  {
    id: 5,
    title: 'Chrono Trigger',
    year: 1995,
    platform: 'Super Nintendo',
    engine: null,
    company: 'Square',
    genre: 'RPG',
    mode: '1 jogador',
    rating: 4,
    review: 'ótimo',
  },
  {
    id: 6,
    title: 'Diablo II',
    year: 2000,
    platform: 'PC',
    engine: null,
    company: 'Blizzard',
    genre: 'ARPG',
    mode: 'multijogador',
    rating: null,
    review: null,
  },
  {
    id: 7,
    title: 'Metroid Prime',
    year: 2002,
    platform: 'GameCube',
    engine: null,
    company: 'Retro Studios',
    genre: 'FPS',
    mode: '1 jogador',
    rating: null,
    review: null,
  },
  {
    id: 11,
    title: 'Metroid Fusion',
    year: 2002,
    platform: 'Game Boy Advance',
    engine: null,
    company: 'Nintendo',
    genre: 'Ação/Aventura',
    mode: '1 jogador',
    rating: null,
    review: null,
  },
  {
    id: 12,
    title: 'Área 51',
    year: 2005,
    platform: 'PlayStation 2',
    engine: null,
    company: 'Midway',
    genre: 'FPS',
    mode: 'multijogador',
    rating: 3,
    review: null,
  },
  {
    id: 13,
    title: 'Okami',
    year: null,
    platform: null,
    engine: null,
    company: null,
    genre: null,
    mode: null,
    rating: null,
    review: null,
  },
];

/* Ordem esperada no render pt-br: seções '1' < 'A' < ... (localeCompare),
   dentro de cada seção localeCompare 'pt-br'. */
export const ORDEM_PT_BR = [
  '1942',
  'Área 51',
  'Bioshock',
  'Chrono Trigger',
  'Diablo II',
  'Metroid Fusion',
  'Metroid Prime',
  'Okami',
  'Pokémon Esmeralda',
  'Super Metroid',
  'Zelda: Um Link para o Passado',
];

/**
 * Prepara um teste: DOM real, localStorage limpo, módulos reiniciados,
 * mocks do db.js configuráveis e fetch global para data/games.json.
 * Chamar ANTES de importar o main.js (o módulo roda efeitos ao carregar).
 */
export async function preparar({ api = false, jogos = JOGOS } = {}) {
  document.body.innerHTML = corpoDoIndex();
  localStorage.clear();
  vi.resetModules();
  vi.clearAllMocks(); /* limpa chamadas acumuladas de testes anteriores */
  /* cópia da fixture: o main.js muta os objetos de GAMES ao aplicar o patch
     (Object.assign(game, updated)) — sem a cópia, um teste suja o outro. */
  const jogosDaRodada = structuredClone(jogos);
  const db = await import('../../../assets/js/db.js');
  vi.mocked(db.apiConfigured).mockReturnValue(api);
  vi.mocked(db.getApiUrl).mockReturnValue(api ? URL_API : '');
  vi.mocked(db.fetchGames).mockResolvedValue(jogosDaRodada);
  vi.mocked(db.login).mockResolvedValue(undefined);
  vi.mocked(db.logout).mockResolvedValue(undefined);
  vi.mocked(db.patchGame).mockImplementation(async (id, ed) => ({
    ...(jogosDaRodada.find((g) => g.id === id) ?? { id }),
    ...ed,
  }));
  vi.mocked(db.setApiUrl).mockReturnValue(undefined);
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, json: async () => ({ games: jogosDaRodada }) }))
  );
  return db;
}

/** Importa o main.js (boot: applyI18n + renderList + loadGames) e aguarda as microtasks. */
export async function importarMain() {
  await import('../../../assets/js/main.js');
  await esvaziarMicrotasks();
}

/** Roda as microtasks pendentes (mocks resolvem de imediato). */
export async function esvaziarMicrotasks() {
  for (let i = 0; i < 10; i++) await Promise.resolve();
}

/** Clica no card do jogo pelo título exibido e devolve o overlay do modal. */
export function abrirModal(titulo) {
  const li = [...document.querySelectorAll('#game-list .game-item')].find(
    (el) => el.querySelector('.title')?.textContent === titulo
  );
  if (!li) throw new Error(`jogo não renderizado: ${titulo}`);
  li.click();
  return document.getElementById('game-modal');
}

/** Stub do navigator.clipboard (jsdom não tem). */
export function stubClipboard() {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText },
    configurable: true,
  });
  return writeText;
}

/** Edita o campo de busca e dispara o evento 'input' (é assim que o main.js escuta). */
export function buscar(texto) {
  const busca = document.querySelector('#search');
  busca.value = texto;
  busca.dispatchEvent(new Event('input'));
}

/** Títulos exibidos na lista, na ordem renderizada. */
export function titulosNaLista() {
  return [...document.querySelectorAll('#game-list .game-item .title')].map((el) => el.textContent);
}
