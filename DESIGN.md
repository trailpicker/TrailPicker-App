# TrailPicker design foundation

Status: v235 proposal/reference. Review `/dev` before migrating existing pages. The established Route & Itinerary and Route Analysis interfaces are the visual reference; this is not a redesign or a new feature system.

## Colors

Use the `--tp-*` tokens in `app/globals.css`, not locally invented colors. The existing page backgrounds and controls are intentionally unchanged until migrated.

| Role | Token | Value |
| --- | --- | --- |
| Primary action | `--tp-brand` | `#14532d` |
| Primary hover / accent | `--tp-brand-hover` / `--tp-brand-accent` | `#166534` |
| Selected surface / border | `--tp-selected` / `--tp-selected-border` | `#f0fdf4` / `#16a34a` |
| Canvas / card / subtle | `--tp-canvas` / `--tp-surface` / `--tp-surface-subtle` | `#f9fafb` / `#ffffff` / `#f3f4f6` |
| Text / secondary / muted | `--tp-text` / `--tp-text-secondary` / `--tp-text-muted` | `#111827` / `#4b5563` / `#6b7280` |
| Divider / control border | `--tp-border` / `--tp-control-border` | `#e5e7eb` / `#9ca3af` |
| Focus | `--tp-focus` | `#166534` |
| Food / water / fuel | `--tp-food` / `--tp-water` / `--tp-fuel` | `#4b5563` / `#0369a1` / `#c2410c` |
| Warning / danger / info | `--tp-warning` / `--tp-danger` / `--tp-info` | `#92400e` / `#b91c1c` / `#1d4ed8` |

Use corresponding semantic surface/border tokens for alerts. Do not introduce a second sage, emerald or slate palette for regular controls. Data visualization, maps, weather, imagery and third-party brand assets may need specialized colors. Document exceptions. Never communicate status with color alone.

## Typography

Geist is the application font, including native controls. Use `--tp-font` when a family must be explicitly set; otherwise inherit. Avoid bespoke font-family, tracking or line-height overrides. Use tabular numerals for aligned measurements, prices, times and balances. Keep units readable and secondary.

| Role | Size | Weight |
| --- | --- | --- |
| Page heading | 30px | 700 |
| Section heading | 20px | 600 |
| Card heading | 16px | 600 |
| Item heading | 14px | 600 |
| Body | 14px | 400 |
| Label | 12px | 400–500 |
| Compact metadata | 11px | 400 |
| Large statistic | 32px | 700 |

Use actual semantic heading elements in pages. Compact metadata is supplementary, not a substitute for readable instructions or important warnings. These are reference sizes, not a mandate to enlarge every existing heading. Test zoom and wrapping.

## Space, surfaces and controls

Use the 4px scale: 4, 8, 12, 16, 20, 24, 32px (`--tp-space-*`). Standard cards: 12px radius, 16px padding, neutral border, no shadow by default. Dense cards may use 12px padding. Interactive itinerary cards may use a subtle shadow. Dialogs use a 16px radius and overlay shadow. Controls use 8px radius and 40px standard / 32px compact minimum height. Prefer larger touch targets on mobile; ensure small controls have adequate hit areas or spacing. Pills are for statuses or genuinely segmented compact controls, not every button. Avoid unnecessary nested cards.

## Reference primitives

The playground uses the opt-in `.tp-*` CSS classes. Shared React wrappers may be extracted in later updates after visual approval. Reuse the existing `Select` component; it is not yet migrated to the new tokens.

- Buttons: `.tp-button` plus primary, secondary, text, danger or icon variant; compact only when needed. Keep keyboard focus visible, disabled and loading states clear, icon buttons named.
- Inputs: `.tp-input` and `.tp-label`; use actual labels, descriptive error messages, units and appropriate numeric constraints. Don't hide validation feedback.
- Choices and switches: `.tp-choice` and `.tp-switch`, backed by native radio/checkbox controls. Distinguish selection from hover. Do not add an arbitrary custom palette.
- Cards: `.tp-card`, optional `.tp-card-interactive`. Keep important information first; do not add decoration without purpose.
- Disclosures: `.tp-disclosure` with a native details/summary and chevron. Keep it operable from the keyboard.
- Alerts: `.tp-alert` with danger/info variants. Use text and, where useful, an icon to indicate severity; place warnings near the affected item.
- Dialogs: `.tp-dialog` with semantic title, consistent header/footer, native focus containment, Escape and return focus. Choose width for content; keep within viewport.

## Migration workflow

1. Review the real `/dev` playground, not a separate mockup.
2. Approve the foundation before applying it elsewhere. Use existing layouts as references; do not remove functionality in a styling update.
3. Adopt tokens and shared controls section by section. Preserve route, consumables and accounting behavior.
4. Check desktop and narrow widths, keyboard, hover, focus, disabled, loading, errors and zoom. Verify accessible names, contrast and useful touch targets.
5. Add regression tests with each migration. New ordinary UI styling should use approved tokens/variants, not arbitrary hex values or one-off control implementations.

The foundation is currently light-mode only, matching the existing planning interface. Do not claim full dark-mode or accessibility conformance without testing. Existing legacy styles are not automatically replaced in v235.

## Private developer workspace

`/dev` is an authenticated, server-authorized reference playground. It is not linked in public navigation. Its demo controls only change local preview state, not real trips or accounts. The route is dynamic and excluded from indexing; neither of these is an authorization mechanism. The server guard is mandatory.

Set `TRAILPICKER_ADMIN_USER_ID` to the immutable ID of your existing `admin` user in your server environment. The stored username is `admin` (the UI adds `@`). The guard checks both the ID and current username against the authenticated database user. Unconfigured, signed-out and unauthorized requests get a not-found response. The username is reserved in the profile update action. This configuration grants access only to this playground, not other accounts or resources. Keep the ID configuration server-side; do not use `NEXT_PUBLIC_` or commit `.env`.

Find the ID in your own Supabase dashboard's `User` table (or run the read-only query in your own SQL editor):

```sql
SELECT id FROM "User" WHERE username = 'admin';
```

Put the returned ID in `.env.local` for local Next.js development (or your existing server environment file) and restart. For deployed access, configure the same variable in the deployment's server environment for that database and redeploy. Do not paste your ID into chat. If you do not configure the deployed environment, `/dev` remains inaccessible there. Existing admin profile edits also require the configuration to retain the reserved username.

Every future protected page, route handler and server action must perform its own server-side authorization. Never assume hiding a link, checking a client property or guarding an ancestor layout protects a separate endpoint. Do not put secrets or real account data inside client demo code or static assets; browser bundles are not a confidentiality boundary.
