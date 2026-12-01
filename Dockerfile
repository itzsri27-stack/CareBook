FROM node:20-bookworm-slim

WORKDIR /app

# better-sqlite3 uses a native module; these tools allow a reliable build on the selected Node image.
RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY . .
RUN mkdir -p /app/database && chown -R node:node /app

ENV NODE_ENV=production \
    PORT=3000 \
    DATA_DIR=/app/database \
    DATABASE_FILE=/app/database/doctor_appointment.db

USER node
EXPOSE 3000
CMD ["node", "server.js"]
