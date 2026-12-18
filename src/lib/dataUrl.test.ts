import { describe, expect, it } from 'vitest';
import { dataUrl } from './dataUrl';

describe('dataUrl', () => {
  it('antepone BASE_URL a la ruta de datos', () => {
    expect(dataUrl('metadata.json')).toBe(`${import.meta.env.BASE_URL}data/metadata.json`);
  });
});
