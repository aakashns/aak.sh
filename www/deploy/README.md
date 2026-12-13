# aak.sh on rembox

The user services here run Caddy on 127.0.0.1:44180, the dui release on
127.0.0.1:44200, and an outbound Cloudflare Tunnel. The shared [Caddyfile](Caddyfile)
routes by hostname and serves only individual public directories or the dui
backend. It's independent of the system Caddy service and replaces the per-site
Caddyfiles for this host. The personal site at aakashns.com is hosted separately.

## Update

Run as the deployment user. Keep the checkout pinned to a reviewed commit.

```sh
cd ~/prod/aak.sh
git fetch origin main
git switch --detach origin/main
```

Static files go live on checkout. For LogSpace or writui changes, rebuild the
corresponding output from the repo root. The builds replace their output
directories, so expect a brief gap while rebuilding.

```sh
(cd logspace/site && bun install --frozen-lockfile && bun run build)
bash writui/site/build.sh
```

For a new dui release, install the published binary and restart the user service.

```sh
DUI_VERSION=$(jq -r .version dui/site/package.json) DUI_INSTALL_DIR="$HOME/bin" sh dui/site/public/install.sh
systemctl --user restart aak-dui
```

After Caddyfile edits, run `caddy validate --config www/deploy/Caddyfile`
before `systemctl --user restart aak-sites`. After service edits, reinstall
the units as below, reload systemd and restart the affected services.

Run `bash www/deploy/check.sh` from the repo root on the host. To roll back,
switch to the prior commit and repeat the affected steps. If Cloudflare still
serves an old asset, purge that URL from the zone cache.

## First installation

1. Set up a rembox user with lingering enabled. Install cloudflared in
   `~/bin` and clone this repo into `~/prod/aak.sh`. Run the two builds and
   the dui install command above.
2. Create a remotely managed Cloudflare Tunnel. Save the token in
   `~/.config/aak-sites/tunnel-token` with mode 600. Route each exact hostname
   in the Caddyfile to `http://127.0.0.1:44180`, keeping the original Host.
   End the ingress list with `http_status:404`.
3. From the repo root, run the following commands.

```sh
caddy validate --config www/deploy/Caddyfile
install -Dm644 -t ~/.config/systemd/user www/deploy/*.service
systemctl --user daemon-reload
systemctl --user enable --now aak-dui aak-sites aak-tunnel
bash www/deploy/check.sh --local
```

4. Record current DNS targets for rollback. Point the exact hostnames at the
   tunnel with proxied CNAME records. Check HTTPS with `bash www/deploy/check.sh`
   once DNS propagates. Keep the previous origin available during the change.
