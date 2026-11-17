import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import { describe, expect, it } from 'vitest';
import { HERO_QUALITY, PHOTOS, unsplashSrcSet } from './content/credits.js';

const read = (p) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('hero image preload', () => {
  it('preloads exactly the srcset the hero <img> uses, so the browser reuses the download', () => {
    expect(read('public/hero-preload.js')).toContain(
      `'${unsplashSrcSet(PHOTOS.hero.id, HERO_QUALITY)}'`,
    );
  });

  it('is loaded from index.html as an external async script (the CSP forbids inline ones)', () => {
    expect(read('index.html')).toContain('<script src="/hero-preload.js" async></script>');
  });
});
