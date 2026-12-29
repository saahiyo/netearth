# NetEarth

[![CI](https://github.com/saahiyo/netearth/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/saahiyo/netearth/actions/workflows/ci.yml)
[![License MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[Website](https://netearth.pages.dev/) · [Windows download](https://netearth.pages.dev/download/netearth-windows-x86_64.zip) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

**See where your internet goes.** A desktop app for Windows and Linux, written in [BloodLang](https://github.com/anomalyco/blood), that shows your computer's network connections on a globe.

![NetEarth showing simulated network connections](site/social.png)

The screenshot uses synthetic traffic to keep real process names and network details private.

- Live TCP connections, optional Windows UDP activity via ETW and connected UDP sockets on Linux
- A full-window globe with clustered markers and a line to each place
- Click applications in the list to show only their lines, each in its own colour
- Click a destination to focus its lines and open its details
- Press F or *Full screen* for the globe alone; click a destination to fly to it, or press Esc to return
- Search, sorting, history, traffic by application, country and network, CSV and JSON export

NetEarth reads connections and looks up locations on your computer. The app itself sends nothing over the network.

Stars shift with the camera as you drag or zoom. *Settings > Reduce motion* keeps the stars fixed and makes camera moves and detail panels snap into place.

## Install

### Windows 10 or 11 (64-bit)

1. Download `netearth-windows-x86_64.zip` from the [latest release](https://github.com/saahiyo/netearth/releases/latest).
2. Extract it, then run this in PowerShell from that folder:

   ```powershell
   powershell -ExecutionPolicy Bypass -File install.ps1
   ```

This adds NetEarth to the Start menu and downloads about 65 MB of location data from DB-IP. The app is not signed, so Windows may warn you the first time.

To build it yourself, install [BloodLang 0.0.23 for Windows](https://github.com/anomalyco/blood/blob/v0.0.23/docs/windows-bootstrap.md) and run `install.ps1` from this repository.

### Linux (x86_64)

You need:

- Vulkan
- the BloodLang compiler, version 0.0.23
- [wgpu-native](https://github.com/gfx-rs/wgpu-native) v29.0.1.1, with `libwgpu_native.so` in `/usr/local/lib`
- development packages for Wayland, XCB, xkbcommon, FreeType, HarfBuzz and Fontconfig

Then run `./install.sh`. It builds the app into `~/.local/bin`, adds a menu entry, and downloads the location data.

The installers use last month's location files when this month's are not out yet. To choose a month, use `-Month YYYY-MM` on Windows or `DBIP_MONTH=YYYY-MM` on Linux. To skip the files, use `-NoData` or `--no-data`.

## Good to know

- **Locations are approximate.** They come from an IP database and can be wrong by a city or a country. Lines join places, and are curved to keep them apart; they are not network routes.
- **Your own location** is your time zone's reference city, or wherever you set it with *My location*.
- **Windows TCP speeds** require administrator rights. Without them, the app shows the speed of each network interface. Totals start when NetEarth first sees a connection.
- **Windows UDP monitoring** is off by default. Enable it in *Settings → UDP monitoring*. If Windows denies access, restart NetEarth as administrator. TCP and interface monitoring continue when ETW is unavailable. Search for `UDP` in Connections to find peers, including potential HTTP/3 traffic.
- **UDP rows show recent activity.** Windows ETW can deliver events a few seconds late. NetEarth moves a peer to History after 15 seconds without new events. Byte counts are estimates and can be incomplete if events are dropped. [Windows UDP details and benchmarks](docs/v0.5.0.md#windows-udp).
- **Some processes show as unavailable on Linux.** Without root, Linux hides which process owns another user's connections.
- **UDP has no speed on Linux.** The system does not count bytes per UDP socket. Each interface's total does include UDP.
- **Very short connections can be missed.** The app samples once a second.
- **Hostnames are not shown.** Looking them up would send the addresses you connect to, to your DNS server.

## Compatibility

| System | Status |
|---|---|
| Ubuntu 22.04 x86_64, X11 display, software Vulkan | Tested |
| Linux with a hardware GPU | Not tested |
| Wayland | Not tested |
| Windows 11 x86_64, Ryzen 5 5600H with Radeon and RTX 3050 graphics | Tested |
| Windows Server 2025 x86_64, software Direct3D | Tested on every change |
| macOS | No collector yet |

The [v0.5.0 performance notes](docs/v0.5.0.md) cover the latest Windows comparison. New sockets at a destination already on the globe update its count without restarting the arrival animation. The globe reuses the stars and land while the camera and layout stay still.

### Earlier Windows measurements

On that Windows 11 laptop on battery (1920×1080, 125% scaling, performance logging enabled), five launches took 0.75–1.33 s to show the first frame and 2.75–3.33 s to show connections. The maximized window showed 61 connections when three apps were selected.

| Activity | Median app FPS per run | Mean CPU (% of one core) | Peak working set |
| --- | ---: | ---: | ---: |
| No input, 15 s | — | 46% | 130 MiB |
| Globe drag, three 8 s runs | 45 / 65 / 64 | 32% / 77% / 71% | 131 MiB |
| Wheel zoom, 8 s | 50 | 45% | 131 MiB |
| Immersive drag, 8 s | 61 | 73% | 133 MiB |

FPS uses one-second samples with movement, not display refreshes. The app continued redrawing without input. An earlier v0.2.0 run used about 6% of one core without input, but the workloads and measurement methods differed. These results do not establish a steady 60 FPS or explain the CPU difference.

On the Ubuntu machine (2 CPUs, no GPU) the app used about 44% of one CPU core and 200 MB of memory over 20 seconds with nobody touching it. Most of that is drawing in software.

To measure your own machine, turn on *Settings > Show performance*. It shows frames per second counted by the app as it hands them to the screen, plus processor use, memory and startup time. Set `NETEARTH_PERF_LOG` to a file path to save these figures every second; the file keeps the last ten minutes.

## Develop

`blood test core geo globe tcpdiag winnet app` runs the tests, and `blood check app` checks the app. A bare `blood check` stops on a guide example inside the copied BloodLang UI package.

| Folder | Holds |
|---|---|
| `core` | Connection model, `/proc` reader, lifecycle tracking |
| `tcpdiag` | Per-connection byte counts from the Linux kernel |
| `winnet` | Windows TCP tables, UDP event tracing, processes, speeds and time zone |
| `geo` | Location database reader |
| `globe` | Projections, world shapes, clustering |
| `app` | Background sampling and the window |
| `tools/worldgen` | Builds the world shapes from Natural Earth |
| `site` | The website, plain HTML, CSS and JavaScript |
| `pkg` | Copy of BloodLang's UI packages, v0.0.23, with four changes: a higher triangle limit in `ui/win/d3d12_win.c`, a window icon in `ui/win/shell_win.c`, a faster path for large meshes in `ui/gpu/encode.blood`, and a count of frames shown in `ui/window/shell.blood` |

Design decisions and measurements are in [docs/PLAN.md](docs/PLAN.md).

To publish a release, push a tag such as `v0.1.0`. CI tests that commit on both systems, then uploads the Windows download.

## Credits

[IP geolocation by DB-IP](https://db-ip.com), CC BY 4.0. Map shapes by Natural Earth, public domain. Windows time zone names from Unicode CLDR.

## License

NetEarth is under the [MIT License](LICENSE). The BloodLang UI packages in `pkg` keep [their own license](pkg/LICENSE).
