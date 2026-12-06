# Remote review

To review from a phone or another computer, put gavel behind an HTTPS proxy or
tunnel on the machine that holds the repository.

## What protects a review

gavel keeps web pages on other sites out. It answers only to IP addresses, `localhost`,
the host name given with `--host`, and names passed with `--allow-host`, so a web page
that uses DNS rebinding to reach gavel's port gets a 403. It refuses requests whose
`Origin` header names another site, which browsers send with every request that changes
a review and with the live-update connection, and forbids other sites to frame the review
page. A request without an `Origin`, such as an `<img>` on another site, only reads, and
the browser does not show that site the answer. A link on another site still opens a
review.

gavel has no login: anyone who can reach a server's address can read every review on it
and use its controls, including **Approve**. Bind the default loopback address, 127.0.0.1,
or an address on a network you trust. To review from anywhere else, put a login in front
of gavel: [Tailscale Serve](#tailscale-serve), a
[Cloudflare Quick Tunnel](#cloudflare-quick-tunnel), or
[Cloudflare Tunnel and Access](#cloudflare-tunnel-and-access).

gavel does not isolate reviews from other OS users or processes on the same workstation:
any of them can connect to a server's port, including on 127.0.0.1.
The same OS-account boundary applies to Windows named pipes: an SMB client with pipe-write
permission can reach the control pipe.

## What the proxy must do

- Serve HTTPS. Requests carry the diff, comments, and verdicts, so plain HTTP exposes
  them to the network.
- Proxy the built server, which serves both the UI and `/api`, at the root of one
  origin. The `pnpm dev` server is not a target.
- Pass WebSocket upgrades on `/api/live`, which carries live updates and presence.
- Not cache `/api/*`.
- Forward the host name the browser asked for, and start gavel with `--allow-host` and
  that name, which gavel otherwise refuses with a 403.

Start the server on the repository machine with `--keep-alive`, so a dropped browser
connection does not end the review:

```sh
gavel . --no-open --keep-alive --allow-host review.example.com
```

gavel picks its own port between 10081 and 32767, hashed from the repository and the
agent session that launched it, or from the repository alone when you start it from a
terminal, and takes the next free port when that one is busy. Point the proxy at the
port in the launch link it prints. A restart for the same repository and session
usually gets the same port, but another agent session gets another port, so check each
new launch link: a proxy left on an old port serves whatever gavel server now runs
there. Tailscale Serve and a named Cloudflare
Tunnel name their port once, so start gavel on it with `--port <port>`. gavel takes the
next port when that one is busy, and a server holds reviews of only the repository it
started in. Add that repository's later reviews to it as tabs, and stop it before you
start a server on that port for another repository.

Open the proxy's origin with the launch link's query: for
`http://127.0.0.1:<port>/?review=parser-fix`, open
`https://review.example.com/?review=parser-fix`. Agent commands keep talking to 127.0.0.1
on the repository machine.

Run agent-owned `gavel review create` and `gavel pending` on the repository machine.
They assign feedback to an agent session through a local socket. Review access over HTTP,
including through a loopback proxy, cannot name an agent chat or inbox.

## Tailscale Serve

[Tailscale Serve](https://tailscale.com/kb/1312/serve) gives the repository machine an
HTTPS name, such as `https://speedy.example.ts.net`, that only devices signed in to your
tailnet can open. Point it at a port once, and start gavel there on its default host,
127.0.0.1, allowing the name Serve forwards:

```sh
tailscale serve --bg 4966
gavel . --no-open --keep-alive --port 4966 --allow-host speedy.example.ts.net
```

With `--bg`, the route stays, across reboots too, until `tailscale serve reset` removes
it; `tailscale serve status` shows it. Open `https://speedy.example.ts.net/` with the
launch link's query. Use `tailscale serve`, not `tailscale funnel`: Funnel publishes the
port to the internet with no login.

## Cloudflare Quick Tunnel

Without a Cloudflare account or domain, `cloudflared` 2026.9.2 or later opens a temporary
`trycloudflare.com` hostname that emails each visitor a one-time PIN, and lets in only the
addresses you list:

```sh
cloudflared tunnel --url http://127.0.0.1:4966 --allowed-mail you@example.com
gavel . --no-open --keep-alive --port 4966 --allow-host <name>.trycloudflare.com
```

Start the tunnel first: it prints the hostname that gavel's `--allow-host` needs. The
hostname changes on each run, and access ends when `cloudflared` stops. Cloudflare offers
[Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) for
testing, with no uptime guarantee and at most 200 requests in flight. They have not been
checked with gavel's WebSocket connection.

## Cloudflare Tunnel and Access

For a hostname that stays the same, create a
[named Cloudflare Tunnel](https://developers.cloudflare.com/tunnel/get-started/) with a
hostname such as `review.example.com`, routed to service type HTTP at `127.0.0.1:4966`,
and start gavel with `--port 4966 --allow-host review.example.com`. Then publish that
hostname as a
[self-hosted Access application][access-app] with an Allow policy that lists your email
address; Access turns away everyone else. To sign in without a third-party identity
provider, add the [One-time PIN][access-otp] login method. This setup has not been checked
with gavel.

[access-app]: https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/
[access-otp]: https://developers.cloudflare.com/cloudflare-one/integrations/identity-providers/one-time-pin/

## Caddy on a LAN

[local-ip.sh](https://local-ip.sh/) gives each IP address a DNS name, such as
`10-1-1-24.local-ip.sh` for `10.1.1.24`. With [Caddy](https://caddyserver.com/)
installed on the repository machine, use this `Caddyfile` with that machine's LAN IP
and gavel's port:

```caddyfile
https://10-1-1-24.local-ip.sh:8443 {
    tls internal
    reverse_proxy 127.0.0.1:<port>
}
```

Run `caddy run --config Caddyfile`, start gavel with `--allow-host 10-1-1-24.local-ip.sh`,
and allow the reviewing device to reach port 8443. Caddy adds no login, so any device that
reaches port 8443 can use your reviews: use this only on a LAN you trust.
`tls internal` uses Caddy's local CA, so install and trust its root certificate on each
reviewing device, or configure a certificate they already trust with Caddy's
[`tls` directive](https://caddyserver.com/docs/caddyfile/directives/tls).
local-ip.sh also publishes a wildcard certificate, but its private key is public, so it
does not keep the review traffic private.

## Check the setup

Open the HTTPS page with no certificate warning. Choose **Copy prompt** from a comment's ⋯
menu and paste it into a text editor.
Add a comment from the remote browser, and confirm that the agent's reply appears
without a refresh.

SVG previews remain images. Opening a repository SVG directly uses an isolated document
with scripts and external resources blocked; inline styles and embedded data images remain
available.
