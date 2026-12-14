# The build runs on the builder's own platform, never under emulation: the app ships no native
# code (node:sqlite is built in, the runtime packages are plain JavaScript), so its output and
# production node_modules work on every platform. The runtime stage below only copies files.
FROM --platform=$BUILDPLATFORM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    LADLEWELL_DATA=/data \
    BODY_SIZE_LIMIT=Infinity \
    NODE_NO_WARNINGS=1
COPY --from=build /app/build ./build
COPY --from=build /app/node_modules ./node_modules
COPY package.json ./
VOLUME /data
EXPOSE 3000
# /healthz answers once the server is up and its database reads; busybox wget is in the base image.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD wget -q -O /dev/null "http://127.0.0.1:${PORT}/healthz" || exit 1
USER node
CMD ["node", "build"]
