# Cloudflare Agents + react-native harness

<!-- GENERATED from registry.json by 2-shared/qa-kit/registry.py. Do not edit: change the registry entry. -->

Docs QA harness for CopilotKit + Cloudflare Agents (react-native): https://docs.copilotkit.ai/react-native/cloudflare-agents. One route per doc page, doc code verbatim, one clip per working page. The goal is to find doc defects; fixes that hide one are banned.

## Rules

`.qa/` is the vendored copy of the shared tooling and rules (written by the sync script; never edit it here). Only the core is always loaded; open the pack for the job at hand.

@.qa/rules/CORE.md

- Building or changing a page, probing, findings: [.qa/rules/packs/build.md](.qa/rules/packs/build.md)
- Recorder actions and clips: [.qa/rules/packs/clip.md](.qa/rules/packs/clip.md)
- Doc drift and versions: [.qa/rules/packs/drift.md](.qa/rules/packs/drift.md)

Every clip is watched by a person before it is uploaded. Never review, score or summarise a recorded clip, and never build anything that does.

## This harness

- Ports (never 3000 / 8000):
  - **8370**: Metro (React Native dev server); the debug app reaches it at 10.0.2.2:8370
  - **8371**: quickstart Copilot Runtime (MyCopilotApp/server.ts, built-in agent)
  - **8372**: page runtimes (MyCopilotApp/runtime/pages-server.ts), one per guide page with a Cloudflare agent
  - **8373**: page agents Worker (backend/, wrangler dev): one Durable Object class per page agent
  - **8379**: device mirror (autorecorder/actions/android-mirror.ts, started by the recorder): the emulator screen as the demo window
- Keys: `OPENAI_API_KEY`. Names in `.env.example`; values in gitignored env files locally and GitHub secrets in CI. Never print or commit them.
- The app is `MyCopilotApp/` (React Native CLI, Android). Each doc page is a screen in `MyCopilotApp/pages/<id>/`, opened with the deep link `copilotqa://page/<id>` (harness router `MyCopilotApp/App.tsx`).
- The recorder films the doc and the code in Chromium and the demo on the Android emulator: `autorecorder/actions/android-mirror.ts` (started by `npm run record`) shows the screen in the demo window and `autorecorder/actions/android.actions.ts` drives the app over adb.
- Probe on the emulator with `cd autorecorder && npm run probe -- <ids>` (tools/probe-android.mts; prompts and steps in tools/probe-prompts.json). One emulator runs one page at a time. The full probe is the CI run `mode=probe` (this template has no `mode=smoke`).
- The React Native quickstart is the generic one (Node `server.ts` with a built-in agent, no Cloudflare step). Guide pages quote Cloudflare Worker code (`onAGUIRun`, the showcase agents): each page's agent is a Durable Object class in `backend/` (wrangler dev, local workerd, no Cloudflare account), served at `/agents/<class in kebab case>` and registered with `HttpAgent` in `MyCopilotApp/runtime/pages-server.ts`.
- Env files: `backend/.dev.vars` (OPENAI_API_KEY, read by wrangler dev) and `MyCopilotApp/.env` (`OPENAI_API_KEY`).
- The doc's runtime port 8200 is overridden with its own `PORT`; guide pages' `localhost:8200` runtime URLs are `CHANGED:` to `10.0.2.2:<harness port>`.
- Start everything: `bash start-all.sh`. Recorder: `autorecorder/` (`npm run record -- --pages=<id>`, `doctor`); `autorecorder/core/` is generated, never edited here.
- `assignment.json` is the single record per page: status, findings, and for a working page its clip.

## Working from this repo alone

The rules mention files of the pipeline workspace (`registry.json`, `2-shared/qa-kit/sync.sh`, `registry.py`, `3-output/`). Without that workspace:
- Shared tools are in `.qa/`: `python .qa/pages/deliver.py`, `node .qa/tools/drift.mjs`, `npx tsx ../.qa/tools/probe.mts` (from `autorecorder/`).
- Put downloaded CI runs and approved clips in `out/<YYYY-MM-DD>/runs/` and `out/<YYYY-MM-DD>/deliver/` (gitignored), in place of `3-output/<date>/`.
- Ports, CI settings, the rules and `autorecorder/core/` are set in the pipeline workspace: never edit them here; ask the owner.
