# NetEarth

**See where your internet goes.** A Linux desktop app, written in [BloodLang](https://github.com/anomalyco/blood), that shows your computer's network connections on a globe.

![NetEarth overview](docs/overview.png)

- Live TCP and UDP connections with process, addresses, state, age and speed
- Globe or flat map with arcs, clustered markers and a heatmap
- Search, sorting, history, traffic by application, country and network, CSV and JSON export

NetEarth reads connections and looks up locations on your computer. The app itself sends nothing over the network.

## Install

You need:

- Linux x86_64 with Vulkan
- the BloodLang compiler, version 0.0.23
- [wgpu-native](https://github.com/gfx-rs/wgpu-native) v29.0.1.1, with `libwgpu_native.so` in `/usr/local/lib`
- development packages for Wayland, XCB, xkbcommon, FreeType, HarfBuzz and Fontconfig

Then run `./install.sh`. It builds the app into `~/.local/bin`, adds a menu entry, and downloads about 65 MB of location data from DB-IP. Use `--no-data` to skip the download; if this month's files are not out yet, set `DBIP_MONTH=YYYY-MM`.

## Good to know

- **Locations are approximate.** They come from an IP database and can be wrong by a city or a country. Arcs join places; they are not network routes.
- **Your own location** is your time zone's reference city, or wherever you set it with *Set my location*.
- **Some processes show as unavailable.** Without root, Linux hides which process owns another user's connections.
- **UDP has no speed.** Linux does not count bytes per UDP socket. Each interface's total does include UDP.
- **Very short connections can be missed.** The app samples once a second.
- **Hostnames are not shown.** Looking them up would send the addresses you connect to, to your DNS server.

## Compatibility

| System | Status |
|---|---|
| Ubuntu 22.04 x86_64, X11 display, software Vulkan | Tested |
| Linux with a hardware GPU | Not tested |
| Wayland | Not tested |
| macOS, Windows | No collector yet |

On the tested machine (2 CPUs, no GPU) the app used about 59% of one CPU core and 190 MB of memory over 30 seconds with nobody touching it. Most of that is drawing in software.

## Develop

`blood test core geo globe tcpdiag app` runs the tests, and `blood check app` checks the app. A bare `blood check` stops on a guide example inside the copied BloodLang UI package.

| Folder | Holds |
|---|---|
| `core` | Connection model, `/proc` reader, lifecycle tracking |
| `tcpdiag` | Per-connection byte counts from the kernel |
| `geo` | Location database reader |
| `globe` | Projections, world shapes, clustering |
| `app` | Background sampling and the window |
| `tools/worldgen` | Builds the world shapes from Natural Earth |
| `pkg` | Copy of BloodLang's UI packages, v0.0.23, with one change: a higher triangle limit in `ui/win/d3d12_win.c` |

Design decisions and measurements are in [docs/PLAN.md](docs/PLAN.md).

## Credits

[IP geolocation by DB-IP](https://db-ip.com), CC BY 4.0. Map shapes by Natural Earth, public domain.

## License

NetEarth is under the [MIT License](LICENSE). The BloodLang UI packages in `pkg` keep [their own license](pkg/LICENSE).
