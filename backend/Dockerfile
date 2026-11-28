# Build context: repository root (the API reads ../database/migrations and ../docs/openapi.yaml)
FROM node:20-alpine
WORKDIR /app/backend
COPY backend/package*.json ./
RUN npm ci --omit=dev
COPY backend/ ./
COPY database/ /app/database/
COPY docs/openapi.yaml /app/docs/openapi.yaml
ENV NODE_ENV=production
EXPOSE 4000
# Apply pending migrations, then start the API.
CMD ["sh", "-c", "node src/db/migrate.js && node src/server.js"]
