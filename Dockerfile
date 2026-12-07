FROM node:26-alpine AS build
WORKDIR /app
RUN echo "os-refresh 2026-06-05" && apk upgrade --no-cache
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:26-alpine AS runtime
WORKDIR /app
RUN echo "os-refresh 2026-06-05" && apk upgrade --no-cache
ENV NODE_ENV=production \
    PORT=3000
COPY --from=build /app/dist ./dist
COPY server.mjs package.json ./
EXPOSE 3000
USER node
CMD ["node", "server.mjs"]
