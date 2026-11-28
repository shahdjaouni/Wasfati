const { withAndroidManifest, withMainActivity } = require('@expo/config-plugins');

const MARKER = 'forwardSharedRecipe';
const IMPORT_LINE = 'import android.content.Intent';

/**
 * Sharing a link into سُفرة (browser, YouTube, Instagram, TikTok) opens
 * the import screen. Only ACTION_SEND of text/plain is claimed, so ordinary
 * http links still open in the browser.
 * Prebuild regenerates android/, so this has to live in the plugin.
 */
function ensureShareIntent(contents) {
  if (contents.includes(MARKER)) return contents;
  if (!contents.includes('super.onCreate(null)')) {
    throw new Error('MainActivity is missing super.onCreate(null)');
  }

  let next = contents;
  if (!next.includes(IMPORT_LINE)) {
    next = next.includes('import android.os.Bundle')
      ? next.replace('import android.os.Bundle', `import android.os.Bundle\n${IMPORT_LINE}`)
      : next.replace(/^(package .+\r?\n)/, `$1\n${IMPORT_LINE}\n`);
  }

  next = next.replace('super.onCreate(null)', 'forwardSharedRecipe(intent)\n    super.onCreate(null)');

  const method = `
  override fun onNewIntent(intent: Intent) {
    forwardSharedRecipe(intent)
    super.onNewIntent(intent)
  }

  private fun forwardSharedRecipe(incoming: Intent?) {
    if (incoming?.action != Intent.ACTION_SEND) return
    val text = incoming.getStringExtra(Intent.EXTRA_TEXT) ?: return
    incoming.action = Intent.ACTION_VIEW
    incoming.data = android.net.Uri.parse("tabkha://import-link?shared=" + android.net.Uri.encode(text))
    setIntent(incoming)
  }
`;
  const last = next.lastIndexOf('}');
  if (last === -1) throw new Error('MainActivity has no closing brace');
  return `${next.slice(0, last)}${method}}\n`;
}

function addSendFilter(manifest) {
  const application = manifest.manifest?.application?.[0];
  const activity = application?.activity?.find((item) => item.$?.['android:name'] === '.MainActivity');
  if (!activity) throw new Error('MainActivity is missing from the manifest');
  activity['intent-filter'] = activity['intent-filter'] ?? [];
  const exists = activity['intent-filter'].some((filter) =>
    (filter.action ?? []).some((action) => action.$?.['android:name'] === 'android.intent.action.SEND'),
  );
  if (!exists) {
    activity['intent-filter'].push({
      action: [{ $: { 'android:name': 'android.intent.action.SEND' } }],
      category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
      data: [{ $: { 'android:mimeType': 'text/plain' } }],
    });
  }
  return manifest;
}

function withShareIntent(config) {
  config = withAndroidManifest(config, (next) => {
    next.modResults = addSendFilter(next.modResults);
    return next;
  });
  return withMainActivity(config, (next) => {
    next.modResults.contents = ensureShareIntent(next.modResults.contents);
    return next;
  });
}

module.exports = withShareIntent;
module.exports.ensureShareIntent = ensureShareIntent;
module.exports.addSendFilter = addSendFilter;
