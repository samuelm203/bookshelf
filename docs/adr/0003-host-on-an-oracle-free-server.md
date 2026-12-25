# Host on a free Oracle Cloud server

The V1 spec names Railway. Railway's free plan does not allow a custom domain for a container, and its trial stops
after 30 days, so the maintainer chose an Oracle Cloud Always Free server instead (2026-12-22): it costs nothing and
serves `bookshelf.samuelming.ch`.

This means we run the server ourselves. Docker Compose starts the app and Caddy for HTTPS, a systemd timer updates
from `main` every night, and the server itself pulls, so no access to it is stored on GitHub. GitHub builds the image
and publishes it publicly on ghcr.io, because the free server available in Zurich has only 1 GB of memory. SQLite on one
instance (ADR 0001) is unchanged.

At first the nightly copies of the database stayed on the server, so losing it would have lost the data. Since 2026-12-25
they can also be sent to Backblaze B2, which is free for this size and belongs to neither Oracle nor Cloudflare. They are
encrypted for a key that is not on the server, and deleted after 90 days. `deploy/README.md` describes it.
