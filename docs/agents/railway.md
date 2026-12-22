# Railway

Bookshelf is to be hosted on [Railway](https://railway.com). No Railway project or service exists yet; update this file when one does.

## Access

Agents reach Railway through two things on the user's Claude account, not through this repo:

- **Railway connector**: Railway's hosted MCP tools and the sign-in. Connect it at https://claude.ai/directory/connectors/railway.
- **Railway plugin**: the `use-railway` skill. It also has a hook that auto-approves single Railway CLI commands that pass its checks.

The Railway CLI is not installed in cloud sessions. If the Railway tools are missing, ask the user to connect the connector, then continue in a new session if they still don't appear.

## Hosting target

From the V1 spec (`samuelm203/bookshelf#2`):

- One container: Ktor serves the API and the built frontend.
- SQLite on a persistent volume, so run a single instance and never scale to more replicas.
- Regular backups of the database. How often and where is still open.

## Rules

- Before changing anything, check which project, environment and service it affects.
- Ask the user before deleting a project, environment or service, before removing, resizing or restoring a volume, and before overwriting production variables.
- Keep secrets, such as the password hash and the Google Books key, in Railway variables. Never commit them.
