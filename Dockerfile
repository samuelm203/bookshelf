# Both build results run on any processor, so they are built once, on the machine doing the build.
FROM --platform=$BUILDPLATFORM node:22-alpine AS frontend
WORKDIR /src
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM --platform=$BUILDPLATFORM eclipse-temurin:21-jdk AS backend
WORKDIR /src
COPY backend/gradlew backend/settings.gradle.kts backend/build.gradle.kts ./
COPY backend/gradle ./gradle
RUN ./gradlew --no-daemon dependencies > /dev/null
COPY backend/src ./src
RUN ./gradlew --no-daemon installDist

FROM eclipse-temurin:21-jre
# The database lives in /data; mount a volume there to keep it.
ENV BOOKSHELF_DATABASE=/data/bookshelf.db BOOKSHELF_FRONTEND=/app/frontend
COPY --from=backend /src/build/install/bookshelf /app
COPY --from=frontend /src/dist /app/frontend
EXPOSE 8080
ENTRYPOINT ["/app/bin/bookshelf"]
