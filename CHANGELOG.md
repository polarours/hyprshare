# Changelog

All notable changes to hyprshare are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

- **A mistyped option is now an error instead of being ignored.** Nothing in the
  CLI validated options, so `session list --jso` quietly printed text where a
  script expected JSON and `app launch firefox --dry-rum` launched the app for
  real — the two failure modes you cannot see. Dispatch now checks every
  `--option` against the set the CLI understands, before any handler runs, and
  exits 2 with a suggestion:
  `error: unknown option '--jso'` / `did you mean '--json'?`.
  A value that legitimately starts with `--` still works (the token after a
  value-taking option is skipped) and `--` ends option scanning.
  Verified: five typo cases rejected with the right suggestion, `--json`,
  `--help`, `--` and option-looking values still accepted, and every option the
  web, TUI and desktop front-ends pass is in the accepted set.
- **`clipboard-sync receive --json` emitted invalid JSON.** The reply was built by
  concatenating the clipboard text into the string, so any quote, tab or newline
  produced output no parser accepts — the desktop page broke on ordinary copied
  text. It is escaped properly now.
- **Only the first clipboard from a device was ever retrievable.** The sender
  always uploaded `<device>.clipboard.txt`; the receiver renames a duplicate to
  `<device>.clipboard-1.txt`, which no longer matched the `.clipboard.txt` filter,
  so `receive` kept handing back the oldest clipboard. Uploads now carry a
  millisecond stamp, the listing match is tolerant of renamed files, and the
  newest one wins. The reported `source_device_id` also no longer carries that
  stamp.
- **Pulling a clipboard from the Clipboard page now shows what arrived.** "Pull
  from peer" ran the command and displayed a generic banner, so the pulled text
  was invisible; it now renders the text with a *Use it* button that writes it
  into the local clipboard, and the group states that the peer must be running
  `inbox serve` (starting clipboard-sync on the peer does not open a port).
- **A local `ctest` run no longer eats the developer's clipboard.** The clipboard
  test writes through wl-copy, which hits the real Wayland clipboard — HOME
  isolation does not cover it. The test snapshots the clipboard first and writes
  it back afterwards.
  Verified against a real inbox receiver: a clipboard containing quotes and
  newlines survives the round trip as valid JSON, and a second send is the one
  `receive` returns. A CLI test covers both.
- **The File Transfer page can finally send to another machine.** Its "Send files"
  panel only copied files into the *local* receive directory while telling the
  user "Sent N file(s) to the inbox" — nothing ever left the computer, and
  `inbox put` (the one command that actually transfers over the network) had no
  UI at all. The page now has a *Send to another device* group with a multi-file
  picker, receiver address and optional token, reporting the real byte count; the
  local panel is relabelled *Copy into this machine's inbox* with a hint that
  says so.
- **A missing optional field no longer blanks the page.** `FileTransfer` read
  `status.advertised_hosts.length` unconditionally, so an `inbox status` reply
  without that field threw during render and left a white screen; it now
  tolerates the field being absent.
  Verified with a real receiver: `inbox put` pushed files over loopback and the
  bytes landed in the destination, a refused port errors instead of pretending,
  and a CLI test covers both.
- **The Sessions page covers the whole handover.** It could start a session
  server but never stop one, and exporting or receiving needed the terminal.
  It now has *Export* (writes the bundle to a file you pick), *Stop sharing*
  (terminates the background server via a new `stop_session_serve` command — the
  pid was already known but there was no way to signal it), and a *Receive a
  session* panel that takes an address plus token and fetches into a folder you
  choose.
  Verified: the buttons emit exactly `session export <id> --to <picked> --json`,
  `session fetch <addr> --token <token> --to <picked> --json`,
  `serve_session …` and `stop_session_serve pid=…`; a real export produced a
  570-byte bundle containing the session tree, `session import` restored it as a
  new session, and a real fetch pulled 23 bytes across from a live server.
  A CLI test covers the export → import round trip.
- **Inbox listeners are visible and manageable in the desktop app.** `daemon inbox
  list/start/stop` had no interface, and `list --json` reported only
  `{"count":N}` — the daemon already returned per-listener details
  (`id`, `host`, `port`, `destination`, `running`) but the CLI dropped them, so
  nothing could show which port was receiving where. `list --json` now includes
  them, and `start`/`stop` honour `--json` instead of printing text.
  The Services page gained an *Inbox listeners* group: each listener with its
  destination and a Stop button, plus add-a-listener with a port and a folder you
  pick. It only offers to add while the daemon runs, because the listeners live
  inside it. Verified end to end: a real file sent to a daemon-owned port arrived
  in the chosen directory (29 bytes, matching content).
- **Folder sync now has a UI, and its service actually runs.** `sync start` used
  to call `service.start()` inside a process that exited immediately, so
  `sync status` from any other invocation reported `stopped` and nothing was ever
  watched. It is now a detached worker with a pid file, `status` reports
  `{status, pid, rules}`, `stop` terminates it, and the daemon re-reads
  `rules.jsonl` every few seconds so rules added elsewhere take effect without a
  restart.
- **`sync` emits valid JSON for every subcommand.** `start`, `stop`, `remove` and
  `now` ignored `--json` entirely (text output), and the `now`/`remove` JSON that
  did exist emitted the rule id unquoted — `"id":sync-5546133703897` is not
  parseable. All of them now print proper JSON, and `sync now` reports per-file
  failures plus sent byte counts instead of only writing them to stderr.
- **New Sync page in the desktop app.** The whole `sync` command group had no
  interface. The page shows the service state with start/stop, lists rules with
  *Sync now* and *Remove* (behind a confirmation), and adds rules with a native
  folder picker plus device id, receiver address and optional token.
  Verified end to end: the recorded command sequence
  (`sync add <picked> <device> --address … --json`, `sync now`, `sync remove`,
  `sync stop`) is what the buttons emit, and a real run pushed `a.txt` into a
  live inbox receiver.
- **New Diagnostics page in the desktop app.** `doctor`, `check` and
  `support bundle` had no interface at all, so the remediation advice each failing
  check carries was only visible to someone running the CLI. The page shows the
  pass/warn/fail totals, every check that did not pass with its remediation text,
  all 23 environment facts, and a *Write a support bundle* action that writes into
  a folder you pick and reports the directory it actually used.
- **`support bundle --to <dir>` no longer refuses an existing directory.** It
  errored on any path that existed, and a folder picker can only return paths
  that already exist — the desktop action could never have completed. An empty
  directory now receives the bundle directly; a used one gets a timestamped
  `hyprshare-support-<epoch>/` child so two runs never mix. Covered by a test
  that runs it twice.
- **`session.wayland` no longer contradicts the rest of the health report.** It
  was derived from `XDG_SESSION_TYPE` alone, so a shell that only had
  `WAYLAND_DISPLAY` reported "Wayland session not detected" (severity error)
  directly above a passing "Wayland display is available". Worse than cosmetic:
  `planner.cpp` uses that fact to decide whether portal screen capture is
  applicable, so a real Hyprland user could be told capture was unavailable.
  Either signal now counts, with a test covering both directions.
- **Remote input injection is real now, and honest about what it can do.** The
  server recorded events and stated in a comment that injection needed a backend
  "this package does not ship"; it now applies keyboard events through `wtype`
  (Hyprland accepts the virtual-keyboard protocol, so no daemon is required) and
  pointer/touch events through `ydotool`, logging the real outcome per event
  (`injected=1 result=moved via ydotool` / `injected=0 error=…`).
  `status` reports the two capabilities separately under `input_injection`,
  and detection checks *usability* rather than binary presence — previously it
  reported `ydotool` whenever the binary existed, even with no daemon socket, so
  every event would have failed silently.
- **The control protocol no longer requires compact JSON.** Parsing matched the
  literal bytes `"type":"input_event"`, so a client that emitted
  `{"type": "input_event"}` had every event dropped without a word. Fields are
  now read with a whitespace-tolerant extractor (which also preserves text
  containing spaces, e.g. `"key":"hello world"`), and `action`/`key` are parsed
  instead of being ignored.
  Verified live: a spaced pointer event moved the real cursor and logged
  `injected=1`, while a keyboard event with no key logged
  `injected=0 error=keyboard event without a key` instead of pretending.
- **The desktop app can now complete a pairing, not just start one.** The Devices
  page could create an invitation but had no way to inspect one, accept one, or
  consume the reply — so the trust handshake was CLI-only after step one. It now
  walks the three steps (invite → inspect/accept → finish) with native file
  pickers on both sides, shows who a file is from before trusting it, can export
  this device's identity to trust elsewhere, and can stop trusting a peer behind
  a confirm step. Needed `dialog:allow-save` plus a `savePath()` helper, since the
  flow has to *write* the invitation and response, not only read them.
  Verified end to end between two isolated identities: the exact command sequence
  the buttons emit produced mutual trust on both sides (`A 信任: [...];
  B 信任: [...]`), and a garbage file is refused with "peer invite file is
  missing required fields" instead of silently trusting anything.
- **TUI list actions: delete a session, stop trusting a device.** The new pages
  were read-only. `d` on Sessions deletes the highlighted staged session and `d`
  on Devices stops trusting the highlighted peer; both go through a shared
  confirmation (`y` / `n` / `Esc`) and reload the list themselves, so the screen
  never shows state that is already gone. The Inbox's existing "clear history"
  was folded into the same pending-action mechanism instead of keeping its own
  boolean. Verified in tmux against seeded data: cancelling left both lists and
  the staged directories untouched, and confirming dropped sessions 2 → 1 on
  disk and removed the peer from `peer list`.
- **The Settings page is editable.** It used to be a read-only mirror that told
  you to run `hyprshare config set` yourself — a Preferences screen you could not
  set anything from. It now edits all eight keys with the right control for each
  (selects for the enumerated values, checkboxes for booleans, number input for
  the session TTL, a text field with a native folder picker for the receive
  directory), saves through `config set`, and shows the CLI's own rejection
  message when a value is refused. Verified by recording the emitted commands
  (`config set general.discoverability open --json`, …) and by feeding an
  out-of-range TTL, which surfaced "Session TTL must be between 1 and 1440
  minutes" in the UI.
- **`config set` now actually validates.** `ConfigValidator` existed but nothing
  called it, so `config set general.log_level loud` was written happily and only
  surfaced as broken behaviour later. The command now applies the validator's
  rules first and fails with its message; a regression test covers the invalid
  log level, the out-of-range TTL, and the accepted case.
- **TUI grew three pages: Devices, Sessions and Capture.** The terminal front-end
  showed only Dashboard/Inbox/Clipboard while the CLI exposed 34 commands. Keys
  `1`–`6` now jump between pages, `Tab` cycles through all six, and `j`/`k` move
  the selection on every list page (previously clipboard-only). Devices lists
  trusted peers with pairing age, Sessions lists staged shares with capability,
  file count and size, and Capture lists the screen-sharing backends with the
  exact capability each one is missing — the honest answer to "why can I not
  share my screen". Empty states name the real command to run.
  Verified in tmux against real data (one added peer, one staged share, three
  backend rows). The crate also gained its first unit tests, and CI now builds
  and tests the TUI — a Rust break used to reach users unnoticed because nothing
  in the pipeline compiled it.
- **`web serve --detach`, `web status`, `web stop`** make the web API a
  manageable service. `serve` keeps its foreground default (you want the log
  when running a server by hand), and `--detach` spawns the same work in a child
  process, writes pid/port files and waits for the port to answer before
  returning — so a UI can start it and stay responsive. `status` now also
  reports the pid and version, and it no longer claims the server is running
  just because *some* process answers on the port: it requires either a live
  recorded pid or an `/api/status` reply that identifies hyprshare, and reports
  `port_in_use` otherwise. Verified: detach returns in ~56 ms, page serves 200,
  a second detach reports `already_running`, `stop` releases the socket, and the
  desktop Services page gained a Web UI start/stop row.
- **`mobile serve` runs as a background service**, matching `remote`, `monitor`
  and `clipboard-sync`. It used to block the terminal forever with no way to
  query or stop it from another process. `mobile serve` now detaches (pid and
  port files under the state dir), `mobile status [--json]` reports the real
  pid/port, and `mobile stop` terminates it; `--foreground` keeps the old
  blocking behaviour. The desktop Services page gained a start/stop control with
  a live status row alongside the existing "send a file" action. Verified end to
  end: `discover` answers on the started port, a second `serve` reports
  `already_running`, and `stop` releases the socket.
- **Launcher integration**: `cmake --install` now installs both `.desktop`
  entries (`hyprshare` for the GUI, `hyprshare (terminal)` for the TUI) and a
  themed icon at 16/24/32/48/64/128/256/512 plus a scalable SVG. Previously
  only the PKGBUILD copied those files, so a plain `cmake --install` (and any
  packaging that relied on it) produced an app that never appeared in a
  launcher. The entry declares `StartupWMClass=hyprshare-desktop` so the window
  is grouped correctly and a single main category (`Network`).
- **New application icon**: a blue-to-teal squircle with a bold bidirectional
  transfer arrow, drawn as SVG and exported to every hicolor size plus ICO/ICNS
  for the Tauri bundle. The old icon was a thin low-contrast node graph that
  turned to mush below 48px.
- **PKGBUILDs (repo and AUR) no longer duplicate the launcher files** — they
  rely on `cmake --install` and add a `post_install`/`post_upgrade` that
  refreshes the desktop database and icon cache.
- **CLI correctness audit: ten commands now honour `--json`** (`cloud configure`,
  `profile create`, `web status`, `batch run-commands`, `sync add`, `monitor
  start/stop`, `profiling start/stop/clear`). Several of them emitted plain text
  even when asked for JSON, which broke the desktop app's output parsing. String
  values are escaped through one shared `json_escape` helper.
- **`monitor` is now a real detached service** instead of blocking the caller
  forever. `start` spawns a sampler that persists readings to the state dir, so
  `status --json` from another process returns the real latest CPU/memory/disk
  snapshot; `stop` terminates it.
- **`profiling` state persists across processes** (a TSV store under the state
  dir), so `start` in one call and `report`/`stop` in another actually work.
- **New `daemon start`**: launches the shipped `hyprshared`, waits for the IPC
  socket to answer, and records a pid file; `status --json` reports
  `running: false` instead of erroring when the daemon is down, and `stop` waits
  for the shutdown to complete.
- **`audit check <id> --json` now includes warnings, skips and the check
  objects** — previously a WARN-only check looked like an empty report.
- **`netdiag latency <host>` resolves hostnames** via `getaddrinfo` instead of
  rejecting anything that was not a literal IP.
- **New desktop "Services" page** covers the six CLI areas that previously had
  no UI at all: mobile send, remote serve/status/stop, cloud configure/upload/
  download, app compatibility, batch commands and profiling, plus daemon
  start/stop.
- **Desktop visual pass**: a subtle background gradient, card borders and hover
  lift, a restrained sidebar active state with an accent bar, gradient primary
  buttons, uppercase group labels aligned to the cards, a real primary button
  for the empty-state action, and per-page inline input rows.
- **The TUI was redesigned.** It now has a branded header bar (version, device,
  ready/refreshing state), a rounded tab strip with per-page counts, metric
  meters with fixed-width bars, table headers, zebra striping, semantic
  fail/warn colours, friendly empty states for every panel, and a per-page key
  hint bar. The clipboard list gained arrow-key selection and Enter to copy an
  entry back, and a refresh no longer blanks the screen.
- **The desktop app finds its CLI again when launched outside a shell.** Actions
  shelled out to `hyprshare` through PATH only, so starting the GUI from a
  launcher (where the developer build directory is not on PATH) made every
  action fail with "failed to run hyprshare". It now resolves, in order:
  `HYPRSHARE_BIN`, next to the app binary, `./build/hyprshare` walking up four
  directories, then `/usr/bin` and `/usr/local/bin`, and the error names what
  was searched.
- **Dashboard polish**: statistic cards put an uppercase label with a status dot
  above a tabular number, health rows tint their icon by severity and use a
  different glyph for failures than warnings, rows got more breathing room, the
  active nav item lost its heavy glow, native scrollbars are restyled, and the
  empty "Trusted devices" row links to the Devices page instead of being a dead
  end.
- **Browser build degrades honestly**: pages that need CLI-only data (file
  transfer status and history) no longer show a red error next to a spinner that
  never finishes; they say the detail is desktop-only and keep the working parts
  usable.
- **`remote status` is no longer hardcoded.** `remote serve` now starts a real
  detached server (pid + port files), `status` probes the pid and reports the
  real pid/port plus a count of input events, and a new `remote stop` terminates
  it and clears the stale state. Both text and JSON output agree on the state.
- **Remote input events are persisted** to `~/.local/state/hyprshare/remote/input.log`
  instead of being printed to a terminal nobody reads. Injection still needs an
  external backend (`ydotool`/`wtype`/`dotool`); `status` reports the detected
  backend and says `none` rather than claiming an injection happened.
- **Fixed two real socket bugs in the remote server found by a live probe**:
  several control messages in one TCP packet used to be dropped (only the first
  line was handled), and a malformed coordinate could throw and kill the
  detached server. Both are covered by the CLI dispatch suite.
- **The mobile server now answers every message type the Android and iOS
  clients send** instead of silently ignoring most of them: `ping`→`pong`,
  `capabilities` (stored per client and echoed with a count), `clipboard_sync`
  (really written through `wl-copy`), and `file_complete` (verifies the
  received file's size and SHA-256, answering `ok`/`mismatch`/`missing`).
  `screen_start`/`screen_stop` and `input_event` answer an explicit
  `unsupported` status, because streaming frames into this socket and injecting
  input (needs `ydotool`/`wtype`) are not implemented — clients can now tell
  "not supported" apart from "no reply".
- **`discover_response` advertises the host's real LAN IPv4** instead of the
  wildcard `0.0.0.0`, which no client can connect to.
- **New `hyprshare_mobile_tests` suite** (14th) drives the protocol over a real
  socket: discovery, auth, keepalive, capabilities, a full file transfer, and
  the size/SHA-256 mismatch paths.
- **Added a GitHub Pages landing page** (`site/`, deployed by `.github/workflows/pages.yml`)
  at `polarours.github.io/hyprshare` — a showcase with the real screenshot
  wall, feature cards and install commands, matching the README style.
- **Published to the AUR as `hyprshare-git`** (tracks `master`): one package
  provides the CLI/daemon, TUI, desktop GUI and web UI. The main README and
  packaging notes now point to it.
- **`clipboard-sync start` now runs a real detached background process** with a
  pid file, so `status`/`stop` work across CLI invocations (the watcher used to
  die with the starting process).
- **Fixed installed data-directory resolution**: the binary used to hardcode
  the build-time source path as its data directory, so an installed package
  looked for backends/adapters in a nonexistent build dir. It now prefers the
  installed data dir (`/usr/share/hyprshare`) when present, falling back to the
  source tree only in development builds.
- **Fixed front-end contract bugs**: Tools file search now passes `--json` and
  reads the `{results}` envelope; the Network panel reads real
  `is_up`/`netmask`/`gateway` fields; Settings backend badges derive from
  `ready`/`support_tier`. Clipboard Read fills the editor from the returned
  `text`, and Push to peer pushes content first — the CLI's `push_to_peer` now
  reads persistent history so the cross-process send works. Sessions serving
  binds `0.0.0.0` and shows the machine's LAN IP.
- **Fixed TUI input bugs**: `w` is now typeable inside clipboard write mode
  (Esc exits), Unicode history is truncated by chars (no byte-slice panic),
  and failed CLI loads surface an error in the status bar instead of silently
  showing zeros.
- **New Operations page in the GUI** exposes audit, backups, profiles, plugins,
  recording and update checks — command groups that previously had no front-end
  entry point. All actions go through the CLI.
- **Fixed backend modules that faked results**: `batch` runs real commands;
  `audit` performs real permission/network/service checks; `backup` reads real
  manifest metadata; `sync` auto-syncs changed files; `cloud` reports transfer
  status; `netdiag` reports real interface addresses; `mobile`/`remote` guard
  shared client lists and invoke the frame callback; `perf`/`profiling` fixed
  a rate-limiter infinite loop and live throughput.

## [0.1.0] - 2026-11-21

Initial release. hyprshare is a Linux-native sharing platform for Hyprland and
Wayland, with a CLI-first core and four front-ends over the same commands: the
`hyprshare` CLI, the `hyprshare-tui` terminal UI, the `hyprshare-desktop` GUI,
and the `hyprshare web serve` web interface. One install provides all four.

### Core sharing

- **File inbox** with an HTTP PUT receiver: tokens, size limits, announced
  discovery, checksum verification, archive extraction, and a persistent
  transfer history (`hyprshare inbox serve|receive|put|history|extract`).
- **Share sessions**: stage a file, folder, or clipboard entry, serve it over
  the network with a generated token and a lifetime, and let a peer fetch it
  with payload verification (`hyprshare share file|folder|clipboard`,
  `session serve|fetch|show|verify|probe`).
- **Peer identity and trust store**: per-device identity, trusted peers,
  offline invitations, pairing, export and import (`hyprshare peer …`).
- **Discovery** of peers on the local network through mDNS/Avahi, both
  announcing and browsing (`hyprshare discovery announce|browse`).
- **TLS/mTLS transport** built on OpenSSL with self-signed X.509 v3
  certificates; used by the inbox, the sessions, and the HTTP client
  (`hyprshare tls generate|verify|info`).
- **Clipboard**: read and write through wl-clipboard/xclip/xsel, plus
  cross-device exchange with persistent history
  (`hyprshare clipboard read|write`, `clipboard-sync send|receive|history`).
- **File synchronization** rules that push/pull files to a peer over the inbox
  protocol (`hyprshare sync …`).
- **Screen capture** through xdg-desktop-portal and PipeWire, with an OBS
  virtual-camera fallback, and **screen recording** to MP4/WebM/MKV via ffmpeg
  (`hyprshare record …`).

### Desktop, web, and terminal

- **Tauri desktop application** (`hyprshare-desktop`): a macOS-style GUI with
  light/dark/system themes; pages for Dashboard, File Transfer, Clipboard,
  Devices, Sessions, Tools and Settings, plus device detail. Native file
  pickers, session serving with a generated token, and payload verification.
- **Web interface**: REST API served by `hyprshare web serve` (status, health,
  config, backends, peers, inbox, upload) with a React frontend; the same
  frontend is embedded in the desktop app.
- **Terminal UI** (`hyprshare-tui`): a ratatui dashboard for device, inbox and
  clipboard, with keys to start a receiver and clear transfer history.

Every frontend is a subprocess caller of the CLI, so actions behave identically.

### Services and operations

- **Daemon** (`hyprshared`): a Unix-socket daemon hosting inbox listeners,
  reachable from the CLI (`hyprshare daemon …`), with systemd user units.
- **Cloud sync** with a `local` directory provider and an `http` object store.
- **Self-update** from a release manifest on disk or over HTTP.
- **Backup and restore** of hyprshare state.
- **Configuration profiles** and full config read/write.
- **File search** with glob patterns, size filters, and sorting.
- **System monitor** reporting CPU, memory, disk, network and connection
  counters read from the kernel.
- **Diagnostics**: doctor health checks, a security auditor, network
  diagnostics, and support bundles.
- **Plugin system**: shared objects contribute CLI commands at runtime via
  `dlopen()`, with a documented ABI and an example plugin.
- **Mobile integration**: transfer and remote-control servers with Android
  (Kotlin) and iOS (Swift) client sources.
- **Interactive shell**, batch runner, and span-based profiling.

### Packaging and tooling

- **One AUR package** (`hyprshare`) provides the CLI, daemon, TUI, desktop GUI
  and web UI; CPack produces DEB packages, with Fedora and Nix scaffolding.
- **CMake install rules** for binaries, bash/zsh/fish completions, systemd user
  units, and documentation.
- **13 CTest suites** covering core, TLS, HTTP, cloud, sync, recording,
  monitor, update, web, daemon, service, CLI dispatch, and plugins.
- **CI** builds, tests and packages a DEB; **CPack** is configured so the
  package job emits a real artifact.
- **Documentation**: architecture overview with an implementation status
  table, ADRs, threat model, compatibility matrix, mobile protocol
  specification, API reference, user guide, and a community-showcase README
  with a real screenshot wall.

### Notable implementation details

- Clipboard reads on Wayland keep a valid stdin fd — the previous closed-fd
  setup made wl-clipboard abort with "closed standard file descriptor".
- `share file|folder|clipboard` stage a session by default; `--dry-run` inspects
  and `--stage` is a compatibility no-op.
- `ProcessRunner::run_shell()` uses a non-login shell (`-c`), avoiding the
  heavy profile initialization that made every CLI status call spawn dozens of
  processes.
