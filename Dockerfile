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
# Building a stand-in downloads everything the real build needs, compiler included, into a layer that can be cached.
# Maven Central refuses downloads now and then, so it is asked again before giving up.
RUN mkdir -p src/main/kotlin && echo 'fun main() {}' > src/main/kotlin/Main.kt \
    && for wait in 30 60 120 0; do ./gradlew --no-daemon installDist && break; sleep $wait; [ $wait != 0 ]; done \
    && rm -r src build
COPY backend/src ./src
RUN ./gradlew --no-daemon --offline installDist

FROM eclipse-temurin:21-jre
# The database lives in /data; mount a volume there to keep it.
ENV BOOKSHELF_DATABASE=/data/bookshelf.db BOOKSHELF_FRONTEND=/app/frontend
COPY --from=backend /src/build/install/bookshelf /app
COPY --from=frontend /src/dist /app/frontend
EXPOSE 8080
ENTRYPOINT ["/app/bin/bookshelf"]
