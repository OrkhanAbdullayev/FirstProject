FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production DB_PATH=/data/tripboard.db
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src ./src
RUN mkdir /data && chown node:node /data
USER node
# Mount a persistent volume at /data, or every deploy starts with an empty database.
VOLUME /data
EXPOSE 4000
CMD ["node", "src/index.ts"]
