# syntax=docker/dockerfile:1@sha256:87999aa3d42bdc6bea60565083ee17e86d1f3339802f543c0d03998580f9cb89
# Builds Exhibit and runs all tests in Chromium, without a GPU. Woodpecker uses it for every push to main.
# To run it yourself: docker build -f tests/Dockerfile .
# An ordinary Docker build uses the Node image's npm. Woodpecker supplies
# its patched copy as a named context before any project packages are read.
ARG NPM_SOURCE=node-base
FROM node:24-trixie-slim@sha256:fc3d17e5f2086c620cceb5410af6a7b1e44e6e3079865fbd991101784c896fe6 AS node-base
FROM ${NPM_SOURCE} AS npm-source
FROM node-base AS machine
RUN rm -rf /usr/local/lib/node_modules/npm
COPY --from=npm-source /usr/local/lib/node_modules/npm/ /usr/local/lib/node_modules/npm/
RUN npm --version
RUN apt-get -o APT::Update::Error-Mode=any update && DEBIAN_FRONTEND=noninteractive apt-get upgrade -y && rm -rf /var/lib/apt/lists/*
RUN apt-get update && apt-get install -y --no-install-recommends python3 ffmpeg
WORKDIR /exhibit
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund && npx playwright install --with-deps chromium

FROM machine AS tested
COPY . .
RUN npm run build
# The browser tests run alone, because they fail on a busy machine. The others run three at a time.
RUN node --test tests/browser.test.mjs; browser=$?; \
    node --test --test-concurrency=3 $(ls tests/*.test.mjs | grep -v browser) && exit $browser
