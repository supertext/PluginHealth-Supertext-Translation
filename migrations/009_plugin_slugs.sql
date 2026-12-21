-- Plugin slugs (December 2026): installations are stored under the plugin's slug, its GitHub repository name
-- in lower case (craftcms-supertext-translation), the identifier the rest of Supertext uses. The WordPress
-- plugins reported their old names. src/lib/plugin-slug.ts normalizes every name received from now on;
-- this renames what is stored. A site with rows under two spellings keeps one row: the one seen last, with
-- all reports and pings, the earliest first report and the client and notes of whichever row has them.
CREATE TEMP TABLE plugin_slug_rows ON COMMIT DROP AS
  SELECT id, site_url, last_seen,
         CASE lower(plugin)
           WHEN 'supertext-wordpress-polylang' THEN 'wordpress-polylang-supertext-translation'
           WHEN 'supertext-wordpress-wpml' THEN 'wordpress-wpml-supertext-translation'
           ELSE lower(plugin)
         END AS slug
  FROM installations;

CREATE TEMP TABLE plugin_slug_merge ON COMMIT DROP AS
  SELECT r.id, k.keep_id
  FROM plugin_slug_rows r
  JOIN (SELECT DISTINCT ON (site_url, slug) site_url, slug, id AS keep_id
        FROM plugin_slug_rows ORDER BY site_url, slug, last_seen DESC, id DESC) k
    ON k.site_url = r.site_url AND k.slug = r.slug
  WHERE r.id <> k.keep_id;

UPDATE installations i SET
  client_id = COALESCE(i.client_id, m.client_id),
  notes = CASE WHEN i.notes = '' THEN COALESCE(m.notes, '') ELSE i.notes END,
  test_override = COALESCE(i.test_override, m.test_override),
  first_seen = LEAST(i.first_seen, m.first_seen),
  report_count = i.report_count + m.report_count
FROM (
  SELECT g.keep_id,
         (array_agg(o.client_id ORDER BY o.last_seen DESC) FILTER (WHERE o.client_id IS NOT NULL))[1] AS client_id,
         string_agg(NULLIF(o.notes, ''), E'\n' ORDER BY o.last_seen DESC) AS notes,
         (array_agg(o.test_override ORDER BY o.last_seen DESC) FILTER (WHERE o.test_override IS NOT NULL))[1] AS test_override,
         min(o.first_seen) AS first_seen,
         sum(o.report_count)::int AS report_count
  FROM plugin_slug_merge g JOIN installations o ON o.id = g.id
  GROUP BY g.keep_id
) m
WHERE i.id = m.keep_id;

UPDATE reports r SET installation_id = g.keep_id FROM plugin_slug_merge g WHERE r.installation_id = g.id;
UPDATE callback_pings p SET installation_id = g.keep_id FROM plugin_slug_merge g WHERE p.installation_id = g.id;

DELETE FROM installations WHERE id IN (SELECT id FROM plugin_slug_merge);

UPDATE installations i SET plugin = r.slug FROM plugin_slug_rows r WHERE i.id = r.id AND i.plugin <> r.slug;
