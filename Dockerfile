FROM node:22-slim

# Install Python3, unzip, Deno (fast JS runtime for yt-dlp), and latest yt-dlp
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    curl \
    unzip \
    ca-certificates \
  && curl -fsSL https://deno.land/install.sh | DENO_INSTALL=/usr/local sh \
  && curl -L https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp \
  && chmod a+rx /usr/local/bin/yt-dlp \
  && apt-get clean \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev

COPY . .

ENV NODE_ENV=production
ENV NODE_OPTIONS="--max-old-space-size=160"
ENV PORT=7860

EXPOSE 7860

CMD ["node", "server.js"]
