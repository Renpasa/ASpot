import fs from 'fs';
import path from 'path';

const fixturesRoot = path.join(__dirname, '..', '..', 'prisma', 'fixtures');
const manifest = JSON.parse(
  fs.readFileSync(path.join(fixturesRoot, 'provenance.json'), 'utf8'),
) as {
  kind: string;
  rights: string;
  count: number;
  images: Array<{
    key: string;
    source: string;
    author: string;
    license: string;
    permission: string;
    location_accuracy: string;
    synthetic: boolean;
  }>;
};

describe('fixture provenance manifest', () => {
  it('lists 12 synthetic images that exist and are clearly labelled', () => {
    expect(manifest.kind).toBe('synthetic-generated');
    expect(manifest.rights.toLowerCase()).toContain('no real-world');
    expect(manifest.count).toBe(12);
    expect(manifest.images).toHaveLength(12);

    const keys = new Set<string>();
    for (const image of manifest.images) {
      expect(image.synthetic).toBe(true);
      expect(image.location_accuracy.toLowerCase()).toContain('not a real place');
      expect(image.permission.toLowerCase()).toContain('no third-party rights');
      expect(keys.has(image.key)).toBe(false);
      keys.add(image.key);
      const asset = path.join(fixturesRoot, 'seed-media', image.key);
      expect(fs.existsSync(asset)).toBe(true);
      expect(fs.statSync(asset).size).toBeGreaterThan(1000);
    }
  });
});
