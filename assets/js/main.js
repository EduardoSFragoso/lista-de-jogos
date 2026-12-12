/* ============================================================
   Lista de Jogos — render + i18n PT-BR/EN
   Os dados vêm da API (Worker + Neon/PostgreSQL) quando serve
   de ⚙, com fallback local: data/games.json + 'edits-jogos'
   no localStorage. Com API configurada, cada SALVA vai direto
   no banco (db.js); sem API, fica pendente em local.
   ============================================================ */

import { apiConfigured, fetchGames, getApiUrl, login, logout, patchGame, setApiUrl } from './db.js';
import { I18N } from './i18n.js';
import {
  computeEdits,
  effGame as effGameComEdits,
  filterGames,
  gameTitle as titleFor,
  groupByLetter,
  hasEdits as temEdits,
  metaLine as metaDe,
  navLetters,
  notesText,
  starsText,
} from './games.js';

/** Limite do review — igual ao whitelist do Worker (worker/src/index.js). */
const MAX_REVIEW = 4000;

let LANG = localStorage.getItem('lang') || 'pt-br';
let GAMES = [];
/* API configurada ficou indisponível e o fallback estático assumiu a lista */
let apiOffline = false;

const $ = (sel) => document.querySelector(sel);

/* ---------- i18n ---------- */

function applyI18n() {
  const dict = I18N[LANG];
  document.documentElement.lang = LANG;
  document.title = dict.pageTitle;
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    if (typeof dict[el.dataset.i18n] === 'string') el.textContent = dict[el.dataset.i18n];
  });
  document.querySelectorAll('[data-i18n-content]').forEach((el) => {
    const key = el.dataset.i18nContent;
    if (typeof dict[key] === 'string') el.setAttribute('content', dict[key]);
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    const key = el.dataset.i18nPlaceholder;
    if (typeof dict[key] === 'string') el.setAttribute('placeholder', dict[key]);
  });
  $('#lang-toggle').textContent = LANG === 'pt-br' ? 'EN' : 'PT-BR';
  updateModeBadge();
}

/* ---------- badge de modo (API vs local) ---------- */

function updateModeBadge() {
  const badge = $('#mode-badge');
  if (!badge) return;
  const dict = I18N[LANG];
  /* API configurada e fora do ar (fallback estático assumiu) → aviso visível */
  badge.hidden = apiConfigured() && !apiOffline;
  badge.textContent = apiOffline ? dict.apiOffline : dict.modeLocal;
  badge.title = dict.modeLocalTitle;
}

/* ---------- edições locais (nota, review, correções) ---------- */

const EDITS_KEY = 'edits-jogos';
/* migra do formato antigo (notas-jogos) se existir */
const EDITS = new Map(
  JSON.parse(localStorage.getItem(EDITS_KEY) || localStorage.getItem('notas-jogos') || '[]')
);

function persistEdits() {
  localStorage.setItem(EDITS_KEY, JSON.stringify([...EDITS]));
}

/* wrappers finos: a lógica pura mora em games.js (prova por equivalência
   de DOM e testes de caracterização); o estado (EDITS, LANG) fica aqui. */
function effGame(game) {
  return effGameComEdits(game, EDITS);
}

function hasEdits(game) {
  return temEdits(game, EDITS);
}

/* ---------- i18n helpers de render ---------- */

function gameTitle(game) {
  return titleFor(game, LANG);
}

function metaLine(game) {
  return metaDe(game);
}

/* linha secundária: gênero · empresa · engine · modo (com tooltip da legenda) */
const SUB_SEGMENTS = ['Genre', 'Company', 'Engine', 'Mode'];

function renderSubLine(body, game, pre) {
  const dict = I18N[LANG];
  const subLine = document.createElement('span');
  subLine.className = 'sub';
  let first = true;
  if (pre && pre.length) {
    const preSpan = document.createElement('span');
    preSpan.className = 'sub-meta';
    preSpan.textContent = pre.join(' · ');
    subLine.appendChild(preSpan);
    first = false;
  }
  SUB_SEGMENTS.forEach((seg) => {
    const key = seg.toLowerCase();
    if (!game[key]) return;
    if (!first) subLine.append(' · ');
    first = false;
    const segSpan = document.createElement('span');
    segSpan.title = dict[`label${seg}`];
    segSpan.textContent = game[key];
    subLine.appendChild(segSpan);
  });
  if (first) return null;
  body.appendChild(subLine);
  return subLine;
}

/* ---------- seções por letra + índice A-Z ---------- */

function renderLetterNav() {
  const dict = I18N[LANG];
  const nav = $('#letter-nav');
  nav.innerHTML = '';
  const letters = navLetters(GAMES, gameTitle);
  for (const code of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')) {
    if (letters.has(code)) {
      const a = document.createElement('a');
      a.href = `#sec-${code.toLowerCase()}`;
      a.textContent = code;
      nav.appendChild(a);
    } else {
      const s = document.createElement('span');
      s.textContent = code;
      s.className = 'off';
      nav.appendChild(s);
    }
  }
  nav.setAttribute('aria-label', dict.title);
}

/* ---------- modal (detalhes + edição + config GitHub) ---------- */

function closeModals() {
  document.getElementById('game-modal')?.remove();
  document.getElementById('config-modal')?.remove();
}

/* Capa estática: assets/covers/<id>.jpg|.png|.webp e thumb
   assets/covers/thumbs/<id>.webp (cards; cai pro original se não houver).
   Tenta cada candidato com onerror; sem capa nenhuma, remove o <img>. */
function attachCover(img, id, thumb = false) {
  img.loading = 'lazy';
  img.alt = '';
  const originals = ['jpg', 'png', 'webp'].map((ext) => `assets/covers/${id}.${ext}`);
  const chain = thumb ? [`assets/covers/thumbs/${id}.webp`, ...originals] : originals;
  const tryCover = (urls) => {
    if (!urls.length) {
      img.remove();
      return;
    }
    img.src = urls[0];
    img.onerror = () => tryCover(urls.slice(1));
  };
  tryCover(chain);
}

function modalShell(titleText, modalId) {
  const dict = I18N[LANG];
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.id = modalId;

  const panel = document.createElement('div');
  panel.className = 'modal-panel';

  const closeBtn = document.createElement('button');
  closeBtn.className = 'modal-close';
  closeBtn.type = 'button';
  closeBtn.title = dict.close;
  closeBtn.setAttribute('aria-label', dict.close);
  closeBtn.textContent = '×';
  closeBtn.addEventListener('click', closeModals);
  panel.appendChild(closeBtn);

  const h2 = document.createElement('h2');
  h2.textContent = titleText;
  panel.appendChild(h2);

  overlay.appendChild(panel);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeModals();
  });
  document.body.appendChild(overlay);
  return panel;
}

function fieldRowEditable(dict, labelKey, value, onInput) {
  const row = document.createElement('div');
  row.className = 'modal-field';
  const label = document.createElement('span');
  label.className = 'modal-label';
  label.textContent = dict[labelKey];
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'modal-input';
  input.value = value ?? '';
  input.placeholder = '—';
  input.addEventListener('input', () => onInput(input.value.trim()));
  row.append(label, input);
  return row;
}

/** Metadados vêm do banco/repo — exibidos somente-leitura no modal. */
function fieldRowStatic(dict, labelKey, value) {
  const row = fieldRowEditable(dict, labelKey, value, () => {});
  const input = row.querySelector('.modal-input');
  input.readOnly = true;
  input.removeAttribute('placeholder');
  input.tabIndex = -1;
  return row;
}

function openConfig() {
  const dict = I18N[LANG];
  closeModals();
  const panel = modalShell(dict.apiTitle, 'config-modal');

  const tgt = document.createElement('p');
  tgt.className = 'modal-label modal-hint';
  tgt.textContent = dict.apiHint;
  panel.appendChild(tgt);

  const rowUrl = document.createElement('div');
  rowUrl.className = 'modal-field';
  const l1 = document.createElement('span');
  l1.className = 'modal-label';
  l1.textContent = dict.apiLabelUrl;
  const urlInput = document.createElement('input');
  urlInput.type = 'text';
  urlInput.className = 'modal-input';
  urlInput.placeholder = 'https://lista-api.seu-usuario.workers.dev';
  urlInput.value = getApiUrl();
  rowUrl.append(l1, urlInput);
  panel.appendChild(rowUrl);

  const rowToken = document.createElement('div');
  rowToken.className = 'modal-field';
  const l2 = document.createElement('span');
  l2.className = 'modal-label';
  l2.textContent = dict.apiLabelPassword;
  const passInput = document.createElement('input');
  passInput.type = 'password';
  passInput.className = 'modal-input';
  passInput.placeholder = '—';
  rowToken.append(l2, passInput);
  panel.appendChild(rowToken);

  const actions = document.createElement('div');
  actions.className = 'modal-actions';
  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.className = 'btn-neon';
  saveBtn.textContent = dict.apiSave;
  saveBtn.addEventListener('click', async () => {
    saveBtn.disabled = true;
    try {
      await login(urlInput.value, passInput.value);
      passInput.value = '';
      saveBtn.textContent = dict.apiConnected;
      setTimeout(() => {
        closeModals();
        loadGames(); /* recarrega os dados do banco */
      }, 800);
    } catch (err) {
      console.error('[lista-de-jogos] login:', err);
      saveBtn.textContent = dict.connectFailed;
      setTimeout(() => {
        saveBtn.textContent = dict.apiSave;
        saveBtn.disabled = false;
      }, 1800);
    }
  });
  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'btn-ghost';
  clearBtn.textContent = dict.apiClear;
  clearBtn.addEventListener('click', async () => {
    await logout().catch(() => {});
    setApiUrl('');
    urlInput.value = '';
    passInput.value = '';
    loadGames();
  });
  actions.append(saveBtn, clearBtn);
  panel.appendChild(actions);

  urlInput.focus({ preventScroll: true });
}

function openModal(game) {
  const dict = I18N[LANG];
  closeModals();
  const eff = effGame(game);
  const panel = modalShell(gameTitle(eff), 'game-modal');

  /* capa em destaque, versão grande */
  const hero = document.createElement('img');
  hero.className = 'modal-cover';
  attachCover(hero, eff.id);
  panel.appendChild(hero);

  /* metadados: somente-leitura (a avaliação pessoal é o que se edita) */
  panel.appendChild(buildModalFields(eff, dict));

  /* nota por estrelas */
  const ratingPicker = buildRatingPicker(eff, dict);
  panel.appendChild(ratingPicker.label);
  panel.appendChild(ratingPicker.stars);

  /* review */
  const review = buildReviewEditor(eff, dict);
  panel.appendChild(review.label);
  panel.appendChild(review.textarea);
  panel.appendChild(review.counter);

  /* ações */
  const { actions } = buildModalActions(game, dict, ratingPicker.getRating, review.getText);
  panel.appendChild(actions);

  review.textarea.focus({ preventScroll: true });
}

function buildModalActions(game, dict, getRating, getText) {
  const actions = document.createElement('div');
  actions.className = 'modal-actions';
  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.className = 'btn-neon';
  saveBtn.textContent = dict.save;
  saveBtn.addEventListener('click', buildSaveHandler(game, dict, saveBtn, getRating, getText));
  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.className = 'btn-ghost';
  copyBtn.textContent = dict.copyNotes;
  copyBtn.addEventListener('click', buildCopyHandler(dict, copyBtn));
  actions.append(saveBtn, copyBtn);
  return { actions };
}

function buildModalFields(eff, dict) {
  const fields = document.createElement('div');
  fields.className = 'modal-fields';
  [
    ['labelYear', 'year', eff.year],
    ['labelPlatform', 'platform', eff.platform],
    ['labelEngine', 'engine', eff.engine],
    ['labelCompany', 'company', eff.company],
    ['labelGenre', 'genre', eff.genre],
    ['labelMode', 'mode', eff.mode],
  ].forEach(([labelKey, , value]) => {
    fields.appendChild(fieldRowStatic(dict, labelKey, value));
  });
  return fields;
}

function buildRatingPicker(eff, dict) {
  const ratingLabel = document.createElement('p');
  ratingLabel.className = 'modal-label modal-rating-label';
  ratingLabel.textContent = `${dict.labelRating} (${dict.ratingHint})`;

  const stars = document.createElement('div');
  stars.className = 'modal-stars';
  let rating = eff.rating ?? null;
  const starBtns = [];
  for (let i = 1; i <= 5; i++) {
    const star = document.createElement('button');
    star.type = 'button';
    star.className = 'star';
    star.textContent = '★';
    star.addEventListener('click', () => {
      rating = rating === i ? null : i; // clicar de novo apaga a nota
      paintStars();
    });
    starBtns.push(star);
    stars.appendChild(star);
  }
  function paintStars() {
    starBtns.forEach((star, j) => star.classList.toggle('lit', j < (rating || 0)));
  }
  paintStars();
  return { label: ratingLabel, stars, getRating: () => rating };
}

function buildReviewEditor(eff, dict) {
  const reviewLabel = document.createElement('p');
  reviewLabel.className = 'modal-label modal-rating-label';
  reviewLabel.textContent = dict.labelReview;

  const textarea = document.createElement('textarea');
  textarea.className = 'review-answer modal-answer review-detail';
  textarea.placeholder = dict.reviewPlaceholder;
  textarea.maxLength = MAX_REVIEW;
  textarea.value = eff.review || '';

  /* contador de caracteres do review */
  const counter = document.createElement('span');
  counter.className = 'review-count';
  const updateCount = () => {
    counter.textContent = `${textarea.value.length}/${MAX_REVIEW}`;
    counter.classList.toggle('limit', textarea.value.length > MAX_REVIEW - 250);
  };
  textarea.addEventListener('input', updateCount);
  updateCount();
  return { label: reviewLabel, textarea, counter, getText: () => textarea.value };
}

function buildSaveHandler(game, dict, saveBtn, getRating, getText) {
  return async () => {
    const apiMode = apiConfigured();
    /* na API, manda rating/review mesmo para LIMPAR (null) */
    const ed = computeEdits(game, getRating(), getText(), apiMode);
    const flash = (txt) => {
      saveBtn.textContent = txt;
      setTimeout(() => (saveBtn.textContent = dict.save), 1200);
    };
    if (apiConfigured() && Object.keys(ed).length) {
      saveBtn.disabled = true;
      try {
        const updated = await patchGame(game.id, ed);
        Object.assign(game, updated);
        EDITS.delete(game.title); /* já está no banco */
      } catch (err) {
        console.error('[lista-de-jogos] falha na API:', err);
        EDITS.set(game.title, { ...EDITS.get(game.title), ...ed });
        saveBtn.disabled = false;
        saveBtn.textContent = dict.saveFailed;
        const status = $('#status-line');
        if (status) status.textContent = `✖ ${err.message}`;
        setTimeout(() => (saveBtn.textContent = dict.save), 1800);
        renderList($('#search').value);
        return;
      }
      persistEdits();
      saveBtn.disabled = false;
      flash(dict.saved);
    } else {
      if (Object.keys(ed).length) EDITS.set(game.title, ed);
      else EDITS.delete(game.title);
      persistEdits();
      flash(dict.saved);
    }
    renderList($('#search').value);
  };
}

function buildCopyHandler(dict, copyBtn) {
  return () => {
    const text = notesText(GAMES, EDITS);
    navigator.clipboard.writeText(text).then(
      () => {
        copyBtn.textContent = dict.copied;
        setTimeout(() => (copyBtn.textContent = dict.copyNotes), 1200);
      },
      () => prompt('Copie abaixo:', text)
    );
  };
}

/* ---------- render ---------- */

function renderEmptyState(list, dict) {
  const li = document.createElement('li');
  li.className = 'empty-state';
  li.textContent = dict.noResults;
  list.appendChild(li);
  $('#count').textContent = dict.count(0);
}

function buildSectionHeader(letter) {
  const header = document.createElement('li');
  header.className = 'section-header';
  header.id = `sec-${letter.toLowerCase()}`;
  header.textContent = letter;
  return header;
}

/* abre o modal por clique e por teclado (Enter e Espaço com preventDefault) */
function addOpenListeners(li, game) {
  const open = () => openModal(game);
  li.addEventListener('click', open);
  li.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      open();
    }
  });
}

function buildCardBody(game, eff, seq, dict, metaParts) {
  /* vertical: num → título → estrelas → resto */
  const body = document.createElement('div');
  body.className = 'game-body';

  const num = document.createElement('span');
  num.className = 'num';
  num.textContent = String(seq).padStart(3, '0');
  body.appendChild(num);

  /* título + estrelas empilhados (layout vertical) */
  const titleRow = document.createElement('span');
  titleRow.className = 'title-row';
  const title = document.createElement('span');
  title.className = 'title';
  title.textContent = gameTitle(eff);
  titleRow.appendChild(title);

  if (eff.rating) {
    const r = document.createElement('span');
    r.className = 'rating';
    r.textContent = starsText(eff.rating);
    titleRow.appendChild(r);
  }
  body.appendChild(titleRow);

  const sub = renderSubLine(body, eff, metaParts);

  if (!eff.rating && !metaParts.length && !sub && !hasEdits(game)) {
    const miss = document.createElement('span');
    miss.className = 'missing';
    miss.textContent = dict.missing;
    titleRow.appendChild(miss);
  }
  return body;
}

function buildGameItem(game, seq, dict) {
  const eff = effGame(game);
  const li = document.createElement('li');
  li.className = 'game-item clickable';
  li.tabIndex = 0;
  addOpenListeners(li, game);

  /* Capa do jogo: arquivo estático assets/covers/<id>.jpg|.png|.webp,
     anexada ao li ANTES do body (ordem no DOM). */
  const cover = document.createElement('img');
  cover.className = 'cover';
  attachCover(cover, eff.id, /* thumb, só no card */ true);
  li.appendChild(cover);

  const metaParts = metaLine(eff);
  li.appendChild(buildCardBody(game, eff, seq, dict, metaParts));

  if (eff.review) li.classList.add('has-review');
  if (hasEdits(game)) li.classList.add('edited');
  return li;
}

function renderList(query = '') {
  const dict = I18N[LANG];
  const list = $('#game-list');
  const filtered = filterGames(GAMES, query, gameTitle);

  list.innerHTML = '';
  renderLetterNav();

  if (filtered.length === 0) {
    renderEmptyState(list, dict);
    return;
  }

  /* agrupa por letra inicial, em ordem alfabética dentro de cada seção */
  const sections = groupByLetter(filtered, gameTitle);

  let seq = 0;
  for (const [letter, games] of sections) {
    list.appendChild(buildSectionHeader(letter));
    for (const game of games) {
      seq++;
      list.appendChild(buildGameItem(game, seq, dict));
    }
  }

  $('#count').textContent = dict.count(filtered.length);
}

/* ---------- boot ---------- */

/* pergunta sobre descartar edições locais no máximo 1x por sessão */
let localEditsPromptShown = false;

function maybeDiscardLocalEdits() {
  if (localEditsPromptShown || EDITS.size === 0) return;
  localEditsPromptShown = true;
  if (confirm(I18N[LANG].localEditsConfirm(EDITS.size))) {
    EDITS.clear();
    persistEdits();
    renderList($('#search').value);
  }
}

async function loadGames() {
  /* nova tentativa: se a API responder, o aviso do selo some */
  apiOffline = false;
  updateModeBadge();
  try {
    if (apiConfigured()) {
      /* API (Worker + Neon): dados sempre frescos do banco */
      GAMES = await fetchGames();
      maybeDiscardLocalEdits();
    } else {
      /* modo local: JSON estático + edições do localStorage */
      const res = await fetch('data/games.json');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      GAMES = data.games || [];
    }
  } catch (err) {
    console.error('[lista-de-jogos] falha ao carregar jogos:', err);
    /* API falhou? tenta o JSON estático como fallback */
    try {
      const res = await fetch('data/games.json');
      const data = await res.json();
      GAMES = data.games || [];
      /* fallback assumiu: avisa o dono no selo (traduzido pelo applyI18n)
         e segue para o renderList — nada de #status-line (não existe) */
      apiOffline = true;
      updateModeBadge();
    } catch (fallbackErr) {
      $('#count').textContent = 'erro ao carregar os jogos';
      console.error('[lista-de-jogos] fallback local também falhou:', fallbackErr);
      return;
    }
  }
  renderList($('#search').value);
}

$('#search').addEventListener('input', (e) => renderList(e.target.value));
$('#config-btn').addEventListener('click', openConfig);

$('#lang-toggle').addEventListener('click', () => {
  LANG = LANG === 'pt-br' ? 'en' : 'pt-br';
  localStorage.setItem('lang', LANG);
  applyI18n();
  renderList($('#search').value);
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeModals();
});

applyI18n();
renderList();
$('#count').textContent = I18N[LANG].loading;
loadGames();
