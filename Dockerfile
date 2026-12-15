FROM node:22-slim

WORKDIR /app

# Install all dependencies (including Vite/React/Tailwind/Firebase for build)
COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci --include=dev --no-audit --no-fund; else npm install --include=dev --no-audit --no-fund; fi

COPY . .
RUN npm run build \
  && npm cache clean --force \
  && mkdir -p /app/data /app/backups /app/audit-engine/data \
  && chmod -R 777 /app/data /app/backups /app/audit-engine/data

ENV NODE_ENV=production
ENV NODE_OPTIONS=--max-old-space-size=384
ENV RESHOES_DB_PATH=/app/data/reshoes_production.db
ENV RESHOES_CONTAINER_LIFETIME_MS=86400000
EXPOSE 3000

CMD ["npm", "start"]
