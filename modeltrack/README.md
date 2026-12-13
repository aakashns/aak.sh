# modeltrack

[modeltrack.aak.sh](https://modeltrack.aak.sh) lists AI model releases from OpenAI, Anthropic, Google and xAI.

Edit the ordered list in [index.html](site/public/index.html) directly, newest first.
Use the date on the linked lab announcement or release notes, including previews
and API launches. Give each named variant its own row. Skip routine snapshot
updates, price changes and retirements. The list is curated by hand.

## Preview

Run `caddy file-server --root site/public --listen 127.0.0.1:8788`.
Check the filters and announcement links at desktop and mobile widths.
The list also works with JavaScript off.

## Deploy

The production user has a dedicated checkout at `~/prod/aak.sh`. To update it
after a merge, run the following as that user.

```sh
cd ~/prod/aak.sh
git fetch origin main
git switch --detach origin/main
curl -fsS https://modeltrack.aak.sh/ | cmp - modeltrack/site/public/index.html
```

Static edits take effect immediately. To roll back, switch to the previous commit.
Restart the user service if the Caddyfile changes.

### First installation on a rembox host

1. Clone this repo into `~/prod/aak.sh`. The Caddy service runs from
   `modeltrack/site` and serves only `public/`.
2. Install cloudflared in `~/bin`. Create a remotely managed Cloudflare Tunnel
   with a proxied DNS route for `modeltrack.aak.sh` to `http://127.0.0.1:44179`.
   Save its token in `~/.config/modeltrack/tunnel-token` with mode 600.
3. Run these commands from `~/prod/aak.sh/modeltrack/site`. The user needs
   systemd lingering enabled for the services to start at boot.

```sh
caddy validate --config Caddyfile
install -Dm644 -t ~/.config/systemd/user modeltrack*.service
systemctl --user daemon-reload
systemctl --user enable --now modeltrack.service modeltrack-tunnel.service
```

After editing the unit files, repeat the install and daemon reload, then restart
the affected services. No changes to the system Caddy service or firewall are needed.
