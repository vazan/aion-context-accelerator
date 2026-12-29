# Clean Linux build and test:  docker build -f test.Dockerfile --build-arg NODE=24 --progress plain .
ARG NODE=22
FROM node:${NODE}-bookworm-slim
WORKDIR /app
RUN npm install -g pnpm@11.15.1
COPY . .
RUN pnpm install --frozen-lockfile --ignore-scripts \
 && pnpm run typecheck \
 && pnpm test \
 && pnpm run build \
 && node dist/cli.js --help
