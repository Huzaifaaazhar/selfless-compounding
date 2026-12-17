import { describe, expect, it } from 'vitest';
import { onColor } from '../palette';

describe('onColor', () => {
  it('puts white on dark fills and navy on light ones', () => {
    expect(onColor('#0B2D5B')).toBe('#FFFFFF');
    expect(onColor('#C4503C')).toBe('#FFFFFF');
    expect(onColor('#D4AF37')).toBe('#0B2D5B');
    expect(onColor('#D1D5DB')).toBe('#0B2D5B');
  });
  it('falls back to white for something that is not a hex colour', () => {
    expect(onColor('rgba(0,0,0,0.3)')).toBe('#FFFFFF');
  });
});
