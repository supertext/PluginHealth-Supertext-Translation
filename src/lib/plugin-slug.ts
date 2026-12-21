/**
 * The plugin's slug: its identifier across Supertext (the admin plane's Integrations, the catalogue
 * sent to platform-api, Plugin Health's installations and usage numbers). It is the plugin's GitHub
 * repository name in lower case (integrations-demo-assets → DEMOS.md), e.g. craftcms-supertext-translation.
 *
 * Plugins report it as plugin.name since December 2026. Older versions in the field still send the
 * repository name in its own case (CraftCms-Supertext-Translation) or, for WordPress, the old plugin
 * names, so every name the center receives goes through this function.
 */
const LEGACY_NAMES: Record<string, string> = {
  'supertext-wordpress-polylang': 'wordpress-polylang-supertext-translation',
  'supertext-wordpress-wpml': 'wordpress-wpml-supertext-translation',
};

export function pluginSlug(name: string): string {
  const lower = name.trim().toLowerCase();
  return LEGACY_NAMES[lower] ?? lower;
}

/** Short label for lists: the slug without the common suffix (craftcms-supertext-translation → craftcms). */
export function pluginLabel(name: string): string {
  return pluginSlug(name).replace(/-supertext-translation(?=$|-)/, '');
}
