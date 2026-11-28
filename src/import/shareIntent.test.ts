import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { ensureShareIntent, addSendFilter } = require('../../plugins/withShareIntent.js') as {
  ensureShareIntent: (contents: string) => string;
  addSendFilter: (manifest: {
    manifest: { application: Array<{ activity: Array<Record<string, unknown>> }> };
  }) => { manifest: { application: Array<{ activity: Array<Record<string, unknown>> }> } };
};

const SAMPLE = `package com.tabkha.app
import android.os.Bundle

class MainActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(null)
  }
}
`;

describe('share intent plugin', () => {
  it('rewrites a shared link into the import route and stays idempotent', () => {
    const next = ensureShareIntent(SAMPLE);
    expect(next).toContain('import android.content.Intent');
    expect(next).toContain('forwardSharedRecipe(intent)');
    expect(next).toContain('Intent.ACTION_SEND');
    expect(next).toContain('tabkha://import-link?shared=');
    expect(next).toContain('override fun onNewIntent');
    expect(ensureShareIntent(next)).toBe(next);
  });

  it('adds one SEND filter for plain text', () => {
    const manifest = {
      manifest: {
        application: [{ activity: [{ $: { 'android:name': '.MainActivity' }, 'intent-filter': [] }] }],
      },
    };
    const once = addSendFilter(manifest);
    const twice = addSendFilter(once);
    const filters = twice.manifest.application[0].activity[0]['intent-filter'] as unknown[];
    expect(filters).toHaveLength(1);
  });
});
