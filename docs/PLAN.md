# NetEarth implementation plan

Based on prototypes run on Blood 0.0.23, Ubuntu 22.04, wgpu-native v29.0.1.1, Clang 20.

## Capability results

| Need | Result | Route used |
|---|---|---|
| TCP/UDP sockets, IPv4/IPv6 | Works, compared with `ss` | `/proc/net/{tcp,tcp6,udp,udp6}` via `std.sys.Fs` |
| Process name and PID | Works for the user's own processes; others need privileges | `/proc/PID/fd` socket inodes; shown as "unavailable" otherwise |
| Interface throughput | Counters readable | `/proc/net/dev` deltas |
| Per-connection TCP bytes | Not prototyped | Try `NETLINK_SOCK_DIAG` through Blood FFI; fall back to interface scope |
| Native window and text | `ui.smoke` builds and renders offscreen; live window not tested yet | `pkg/ui`, `pkg/ui/app` |
| GPU drawing | Works through Vulkan (software driver on the dev VM) | `View.tris` (Gouraud triangles), `View.canvas` (strokes) |
| Custom shaders | No hook in `pkg/ui`; `pkg/gpu` has no hardware backend | Globe geometry is projected in Blood and drawn as GPU triangles |
| Triangle antialiasing | None in the renderer | Outlines drawn as ribbons with feathered alpha edges |
| Threads | `std.tasks.PoolTasks`, `std.sync.Channel` documented; not prototyped | Collector thread, bounded channel, UI drains on `Shell.every` |
| Asset embedding | No embed facility found | Asset files loaded at startup |

## Packages

- `core`: model, `/proc` parser and Linux collector, lifecycle, metrics, MMDB reader, address classes, export, settings. No network capability, so the compiler enforces "never sends history anywhere".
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
