FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html vite.config.js ./
COPY src ./src
RUN npm run build

FROM node:24-bookworm-slim
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY --chown=node:node --from=build /app/src/core/provider.js /app/src/core/settings.js /app/src/core/sanitize.js ./src/core/
COPY --from=build /app/node_modules/yaml ./node_modules/yaml
COPY package.json config.yaml.bak ./
COPY server ./server
RUN mkdir -p /app/data && chown node:node /app/data
USER node
EXPOSE 3000
VOLUME ["/app/data"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 CMD ["node", "server/healthcheck.js"]
CMD ["node", "server/index.js", "--container"]
