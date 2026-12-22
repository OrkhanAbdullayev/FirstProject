FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production DB_PATH=/data/tripboard.db
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src ./src
EXPOSE 4000
# Mount a persistent disk at /data, or every deploy starts with an empty database.
# Hosts mount it owned by root, so take ownership first, then run as "node".
CMD ["sh", "-c", "mkdir -p /data && chown -R node:node /data && exec setpriv --reuid=node --regid=node --init-groups node src/index.ts"]
