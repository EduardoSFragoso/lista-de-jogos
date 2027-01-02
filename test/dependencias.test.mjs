/* Trava das dependências auditadas: lê os lockfiles com JSON.parse e compara
   versões partindo a string em números (sem biblioteca). Prova que:
   (a) a raiz não tem cross-spawn na faixa vulnerável 7.0.0–7.0.6 (GHSA-ghv9-86vm-4v8m);
   (b) o worker não tem ws abaixo de 8.23.4 (GHSA-37g9-w4hg-h9qr, 8.0.0–8.22.2,
       e os GHSA de 2026-12 rx28-c24h-x234 / w7p6-25gg-jppr / 8862-65x6-997w /
       25qv-j4h4-x525, faixa 8.0.0–8.23.3);
   (c) o worker TEM override temporário de ws (exato, >= 8.23.4) e o lock
       instala essa versão — remover quando o miniflare pinnear ws >= 8.23.4. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');

/** '7.0.6' → [7, 0, 6] (sufixos como -beta são ignorados: lockfiles usam release). */
function versaoNumeros(v) {
  return v.split('.').map((n) => parseInt(n, 10));
}

function aoMenos(versao, minima) {
  const a = versaoNumeros(versao);
  const b = versaoNumeros(minima);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x > y;
  }
  return true;
}

function entreInclusive(versao, min, max) {
  return (aoMenos(versao, min) && !aoMenos(versao, max)) || versao === max;
}

describe('dependências auditadas', () => {
  it('(a) nenhum cross-spawn do lockfile da raiz está na faixa vulnerável 7.0.0–7.0.6', () => {
    const lock = JSON.parse(readFileSync(join(raiz, 'package-lock.json'), 'utf8'));
    const entradas = Object.entries(lock.packages ?? {}).filter(([caminho]) =>
      /(^|\/)node_modules\/cross-spawn$/.test(caminho)
    );
    expect(entradas.length).toBeGreaterThan(0);
    const vulneraveis = entradas
      .filter(([, pacote]) => entreInclusive(pacote.version, '7.0.0', '7.0.6'))
      .map(([caminho, pacote]) => `${caminho}@${pacote.version}`);
    expect(vulneraveis).toEqual([]);
  });

  it('(b) todo ws do lockfile do worker é >= 8.23.4 (faixas 8.0.0–8.22.2 e 8.0.0–8.23.3)', () => {
    const lock = JSON.parse(readFileSync(join(raiz, 'worker', 'package-lock.json'), 'utf8'));
    const entradas = Object.entries(lock.packages ?? {}).filter(([caminho]) =>
      /(^|\/)node_modules\/ws$/.test(caminho)
    );
    expect(entradas.length).toBeGreaterThan(0);
    const vulneraveis = entradas
      .filter(([, pacote]) => !aoMenos(pacote.version, '8.23.4'))
      .map(([caminho, pacote]) => `${caminho}@${pacote.version}`);
    expect(vulneraveis).toEqual([]);
  });

  it('(c) worker tem overrides.ws exato >= 8.23.4 (temporário) e o lock instala essa versão', () => {
    const pkg = JSON.parse(readFileSync(join(raiz, 'worker', 'package.json'), 'utf8'));
    const override = pkg.overrides?.ws;
    expect(override).toBeDefined();
    /* exato: sem ^ nem ~ — a trava impede flexionar a versão corrigida */
    expect(override).not.toMatch(/^[~^]/);
    expect(aoMenos(override, '8.23.4')).toBe(true);

    const lock = JSON.parse(readFileSync(join(raiz, 'worker', 'package-lock.json'), 'utf8'));
    /* igual à versão realmente instalada em node_modules/ws */
    const instalado = lock.packages?.['node_modules/ws'];
    expect(instalado).toBeDefined();
    expect(instalado.version).toBe(override);
  });
});
