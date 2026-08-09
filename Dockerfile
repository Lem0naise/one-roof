# One Roof — hosted (private) deployment.
# Multi-stage: build TypeScript, then run a slim runtime image.
FROM node:20-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:20-slim AS run
WORKDIR /app
ENV NODE_ENV=production UK_PROPERTY_MODE=hosted PORT=8787
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
COPY public ./public
EXPOSE 8787
# UK_PROPERTY_TOKENS must be provided at runtime (comma-separated bearer tokens).
CMD ["node", "dist/entrypoints/http.js"]
