# Tools image for cloud work: ffmpeg, Chrome's libraries, fonts, Python, Node.js. No platform code in it.
# The harness worker image is built on it (packages/harness/docker/Dockerfile, packages/harness/docs/cloud.md).
FROM ubuntu:24.04
ARG NODE_VERSION=22.24.0

# ffmpeg (voice, QA, Shorts), python3 (framing/pace checks), espeak-ng (free draft voice on Linux),
# Chrome's libraries for Remotion, and Noto fonts so Hindi/Telugu/Tamil text renders.
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      ffmpeg python3 espeak-ng ca-certificates curl xz-utils git \
      libnss3 libdbus-1-3 libatk1.0-0t64 libatk-bridge2.0-0t64 libgbm1 libasound2t64 libxrandr2 libxkbcommon0 libxfixes3 \
      libxcomposite1 libxdamage1 libpango-1.0-0 libcairo2 libcups2t64 \
      fonts-noto-core fonts-noto-ui-core fonts-noto-color-emoji \
  && rm -rf /var/lib/apt/lists/*
# Node.js LTS from nodejs.org (checksum-verified)
RUN arch=$(dpkg --print-architecture | sed 's/amd64/x64/') \
  && curl -fsSLO https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-${arch}.tar.xz \
  && curl -fsSL https://nodejs.org/dist/v${NODE_VERSION}/SHASUMS256.txt | grep " node-v${NODE_VERSION}-linux-${arch}.tar.xz$" | sha256sum -c - \
  && tar -xJf node-v${NODE_VERSION}-linux-${arch}.tar.xz -C /usr/local --strip-components=1 --exclude='*.md' --exclude=LICENSE \
  && rm node-v${NODE_VERSION}-linux-${arch}.tar.xz && node --version

ENV NODE_ENV=production PYTHONDONTWRITEBYTECODE=1 FORCE_COLOR=0
WORKDIR /work
