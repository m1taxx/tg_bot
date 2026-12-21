# Zero-dependency runtime using Node 22+ built-in fetch and node:sqlite
FROM node:22-slim

WORKDIR /app

COPY package.json ./
COPY tgcloud ./tgcloud
COPY local ./local

RUN mkdir -p /data

ENV NODE_ENV=production
ENV LOCAL_DB_PATH=/data/bot.sqlite

VOLUME ["/data"]

CMD ["node", "--import", "./local/register.mjs", "local/run.mjs"]
