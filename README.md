# 🧠 Mental Models

> A **bilingual (English 🇬🇧 / Spanish 🇪🇸), zero-to-expert** interactive site that teaches
> **mental models** — the cross-disciplinary thinking tools great decision-makers use.
> Animated, exercise-rich lessons build a **latticework** from "what is a model?" all the
> way to combining many models into a single expert judgment.

🎨 **Design:** orange, brutalist, light-first — see **[DESIGN.md](DESIGN.md)**

📖 **What it teaches:** the subject, mission and scope live in **[`TOPIC.md`](TOPIC.md)**.

---

## ✨ Overview

**Mental Models** is a zero-to-expert education site about the cross-disciplinary thinking
tools — built on a reusable, topic-agnostic skeleton. The structure: a slug-based catalog
ordered into a learning path (the latticework), MDX content authored in two languages, a kit
of reusable interactive React islands, SEO/Open-Graph generation, and an autonomous cron
builder that keeps writing courses. The subject lives in one file — [`TOPIC.md`](TOPIC.md).

What you get out of the box:

- 🎯 **Zero-to-expert path** — courses carry a `difficulty` tier (`beginner` → `expert`)
  and `dependencies`, plotted on the catalog as a roadmap.sh-style graph so the learning
  order is obvious. Beginner tiers assume **no background in the subject at all**.
- 🧠 **Teach-first content** — clear copy, worked examples, and animations that explain.
- 🌍 **Fully bilingual** — every lesson ships an English source and a peninsular-Spanish (es-ES) twin in parity.
- 🧩 **Reusable islands** — interactive React components you drop into MDX with one directive.
- 🔍 **SEO + Open Graph baked in** — canonical URLs, `hreflang`, JSON-LD, and auto-generated share images.
- 🤖 **Autonomous builder** — an optional cron job that researches, writes, validates and commits the next course.
- ⚡ **Static & fast** — Astro static output deployed on Cloudflare Pages.

The catalog is seeded with a build queue of the most important models (see
`src/lib/upcoming.ts`) — they render as "Coming soon" nodes on the dependency graph until
the authoring chain (or the cron builder) writes them. Author the next one with the
`new-lesson` skill.

---

## 🚀 Quickstart

```sh
git clone <your-fork-url> mental-models && cd mental-models
bun install
bunx playwright install chromium   # one-time: needed for OG image generation
bun run dev                        # → http://localhost:4321
```

The subject is already set up (see [`TOPIC.md`](TOPIC.md)). To write the next course, run
the **`new-lesson`** skill in Claude Code — it chains research → copy → animations →
exercises → translation. See [Agents & skills](#-agents--skills).

---

## 🎓 What it teaches — `TOPIC.md`

The subject lives in **one file**: [`TOPIC.md`](TOPIC.md). It is the single source of truth
for *what* this site teaches — the subject, the zero-to-expert mission, the in-scope /
out-of-scope boundaries, what each difficulty tier means *for this subject*, the tag
taxonomy (learning paths), and the voice rules. `CLAUDE.md`, the authoring skills, and the
autonomous cron builder all read it.

You don't edit it by hand on day one — the `bootstrap-topic` skill fills it in interactively.
After that, `TOPIC.md` is what you tweak when you want to widen scope or adjust the ladder.

---

## 🛠️ Tech stack

| Layer | Choice |
| --- | --- |
| 🚀 Framework | **[Astro 7](https://astro.build)** — static output (`output: 'static'`) |
| 📦 Runtime / package manager | **[Bun](https://bun.sh)** — runtime, installer, script runner |
| ⚛️ Interactivity | **React 19** islands (`@astrojs/react`), hydrated `client:visible` |
| 🎨 Styling | **Tailwind CSS v4** (`@tailwindcss/vite`) — tokens in `src/styles/global.css` |
| 📝 Content | **MDX** content collections (`@astrojs/mdx`) |
| 🌐 i18n | Astro i18n (en default, es prefixed) + `@astrojs/sitemap` |
| 🖼️ OG images | **Playwright** (chromium) screenshots of branded card routes |
| ☁️ Hosting | **[Cloudflare Pages](https://pages.cloudflare.com)** with native GitHub integration |

---

## 📋 Commands

| Command | Action |
| --- | --- |
| `bun run dev` | 🔥 Dev server with HMR at `localhost:4321` (drafts visible) |
| `bun run build` | 🏗️ Production build to `./dist/` |
| `bun run preview` | 👀 Preview the built site locally |
| `bun run check` | ✅ `astro check` + `tsc --noEmit` type checks |
| `bun run og:generate` | 🖼️ Screenshot OG cards from an existing `dist/` build |
| `bun run og:build` | 🏗️🖼️ `build` then `og:generate` |
| `bun run pre-commit` | 🧹 `audit:fix` + `check` + `build` + `og:generate` — run manually before committing |
| `bun run astro ...` | 🧰 Astro CLI (`astro add`, etc.) |

---

## 🧭 Project conventions

### The `@` import alias

Everything under `src/` imports siblings with the `@` alias (`@` = `src/`):

```ts
import { SITE } from '@/lib/site';
import { MCQ } from '@/components/react/MCQ';
import { Quiz } from '@/components/react/Quiz';
```

Use it for **all** intra-`src` imports. Scripts under `scripts/` live outside
`src/` and use normal relative / node imports.

### ✍️ Content authoring

Content is two `astro:content` collections, validated in `src/content.config.ts`.
Collection ids are locale-prefixed: `<lang>/<topic>` for topics and
`<lang>/<topic>/<lesson>` for lessons.

```text
src/content/
├── topics/
│   ├── en/getting-started.mdx          # /getting-started
│   └── es/getting-started.mdx          # /es/getting-started
└── lessons/
    ├── en/getting-started/welcome.mdx     # /getting-started/welcome
    └── es/getting-started/welcome.mdx     # /es/getting-started/welcome
```

- **Topic frontmatter:** `title`, `description` (required); optional `tagline`,
  `icon` (emoji, default `📘`), `order`, `accent` (`brand` | `accent`), `draft`, `seo`.
- **Lesson frontmatter:** `title`, `description`, `topic` (owning topic's id)
  (required); optional `order`, `minutes`, `updated`, `draft`, `seo`.

Author bodies in MDX and import each React island directly from
`@/components/react/<Component>` (`Callout`, `MCQ`, `Quiz`, `Reveal`,
`FillBlank`, `MatchConcepts`, …) with a client directive. See
**[DESIGN.md](DESIGN.md)** for the full component inventory.

### 🌐 i18n (en / es)

- English is the **default**, served unprefixed (`/catalog`).
- Spanish is prefixed (`/es/catalog`) — always **peninsular** Spanish (es-ES, Castilian).
- UI strings live in `src/i18n/ui.ts`; helpers in `src/i18n/utils.ts`.
- `hreflang` alternates and a localized sitemap are emitted automatically.

### 🖼️ SEO & Open Graph

Every page carries SEO meta via `src/components/seo/Seo.astro`. Each page's share
image path is resolved through `ogImagePath(pathname)` in **`src/lib/og.ts`** — the
single source of truth for the slug convention. `bun run pre-commit` screenshots a
branded **1200×630** card per page into `public/og/<slug>.png`, which are committed
so production references resolve to real static assets.

---

## 🤖 Agents & skills

This repo is **agent-friendly**. The same authoring know-how is available to every
assistant:

- 🟣 `CLAUDE.md` — project guide for Claude Code (also exposed as `Agents.md`, a symlink).
- 🧠 `.claude/skills/` — Claude Code skills:
  - `research-topic` → `new-lesson` → (`lesson-copy`, `lesson-animations`,
    `exercise-components`, `translate-lesson`) — the end-to-end authoring chain.
- 💎 `.agents/skills/` — the same skills exposed for agent-agnostic tooling
  (a symlink to `.claude/skills`, so the two never drift).

The authoring skills chain end-to-end: **research → copy → animations → exercises →
translate**, orchestrated by `new-lesson`.

---

## 🤖 Autonomous cron builder

The template can build itself. Two native cron jobs (run as your local user, no CI, no git
hooks) keep the catalog growing and the build system improving:

- **Builder** — `scripts/daily-lesson.sh` builds the next course (the lowest-`order` entry
  in `src/lib/upcoming.ts`, within the scope in `TOPIC.md`), en + es, then validates,
  commits and pushes.
- **Improver** — `scripts/improve-daily-lesson.sh` weekly reviews recent builder runs and
  applies one small, evidence-based improvement to the execution system itself.

Install (or update / remove) both jobs with **one idempotent command** that derives the
repo path and flock lock name automatically — no hand-edited paths:

```sh
scripts/install-cron.sh            # install / update both jobs (idempotent)
scripts/install-cron.sh --list     # show the lines this repo would manage
scripts/install-cron.sh --builder  # only the builder
scripts/install-cron.sh --remove   # remove this repo's jobs
```

Tune via `CRON_TZ`, `BUILDER_SCHEDULE`, `IMPROVER_SCHEDULE`. Full operations guide:
**[docs/daily-lesson-automation.md](docs/daily-lesson-automation.md)**.

---

## Deployment

Cloudflare Pages builds this static Astro site through its native GitHub integration.
Each push to `main` in `alexfdez1010/mental-models` publishes production; branch
previews are handled by Pages. No deployment workflow or repository deployment
secrets are required.

The Pages project is `mental-models`; its Cloudflare URL is
`https://mental-models-3fp.pages.dev`. Cloudflare Web Analytics is enabled in the
project and injects its script during deployment.

Configure the Pages project with the repository root as its root directory:

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Build command | `bun run build` |
| Build output directory | `dist` |
| `BUN_VERSION` | `1.3.12` |
| `NODE_VERSION` | `24.20.0` |
| `PUBLIC_SITE_URL` | `https://mental-models.alejandrofernandezcamello.me` |

Keep `PUBLIC_SITE_URL` set to the production domain in both production and preview
environments so canonical URLs, hreflang, sitemaps and Open Graph URLs stay stable.
The static build needs no Astro hosting adapter. Astro renders in its default
directory format with `trailingSlash: 'never'` to preserve page URLs and locale
detection. After rendering, `scripts/flatten-cloudflare-html.ts` moves nested
`index.html` pages to sibling `.html` files, leaving the root index and 404 intact.
Pages then serves the existing extensionless URLs without adding a trailing slash.

The build generates `public/_redirects` from `roadmapTags` to preserve the retired
learning-path URLs as HTTP 301 redirects to the catalog filters. `public/_headers`
contains the security headers and asset cache policy. Astro copies both files into
`dist` for Pages to apply.

The previous Vercel deployment remains available externally as a migration rollback.
Only change the existing domain's DNS after the GitHub-triggered Pages build passes
and its preview has working bilingual pages, exercises, redirects, assets and SEO
metadata. Record the previous DNS target before changing it; restoring that target
routes traffic back to Vercel if required. Check HTTPS and the same routes on the
production domain after the switch.

The previous DNS record is a DNS-only CNAME from `mental-models` to
`0d45d95974119627.vercel-dns-017.com` with automatic TTL. Keep the Vercel project
available while validating the Cloudflare deployment so this target remains a
working rollback.

## 📄 License

Released under the [MIT License](LICENSE).
