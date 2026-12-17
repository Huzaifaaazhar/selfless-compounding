import { describe, expect, it } from 'vitest';
import { fitFontSize, fitToWidth } from '../fit';

describe('fitFontSize', () => {
  it('keeps the full size while the text is short enough', () => {
    expect(fitFontSize(16, 8, 24)).toBe(16);
    expect(fitFontSize(16, 24, 24)).toBe(16);
  });
  it('shrinks in proportion once it is longer', () => {
    expect(fitFontSize(16, 30, 24)).toBe(13);
    expect(fitFontSize(40, 15, 12)).toBe(32);
  });
  it('never goes below the floor', () => {
    expect(fitFontSize(16, 200, 24)).toBe(9.5);
    expect(fitFontSize(40, 100, 12, 0.7)).toBe(28);
  });
  it('leaves the size alone for an empty or invalid width', () => {
    expect(fitFontSize(16, 0, 24)).toBe(16);
    expect(fitFontSize(16, 10, 0)).toBe(16);
  });
});

describe('fitToWidth', () => {
  it('keeps the full size when the text fits', () => {
    expect(fitToWidth(16, 10, 200)).toBe(16);
  });
  it('shrinks so the characters fit the measured width', () => {
    // 28 characters in 200 points at 0.64em each: 200 / (28 * 0.64) = 11.2
    expect(fitToWidth(16, 28, 200)).toBe(11);
  });
  it('never goes below the minimum', () => {
    expect(fitToWidth(16, 100, 100)).toBe(10);
  });
  it('uses a safe middle size before the box is measured', () => {
    expect(fitToWidth(16, 28, 0)).toBe(13.5);
  });
});
