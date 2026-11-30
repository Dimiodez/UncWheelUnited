# House archive write budget — November 29, 2026 UTC

Cloudflare account analytics reported 81,472 D1 rows written for the completed UTC day: 72,092 in the bot database, 8,254 in League Suite, and 1,126 in the website database. The daily free-tier counter reset at 00:00 UTC during the investigation. These are database writes, not source-code lines.

The largest query-level write estimates were house appearances (25,029), house player records (22,937), house matches including index work (7,710), and detailed house game sheets (3,580). Query-level analytics use adaptive sampling and should not be treated as exact per-table accounting. Repeated five-minute fetches used unconditional conflict updates, rewriting records even when all values were identical.

Conflict updates now compare the stored values before writing. Null-safe rating comparison preserves transitions to/from unavailable or disconnected ratings. Player-name updates still follow the newest match; older games can extend the first-seen date without replacing the newest name. Genuine score, name, goal, assist, rating and detailed-sheet corrections still save. The five-minute cadence, both house clubs, league/playoff coverage, friendly exclusion, lease and sync-health writes are unchanged.

No production rows are deleted, no migrations are required, and no credentials, roles or polling schedules change. Expected savings depend on the share of unchanged repeat results; verify actual post-deployment metrics rather than assuming the entire query estimate disappears. Deploy only the CI artifact from the merged canonical commit, retaining existing Worker variables and bindings.
