# syntax=docker/dockerfile:1
FROM node:24-alpine

ENV NODE_ENV=production \
    PORT=3000

WORKDIR /app

# Install dependencies first (better layer caching). The app currently has
# zero runtime dependencies, so this is fast and works offline in CI caches.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

# Copy application source only (tests / Jenkins files are excluded via
# .dockerignore and are not needed in the runtime image).
COPY src ./src

# Run as the built-in non-root `node` user.
USER node

EXPOSE 3000

# Healthcheck hits the same /health endpoint the Jenkins smoke test uses.
# Uses Node's built-in fetch so no curl/wget needs to be installed.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/health').then((r) => { if (!r.ok) process.exit(1); }).catch(() => process.exit(1));"

CMD ["node", "src/server.js"]
