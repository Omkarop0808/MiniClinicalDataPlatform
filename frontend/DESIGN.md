# Mini Clinical Data Platform — Design System (`DESIGN.md`)

> **Version 3.0 · Workbench Elevation**
> Synthesized via `/design` -> `/design-system` -> `/hallmark` -> `/impeccable` (`Operate` mode), drawing from real-world high-density SaaS & clinical research workbenches showcased on **SaaSFrame**, **Refero**, **Land-book**, **One Page Love**, and **Awwwards** (Benchling, Flatiron Health, Linear, Stripe, Vercel), and implemented with **React Bits**, **Aceternity UI**, **Magic UI**, **ThreeUI**, and **shadcn/ui** primitives.

---

## 1. Aesthetic Thesis & Product Direction

Clinical researchers and hospital data engineers work under strict regulatory scrutiny (HIPAA Safe Harbor, `k = 10` k-anonymity). The interface must communicate **archival precision, verifiable math, and calm authority** rather than flashy marketing effects.

- **Mode:** `Operate` (task-oriented clinical workbench).
- **Material World:** Warm alabaster lab paper paired with surgical petrol ink, hairline `1px` borders, and optical glass depth.
- **One Memorable Product Moment:** The benchmark research question card framed by a Dieter Rams frosted optical privacy prism, a live curved **Magic UI** 4-stage pipeline beam, an **Aceternity** `TracingBeam` cohort funnel, and an interactive **Three.js GLSL** `k = 10` orbital lattice.
- **Anti-Slop Guarantee:** Zero raw `#hex` literals in components, zero purple-to-blue gradients, zero glowing neon cards, zero card-inside-card nesting, zero pulsing status dots, zero uppercase tracked micro-labels, zero em-dashes or middle-dot meta strings.

---

## 2. OKLCH Semantic Color Architecture

Every color in the application resolves through `:root` CSS custom properties in [`src/index.css`](src/index.css) and mapped Tailwind tokens in [`tailwind.config.js`](tailwind.config.js). All text tokens meet **WCAG AA (>= 4.5:1)** contrast against their paired surfaces.

### Surfaces & Hairlines
| Token | OKLCH Value | Role |
| :--- | :--- | :--- |
| `--c-canvas` | `oklch(0.982 0.004 95)` | Warm alabaster application backdrop |
| `--c-card` | `oklch(1 0 0)` | Primary workbench panels, tables, inputs |
| `--c-subtle` | `oklch(0.966 0.005 95)` | Sticky table headers (`<thead>`), segmented bars, sidebar search trigger |
| `--c-hover` | `oklch(0.948 0.006 95)` | Quiet hover fill for rows, buttons, and preset pills |
| `--c-line` | `oklch(0.896 0.007 95)` | Default `1px` structural hairline border |
| `--c-line-strong` | `oklch(0.815 0.010 95)` | Interactive hover border & high-contrast dividers |

### Archival Ink Ramp
| Token | OKLCH Value | Role |
| :--- | :--- | :--- |
| `--c-ink` | `oklch(0.215 0.016 235)` | Primary headings, cohort counts, CSV filenames |
| `--c-ink-2` | `oklch(0.365 0.018 235)` | Body prose, rule explanations, descriptions |
| `--c-ink-mute` | `oklch(0.475 0.016 235)` | Metadata, column headers, helper captions |

### Surgical Petrol Accent & Beam Tokens
| Token | OKLCH Value | Role |
| :--- | :--- | :--- |
| `--c-accent` | `oklch(0.455 0.088 194)` | Primary CTA, active nav indicator, verified cohort highlights, beam head |
| `--c-accent-hover` | `oklch(0.395 0.085 194)` | Primary button hover |
| `--c-accent-active` | `oklch(0.340 0.078 194)` | Primary button pressed |
| `--c-accent-soft` | `oklch(0.955 0.022 194)` | Active nav pill, spotlight sheen, safe highlight surface |
| `--c-accent-line` | `oklch(0.825 0.050 194)` | Accent border for highlighted clinical containers |
| `--c-accent-ink` | `oklch(0.345 0.076 194)` | Accessible petrol text on `--c-accent-soft` |
| `--c-on-accent` | `oklch(0.99 0.002 95)` | Crisp alabaster text on `--c-accent` fills |
| `--c-beam-trail` | `oklch(0.455 0.088 194 / 0.14)` | Subtle Magic UI `BorderBeam` & `AnimatedBeam` trail |
| `--c-grid-dot` | `oklch(0.215 0.016 235 / 0.075)` | Architectural Magic UI `DotPattern` backdrop dots |

### Clinical Status Quadruples (`base` / `soft` / `line` / `ink`)
- **Verified / Clean (`--c-ok`, hue `158`):** `0 Leaks`, `0 Clean`, `PASS`, safe aggregate disclosed (`>= 10` patients).
- **Audit Warning (`--c-warn`, hue `70`):** Duplicate row notices, differencing-attack governance notice.
- **Privacy Block / Rejection (`--c-danger`, hue `18`):** `< 10 Suppressed` privacy gate, `IMPOSSIBLE_DATE` / `STOP_BEFORE_START` / `ORPHAN_PATIENT` rejections.
- **Clinical Entity Info (`--c-info`, hue `248`):** `patients.csv`, date normalization, and lab unit standardization tags.

---

## 3. Typography & Tabular Hierarchy

| Role | Font Family Token | Scale & Rules |
| :--- | :--- | :--- |
| **Editorial Display** | `--font-display` (`Newsreader`, Georgia, serif) | Hero benchmark question (`30px/1.22`, `-0.02em`), headline verified count (`48px/1.05`, `-0.03em`). One weight, one color, never mixed-italic words inside roman heads. |
| **Clinical UI Sans** | `--font-sans` (`IBM Plex Sans`, system-ui) | Page title (`20px`, `600`), panel title (`16px`, `600`), body & controls (`14px/1.5`), sentence-case table headers & labels (`12px`, `500–600`, **untracked**, never uppercase). |
| **Clinical Data Mono** | `--font-mono` (`IBM Plex Mono`, monospace) | Always paired with `tabular-nums` for SNOMED/LOINC codes, row counts, CSV row indices, retention percentages, and HMAC audit IDs. |

---

## 4. Spatial Rhythm & Responsive Shell

- **Grid Base:** Strict `4px` / `8px` cadence (`p-4` = 16px, `p-6` = 24px, `gap-4` = 16px, `gap-6` = 24px).
- **Control Heights:** Primary inputs/buttons `36px` (`h-9`), compact filter controls `32px` (`h-8`).
- **App Shell:** Desktop left rail fixed at `256px` (`w-64 lg:sticky lg:top-0 lg:h-screen`) with anchored `Privacy Telemetry` footer; main canvas capped and centered at `max-w-5xl` so gutters expand cleanly on ultrawide displays (`1920px+`).
- **Overflow Safety:** `overflow-x: clip` on `html` and `body` (never `hidden` or `100vw`); image-bearing grids use `minmax(0, 1fr)` and `min-w-0`.

---

## 5. Elevation & Anti-Nesting Architecture

- **Flat Precision Panels:** Default workbench panels use `1px solid var(--c-line)` on `--c-card` with **zero drop shadow** (no border+shadow stacking).
- **Floating Overlays:** Modal command palette (`Ctrl+K`) uses `--shadow-dialog` and scrim `--c-scrim` with clean focus trapping.
- **Zero Card-in-Card Nesting:** Grouped metrics use hairline dividers (`divide-y` / `divide-x divide-line`) or top-level **Aceternity** `BentoGrid` cells rather than placing bordered cards inside bordered panels.

---

## 6. Component Library Architecture

| Library Pattern | File | Components & Clinical Purpose |
| :--- | :--- | :--- |
| **Magic UI** | `src/components/magicui/MagicUI.jsx` | `BorderBeam` (CSS `@property` conic light beam on Hero & Privacy Gate result), `DotPattern` (subtle architectural lab-sheet dot matrix), `NumberTicker` (GSAP tabular counter with decimal precision), `AnimatedPipelineBeam` (curved SVG bezier flow across Stages 1–4). |
| **Aceternity UI** | `src/components/aceternity/AceternityUI.jsx` | `BentoGrid` & `BentoCard` (12-column asymmetric clinical layout), `TracingBeam` (vertical SVG progress rail down the 6-step Cohort Funnel), `CardHoverEffect` (shared sliding clinical highlight across the 5 Recommended Clinical Questions). |
| **React Bits** | `src/components/reactbits/ReactBits.jsx` | `DecryptedText` (deterministic hex-to-clear reveal for HIPAA proofs & audit IDs), `SpotlightCard` (CSS-variable pointer sheen, zero React re-renders), `SegmentedControl` (sliding transform pill for Tab 3 rule/rejection filters), `ClinicalTablePill` & `NormalizationRuleBadge`. |
| **ThreeUI / WebGL** | `src/components/threeui/ThreeUIElements.jsx`, `src/components/CohortLatticeCanvas.jsx` | `ShaderButton`, `TactileHoloCard`, and interactive Three.js GLSL `k = 10` orbital privacy lattice (`performance.now()` loop). |
| **shadcn/ui** | `src/components/ui/primitives.jsx`, `src/components/ui/DataTable.jsx` | `Button`, `Badge`, `Panel`, `FieldLabel`, `TextInput`, `SelectInput`, `DashboardSkeleton`, and full-bordered `TableFrame` / `DataTable`. |

---

## 7. DataTable, Iconography, Motion & Accessibility

- **DataTable Density:** Full-bordered `rounded-lg border border-line`, sticky `bg-subtle` header, right-aligned `tabular-nums`, retention bars, and emerald `0 Clean` badges (never red for zero rejections).
- **Iconography:** Lucide `16px` / `14px` strokes mapped semantically (`Users` = patients, `Stethoscope` = conditions, `Pill` = medications, `FlaskConical` = observations, `ShieldCheck` / `ShieldAlert` = privacy gate).
- **Motion Discipline:** GSAP `3.15.1` + GPU-only CSS `transform` and `opacity` (`150ms–420ms`, `power3.out`). **Never** `transition: all`; **never** animate `width`, `height`, `top`, or `left`. Full `@media (prefers-reduced-motion: reduce)` bypass.
- **Accessibility:** Instant `2px solid var(--c-accent)` `:focus-visible` outline (`transition: none`), `role="alert"` validation banners, `role="tablist"` / `aria-selected`, keyboard `Ctrl+K` / `Escape` navigation.

---

## 8. 9-Skill Stack & Attribution

Built following the ordered **Designer -> Animator -> Library -> Review** workflow:
- **Designer Skills:** `frontend-design` (Anthropic), `design-taste-frontend` (Leonxlnx), `impeccable` (Paul Bakaus), `ui-ux-pro-max` (Next Level Builder), `hallmark` v2.0.0.
- **Animator Skills:** `gsap-core` / `gsap-react` / `gsap-scrolltrigger` (GSAP), `make-interfaces-feel-better` (Emil Kowalski: `text-wrap: balance/pretty`, antialiased smoothing, `scale(0.97)` tactile press, concentric radii), `threejs` / `threejs-animation` (mobile DPR cap + `IntersectionObserver` pause).
- **Library & UI Patterns:** `@designcodeio/threeui` (Meng To), **Magic UI** (`BorderBeam`, `DotPattern`, `NumberTicker`, `AnimatedPipelineBeam`), **Aceternity UI** (`BentoGrid`, `TracingBeam`, `CardHoverEffect`), **React Bits** (`DecryptedText`, `SpotlightCard`, `SegmentedControl`), **shadcn/ui** (`DataTable`, primitives).
- **Visual Direction Inspiration:** Benchling, Flatiron Health, Linear, Stripe, Vercel, and clinical/SaaS workbench studies from SaaSFrame, Refero, Land-book, One Page Love, and Awwwards.

