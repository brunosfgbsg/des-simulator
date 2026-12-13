import { describe, expect, it } from 'vitest';
import { welchMovingAverage } from './Charts';

describe('welchMovingAverage', () => {
  it('usa janela crescente no início e 2w+1 depois (Law & Kelton)', () => {
    const y = [1, 2, 3, 4, 5, 6, 7];
    const r = welchMovingAverage(y, 2);
    expect(r).toEqual([1, 2, 3, 4, 5]);
    expect(welchMovingAverage([0, 6, 0, 6, 0, 6], 1)).toEqual([0, 2, 4, 2, 4]);
  });
});
