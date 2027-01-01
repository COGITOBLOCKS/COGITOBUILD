# The Dovetail and private-pool programs: from version 0.7.0 the node does not start without them.
FROM rust:1-alpine AS programs
RUN apk add --no-cache musl-dev git
WORKDIR /build
COPY native ./native
RUN cargo build --release --manifest-path native/dovetail/Cargo.toml \
 && cargo build --release --manifest-path native/private/Cargo.toml

FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=optional
COPY . .
COPY --from=programs /build/native/dovetail/target/release/cogita-dovetail ./native/dovetail/target/release/cogita-dovetail
COPY --from=programs /build/native/private/target/release/cogita-private ./native/private/target/release/cogita-private
ENV COGITO_DATA=/app/data COGITO_PORT=7777
VOLUME ["/app/data"]
EXPOSE 7777
CMD ["npx", "tsx", "src/node/server.ts"]
