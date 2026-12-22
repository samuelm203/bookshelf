# Host on a free Oracle Cloud server

The V1 spec names Railway. Railway's free plan does not allow a custom domain for a container, and its trial stops
after 30 days, so the maintainer chose an Oracle Cloud Always Free server instead (2026-12-22): it costs nothing and
serves `bookshelf.samuelming.ch`.

This means we run the server ourselves. Docker Compose starts the app and Caddy for HTTPS, a systemd timer updates
from `main` every night, and the server itself pulls, so no access to it is stored on GitHub. GitHub builds the image
and publishes it publicly on ghcr.io, because the free server available in Zurich has only 1 GB of memory. The nightly database
copies stay on the server, which the maintainer accepted; losing the server loses the data. SQLite on one instance
(ADR 0001) is unchanged.
