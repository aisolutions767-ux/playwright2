# ---- Base image ----
FROM node:20-bookworm-slim

# Avoid interactive prompts during apt installs
ENV DEBIAN_FRONTEND=noninteractive

# ---- System dependencies required for headless Chromium/WebGL rendering ----
# This list covers font rendering, GTK/X11 libs, audio, GL/GBM, and NSS —
# everything Playwright's Chromium build needs to run in a headless
# container without a real display or GPU.
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    fonts-liberation \
    fonts-noto-color-emoji \
    libasound2 \
    libatk-bridge2.0-0 \
    libatk1.0-0 \
    libatspi2.0-0 \
    libcairo2 \
    libcups2 \
    libdbus-1-3 \
    libdrm2 \
    libexpat1 \
    libgbm1 \
    libglib2.0-0 \
    libgtk-3-0 \
    libnspr4 \
    libnss3 \
    libpango-1.0-0 \
    libpangocairo-1.0-0 \
    libx11-6 \
    libx11-xcb1 \
    libxcb1 \
    libxcomposite1 \
    libxdamage1 \
    libxext6 \
    libxfixes3 \
    libxi6 \
    libxrandr2 \
    libxrender1 \
    libxshmfence1 \
    libxss1 \
    libxtst6 \
    wget \
    xdg-utils \
    xvfb \
    --no-install-recommends \
    && rm -rf /var/lib/apt/lists/*

# ---- App setup ----
WORKDIR /app

# Install dependencies first (better layer caching)
COPY package.json package-lock.json* ./
RUN npm install --omit=dev

# Install Playwright's Chromium browser binary + its own OS deps helper
# (--with-deps re-checks/adds anything apt-get above might have missed)
RUN npx playwright install --with-deps chromium

# Copy application source
COPY . .

# Railway provides PORT via env var; default to 3000 for local runs
ENV PORT=3000
EXPOSE 3000

# Run as a non-root user for better container security
RUN groupadd -r pwuser && useradd -r -g pwuser -G audio,video pwuser \
    && mkdir -p /home/pwuser/Downloads \
    && chown -R pwuser:pwuser /home/pwuser \
    && chown -R pwuser:pwuser /app

USER pwuser

CMD ["node", "index.js"]
