import {
  CERTIFICATE_LAYOUT_ASSET_KEYS,
  collectTemplateAssetUrls,
  rewriteLayoutWithFrozenAssets,
} from './certificate-layout-assets';

describe('certificate-layout-assets', () => {
  it('exposes the ordered asset key tuple src, imageUrl, url', () => {
    expect(CERTIFICATE_LAYOUT_ASSET_KEYS).toEqual(['src', 'imageUrl', 'url']);
  });

  it('collects background first, then element keys in order, trimming and preserving duplicates', () => {
    const urls = collectTemplateAssetUrls({
      backgroundUrl: '  /uploads/bg.png  ',
      configJson: {
        elements: [
          null,
          42,
          {
            src: '  /uploads/bg.png ',
            imageUrl: '/uploads/seal.png',
            url: 'https://cdn.example.com/logo.webp ',
            customKey: '/uploads/ignored.png',
          },
          {
            url: '/uploads/seal.png',
            src: '   ',
            imageUrl: 123,
          },
          {
            src: '',
            imageUrl: null,
          },
        ],
      },
    });

    expect(urls).toEqual([
      { url: '/uploads/bg.png', role: 'BACKGROUND' },
      { url: '/uploads/bg.png', role: 'ELEMENT_IMAGE' },
      { url: '/uploads/seal.png', role: 'ELEMENT_IMAGE' },
      { url: 'https://cdn.example.com/logo.webp', role: 'ELEMENT_IMAGE' },
      { url: '/uploads/seal.png', role: 'ELEMENT_IMAGE' },
    ]);
  });

  it('returns empty array for empty, missing, or malformed layouts', () => {
    expect(
      collectTemplateAssetUrls({ backgroundUrl: null, configJson: null }),
    ).toEqual([]);
    expect(
      collectTemplateAssetUrls({
        backgroundUrl: '   ',
        configJson: ['not-an-object'],
      }),
    ).toEqual([]);
    expect(
      collectTemplateAssetUrls({
        backgroundUrl: undefined,
        configJson: { elements: 'not-an-array' },
      }),
    ).toEqual([]);
    expect(
      collectTemplateAssetUrls({
        configJson: { elements: [] },
      }),
    ).toEqual([]);
  });

  it('rewrites matched asset keys to snapshot-assets paths and leaves unmatched or malformed values intact', () => {
    const original = {
      meta: { width: 1200, nested: { keep: true } },
      elements: [
        null,
        'text-node',
        {
          id: 'e1',
          src: ' /uploads/bg.png ',
          imageUrl: '/uploads/missing.png',
          url: '/uploads/seal.png',
          other: '/uploads/ignored.png',
        },
        {
          id: 'e2',
          url: '/uploads/seal.png',
          src: 99,
        },
      ],
    };
    const snapshotBefore = JSON.parse(JSON.stringify(original));
    const assetMap = new Map([
      ['/uploads/bg.png', { assetHash: 'hash-bg-1' }],
      ['/uploads/seal.png', { assetHash: 'hash-seal-2' }],
    ]);

    const rewritten = rewriteLayoutWithFrozenAssets(
      'cert-123',
      original,
      assetMap,
    );

    expect(rewritten).toEqual({
      meta: { width: 1200, nested: { keep: true } },
      elements: [
        null,
        'text-node',
        {
          id: 'e1',
          src: '/learner/certificates/cert-123/snapshot-assets/hash-bg-1',
          imageUrl: '/uploads/missing.png',
          url: '/learner/certificates/cert-123/snapshot-assets/hash-seal-2',
          other: '/uploads/ignored.png',
        },
        {
          id: 'e2',
          url: '/learner/certificates/cert-123/snapshot-assets/hash-seal-2',
          src: 99,
        },
      ],
    });
    expect(original).toEqual(snapshotBefore);

    (rewritten.meta as { nested: { keep: boolean } }).nested.keep = false;
    expect(original.meta.nested.keep).toBe(true);
  });

  it('returns non-object or array configJson unchanged', () => {
    const assetMap = new Map([['/uploads/a.png', { assetHash: 'h1' }]]);
    expect(rewriteLayoutWithFrozenAssets('c1', null, assetMap)).toBeNull();
    expect(rewriteLayoutWithFrozenAssets('c1', 'raw', assetMap)).toBe('raw');
    const arr = ['a', { src: '/uploads/a.png' }];
    expect(rewriteLayoutWithFrozenAssets('c1', arr, assetMap)).toBe(arr);
  });
});
