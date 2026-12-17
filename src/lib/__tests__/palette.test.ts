import { describe, expect, it } from 'vitest';
import { createInitialData, ensureDefaultCategories } from '../defaults';
import { normalizeData } from '../merge';
import { BRAND, PICKER_COLORS, TONE, modernColor, recolorLegacy } from '../palette';

describe('palette', () => {
  it('uses the four brand colours and no bright blue', () => {
    expect(BRAND).toEqual({ navy: '#0B2D5B', teal: '#0D9488', gold: '#D4AF37', grey: '#D1D5DB' });
    const all = [...Object.values(TONE), ...PICKER_COLORS].map((c) => c.toLowerCase());
    expect(all).not.toContain('#2563eb');
    expect(all).not.toContain('#2236c4');
  });

  it('moves old default colours to their new companions, any letter case', () => {
    expect(modernColor('#3A86E8')).toBe(TONE.steel);
    expect(modernColor('#3a86e8')).toBe(TONE.steel);
    expect(modernColor('#123456')).toBe('#123456');
  });

  it('re-colours categories, accounts and buckets, and leaves custom colours alone', () => {
    const d = createInitialData('PKR', 'ds', 1);
    d.categories = [
      { ...d.categories[0], color: '#E8833A' },
      { ...d.categories[1], color: '#123456' },
    ];
    d.accounts[0] = { ...d.accounts[0], color: '#2E9E5B' };
    d.allocation = { base: 'salary', rounding: 1, absorb: true, updatedAt: 1, buckets: [{ id: 'b', name: 'X', percent: 100, color: '#2F6FBF', kind: 'spend', sort: 0 } as never] };
    const out = recolorLegacy(d);
    expect(out.categories[0].color).toBe(TONE.coral);
    expect(out.categories[1].color).toBe('#123456');
    expect(out.accounts[0].color).toBe(TONE.jade);
    expect(out.allocation?.buckets[0].color).toBe(TONE.steel);
  });

  it('returns the very same object when nothing needs changing', () => {
    const d = ensureDefaultCategories(createInitialData('PKR', 'ds', 1));
    expect(recolorLegacy(d)).toBe(d);
  });

  it('applies to data loaded from an old backup', () => {
    const d = createInitialData('PKR', 'ds', 1);
    d.categories[0] = { ...d.categories[0], color: '#8E5BE8' };
    expect(normalizeData(d).categories[0].color).toBe(TONE.plum);
  });
});
