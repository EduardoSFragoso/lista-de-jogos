/* Consistência dos dicionários de idioma (assets/js/i18n.js):
   (a) pt-br e en com as mesmas chaves; (b) nenhum valor string vazio;
   (c) marcadores (parâmetros de funções ou {n}/%s literais) iguais nas
   duas línguas; (d) toda chave usada em index.html existe nos dois
   dicionários. O index.html é lido com jsdom (sem regex sobre HTML). */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';
import { I18N } from '../assets/js/i18n.js';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const LINGUAS = ['pt-br', 'en'];

/** Marcadores de um valor: parâmetros de função e quantidade de
    interpolações ${...} do corpo (count(n) → ['n', 'x2']), ou literais
    {n}/%s em strings. Usado para comparar PT x EN. */
function marcadores(valor) {
  if (typeof valor === 'function') {
    const fonte = valor.toString();
    const params = fonte.match(/\(([^)]*)\)/)?.[1] ?? '';
    const interpolacoes = (fonte.match(/\$\{/g) ?? []).length;
    return [
      ...params
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean),
      `interp:${interpolacoes}`,
    ].sort();
  }
  return (String(valor).match(/\{[^}]+\}|%[sd]/g) ?? []).sort();
}

describe('dicionários de idioma (i18n.js)', () => {
  it('(a) pt-br e en têm exatamente as mesmas chaves', () => {
    for (const lingua of LINGUAS) {
      expect(Object.keys(I18N[lingua] ?? {}).sort()).toEqual(Object.keys(I18N['pt-br']).sort());
    }
  });

  it('(b) nenhum valor é string vazia', () => {
    for (const lingua of LINGUAS) {
      for (const [chave, valor] of Object.entries(I18N[lingua])) {
        if (typeof valor === 'string') {
          expect([`${lingua}.${chave}`, valor.trim().length > 0]).toEqual([
            `${lingua}.${chave}`,
            true,
          ]);
        }
      }
    }
  });

  it('(c) os marcadores são os mesmos nas duas línguas', () => {
    for (const [chave, valorPt] of Object.entries(I18N['pt-br'])) {
      expect([chave, marcadores(valorPt)]).toEqual([chave, marcadores(I18N.en[chave])]);
    }
  });

  it('(d) toda chave data-i18n* usada no index.html existe nos dois dicionários', () => {
    const html = readFileSync(join(raiz, 'index.html'), 'utf8');
    const dom = new JSDOM(html);
    const usadas = new Set();
    for (const atributo of ['data-i18n', 'data-i18n-content', 'data-i18n-placeholder']) {
      dom.window.document
        .querySelectorAll(`[${atributo}]`)
        .forEach((el) => usadas.add(el.getAttribute(atributo)));
    }
    expect(usadas.size).toBeGreaterThan(0);
    /* COMPORTAMENTO ATUAL (auditoria): a chave "noscript" é usada no
       index.html mas NÃO existe nos dicionários — o applyI18n a ignora
       (typeof dict[key] === 'string'). É inofensivo: o <noscript> só é
       exibido com JavaScript desligado, quando o applyI18n nem roda.
       NÃO corrigido neste PR (refatoração sem mudança de comportamento).
       Se esta lista crescer, avaliar a chave nova. */
    const faltandoConhecidas = ['noscript'];
    const faltando = [...usadas].filter(
      (chave) =>
        !faltandoConhecidas.includes(chave) && LINGUAS.some((lingua) => !(chave in I18N[lingua]))
    );
    expect(faltando).toEqual([]);
  });
});
