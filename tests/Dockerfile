# Builds Exhibit and runs all tests in Chromium, without a GPU. Woodpecker uses it for every push to main.
# To run it yourself: docker build -f tests/Dockerfile .
FROM node:24-trixie-slim@sha256:fc3d17e5f2086c620cceb5410af6a7b1e44e6e3079865fbd991101784c896fe6 AS machine
RUN apt-get update && apt-get install -y --no-install-recommends python3 ffmpeg
WORKDIR /exhibit
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund && npx playwright install --with-deps chromium

FROM machine AS tested
COPY . .
RUN npm run build
# The browser tests run alone, because they fail on a busy machine. The others run three at a time.
RUN export SOFTWARE_GL=1; node --test tests/browser.test.mjs; browser=$?; \
    node --test --test-concurrency=3 $(ls tests/*.test.mjs | grep -v browser) && exit $browser
