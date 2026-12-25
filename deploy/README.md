# The server

bookshelf runs at <https://bookshelf.samuelming.ch> on a free Oracle Cloud server, see
[ADR 0003](../docs/adr/0003-host-on-an-oracle-free-server.md). Two containers run there: the app, and Caddy, which
serves HTTPS and fetches the certificate by itself.

Every night at 03:17 (server time, UTC) the server saves a copy of the database and sends it away, then downloads and
starts the newest `main`. GitHub builds that image after every merge, once the checks have passed,
and every Saturday night, for the patches of Java and the system. Caddy is updated as well. A version that does
not start is replaced by the one before it.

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
| Send the copies elsewhere | `sudo /opt/bookshelf/deploy/set-copies.sh` |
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

## The copies

They are kept for two weeks in `/var/backups/bookshelf` on the server, for a mistake or a damaged database.

Restoring first saves the database that is there. If that one is too damaged to be saved, its files stay in
`/var/lib/bookshelf` as `bookshelf-before-restore-<date>.db`, until you delete them.

### Copies outside the server

Every night the new copy is also encrypted and sent to Backblaze B2, for the case that the server is lost. Until this is
set up, the copies stay on the server only. If a copy cannot be saved or sent, there is no update that night, and
Healthchecks.io raises the alarm. It does the same when a night does not happen, its update fails or the image is more than
15 days old: GitHub stops the weekly builds after 60 days without a change. Turn them on again under Actions, `CI`.

bookshelf and filmreel share the bucket and the pair of keys, but each has its own key of Backblaze and its own check.
Names in the console of Backblaze may differ slightly from the ones here.

1. **Pair of keys.** On your own computer, install [age](https://github.com/FiloSottile/age#installation) and run
   `age-keygen`. Save all of its output in your password manager. The line with `AGE-SECRET-KEY-` is the private key:
   without it, no copy can ever be opened, and it must never be on the server.
2. **Bucket.** At [Backblaze](https://www.backblaze.com), choose EU Central as the region when signing up, because it cannot be
   changed later. Create a private bucket. In its lifecycle settings, make a rule for all files that hides them after 60
   days and deletes them 30 days after that. Whoever takes over the server could hide the copies early, and then you still
   have 30 days to get them back.
3. **Key of Backblaze.** Create an application key that is limited to this bucket and to the file name prefix
   `bookshelf/`, and may only write. The script refuses a key that can read or delete. Should the console not offer such a
   key, the [`b2` tool](https://github.com/Backblaze/B2_Command_Line_Tool) does:
   `b2 key create --bucket <bucket> --name-prefix bookshelf/ bookshelf-server listBuckets,writeFiles`
4. **Check.** At Healthchecks.io, create the check `bookshelf-nightly` with a period of 1 day and a grace time of 2 hours.
5. **Server.** Run the script from the table above. It asks for the public key, the key of Backblaze and the ping URL of
   the check, and sends the first copy at once.

To open such a copy, download it in the console of Backblaze to your own computer and run:

```bash
age -d -i <file-with-private-key> -o bookshelf.db <copy>.db.age
```

Then bring `bookshelf.db` to the server with `scp` and restore it like any other copy. On a new server, run `setup.sh`
first. The settings in `/etc/bookshelf.env` are not part of the copies, so set the password and other keys again.
