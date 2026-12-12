import { describe, it, expect } from 'vitest';
import { queueMinutes, queueWord, matchStand } from './explore.js';
import fx from '../../packages/contracts/fixtures/stands.json';

describe('🧭 Explorează', () => {
  it('coada: 80 de oameni la toalete (2 standuri) ≈ 5 min; locurile fără coadă (scene, activități) -> null', () => {
    expect(queueMinutes({ category: 'wc' }, 80, 2)).toBe(5);
    expect(queueMinutes({ category: 'wc' }, 0)).toBe(0);
    expect(queueMinutes({ category: 'activities' }, 300)).toBeNull();
    expect(queueWord(1).c).toBe('ok');
    expect(queueWord(12).c).toBe('bad');
  });
  it('căutarea merge fără diacritice și pe categorie / etichete', () => {
    const s = fx.stands.find((x) => x.name === 'Langoș Galactic');
    expect(matchStand(s, 'langos', fx.categories)).toBe(true);
    expect(matchStand(s, 'mancare', fx.categories)).toBe(true);
    expect(fx.stands.filter((x) => matchStand(x, 'vegan', fx.categories)).length).toBeGreaterThanOrEqual(2);
    expect(matchStand(s, 'cocktail', fx.categories)).toBe(false);
  });
});
