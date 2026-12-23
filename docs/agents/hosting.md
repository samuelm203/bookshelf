# Hosting

bookshelf runs on a free Oracle Cloud server, not on Railway. `deploy/README.md` describes the setup and daily use,
`docs/adr/0003-host-on-an-oracle-free-server.md` the reasons.

- Agents have no access to the server. Whatever must be done there, the user does; give exact commands.
- Merging to `main` deploys: GitHub builds its image and the server starts it the following night. Merge only what may go live.
- Database migrations run at start and are not undone when an update falls back to the previous version.
- Never commit the password hash or keys; they live in `/etc/bookshelf.env` on the server.
