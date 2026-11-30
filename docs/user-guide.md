# hyprshare User Guide

## Getting Started

### Installation

```bash
# Arch Linux
sudo pacman -S cmake ninja openssl sdbus-cpp pipewire avahi

# Build from source
git clone <repo-url>
cd hyprshare
cmake -S . -B build -G Ninja -DCMAKE_BUILD_TYPE=Release
cmake --build build
sudo cmake --install build
```

### Basic Usage

```bash
# Check system health
hyprshare doctor

# Share a file
hyprshare share file ./document.pdf

# Receive files
hyprshare inbox serve --port 28556

# Send files to another device
hyprshare inbox put 192.168.1.100:28556 ./photo.jpg
```

### Command Help

Every command is listed by the top-level help, and each command can describe
its own usage:

```bash
# List every command
hyprshare --help

# Show the usage of a single command
hyprshare inbox --help
hyprshare search --help
```

## File Sharing

### Sharing Files

```bash
# Share a single file
hyprshare share file ./document.pdf

# Share a folder
hyprshare share folder ./documents

# Share with staging
hyprshare share file ./large-file.zip --stage
hyprshare session list
hyprshare session serve <session-id> --port 28555

# Hand the session over as one file when the two machines cannot reach each
# other, and bring it back in on the other side
hyprshare session export <session-id> --to ./share.tar.gz
hyprshare session import ./share.tar.gz
```

`session serve` stays in the foreground; the desktop app starts it for you and
gives you a one-line fetch command with a generated token.

The desktop **Sessions** page covers the whole handover: *Serve* starts a
background server and shows the command the receiver should run, *Stop sharing*
terminates it, *Export* writes the bundle to a file you pick, and *Receive a
session* takes an address plus token and fetches into a folder you choose.

### Receiving Files

```bash
# Start an inbox receiver (stays in the foreground)
hyprshare inbox serve --port 28556

# Receive with a token
hyprshare inbox serve --port 28556 --token <token>

# Keep receiving until idle — `--count 0` requires a timeout, otherwise the
# receiver refuses to start and says so
hyprshare inbox serve --port 28556 --count 0 --timeout 300

# Check inbox status
hyprshare inbox status

# View receive history
hyprshare inbox history
```

### Sending Files to Another Device

`inbox put` is the path that actually leaves the machine:

```bash
# Push one or more files into the other device's receiver
hyprshare inbox put 192.168.1.50:28556 ./report.pdf ./photo.jpg

# With a token, and to a receiver found over mDNS instead of an address
hyprshare inbox put 192.168.1.50:28556 ./report.pdf --token <token>
hyprshare inbox put --to-discovered "Debian Laptop" ./report.pdf
```

The desktop **File Transfer** page separates the two clearly: *Copy into this
machine's inbox* only copies files into the local receive directory (nothing
leaves the computer), while *Send to another device* pushes the files you picked
into a remote receiver address you type in.

## Device Management

### Peer Management

```bash
# View device identity
hyprshare peer self

# Add a trusted peer by its device id
hyprshare peer add debian-laptop-01 --label "Debian Laptop"

# List trusted peers
hyprshare peer list

# Stop trusting a device
hyprshare peer remove debian-laptop-01

# Export your identity, and trust someone else's export (one-way trust)
hyprshare peer export --to ./my-peer.peer
hyprshare peer pair ./other-peer.peer
```

### Pairing two devices

Pairing is a two-file handshake: each side passes one small file to the other,
and both end up trusting each other. On the device that starts it:

```bash
# 1. Write an invitation and send it to the other device
hyprshare peer invite create --to ./invite.req
```

On the other device:

```bash
# 2. Check who is asking, then accept — this writes a response to send back
hyprshare peer invite inspect ./invite.req
hyprshare peer invite respond ./invite.req --to ./invite.resp
```

Back on the first device:

```bash
# 3. Consume the response — both devices now trust each other
hyprshare peer invite complete ./invite.resp
```

The desktop app's **Devices** page walks through the same three steps with file
pickers, and shows who a file came from before you accept it.

### Device Discovery

```bash
# Check discovery status
hyprshare discovery status

# Browse available devices
hyprshare discovery browse
```

## Diagnostics and Compatibility

### Health and Support

```bash
# Full health report
hyprshare doctor

# Fail when a warning is found
hyprshare doctor --fail-on warning

# Quick check
hyprshare check

# Collect a support bundle for bug reports
hyprshare support bundle --to ./support-bundle
```

`support bundle --to` accepts a directory that already exists and writes the
bundle into it; when that directory is not empty, the bundle goes into a
timestamped `hyprshare-support-<epoch>/` child so two runs never mix.

The desktop app's **Diagnostics** page shows the same report: the pass/warn/fail
totals, every check that did not pass together with the remediation the CLI
suggests for it, all environment facts, and a *Write a support bundle* action
that writes into a folder you pick. It is the only place the remediation text is
visible without reading the terminal.

`session.wayland` is derived from `XDG_SESSION_TYPE=wayland` **or** a non-empty
`WAYLAND_DISPLAY`, because the first alone is missing in plenty of working setups
(launchers, compositor-spawned terminals) and reporting "Wayland session not
detected" there also disabled portal screen-capture planning.

### Backends and App Compatibility

```bash
# List the available sharing backends
hyprshare backend list

# Show what an app needs in order to share a screen
hyprshare compat show wemeet

# Launch an app with the planned backend
hyprshare app launch wemeet --dry-run
```

## Clipboard

```bash
# Read the current clipboard
hyprshare clipboard read

# Write text to the clipboard
hyprshare clipboard write --text "hello from hyprshare"

# Write the contents of a file to the clipboard
hyprshare clipboard write --from-file ./notes.txt

# Receive a clipboard share
hyprshare clipboard receive <session-id>
```

## Sync Services

### File Synchronization

```bash
# Start the sync service in the background (pid recorded, survives this shell)
hyprshare sync start

# Add sync rule
hyprshare sync add /home/user/documents debian-laptop-01

# Add sync rule that transfers to a peer
hyprshare sync add /home/user/documents debian-laptop-01 \
  --address 192.168.1.50:28556 --token <access-token>

# Transfer the files of a rule right now
hyprshare sync now <rule-id>

# List sync rules
hyprshare sync list

# Check and stop the service
hyprshare sync status
hyprshare sync stop
```

The service runs as a detached process: `sync start` records a pid and returns,
`sync status` reports `{status, pid, rules}`, and `sync stop` terminates it. The
daemon re-reads `rules.jsonl` every few seconds, so rules added from another
shell are picked up without a restart. `sync now` works whether or not the
service is running, and reports per-file failures in `--json` instead of only
printing them.

The desktop app's **Sync** page manages the same rules: start/stop the service,
add a rule with a folder picker, sync one rule on demand, and remove rules behind
a confirmation.

### Clipboard Synchronization

```bash
# Watch this device's clipboard and record its history
hyprshare clipboard-sync start

# Push text to clipboard
hyprshare clipboard-sync push "Hello from hyprshare"

# Pull from clipboard
hyprshare clipboard-sync pull

# Send the clipboard to a peer
hyprshare clipboard-sync send 192.168.1.50:28556 --token <access-token>

# Fetch the clipboard of a peer
hyprshare clipboard-sync receive 192.168.1.50:28556 --token <access-token>

# View clipboard history
hyprshare clipboard-sync history
```

`send` and `receive` speak the **inbox** protocol, so the other device has to be
running an inbox receiver:

```bash
# On the peer, before you send or receive
hyprshare inbox serve --port 28556
```

`clipboard-sync start` is not that receiver — it only watches the local
clipboard and listens on no port, so `send` against it fails with a connection
error. When a peer holds several clipboards from the same device, `receive`
returns the newest one.

The clipboard content travels over the inbox channel, as a file named after
the device that sent it. The service also watches the system clipboard and
records every change in a history under
`~/.local/state/hyprshare/clipboard-history`.

## Network Diagnostics

```bash
# List network interfaces
hyprshare netdiag interfaces

# Run connectivity checks
hyprshare netdiag test

# Measure the latency to a host
hyprshare netdiag latency 192.168.1.100 28556

# Resolve a hostname
hyprshare netdiag resolve hyprshare.local
```

## The Daemon

The daemon hosts the inbox listeners of this machine, so that other devices can
send files even when no command is running.

```bash
# Start the daemon (a systemd unit is shipped in data/systemd/)
hyprshared

# Ask it how it is doing
hyprshare daemon status

# Let it receive files into a directory
hyprshare daemon inbox start --host 0.0.0.0 --port 28556 --to ~/Downloads/hyprshare

# List the listeners
hyprshare daemon inbox list

# Stop one of them, or the whole daemon
hyprshare daemon inbox stop 1
hyprshare daemon stop
```

`daemon inbox list --json` reports every listener, not just a count:

```json
{"count":1,"listeners":[{"id":1,"host":"0.0.0.0","port":28556,
  "destination":"/home/polarours/Downloads/hyprshare","running":true}]}
```

The desktop app's **Services** page shows the same listeners under *Inbox
listeners*: it lists each host:port with its destination, stops one, and starts a
new one from a port plus a folder you pick. The group only offers to add a
listener while the daemon is running, because listeners live inside it.

The daemon listens on a Unix socket in the runtime directory, and the command
line talks to it over that socket.

## Screen Recording

```bash
# Record the screen to a file
hyprshare record start --output ~/Videos/capture

# Choose the container
hyprshare record start --output ~/Videos/capture --format webm
hyprshare record start --output ~/Videos/capture --format mkv

# Pause and resume
hyprshare record pause
hyprshare record resume

# Stop and finish the file
hyprshare record stop

# What is going on
hyprshare record status
```

The capture needs the xdg-desktop-portal and PipeWire integration, and the
frames are encoded with ffmpeg. The output path gets the extension of the
chosen container when it does not have one already.

## Security

### TLS Encryption

```bash
# Generate TLS certificate
hyprshare tls generate my-device

# Start server with TLS
hyprshare inbox serve --tls --tls-cert cert.pem --tls-key key.pem

# Connect with TLS
hyprshare inbox put 192.168.1.100:28556 ./file.txt --tls --tls-ca cert.pem
```

### Security Audit

```bash
# Run full security audit
hyprshare audit run

# Run specific check
hyprshare audit check tls_config

# List available checks
hyprshare audit list
```

## System Management

### Backup and Restore

```bash
# Create backup
hyprshare backup create "Before upgrade"

# List backups
hyprshare backup list

# Restore backup
hyprshare backup restore backup-1234567890

# Delete backup
hyprshare backup delete backup-1234567890
```

### Monitoring

```bash
# Start real-time monitoring
hyprshare monitor start

# Take metrics snapshot
hyprshare monitor snapshot

# Check monitor status
hyprshare monitor status
```

### Plugin Management

Plugins are shared objects that add extra commands to the CLI. See
[examples/plugins/README.md](../examples/plugins/README.md) for the plugin ABI.

```bash
# Load a plugin and register it
hyprshare plugin load /path/to/plugin.so

# List the registered plugins
hyprshare plugin list

# Show the commands contributed by enabled plugins
hyprshare plugin commands

# Run a plugin command
hyprshare hello

# Disable a plugin without unregistering it
hyprshare plugin disable my-plugin
hyprshare plugin enable my-plugin

# Remove the registration
hyprshare plugin unload my-plugin
```

Registrations live in `~/.config/hyprshare/plugins.list`, so a loaded plugin
stays registered across invocations.

## Mobile and Remote Control

```bash
# Start the mobile transfer server in the background
hyprshare mobile serve --port 28556
hyprshare mobile status            # pid, port, and whether it is still up
hyprshare mobile stop

# Keep it in the foreground instead (Ctrl+C to stop)
hyprshare mobile serve --port 28556 --foreground

# Send a file to a mobile device
hyprshare mobile send <device-id> ./photo.jpg

# Start the remote control server in the background
hyprshare remote serve --port 28557

# Show the real pid/port, recorded input-event count and injection backend
hyprshare remote status
hyprshare remote status --json

# Stop it (clears the pid and port files)
hyprshare remote stop
```

Incoming input events are applied to the desktop when a backend can actually
deliver, and every attempt is appended to
`~/.local/state/hyprshare/remote/input.log` with its real outcome
(`injected=1 result=moved via ydotool`, or `injected=0 error=…`).

Two capabilities are reported separately, because they need different tools:

| Capability | Backend | Requirement |
|---|---|---|
| Keyboard / text | `wtype` | A live Wayland session (`WAYLAND_DISPLAY`); Hyprland accepts the virtual-keyboard protocol, so no daemon is needed |
| Pointer / touch | `ydotool` | `ydotool` on `PATH` **and** its daemon socket (`$XDG_RUNTIME_DIR/.ydotool_socket`) |

```bash
# The daemon ships as a *user* unit on Arch — there is no ydotoold.service
systemctl --user enable --now ydotool.service
```

`status --json` reports both:

```json
{"status":"running","pid":1234,"port":28557,"input_events":2,
 "input_backend":"wtype",
 "input_injection":{"keyboard":"wtype","pointer":"ydotool"}}
```

A value of `none` means that capability is unavailable and those events are
**recorded only** — they are never claimed to have been injected.

## Cloud Sync and Profiles

```bash
# Configure a cloud provider
hyprshare cloud configure s3

# Configure a provider that stores objects on an HTTP server
hyprshare cloud configure remote --type http --endpoint https://objects.example.com \
  --bucket files --token <access-key>

# Upload and download
hyprshare cloud upload ./photo.jpg photos/photo.jpg
hyprshare cloud download photos/photo.jpg ./downloaded.jpg

# Sync a whole directory
hyprshare cloud sync ./uploads remote/uploads

# Show cloud sync status
hyprshare cloud status
```

A provider is either `local`, which keeps the objects in a directory under
`~/.local/state/hyprshare/cloud/<provider>/`, or `http`, which stores them on
an HTTP server at `<endpoint>/<bucket>/<key>`. The commands print where an
object actually went, so a remote upload is never mistaken for a local copy.
A provider configured in one invocation stays configured for the next one.

```bash
# Manage configuration profiles
hyprshare profile list
hyprshare profile create work --email me@example.com
hyprshare profile switch work
hyprshare profile export work ./work-profile.toml
hyprshare profile import ./work-profile.toml
```

## File Search and Maintenance

```bash
# Search for files
hyprshare search files --path ~/Documents --pattern '*.pdf'

# Sort and filter the results
hyprshare search files --path ~/Documents --sort-by size --order desc

# Check for a newer release
hyprshare update check
hyprshare update status

# Check against a release manifest
hyprshare update check --manifest ./release.conf

# Check against a manifest that is served over HTTP
hyprshare update check --url https://example.com/hyprshare/latest.json

# Download the release
hyprshare update download --url https://example.com/hyprshare/latest.json

# See what installing it would do
hyprshare update apply

# Install it
hyprshare update apply --yes

# Profile a slow operation
hyprshare profiling start transfer
hyprshare profiling stop transfer
hyprshare profiling report
```

The update checker never contacts a release server. It reads a release
manifest, which is a small key/value file:

```
version = "0.7.0"
download_url = "/path/to/hyprshare-0.7.0.tar.gz"
release_notes = "What changed"
```

Point the checker at a manifest with `--manifest <file>` or with the
`HYPRSHARE_RELEASE_MANIFEST` environment variable. Without one, `update check`
says that no release information is available rather than claiming the
installation is up to date.

## Web Interface

The web interface is a React application in `web/` that talks to a REST API.
The API is served by the CLI:

```bash
# Serve the API on the loopback address (foreground, Ctrl+C to stop)
hyprshare web serve

# Serve it on another port
hyprshare web serve --port 9090

# Run it in the background and manage it like the other services
hyprshare web serve --port 9090 --detach
hyprshare web status --json     # running state, pid, port and version
hyprshare web stop
```

Without `--detach` the server stays in the foreground so you keep the log
output. `web status` reports `port_in_use` when another program holds the port,
instead of pretending the hyprshare server is the one answering.

The API exposes the local configuration and the staged sessions, so it stays
on the loopback address unless another one is asked for with `--host`.

The routes are:

| Route | Content |
|-------|---------|
| `GET /api/status` | Version and the paths in use |
| `GET /api/health` | The checks of the doctor |
| `GET /api/config` | The settings of the configuration file |
| `GET /api/backends` | The available sharing backends |
| `GET /api/peers` | The trusted peers |
| `GET /api/inbox` | The receive directory and the history size |
| `POST /api/upload` | Stores the files of a multipart form in the inbox |

To work on the frontend:

```bash
cd web
npm install
npm run dev
```

The development server proxies the API calls to `http://127.0.0.1:8080`, so
the API has to be running.

## Interactive Shell

```bash
# Start interactive shell
hyprshare shell

# In the shell:
hyprshare> status
hyprshare> doctor
hyprshare> inbox serve --port 28556
hyprshare> help
hyprshare> exit
```

## Batch Operations

```bash
# Run commands from file
hyprshare batch run-file commands.txt

# Run multiple commands
hyprshare batch run-commands "status" "doctor" "inbox status"
```

## Shell Completions

```bash
# Bash
source completions/hyprshare.bash

# Zsh
source completions/hyprshare.zsh

# Fish
source completions/hyprshare.fish
```

## Configuration

Configuration file location: `~/.config/hyprshare/config.toml`

```toml
[general]
default_scope = "local-app"
discoverability = "paired-only"
log_level = "info"

[screen]
preferred_backends = ["portal-screencast", "obs-virtual-camera"]
allow_fallback_to_obs = true

[files]
receive_dir = "~/Downloads/hyprshare"
folder_shares_read_only_by_default = true

[security]
require_explicit_clipboard_approval = true
default_session_ttl_minutes = 30
```

Edit it with the CLI — values are validated, so an invalid one is refused with
the reason instead of being written:

```bash
hyprshare config set general.log_level debug          # debug|info|warning|error|fatal
hyprshare config set general.discoverability open     # paired-only|open|disabled
hyprshare config set security.default_session_ttl_minutes 45   # 1–1440
hyprshare config set files.receive_dir ~/Inbox        # must not be empty
hyprshare config get general.log_level
```

The desktop app's **Settings** page edits the same keys through that command and
shows the CLI's rejection message when a value is refused.

## Troubleshooting

### Common Issues

1. **TLS certificate not found**
   ```bash
   hyprshare tls generate my-device
   ```

2. **Discovery not working**
   ```bash
   hyprshare discovery status
   sudo systemctl start avahi-daemon
   ```

3. **Permission denied**
   ```bash
   hyprshare doctor
   # Check file permissions in output
   ```

4. **Sync not starting**
   ```bash
   hyprshare sync status
   hyprshare sync start
   ```
