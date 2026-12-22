# Harness cloud worker: takes `where: cloud` (and `any`) jobs from the shared queue, runs them, uploads the outputs.
# Tools (ffmpeg, Chrome libraries, Noto fonts, Node 22) come from the platform's own worker image (worker/Dockerfile).
# Build from the repo root: docs/cloud.md.
ARG BASE=vp-worker
FROM ${BASE}
WORKDIR /harness
COPY package.json package-lock.json ./
COPY packages/harness/package.json ./packages/harness/
RUN npm ci --omit=dev --workspace @studio/harness --no-audit --no-fund
COPY packages/harness/cli ./packages/harness/cli
COPY packages/harness/src ./packages/harness/src
COPY packages/harness/docker/worker.mjs ./packages/harness/docker/worker.mjs
ENV HARNESS_CHANNEL=/work/channel
ENTRYPOINT ["node", "/harness/packages/harness/docker/worker.mjs"]
