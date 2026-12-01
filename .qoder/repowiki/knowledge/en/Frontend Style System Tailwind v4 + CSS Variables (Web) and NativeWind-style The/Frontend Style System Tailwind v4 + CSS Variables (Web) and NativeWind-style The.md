---
kind: frontend_style
name: 'Frontend Style System: Tailwind v4 + CSS Variables (Web) and NativeWind-style Theme Tokens (Mobile)'
category: frontend_style
scope:
    - '**'
source_files:
    - frontend/src/index.css
    - frontend/package.json
    - frontend/src/components/ui/Card.jsx
    - frontend/src/components/ui/Button.jsx
    - frontend/src/components/ui/Spinner.jsx
    - frontend/src/components/ui/StatusBanner.jsx
    - mobile/src/constants/theme.ts
    - mobile/src/global.css
    - mobile/src/components/themed-view.tsx
---

## Overview

EduLedger has two separate frontend styling systems — one for the React web SPA (`frontend/`) and one for the Expo mobile app (`mobile/`). They share no design-token library; each platform defines its own palette, spacing, and typography.

## Web Frontend (`frontend/`)

### Framework and toolchain
- **Tailwind CSS v4** via `@tailwindcss/vite` plugin (see `frontend/package.json`: `tailwindcss ^4.3.3`, `@tailwindcss/vite ^4.3.3`).
- No `tailwind.config.*` file — configuration is done through the `@theme` block in `frontend/src/index.css`.
- Vite + React 18 as the build/runtime stack.

### Design tokens
All shared colors are declared as CSS custom properties inside the `@theme` block of `frontend/src/index.css`:
- Brand / primary: `--color-primary` (#2563eb), `--color-primary-strong`, `--color-primary-soft`.
- Semantic states: `--color-success` / `-soft`, `--color-danger` / `-strong` / `-soft`, `--color-warning` / `-soft`.
- Neutrals: `--color-ink`, `--color-ink-muted`, `--color-line`, `--color-surface`, `--color-surface-muted`.
- Animation token: `--animate-scan` with a `@keyframes scan` used by the QR scanner overlay.

These variables are consumed directly as Tailwind utilities (e.g. `bg-primary`, `text-ink`, `border-line`, `bg-surface`) throughout components.

### Component-level styling convention
Shared UI primitives live under `frontend/src/components/ui/` and follow a consistent pattern:
- `Card.jsx` — rounded corners, border, shadow, padding using Tailwind utility classes plus the token variables (`rounded-xl border border-line bg-surface p-5 shadow-[...]`).
- `Button.jsx` — variant map (`primary`, `secondary`, `danger`) keyed by class strings that reference the same tokens; loading/disabled states handled inline.
- `Spinner.jsx`, `StatusBanner.jsx` — additional shared atoms.

Components accept an optional `className` prop so callers can layer extra utilities on top.

### Legacy scaffold styles
`index.css` also contains a large block of "Legacy scaffold styles" (`.page`, `.card`, `.login-card`, `.role-button`, etc.) explicitly marked as kept unchanged from the original scaffold. The comment states that new components should use the Tailwind tokens above, while these legacy classes exist only to keep LoginPage and PageLayout placeholder cards looking the same as before. A scoped reset restores Tailwind's preflight defaults for `.card h1`, `.card p`, `.section-title`, `.feature-list` so the legacy rules work alongside Tailwind.

### Responsive strategy
Responsive variants are applied via Tailwind's built-in breakpoints (e.g. `sm:p-6` in Card). There is no custom breakpoint or media-query system beyond what Tailwind provides.

## Mobile App (`mobile/`)

### Framework and toolchain
- Expo Router + React Native (TypeScript).
- No Tailwind/NativeWind dependency in `mobile/package.json`; styling uses plain React Native style objects plus a small set of global CSS variables imported into the RN tree.

### Design tokens
Centralized in `mobile/src/constants/theme.ts`:
- `Colors.light` / `Colors.dark` — paired light/dark palettes for text, background, backgroundElement, backgroundSelected, textSecondary.
- `Fonts` — platform-specific font families via `Platform.select` (iOS system fonts, default RN names, web CSS variable fallbacks).
- `Spacing` — numeric scale `{ half: 2, one: 4, two: 8, three: 16, four: 24, five: 32, six: 64 }`.
- `BottomTabInset` and `MaxContentWidth` (800) as layout constants.

Typography roots are defined in `mobile/src/global.css` as CSS custom properties (`--font-display`, `--font-mono`, `--font-rounded`, `--font-serif`) and imported by `theme.ts`.

### Themed component convention
- `ThemedView` (`components/themed-view.tsx`) wraps `<View>` and resolves a color from `useTheme()` based on either a named `type` key from the theme or explicit `lightColor`/`darkColor` props.
- `ThemedText` follows the same pattern (not shown here but present in the directory).
- `use-theme.ts` hook (and its `.web.ts` variant) supplies the active theme object.

The mobile app does not share color values with the web frontend; each side maintains its own palette.

## Conventions observed

- **Web**: All new visual surface area should be styled with Tailwind utility classes referencing the `@theme` CSS variables in `frontend/src/index.css`; avoid adding new ad-hoc CSS classes unless they belong to the legacy scaffold.
- **Web**: Shared UI atoms go in `components/ui/` and expose a `className` prop for caller overrides.
- **Web**: Button variants are centralized in a `VARIANTS` constant keyed by name.
- **Mobile**: Colors, fonts, spacing, and platform insets are all exported from `constants/theme.ts` and consumed via `useTheme()` rather than hard-coded literals.
- **Mobile**: Themed wrappers (`ThemedView`, `ThemedText`) are the preferred way to apply theme-aware colors instead of inline style objects.
- **Cross-platform**: There is no shared design-token package between web and mobile; the two apps define independent palettes.