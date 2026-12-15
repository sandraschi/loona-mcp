# Loona-Robot: analysis of the vendored upstream

Status: analysis, 2026-12-16 (second pass the same night, see section 3)
Vendored copy: `external/Loona-Robot/`
Upstream: https://github.com/mpieniak01/Loona-Robot
Pinned commit: f878ea8d03b80e1896f97ede64b6780aec484d1d (tested by upstream on KEYi Loona firmware 1.5.22)
License: MIT (copyright 2026 Loona Robot contributors), see `external/Loona-Robot/LICENSE`

This document describes what the vendored project is, what it can do, where it stops, how it is built, and what we would rebuild in Rust for robotcraft. It is a reading of the source at the pinned commit. Where a section is based on a partial read, it says so in the "What was read" section below.

## 1. What it is

Loona-Robot is an independent Python project that drives a KEYi Loona desktop robot over the local network. It replaces the vendor's phone app for a small set of operator tasks: checking status, steering in a pilot session, showing the camera feed, two-way audio through the browser, preset head and ear poses, short dances, and uploading Blockly programs to the robot. It is not an official KEYi product and says so in its README.

The project ships three things:

1. A Python package `loona_robot` with a native LAN client, a KEYi account sign-in client, a WebRTC signalling layer, and a FastAPI router that other hosts can mount.
2. A standalone launcher (`loona_api serve`, started by `start.ps1`) that serves the same API and a web panel on `127.0.0.1:8780`.
3. Windows tooling: `start.ps1`, `check.ps1` (pre-release checks and a `pip-audit` run), a CI workflow, and a configuration template `loona.example.toml`.

The README states that the project was written to work without installing `project_loona` (our other upstream, EldoonNemar's SDK). It credits EldoonNemar's protocol notes as a reference. We do not vendor that repo because it has no license.

## 2. What we took

54 files, about 480 KB, copied unmodified from the pinned commit, excluding `.git`. Plus `VENDORED.md` which records source, pin, license and vendoring date.

Layout of the vendored tree (relevant parts):

| Path | Role |
| --- | --- |
| `loona_robot/protocol.py` | Frame encoding and decoding, command numbers, int32 helpers |
| `loona_robot/transport.py` | The authenticated LAN reader: TLS session, heartbeat, telemetry, drive commands, pilot confirmation |
| `loona_robot/telemetry.py` | One-shot status read (battery, firmware, mode) and the TLS context builder |
| `loona_robot/setup.py` | Device address resolution (private addresses only), fingerprint capture, profile and TOML handling, the `Setup` class |
| `loona_robot/keyi.py` | KEYi account sign-in over HTTPS |
| `loona_robot/controller.py` | `LoonaController`: the operator-facing state machine, operations queue, dances, presets, Blockly orchestration |
| `loona_robot/media.py` | Camera session base class and the JPEG frame buffer |
| `loona_robot/media_protocol.py` | WebRTC signalling payloads carried over the LAN session |
| `loona_robot/blockly.py` | Serves a Blockly program archive to the robot over local HTTP and drives ear lights and displays |
| `loona_robot/http/` | FastAPI router, Pydantic schemas, web page serving |
| `loona_robot/standalone/` | Launcher, USB camera capture through the tablet, browser WebRTC page |
| `loona_robot/web/` | Panel HTML, CSS, JavaScript and i18n strings |
| `tests/` | Unit and integration tests with simulated peers |

## 3. What was read

To keep this honest, here is what the analysis is based on.

- Read in full: `protocol.py`, `transport.py`, `keyi.py`, `media_protocol.py`, `telemetry.py` (header and read path), `setup.py` (device address and fingerprint sections), `standalone/usb.py` (header), `controller.py` (header and constants).
- Read in full in a second pass: `controller.py`, `media.py`, `blockly.py`, `standalone/webrtc.py`, and the `Setup` class in `setup.py`.
- Read by structure and constant names only: `http/router.py`, `http/schemas.py`, `http/web.py`, `standalone/api.py`, `web/panel.js`.
- Not read: the test sources, the CI workflow, `start.ps1` internals, the i18n strings and the panel styling. The upstream suite was run instead: 83 tests pass on Python 3.13.5 in the loona-mcp venv (`python -B -m unittest discover -s tests`, the same command `check.ps1` uses).

Any statement below about the unread parts is inferred from names and the README and should be checked before we rely on it.

## 4. Functionality

### 4.1 Local status

`loona_status` and the panel's "Read status" action open a TLS connection to the robot on port 9676, authenticate with the account profile, and read:

- battery (command 3, little-endian uint16, accepted only if 100 or less)
- current mode (command 4, signed int32, accepted only if non-negative)
- posture (command 404, accepted only for values 40000 or 50000)
- firmware version (command 8, parsed from version-like strings in the reply)
- volume and brightness (command 100600, subcommand 4, JSON reply; accepted only as integers from 0 to 100)

Status reads are one-shot. The panel keeps a readings snapshot and refreshes it on an interval (`READINGS_INTERVAL = 15` seconds in the controller).

### 4.2 Pilot session and driving

Driving requires a "pilot" session. The sequence, as read in `transport.py`:

1. Send command 100900 with subcommand `CONTROL_DRIVE_JOIN` (1), which asks the robot to enter drive mode.
2. Wait for an acknowledgement on the same command and for the current mode to read `PILOT_MODE` (1000). If there is no acknowledgement within about 1.5 seconds, request the mode once more and wait up to 4 seconds. Otherwise raise an error. The robot is not assumed to be in pilot mode until it says so.
3. Send drive frames on command 100900 with subcommand `CONTROL_DRIVE_WHEELS` (100), followed by six int32 values: speed, heading in radians, left waist, right waist, left ear, right ear. The default pose is waist 400/400 and ears 1200/1200, speed 40.
4. Keep the session alive. Each drive command is repeated on a pulse of 0.3 seconds (`PULSE_SECONDS`). Stop sends speed 0 with the default pose.
5. After a stop, observe for 60 seconds. If the mode changes away from pilot mode during that window, the operator is told.

Movement presets are named in `transport.MOVEMENTS`: turn-stop, opposite-turn-stop, forward-stop, backward-stop. The controller also records timed turn profiles (`TURN_PROFILES`) for two joystick-driven gestures from the vendor's game; these are timing tables and are used as data, not as logic.

Head and ear poses are settable in pilot mode. Axis limits are 100 to 1300 for the head (both waist servos together), 600 to 2400 for each ear. Head presets: raise to 700, lower to 400. Expression presets: "make-a-face" (action 21, 5 seconds) and "shy" (action 20, 5 seconds). Brightness is set by subcommand 2 (a little-endian int16 after an int32 subcommand), clamped by the controller to 10 to 100. The README records that writing 0 returned 10 on firmware 1.5.22.

Closing the pilot session returns the robot to autonomous behaviour (per the README). STOP cancels the current command.

### 4.3 Dances

The controller exposes four dance numbers: 101, 201, 301, 401 (`DANCES`), sent through the game command family (`GAME_DANCE` = 100000). The handshake in `controller.run_dance`: the host sends 100000 with int32 0 to enter the show; the robot replies with step 1 and result 0; the host sends the dance number; the robot echoes the number with result 0 to accept it; step 3 marks the end. On exit or interruption the host always sends 100000 with int32 3. A dance opens its own session, needs `observed_ready`, and must be confirmed within 5 seconds.

### 4.4 Camera and two-way audio

There are two camera paths.

- LAN WebRTC path (`media.py`, `media_protocol.py`, `standalone/webrtc.py`): signalling runs over the existing LAN session on command 100900 with subcommands 3 (session JSON), 5 (signalling JSON) and 6 (remote start). Session states are START (0), ACCEPTED (1), STOP (2), STOPPED (3) and READY (5). SDP offers and answers and ICE candidates are JSON with action names `SDP_OFFER`, `SDP_ANSWER` and `ICE_CANDIDATE`. The browser page `web/media.html` is served by the standalone launcher and needs Chrome or Edge. Two-way audio goes through the same browser session, using the Windows microphone (press and hold the talk button).
- USB tablet path (`standalone/usb.py`): this path does not talk to the robot's camera at all. It reads the cropped preview of the vendor's own Hello Loona app from a tablet connected over USB. It uses `adb` for screen state and `ffmpeg` for capture at 1280x768, cropped to 768x512 at offset 256,120, and serves JPEG frames as a multipart stream. The tablet must be in landscape with the Hello Loona camera view open. Camera activity is detected by parsing `dumpsys` output. It is documented as a fallback and is fragile by design.

The JPEG buffer in `media.py` treats frames older than 2 seconds (`FRESH_SECONDS`) as stale.

### 4.5 Blockly programs and display

`blockly.py` uploads a program archive to the robot. The robot fetches the archive from a small local HTTP server that the host starts for the session. The server is a `ThreadingHTTPServer` bound to the local interface of the robot session on an ephemeral port. `verify_request` accepts only the robot's IP, and the server answers a single path, with Range support. The program is one of two fixed templates (a `graphical.py` in a zip): ear lights on or off, or showing a JPEG (start and end markers checked) or an MP4 (`ftyp`, `moov` and `mdat` boxes checked). No arbitrary code is sent. Commands ENTER (1), EXIT (2) and SYNC (3) bracket a program run. Two Blockly actions are exposed: ear lights (`blockly-ear-lights`) and display (`blockly-display`). Display content is limited to JPEG and MP4 and to 8 MB (`MAX_DISPLAY_BYTES`). Playback of JPG or MP4 needs the robot idle on the floor, and it briefly leaves pilot mode to enter Blockly. The README says that transition still needs acceptance on a physical robot.

### 4.6 Setup and account sign-in

- Address: the setup flow resolves the host name and keeps only private IP addresses (`ipaddress.is_private`, not unspecified, not multicast). Public addresses are refused. IPv6 scope IDs are kept.
- Fingerprint: the setup flow connects once, takes the SHA-256 of the leaf certificate, and asks the operator to confirm it. Later connections compare the presented certificate against the saved fingerprint using a constant-time comparison.
- Account sign-in (`keyi.py`): the panel posts a form to the KEYi regional login endpoint (EU, US, JP and CN hosts are listed). The request carries a JSON argument block and an `app_token`, which is an MD5 digest over a timestamp, a signing value read from `keyi-signing.key`, the timestamp again, and the argument JSON. The README and code note that the login protocol requires MD5 for this field and that TLS protects the request. The reply must contain `result` 200 and a `robot_info` object, from which `user_id` and `finish_guide` are taken (a guide value between 1 and 49 is raised to 50).
- Profile: the account profile contains `user_id`, `host` and `guide`. It is stored as JSON under `%LOCALAPPDATA%\LoonaRobot\account.json` or in an `[account]` section of the TOML. Authorization on the robot uses command 1 (`COMM_CONNECT_INIT`) with the profile as JSON. Other commands are refused until the robot answers `res: true`.

### 4.7 HTTP API and panel

The standalone launcher serves FastAPI on port 8780. The panel and API share the port. The router is mounted under `/api/v1` and is also importable by another host (the README mentions Venom as one such host). Named route groups, as defined in `http/router.py`:

- setup: setup info, inspect device, configure, read configuration
- status and capabilities: status, refresh status, capabilities
- pilot: heartbeat, open, close
- commands: move, action, brightness, pose, show, stop
- Blockly: ear lights, display
- operations: get operation by id, list events, note
- media: open, close, status, events, signal, frame, stream

Commands return `202 Accepted` and a `Location` header pointing at the operation. Operations move through `queued`, `sent`, `confirmed`, `completed`, `cancelled` or `failed`. The controller keeps at most 150 operations (`OPERATIONS_LIMIT`). Mutating requests are checked against the browser origin, and cross-origin mutations are rejected. CLI clients may omit the Origin header. The panel JSON schema is at `/openapi.json` and the reference page at `/docs`.

### 4.8 Controller rules (second pass)

- One worker thread per session runs the whole pilot loop. `submit()` only validates and queues; the loop picks up one pending command per iteration, about every 60 ms.
- Motion (moves, presets, head, pose, stand, dances) needs `observed_ready` from the operator. Brightness, status reads and notes do not.
- STOP and close always replace whatever is pending. A STOP while the robot is mid stand-up sends the stand cancel instead.
- While the robot reports the folded posture 40000, only stand, brightness and Blockly are accepted. Stand is only accepted in that posture and waits up to 8 seconds for 50000.
- If no client touches the status for 30 seconds (`PANEL_TIMEOUT`), the loop closes the session. For an MCP client this is a dead-man switch: an agent has to keep polling while a session is open.
- If the robot leaves pilot mode on its own, the loop raises and the session ends; the drive state is then reported as unknown rather than guessed.
- Preset actions run for 5 seconds and are cancelled with 102/0 on stop; moves are one 0.3 s pulse or a recorded turn profile of 0.7 to 0.8 s, always followed by a separate stop frame.
- Leaving the session always sends exit pilot (100900 with 2,0).
- The operations map keeps 150 entries and evicts the oldest finished one first; an operation that still owns the session or a media negotiation is never evicted.

## 5. Architecture

### 5.1 Layers

```
Browser panel / CLI / host application (Venom)
        |  HTTP, /api/v1, OpenAPI 3.1
FastAPI router (http/)  <->  standalone launcher (standalone/api.py)
        |
LoonaController (controller.py)
        |  operations queue, presets, dances, Blockly orchestration, media lifecycle
        +--> Pilot / Reader (transport.py)  -- TLS, frames, heartbeat, drive
        +--> Setup (setup.py)               -- addresses, fingerprint, profile, TOML
        +--> KEYi client (keyi.py)          -- HTTPS sign-in to regional service
        +--> Media (media.py, media_protocol.py, standalone/webrtc.py)
        +--> Blockly archive server (blockly.py)
        +--> USB camera source (standalone/usb.py) -- adb + ffmpeg
        |
Frame codec (protocol.py)  ->  TLS socket on port 9676 to the robot
```

The specific TLS version is not stated in the code we read. The code uses Python's `ssl` module with a client certificate, a CA file, and a pinned leaf fingerprint.

### 5.2 Wire format

Frames are length-prefixed little-endian:

- header: uint32 `length`, uint32 `command`
- `length` counts the command field plus the body (so `length = 4 + len(body)`)
- a frame is accepted only if `4 <= length <= 256 KiB`
- `FrameDecoder.feed` keeps the incomplete tail between socket reads and returns complete frames in order; an invalid length raises an error and the decoder does not resynchronise

Bodies are either fixed little-endian struct layouts (battery, mode, posture, drive wheels) or JSON (identity, system settings, signalling). Int32 helpers pack values for drive and subcommand fields.

### 5.3 Session lifecycle

1. Resolve host, keep private addresses, try them in order (`connect_device`).
2. Open TCP to port 9676, wrap with TLS using the CA and client certificate, and check the leaf fingerprint against the saved value.
3. Send a heartbeat (command 2) immediately, then every 3 seconds (`HEARTBEAT_INTERVAL`). A closed stream clears the authenticated flag.
4. Send command 1 with the account identity. Only after `res: true` are other commands accepted.
5. Read telemetry in the same loop. Frames that match a waiter return to the caller; all frames update telemetry.

The reader is single-threaded per session. Concurrency is handled by the controller, which serialises commands through an operations queue.

### 5.4 Threads and timing constants

- heartbeat 3 s, pulse 0.3 s, connect timeout 4 s, reply timeout 3 s
- readings refresh 15 s, panel timeout 30 s
- pilot confirmation window 1.5 s then one 4 s retry
- observe after stop 60 s
- Blockly download timeout 20 s, display timeout 20 s, execution timeout 5 s
- camera frame freshness 2 s, capture frame timeout 10 s, camera poll 0.6 s

## 6. Configuration

The launcher reads `loona.local.toml` next to `start.ps1`. The template `loona.example.toml` lists:

- `host` (robot address)
- `certificate_sha256` (pinned fingerprint)
- `profile` (path to account JSON, optional)
- `[account]` (inline profile, overrides JSON)
- `[tls]` with `ca`, `client_cert`, `client_key` paths

Default TLS locations are under `%LOCALAPPDATA%\LoonaRobot\tls\`. The signing value lives beside the client key as `keyi-signing.key`. The README documents these paths but does not describe how to obtain the TLS files. We do not document that either.

## 7. Limitations

Stated by upstream, and confirmed by reading the code.

- Verified on firmware 1.5.22 only. Other firmware versions are untested. Protocol constants may differ.
- Windows only for the launcher and tooling (`start.ps1`, `check.ps1`). Python 3.13 is the stated target.
- Requires a Hello Loona account on a regional KEYi service and a working KEYi sign-in path. If the service changes its login or app-token rules, sign-in breaks. The app version and device strings in `keyi.py` are fixed values.
- Requires locally configured TLS files. The repository does not provide them.
- Requires the robot on the same private network as the host. Public addresses are refused by design.
- The camera path without USB requires a tablet running the vendor app. The USB path depends on `adb`, `ffmpeg`, a specific landscape layout and on parsing `dumpsys` output. A vendor app update can break it.
- Two-way audio needs Chrome or Edge and the Windows microphone.
- Movement commands report that the send succeeded, not that the robot moved. The README requires the operator to verify physical movement.
- The test suite uses simulated peers. Hardware behaviour is verified manually and is not in CI.
- The API is local, single-operator and single-robot. There is no multi-user model.
- Some strings in the code and panel are Polish. The English i18n covers the panel, not every error path.
- The camera path needs a real browser: the standalone launches headless Chrome or Edge to run WebRTC and posts JPEG frames back to a local HTTP server.
- `standalone/webrtc.py` calls `robot.exit_drive()`, which `Reader` does not define, so closing the standalone preview should end in an `AttributeError`. Reported upstream as mpieniak01/Loona-Robot#5. The panel's own media path is not affected.

## 8. Security notes

These are observations for our own review, not accusations against upstream.

- The password is sent once to the regional KEYi login endpoint over HTTPS, with the client certificate. The code says it is used only for the sign-in request. It is not stored by this code, but it is passed through the panel and API layers as plain values.
- The KEYi request uses MD5 for the `app_token` field because the login protocol requires it. TLS protects the request, but MD5 is weak as a hash, so this field should not be relied on for integrity beyond the request.
- `keyi.py` turns off `VERIFY_X509_STRICT` on the TLS context to match Loona's trust chain. Hostname verification stays on.
- The device fingerprint is pinned after the operator confirms it. A changed fingerprint is refused. Changing a pinned fingerprint should follow the README's advice to verify the device first.
- The local API binds to `127.0.0.1`. The router rejects cross-origin mutations. Hosts that proxy the API must keep the original origin and restrict access to operators.
- The Blockly archive server is an extra local HTTP listener opened for the duration of a program run.
- `check.ps1 -Audit` runs `pip-audit` in a separate environment.

Our own security stance for robotcraft: the KEYi sign-in path and the TLS handling are the parts we would rewrite carefully, not copy.

## 9. Legal and licensing

- The vendored code is MIT. We keep the LICENSE file and attribution (`VENDORED.md`).
- The protocol notes from EldoonNemar's `project_loona` are referenced by the upstream README. That repo has no LICENSE, so we do not copy from it. Our issue asking for a license is open on that repo.
- The Blockly program archives and the camera path touch the vendor's app behaviour. The KEYi terms of service have not been read. Before we ship a robotcraft build that signs in to KEYi for other users, we need to read those terms.
- Robotcraft's PRD carries our standard disclaimer: not for piracy, DRM breaking, or metadata from grey sources. The Loona code path does none of those things, but the disclaimer applies to the project.

## 10. Rust rebuild plan for robotcraft

The aim is a native Rust core for operating a Loona from robotcraft, with a Rust-native panel, and no Python runtime. Scope is decided in stages. Crate names below are candidates, not verified; each one needs a crates.io check and a maintenance check before we add it.

### 10.1 What to rebuild and what to leave out

Rebuild (core, in scope):

- frame codec and command constants (`protocol.py` equivalent)
- TLS session with pinned leaf fingerprint and client certificate
- heartbeat, authentication, telemetry parsing
- pilot join, drive frames, pulses, stop, post-stop observation
- operations queue and status model
- configuration (TOML) and profile storage

Rebuild later (optional, after the core works):

- LAN WebRTC signalling and media session (depends on a WebRTC crate and on the browser or native player)
- Blockly archive upload and display (large, depends on the Blockly program format)
- USB tablet camera path (fragile by nature; we may leave it out)

Leave out:

- the Python HTTP panel as-is; robotcraft gets an egui front end instead
- the KEYi sign-in code path, until the terms question in section 9 is settled. Until then, robotcraft accepts a saved account profile produced elsewhere, or it asks the operator for the profile fields.

### 10.2 Proposed module layout

```
robotcraft-loona/           (crate, library)
  src/protocol.rs           frame encode/decode, FrameDecoder with tail buffer, MAX_FRAME
  src/commands.rs           command and subcommand constants, typed enums
  src/tls.rs                rustls client config, pinned leaf SHA-256 check (constant-time)
  src/session.rs            TCP connect, TLS, heartbeat task, authentication, reader loop
  src/telemetry.rs          battery, mode, posture, firmware, volume, brightness parsers
  src/pilot.rs              join pilot, drive frames, pulses, stop, observe-after-stop
  src/operations.rs         queued/sent/confirmed/completed/cancelled/failed, limit of 150
  src/config.rs             TOML config, profile loading, path resolution
  src/discovery.rs          private-address filter, address ordering
robotcraft-loona-cli/       (binary) status, probe, drive smoke test
```

The egui panel would live in the existing robotcraft app and call the library. No HTTP server is needed for the core. If a host needs HTTP later, an axum layer can sit on top.

### 10.3 Candidate crates (to verify on crates.io)

- async runtime: tokio (for the heartbeat and reader tasks)
- TLS: rustls with a custom server certificate verifier for pinning; a crypto backend chosen per project standards
- constant-time comparison: subtle
- serialisation: serde, serde_json, toml
- byte handling: bytes, byteorder or std `from_le_bytes`
- errors: thiserror for the library, anyhow only in the CLI
- logging: tracing
- HTTP client for future KEYi work: reqwest (only if the terms question is settled)
- MD5 for the KEYi token: the md5 crate, only if that path is rebuilt
- HTTP API later: axum, with OpenAPI generation if needed
- WebRTC later: a maintained webrtc crate, to be assessed for maturity before use
- mDNS or address resolution: std, plus a check of need

Each candidate must pass our crate check (search crates.io, prefer an existing crate, check recent releases) before it enters Cargo.toml.

### 10.4 Phases

Phase 0, decisions (about half a day):

- confirm scope in section 10.1
- confirm whether robotcraft targets Windows only (the Python launcher is Windows-only; a Rust core may be cross-platform, but TLS trust and paths need checking on each target)
- confirm the account-profile approach while the KEYi terms are unread

Phase 1, protocol crate (one to two days):

- implement frame codec and constants
- golden tests: reproduce the frames that `tests/` builds with simulated peers, byte for byte
- property tests: random splits of a valid byte stream must decode to the same frames; invalid lengths must be refused
- fuzz the decoder for panics

Phase 2, session and telemetry (two to three days):

- TLS with pinned leaf fingerprint; test against a local TLS server with a test certificate (never against a real robot in CI)
- heartbeat task at 3 s, reply timeouts, clean shutdown
- telemetry parsers, tested with the same byte fixtures as Phase 1

Phase 3, pilot and operations (two to three days):

- pilot join with the 1.5 s and 4 s confirmation windows and the explicit error when the mode does not read 1000
- drive pulses at 0.3 s, stop, observe-after-stop with the 60 s window
- operations model and the 150 limit
- a CLI smoke test that only reads status by default; drive requires an explicit flag and a confirmed physical-clearance prompt

Phase 4, UI and config (two to three days):

- egui panel with high contrast and Ctrl+mouse-wheel zoom (our standard)
- no hardcoded paths; config under the user config directory
- read-only status view first, pilot controls second

Phase 5, optional media and Blockly (estimate after Phase 4 is stable):

- WebRTC assessment, then a go or no-go
- Blockly archive upload only if the program format is documented enough to test

Realistic timeline on AI-assisted development: days for Phases 0 to 4, and a separate estimate for Phase 5.

### 10.5 Test strategy

- all protocol and telemetry tests run in CI without hardware
- hardware tests are manual, behind an explicit flag, and log to a file
- golden fixtures are taken from the upstream Python tests and checked in as bytes with a note of their source
- no test sends drive frames without the operator confirming a clear floor

### 10.6 Safety rules for the Rust build

- drive commands require an explicit operator action in the UI or CLI each time; no default drive on startup
- stop is always reachable and cancels pending drive pulses
- the session closes cleanly on app exit, so the robot returns to its normal behaviour
- fingerprint mismatches stop the connection and show the fingerprint to the operator, with no automatic re-pin

### 10.7 Open questions

1. Do we need the KEYi sign-in path at all, or is a saved profile enough for our own robot?
2. Is the WebRTC camera worth a Rust port, or is a browser page sufficient?
3. Which firmware versions must robotcraft support? Only 1.5.22 is verified upstream.
4. Do we want the USB tablet camera path at all?
5. What TLS backend do the other craft apps use? We should match it.

## 11. Relationship to loona-mcp

`loona-mcp` is our MCP server for the same robot. Its current code is a Python prototype with speculative claims in its docs. This analysis lets us decide whether to:

- wrap the vendored package as a library for the MCP tools (fastest path to working tools, keeps MIT attribution), or
- keep the MCP layer thin and move the core into robotcraft (the Rust plan above), with the MCP server calling a local API.

Decision (2026-12-16): the first option. loona-mcp depends on the vendored package through a uv path source (`[tool.uv.sources]` in `pyproject.toml`, which now requires Python 3.13) and exposes it as the `loona_pilot` tool in `src/loona_mcp/tools/pilot_tool.py`. Camera and Blockly are not exposed yet. Upstream messages are Polish; the tool translates the known ones and keeps the original text beside them. The Rust plan in section 10 stays the long-term route for robotcraft, with this Python code and its tests as the reference.

## 12. Appendix: constants

Protocol: port 9676; commands 1 (connect and init), 2 (heartbeat), 3 (battery), 4 (mode), 8 (version), 404 (posture), 100000 (game dance), 101200 (program game mode), 100600 (system setting), 100900 (control drive and WebRTC signalling); drive subcommands 1 (join) and 100 (wheels); system setting subcommands 2 (brightness) and 4 (get info); pilot mode 1000; posture values 40000 (folded) and 50000 (standing), 60000 seen as a program interrupt; drive model subcommands 2 (exit pilot, sent as 2,0), 102 (preset action n, 0 cancels), 104 (stand 1, cancel 2); dance values 0 (enter), 1 (entered), 3 (end); Blockly mode 101200 with 1 (enter), 2 (exit), 3 (sync, JSON with the archive URL).

Timings: heartbeat 3 s; pulse 0.3 s; connect 4 s; reply 3 s; pilot confirm 1.5 s then 4 s; observe after stop 60 s; readings 15 s; panel 30 s; Blockly download and display 20 s; execution 5 s; frame freshness 2 s; capture frame timeout 10 s; camera poll 0.6 s; video timeout 12 s.

Limits: frame 256 KiB; JPEG 512 KiB; display 8 MiB; operations 150; brightness 10 to 100; ears 600 to 2400; head 100 to 1300; KEYi response 1 MiB; KEYi signing value 1 KiB.

Standalone panel: 127.0.0.1:8780, path `/api/v1`.
