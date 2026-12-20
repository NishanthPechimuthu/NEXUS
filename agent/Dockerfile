FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm install --omit=dev --no-audit --no-fund

COPY src ./src

RUN mkdir -p /etc/nexus-agent /var/lib/nexus-agent \
  && addgroup -S nexus-agent && adduser -S nexus-agent -G nexus-agent \
  && chown -R nexus-agent:nexus-agent /etc/nexus-agent /var/lib/nexus-agent

ENV NEXUS_CONFIG_PATH=/etc/nexus-agent/config.json
ENV NEXUS_CREDENTIALS_PATH=/etc/nexus-agent/credentials.json
ENV NEXUS_QUEUE_PATH=/var/lib/nexus-agent/queue.json

USER nexus-agent

CMD ["node", "src/index.js"]
