FROM node:22-alpine AS build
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
USER node
CMD ["node", "build"]
