import { describe, it, expect } from 'vitest';
import { SECTIONS, guideIds, checkSectionId, NO_SECTION } from '../src/shared/sections.js';

describe('sections', () => {
  it('has unique ids', () => {
    const ids = SECTIONS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('offers only live sections plus "none" to the model', () => {
    expect(guideIds()).toContain(NO_SECTION);
    expect(guideIds()).toContain('muv-magazine');
    expect(guideIds()).not.toContain('crystal-ball'); // card not on the portfolio yet
  });

  it('rejects unknown, not-live and non-string ids', () => {
    expect(checkSectionId('levelup')?.article).toBe('projects');
    expect(checkSectionId('crystal-ball')).toBeNull();
    expect(checkSectionId('none')).toBeNull();
    expect(checkSectionId('javascript:alert(1)')).toBeNull();
    expect(checkSectionId(42)).toBeNull();
  });

  it('points every card at an article that exists', () => {
    const articles = new Set(SECTIONS.filter((s) => !s.card).map((s) => s.article));
    for (const s of SECTIONS) expect(articles.has(s.article)).toBe(true);
  });
});
