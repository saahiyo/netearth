# NetEarth development status

NetEarth v0.5.0 supports Windows and Linux. Windows UDP monitoring is opt-in via ETW. The desktop app, Cloudflare Pages site and download function share this repository. See the [release notes](v0.5.0.md) for measurements and limitations and the [contributor guide](../CONTRIBUTING.md) for current checks.

## Archived Linux prototype plan

The following notes describe early feasibility tests. They are retained as historical context.

Based on prototypes run on Blood 0.0.23, Ubuntu 22.04, wgpu-native v29.0.1.1, Clang 20.

## Capability results

| Need | Result | Route used |
|---|---|---|
| TCP/UDP sockets, IPv4/IPv6 | Works, compared with `ss` | `/proc/net/{tcp,tcp6,udp,udp6}` via `std.sys.Fs` |
| Process name and PID | Works for the user's own processes; others need privileges | `/proc/PID/fd` socket inodes; shown as "unavailable" otherwise |
| Interface throughput | Counters readable | `/proc/net/dev` deltas |
| Per-connection TCP bytes | Works, matches `ss` | `NETLINK_SOCK_DIAG` through `std.os.Libc`; interface scope if the kernel refuses |
| Native window and text | `ui.smoke` builds and renders offscreen; live window not tested yet | `pkg/ui`, `pkg/ui/app` |
| GPU drawing | Works through Vulkan (software driver on the dev VM) | `View.tris` (Gouraud triangles), `View.canvas` (strokes) |
| Custom shaders | No hook in `pkg/ui`; `pkg/gpu` has no hardware backend | Globe geometry is projected in Blood and drawn as GPU triangles |
| Triangle antialiasing | None in the renderer | Outlines drawn as ribbons with feathered alpha edges |
| Threads | `std.tasks.PoolTasks`, `std.sync.Channel` documented; not prototyped | Collector thread, bounded channel, UI drains on `Shell.every` |
| Asset embedding | No embed facility found | Asset files loaded at startup |

## Packages

- `core`: model, `/proc` parser and Linux collector, lifecycle, metrics, MMDB reader, address classes, export, settings. No network capability, so the compiler enforces "never sends history anywhere".
- `tcpdiag`: kernel TCP byte counters. The only package that opens a socket, and only to the local kernel.
- `globe`: mesh, camera, projection, clipping, arcs, clustering. Pure.
- `app`: window, screens, collector thread. The only `ui` user.
- `tools/worldgen`: converts Natural Earth GeoJSON into the compact mesh in `assets/`.

## Data

- DB-IP City Lite and ASN Lite (MMDB, CC BY 4.0, attribution required in the UI). About 60 MB and 5 MB compressed; downloaded by an install script, not committed.
- Natural Earth 1:110m countries v5.1.2 (public domain).

## Milestones (each must pass `blood check`, `blood test`, `blood build` first)

1. Foundation: workspace, collector, lifecycle, shell window with live table.
2. Visualization: mesh tool, globe, MMDB lookup, markers, arcs, flat map, heatmap.
3. Intelligence: analytics, process/geography/history screens, filters, endpoint panel, export.
4. Polish: logo, settings persistence, reduced motion, error states, tuning.
5. Release: tests, README, screenshots, measurements, compatibility matrix, install script.

## Findings during implementation

- **`ui` cannot be a fetched dependency on Linux in Blood 0.0.23.** The compiler builds C from fetched packages with `-fno-gnu-inline-asm`, but `pkg/ui/linux/ui_linux.h` uses `__asm__` in `UI_LINUX_DEP_LIB`. The same source builds as a workspace member. Route: vendor unmodified official v0.0.23 `pkg/ui` and its dependencies under `pkg/`, listed in `workspace.blood`, and use `.Path`/member deps.
- `core` and `geo` declare `caps: []`; functions name what they use in `needs`, and only a program root provides it.
- A closing TCP socket keeps its address pair but its inode becomes 0; the lifecycle tracker handles this.
- Live X11 window on `:0`: opens and is mapped at 1440x900 with the vendored `ui`.
- Collector thread with a bounded channel: works. The collector uses about 1% of one core at 1 Hz on the dev VM.
- `ui` quads are expensive per pixel on software Vulkan: at 1440x900 a frame with a full-window fill and a panel took about 0.5 s of CPU, and close to none without them. Large fills should use `View.tris`; not measured on a real GPU.
- Per-connection TCP bytes work without privileges through `NETLINK_SOCK_DIAG` (`tcpdiag`), and matched `ss` exactly on a live socket. UDP has no such counters, so UDP rows show no rate.
- The MMDB reader (`geo`) agreed with Python `maxminddb` on 4,500 addresses (1,500 IPv6; random plus known networks), city and ASN, with no mismatches. The databases are memory-mapped with `std.os.mmap_ro`.
- `std.os.args()` does not include the program name.
- `blood test` does not type-check code no test reaches; run `blood check` as well.
- Map checked in a live window with real traffic and real mouse input: drag, zoom, arcs, flat map, heatmap, and setting a home location that persists. Marker selection is written but not yet checked.
- Home comes from the time zone's city in `zone1970.tab`, or from a click on the map. Zones such as `Etc/UTC` name no place, so arcs wait for the user. No outside service is asked.
- `Runner` input: `on_input` must follow the closed container it applies to.
- Full layout checked in a live window: search, sort, live/closed switch, pause, sidebar toggle, row and marker selection, wheel scrolling, CSV and JSON export (both files parsed back in Python). All screens, narrow windows and the missing-database state were checked too.
- `str.push_byte` refuses bytes at or above 128. Use `std.text.lower` and `replace` on text that may hold names.
