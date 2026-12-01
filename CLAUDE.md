# Voyage Tracable

Voyage Tracable company website. Live at **https://voyagetracable.com**.

## Stack

- Astro 5
- Tailwind 4
- GSAP, Lenis (scroll), Tone.js (audio), web-llm

## Build & Deploy

Run builds on the remote build host (`Studio`, `dcharlot@100.100.141.123`) rather than locally on the dev Mac, bring `dist/` back, and ship via `site-ops` to Cloudflare R2 (`openie-edge-sites`):

```bash
/Users/dcharlot/data-share/vibe-coding/site-ops/deploy/deploy.sh --prebuilt voyagetracable
```

## Git

- Remote: `git@github-personal:dcharlot65-personal/voyagetracable-web.git`
- Branch: `main`
