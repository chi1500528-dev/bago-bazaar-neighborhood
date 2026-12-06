# Bago Market / ပဲခူးဈေး

A bilingual marketplace and merchant workspace. Myanmar Unicode is the default; English is second. Continue development in the [existing Lovable project](https://lovable.dev/projects/6e6eef8d-326f-46b0-8e8e-90972e48629a).

## Current foundation

- Active application checkpoint: **`406f924`**, the approved redesign and migration-free functional repairs.
- The complete **`codex/bago-market-repair`** branch remains preserved, including later backend-safety work. Its documentation is imported for reference only; its later code and SQL are not integrated.
- Current production hosting: **Google Cloud VPS, Caddy, Bun and Nitro `node-server`**. The owner handles deployment. Netlify and Cloudflare are alternative/historical options. Existing target configurations remain unchanged.
- This is pre-launch testing with no real customer transactions, as reported by the owner. Existing application and database backups and successful isolated VPS runtime testing of `406f924` were also reported by the owner, not reverified during cleanup.

## Stack and development

TanStack Start v1 / React 19, TanStack Router and React Query, Tailwind CSS v4, Supabase Auth/database/private Storage, and the same-origin Supabase HTTP relay. Locally bundled Noto Sans Myanmar, Figtree and Fraunces are retained. Capacitor remains a shell around the hosted application.

```sh
bun install
bun run dev
```

Use the existing Lovable preview and automatic build checks when working in Lovable. Do not run unnecessary audits, repeat completed verification, or rebuild completed features. A preview compilation is not evidence of a VPS deployment.

## Documentation and authority

1. [AGENTS.md](AGENTS.md): current implementation safeguards and architecture.
2. [Project Knowledge](docs/project-knowledge.md): concise permanent owner requirements.
3. [Roadmap](roadmap.md): completed foundation, remaining Packages A/B/C and launch follow-ups.
4. [Final Codex handover](BAGO-MARKET-HANDOVER.md) and [backend-safety checkpoint](docs/backend-safety-checkpoint.md): preserved branch reference and future release dependencies.
5. [Historical reports](docs/archive/README.md) and [historical plans](.lovable/plan/README.md): retained evidence; superseded wherever they conflict with current requirements.

UI text stays in the bilingual dictionary, reusable business rules stay platform-neutral, RLS remains the access-control authority, and private media stays behind signed URLs. See `AGENTS.md` for exact conventions.

## Change boundaries

Pending SQL stays unapplied until separate explicit approval. `catalog-effective-price.sql` remains deferred. The CSV atomic-stock draft and newer safety SQL revisions remain on the Codex branch, not copied into main by this cleanup. Preserve existing Supabase data, approved artwork, tests, configuration and unverified unused files. Do not publish or deploy without a separate request.
