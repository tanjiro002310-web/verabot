# Vera • magicpin merchant assistant

Fastify accepts versioned contexts, selects one timely signal per merchant and returns a WhatsApp draft. The engine filters missing references, expired and placeholder events, duplicate suppression keys, opt-outs and out-of-scope customer contact before spending tokens. It limits consecutive unanswered sends to three per recipient. Customer messages use the shop’s identity. No messages are actually delivered or appointments booked.

The category and trigger playbooks provide a draft and a constrained prompt. Groq GPT-OSS 120B handles composition and GPT-OSS 20B handles short questions. A five-call queue, time limits, versioned cache, JSON validation, number checks and fallback drafts limit failures. Commitment, stop and automated replies use local rules. Equal versions get 409 following API example 1.5, with no state change. Run one process. Restart or POST /v1/teardown clears memory.

## Local run

Use Node 22. From bot, run `npm install`, `npm test`, `npm run build`. Copy .env.example to .env, fill team fields and a private Groq key, then run `node --env-file=.env dist/server.js`. Without a key the server uses local drafts. Check http://localhost:8080/v1/healthz. Never commit .env.

For the separate official challenge folder beside bot, run `cd ../challenge && python3 dataset/generate_dataset.py --seed-dir dataset --out expanded && cd ../bot`. Run `npm run audit:data` for the offline Fastify injection test. Node 26 can also run `node tests/offline.ts` and `node tests/data.ts` without dependencies. The latter prints synthetic messages for local review only. Start with a fresh server for the official simulator. From bot run `set -a; source .env; set +a; cd ../challenge; python3 judge_simulator.py` using the locally configured simulator. It uses wall time, so expired fixtures can produce fewer actions.

## Deployment and tradeoffs

Push only bot contents as the repository root. Create a Render Blueprint from render.yaml, set secret and metadata values, then check /v1/healthz and /v1/metadata. Keep the instance awake during judging. Free instances may sleep and lose state. The container builds from source without copying .env.

Local drafts have limited language coverage and simple follow-ups. Validation cannot verify every semantic claim. The most useful additional inputs would be live slot availability, explicit campaign consent and delivery outcomes. The original challenge materials are separate from this source package.

On macOS, double-click VerifyVera.command in the existing project after configuring .env. It installs packages, builds, tests, audits the expanded data, runs a temporary server and executes the simulator. The additional scoring pass loads customer seeds omitted by the simulator and uses 26 April 2026 to reproduce fixture timing. This consumes Groq quota. No deployment is performed.

## Diagnostic evaluation

VerifyVera.command enables diagnostics only on the local loopback server. Use only the supplied synthetic examples. The production command leaves diagnostics off. Each scored message updates judge-details.md and judge-details.json in bot. These files contain generated messages and judge feedback and are ignored by Git. The report ranks trigger kinds, merchant categories and composers using only live ratings, with sample counts. A deterministic draft can receive a live rating. Failed generation attempts include retries that ultimately succeeded. The summary files baseline-results.json and comparison-results.json predate per-message diagnostics.

The diagnostic baseline is 504/700 on 14 historical seed actions. Six Groq drafts averaged 38.33/50 and eight template drafts averaged 34.25/50. Different triggers took each path, so the difference is descriptive. The subsequent template, grounding and follow-up changes have passed local tests but have no new live score. Use the existing project folder with the separate official challenge folder and private .env for live evaluation.
