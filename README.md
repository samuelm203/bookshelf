# bookshelf

A personal website for tracking the books you read. One Owner keeps the shelf, everyone else sees the covers, titles and authors on it, what is being read right now, and the quotes the Owner has made public.

Terms are defined in [`CONTEXT.md`](CONTEXT.md), decisions in [`docs/adr`](docs/adr).

## Run it with Docker

Build the image and create a hash of your password:

```bash
docker build -t bookshelf .
```

```bash
docker run --rm -it bookshelf hash-password
```

Start it with the printed hash. Keep the single quotes, because the hash contains `$`:

```bash
docker run --rm -p 8080:8080 -v bookshelf-data:/data -e BOOKSHELF_SECURE_COOKIE=false -e BOOKSHELF_PASSWORD_HASH='<hash>' bookshelf
```

Open <http://localhost:8080>. The login is at `/login` and is not linked anywhere.

## Run it on a server

See [`deploy/README.md`](deploy/README.md).

## Put it on an iPhone

Open the site in Safari, tap Share and then "Add to Home Screen". Log in once in the app. It then keeps a copy of the shelf, all Books with their Reads, Notes and Quotes, the statistics and the Yearly Goal on the phone, so everything can be read without a connection.

New Reading Sessions, Notes and Quotes can be recorded without a connection as well. They wait on the phone and are sent once the app is open and reaches the server. Removing the app from the home screen deletes what is still waiting. All other changes need a connection.

Only the installed app keeps this copy, not an ordinary browser. Logging out deletes it, along with what is still waiting and the list of books not saved yet, after asking. The copy is also deleted once the app learns from the server that the session has ended; what is waiting then stays hidden until the next login.

## Develop

You need Java 21 and Node.js 22.

Create a password hash once:

```bash
cd backend && ./gradlew -q installDist && build/install/bookshelf/bin/bookshelf hash-password
```

Start the API on port 8080:

```bash
cd backend && BOOKSHELF_SECURE_COOKIE=false BOOKSHELF_PASSWORD_HASH='<hash>' ./gradlew run
```

Start the frontend, which forwards `/api` to it:

```bash
cd frontend && npm install && npm run dev
```

Run the checks:

```bash
cd backend && ./gradlew build
```

```bash
cd frontend && npm run lint && npm run build
```

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `BOOKSHELF_PASSWORD_HASH` | required | Argon2id hash printed by `hash-password` |
| `BOOKSHELF_DATABASE` | `data/bookshelf.db`, in the container `/data/bookshelf.db` | SQLite file, created if missing |
| `BOOKSHELF_SECURE_COOKIE` | `true` | Set to `false` only for local use without HTTPS |
| `BOOKSHELF_CLIENT_IP_HEADER` | none | Header in which your proxy passes on the client's address, used to limit login attempts |
| `BOOKSHELF_FRONTEND` | none, in the container `/app/frontend` | Directory of the built frontend |
| `BOOKSHELF_GOOGLE_BOOKS_KEY` | none | API key for Google Books, which is searched together with Open Library; without it, only Open Library is searched |
| `PORT` | `8080` | Port to listen on |

Behind a proxy, set `BOOKSHELF_CLIENT_IP_HEADER`. Otherwise all visitors share the proxy's address, and anyone's failed logins can lock you out for 15 minutes. Only name a header that the proxy always sets itself.

The app tells the browser to load and run only what belongs to it, see `SecurityHeaders.kt`. Whatever the frontend loads from another address has to be allowed there. `/health` answers `ok`, or with the status 503 if the database cannot be used.

Run exactly one instance, see [ADR 0001](docs/adr/0001-sqlite-on-a-single-instance.md).
