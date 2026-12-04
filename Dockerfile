FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=optional
COPY . .
ENV COGITO_DATA=/app/data COGITO_PORT=7777
VOLUME ["/app/data"]
EXPOSE 7777
CMD ["npx", "tsx", "src/node/server.ts"]
