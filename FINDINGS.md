# Findings: CopilotKit docs, Cloudflare Agents + React Native

Open doc defects for https://docs.copilotkit.ai/react-native/cloudflare-agents, found by following each page verbatim in this harness and probing every page on an Android emulator in CI (`mode=probe`, 2 runs for every failing page).

Stack: `@copilotkit/react-native` 1.90.2, `@copilotkit/runtime` 1.90.2, `@ag-ui/client` 1.0.5, React Native 0.88.1 (React Native CLI), React 19.3.0, Expo 58.0.26 (Expo modules) · Worker: `agents` 0.38.1, `@ag-ui/cloudflare-agents` 0.2.2, `ai` 7.1.18, `@ai-sdk/openai` 4.0.143, `wrangler` 4.177.0 (local workerd) · Node 24 · Android emulator API 36 (x86_64), Ubuntu (CI) · docs snapshot 2026-12-23.

## Dev blockers

## Minor notes

## Build-only
