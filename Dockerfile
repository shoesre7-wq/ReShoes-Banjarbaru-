FROM node:22-slim

WORKDIR /app

COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci --omit=dev; else npm install --no-audit --no-fund; fi

COPY . .
RUN npm run build && mkdir -p /app/data

ENV NODE_ENV=production
ENV PORT=8080
ENV RESHOES_DB_PATH=/app/data/reshoes_production.db
EXPOSE 8080

CMD ["npm", "start"]
