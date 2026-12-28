# The build runs on the builder's own platform, never under emulation: its output is plain JavaScript and
# works on every platform. The one native package (sharp, which resizes photos) comes ready-built, so the
# production node_modules are installed for the image's platform from here too.
FROM --platform=$BUILDPLATFORM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build
# npm installs the glibc builds of sharp as well; Alpine uses the musl ones.
ARG TARGETARCH
RUN cpu="$TARGETARCH"; if [ "$cpu" = amd64 ]; then cpu=x64; fi; \
    npm ci --omit=dev --os=linux --libc=musl --cpu="$cpu" \
    && rm -rf node_modules/@img/sharp-linux-* node_modules/@img/sharp-libvips-linux-*

FROM node:22-alpine AS runtime
# Security fixes newer than the base image. The app runs on node alone, so the package managers that come
# with the base, and the packages they bundle, are left out.
RUN apk upgrade --no-cache \
    && rm -rf /usr/local/lib/node_modules /opt/yarn-* \
        /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    LADLEWELL_DATA=/data \
    BODY_SIZE_LIMIT=Infinity \
    NODE_NO_WARNINGS=1
COPY --from=build /app/build ./build
COPY --from=build /app/node_modules ./node_modules
COPY package.json ./
# A new volume takes its owner from here; made by Docker it would be root's, and the app couldn't write to it.
RUN mkdir /data && chown node:node /data
VOLUME /data
EXPOSE 3000
# /healthz answers once the server is up and its database reads; busybox wget is in the base image.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD wget -q -O /dev/null "http://127.0.0.1:${PORT}/healthz" || exit 1
USER node
CMD ["node", "build"]
