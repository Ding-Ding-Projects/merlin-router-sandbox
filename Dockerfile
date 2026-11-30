# Merlin Router Sandbox
#
# The sandbox is a single Node process with no runtime dependencies. The image
# is deliberately small and runs unprivileged.

FROM node:24.22.1-bookworm-slim@sha256:be8204d4bd327363357f532187b752ff62759c31bedf98e9e18fc08c9cbd605c

ARG BUILD_DATE=unknown
ARG SOURCE_REVISION=unknown
ARG APP_VERSION=0.1.0

LABEL org.opencontainers.image.title="Merlin Router Sandbox" \
      org.opencontainers.image.description="A disposable Asuswrt-Merlin router you can break, seeded from the firmware's own settings table." \
      org.opencontainers.image.source="https://github.com/Ding-Ding-Projects/merlin-router-sandbox" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.revision=$SOURCE_REVISION \
      org.opencontainers.image.created=$BUILD_DATE \
      org.opencontainers.image.version=$APP_VERSION

WORKDIR /app

COPY package.json ./
COPY server ./server
COPY public ./public
COPY source-data ./source-data

RUN mkdir -p /data && chown -R node:node /data /app

USER node

ENV NODE_ENV=production \
    PORT=8791 \
    BIND_ADDRESS=0.0.0.0 \
    DATA_DIR=/data \
    APP_VERSION=$APP_VERSION \
    SOURCE_REVISION=$SOURCE_REVISION \
    BUILD_DATE=$BUILD_DATE

EXPOSE 8791

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8791/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server/index.mjs"]
