# One Roof — hosted (private) deployment.
# Multi-stage: build TypeScript, then run a slim runtime image.
FROM node:20-slim AS build
WORKDIR /app
COPY package*.json ./
# --ignore-scripts skips the `prepare` build hook here (tsconfig/src aren't
# copied yet); we build explicitly below once the source is in place.
RUN npm ci --ignore-scripts
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:20-slim AS run
WORKDIR /app
ENV NODE_ENV=production UK_PROPERTY_MODE=hosted PORT=8787
COPY package*.json ./
# Runtime deps only; skip the `prepare` hook (tsc is a devDep and dist is
# copied from the build stage below).
RUN npm ci --omit=dev --ignore-scripts
COPY --from=build /app/dist ./dist
COPY public ./public
COPY data ./data
EXPOSE 8787
# UK_PROPERTY_TOKENS must be provided at runtime (comma-separated bearer tokens).
CMD ["node", "dist/entrypoints/http.js"]
