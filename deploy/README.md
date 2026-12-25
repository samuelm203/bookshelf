# The server

bookshelf runs at <https://bookshelf.samuelming.ch> on a free Oracle Cloud server, see
[ADR 0003](../docs/adr/0003-host-on-an-oracle-free-server.md). Two containers run there: the app, and Caddy, which
serves HTTPS and fetches the certificate by itself.

Every night at 03:17 (server time, UTC) the server saves a copy of the database, then downloads and starts the newest
`main`. GitHub builds that image after every merge, once the checks have passed. A version that does not start is
replaced by the one before it.

## Set it up

The steps in the Oracle console and at Infomaniak are written from general knowledge and have not been checked
against their current pages. Names may differ slightly.

1. **Account.** Sign up at <https://www.oracle.com/cloud/free/>. It asks for a payment card to verify you. The home
   region cannot be changed later; Switzerland North (Zurich) is the closest.
2. **Server.** In the console, create a compute instance:
   - Image: Canonical Ubuntu 26.04 or 24.04. Older versions no longer get security updates.
   - Shape: `VM.Standard.E2.1.Micro` (AMD, 1 GB), or Ampere `VM.Standard.A1.Flex` with 1 OCPU and 6 GB where one is
     free. Both are marked "Always Free eligible".
   - Networking: a public subnet with a public IPv4 address.
   - SSH keys: let the console generate a pair and save the private key.

   "Out of capacity" means no free server is available right now; try again later.
3. **Ports.** In the instance's subnet, open its security list and add two ingress rules from `0.0.0.0/0`: TCP port
   80 and TCP port 443.
4. **Address.** At Infomaniak, add an `A` record for `bookshelf.samuelming.ch` with the server's public IP.
5. **Install.** Log in to the server:

   ```bash
   ssh -i <private-key-file> ubuntu@<public-ip>
   ```

   Then run these two commands. The second takes a few minutes and asks for your password for bookshelf:

   ```bash
   curl -fsSLO https://raw.githubusercontent.com/samuelm203/bookshelf/main/deploy/setup.sh
   ```

   ```bash
   sudo bash setup.sh bookshelf.samuelming.ch
   ```

Then open the site and log in at `/login`.

## Run it

All commands run on the server.

| Task | Command |
|---|---|
| Change the password, which logs out every device | `sudo /opt/bookshelf/deploy/set-password.sh` |
| Update now | `sudo /opt/bookshelf/deploy/update.sh` |
| Save a copy now | `sudo /opt/bookshelf/deploy/backup.sh` |
| Restore a copy | `sudo /opt/bookshelf/deploy/restore.sh /var/backups/bookshelf/<copy>` |
| See last night's run | `journalctl -u bookshelf-nightly` |
| See the app's log | `sudo docker logs bookshelf-app-1` |

Settings are in `/etc/bookshelf.env`, readable by root only. To search Google Books as well, add the line
`BOOKSHELF_GOOGLE_BOOKS_KEY=<key>` there and run `sudo /opt/bookshelf/deploy/set-password.sh`, which restarts the app and logs out every device.

## filmreel on the same server

[filmreel](https://github.com/samuelm203/filmreel/tree/main/deploy) runs beside bookshelf with its own scripts, data and
nightly update. Only Caddy is shared, because only one program can have ports 80 and 443: `Caddyfile` passes on the
requests for `filmreel.samuelming.ch`. The update restarts Caddy when that file has
changed.

## What the copies do not cover

The copies are kept for two weeks in `/var/backups/bookshelf`, on the server itself. They help after a mistake or a
damaged database, not when the server is lost. Oracle may reclaim free servers that stay idle. To keep a copy
elsewhere, download one from time to time.

Restoring first saves the database that is there. If that one is too damaged to be saved, its files stay in
`/var/lib/bookshelf` as `bookshelf-before-restore-<date>.db`, until you delete them.
