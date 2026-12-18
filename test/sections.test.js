import { describe, it, expect } from 'vitest';
import { SECTIONS, guideIds, checkSectionId, NO_SECTION } from '../src/shared/sections.js';
import { safePath } from '../widget/guide-lib.js';

describe('sections', () => {
  it('has unique ids', () => {
    const ids = SECTIONS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('offers only live sections plus "none" to the model', () => {
    expect(guideIds()).toContain(NO_SECTION);
    expect(guideIds()).toContain('muv-magazine');
    expect(guideIds()).toContain('crystal-ball');
    for (const s of SECTIONS.filter((x) => !x.live)) expect(guideIds()).not.toContain(s.id);
  });

  it('rejects unknown and non-string ids', () => {
    expect(checkSectionId('levelup')?.path).toBe('/work/');
    expect(checkSectionId('levelup')?.heading).toBe('levelUp');
    expect(checkSectionId('muv-magazine')?.path).toBe('/work/muv-magazine/');
    expect(checkSectionId('skills')).toBeNull(); // the Pixel Quest site has no skills section
    expect(checkSectionId('none')).toBeNull();
    expect(checkSectionId('javascript:alert(1)')).toBeNull();
    expect(checkSectionId(42)).toBeNull();
  });

  it('points every entry at a page address on the site', () => {
    const pages = ['/about/', '/work/', '/resume/', '/contact/', '/work/muv-magazine/', '/work/crystal-ball/', '/work/9-door-dungeon/'];
    for (const s of SECTIONS) {
      expect(safePath(s.path)).toBe(s.path);
      expect(pages).toContain(s.path);
    }
  });
});
