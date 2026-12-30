# Distrosmith: design and delivery plan

Distrosmith is a desktop app that turns a set of choices into a bootable Linux
distribution. It produces an operating system image (live session, installer, or both),
not a set of dotfiles applied to an existing machine.

## 1. Goals that shape the design

| Goal                                                | Design consequence                                                                                                                                                   |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Usable without a terminal, in 10 minutes to 2 hours | Every option has a working default. Presets fill the whole configuration. Essentials hides rarely changed fields but never removes them.                             |
| Almost as much control as building from scratch     | Every generated file can be overridden; raw packages, services, files, kernel parameters, commands and per-stage scripts are first-class options.                    |
| Six bases, mutable and immutable                    | One backend per distribution behind one interface. Nothing outside a backend knows a package manager's name.                                                         |
| New upstream releases must keep working             | Release data is data, not code (section 4).                                                                                                                          |
| Works on any Linux host                             | Builds run in a container of the target distribution, or natively if the host already has the tools. The GUI is served locally and opens in Electron or any browser. |

## 2. Modules

```
gui ──────────► core ◄──── catalog
 │  (HTTP/SSE)    ▲            ▲
 ▼                │            │
server ──► builder ──► distros ─┤
   │          │          │      │
   │          └──► iso ◄─┘      │
   └──► integrations ──────► theme
```

| Package        | Responsibility                                                                             | Runs in        |
| -------------- | ------------------------------------------------------------------------------------------ | -------------- |
| `core`         | Configuration schema, field registry, defaults, migrations, undo history, search           | browser + Node |
| `catalog`      | Distributions, releases, desktops, components, apps, presets, compatibility data           | browser + Node |
| `engine`       | Context detection, dependency resolution, validation, recommendations, size estimate       | browser + Node |
| `theme`        | Palettes, toolkit themes, wallpapers, cursors, sounds, boot and login themes, theme import | browser + Node |
| `distros`      | One build backend per distribution                                                         | browser + Node |
| `iso`          | Live boot, squashfs, bootloaders, installer, image assembly, transactional updates         | browser + Node |
| `integrations` | Package index readers, release detection, theme store clients                              | Node           |
| `builder`      | Stage graph, cache, runner, pause/cancel/resume, error explanations, VM tests, USB         | Node           |
| `server`       | Loopback API, project storage, command line                                                | Node           |
| `gui`          | React interface                                                                            | browser        |
| `desktop`      | Electron shell                                                                             | Electron       |

Everything up to `iso` is free of I/O: it maps a configuration to files and scripts. That is
what makes live previews immediate, builds reproducible, and the whole path testable.

## 3. Configuration

One JSON document describes a distribution. A **field registry** describes every option once:
path, type, choices, help, level, search keywords. The form, global search, validation,
defaults and command line all read that registry, so a new option is a single entry.

- Versioned (`schema`) with migrations, so old projects keep opening.
- History is a list of documents with a label and a module, which gives step undo and
  "revert this section".
- Each change is saved after a short pause; the last good copy is kept beside it.

## 4. Future releases

1. **Release rows.** `catalog/src/distros.ts` holds what is known about each release (version,
   codename, support window, quirks). Capability ranges (`since`, `until`) are compared by
   version, never by a hard-coded name.
2. **Detection.** `integrations/upstream` asks each project's own release feed. A version newer
   than the catalog becomes a _provisional_ release that inherits the newest known row.
3. **Evidence over memory.** Before a build, chosen packages are looked up in the release's real
   package index. Missing names, renamed packages (`Provides`/`Replaces`) and transitional
   packages are reported with a replacement where the index names one.
4. **Deprecations.** Options carry `deprecated: {since, use}` and are flagged for the releases
   they affect.

## 5. Dependency resolution

- _Catalog level_ (instant, in the GUI): requirements, conflicts, exclusive slots (one display
  manager, one primary bar), session type, per-release availability. Output explains why each
  component is present.
- _Index level_ (before building): closure over the real package index with virtual packages,
  giving download size, installed size and missing names.

## 6. Build

A backend returns an ordered list of stages. Each stage is a script plus the files it needs.

```
bootstrap → repositories → base → desktop → applications → theme → settings → live system
→ squashfs → boot menu → image → verify, with your own scripts between them
```

- **Cache.** A stage's key is a hash of its script, its inputs and its parent's key. Each
  stage writes an overlay layer. Changing the wallpaper reruns the theme stage onward;
  the package stages are reused.
- **Pause, cancel, resume.** The runner freezes the stage's process group; cancelling kills it
  and unmounts. Resuming starts at the first stage without a completed layer.
- **Privilege.** Only the runner is privileged, started through a graphical prompt.
- **Reproducible.** Fixed timestamps, sorted inputs, dated package snapshots where the
  distribution offers them, and a lock file of exact versions.
- **Errors.** Known failure signatures map to a plain explanation and a suggested change.

## 7. Immutable systems

NixOS uses its own generations. The other five share one mechanism: a btrfs root mounted
read-only, writable `/var` and `/home`, an overlay on `/etc`, and `system-update`, which
upgrades a snapshot of the root and makes it the next boot entry. `system-update rollback`
returns to the previous one. Every version has its own copy of the changes to `/etc`, taken from
the version it was made from, so going back restores the settings together with the programs.
Only one change is prepared at a time, and a failed one leaves nothing behind.

## 8. Interface

Direction taken from the taste skill's _workspace_ guidance: open on work in progress, keep
edits beside their effect, name the selection and scope, distinguish draft from saved.

- Left: modules, each showing its current choice, so the list reads as a spec sheet.
- Middle: the options of one module.
- Right: the operating system itself, on whichever screen the options affect: boot menu,
  splash, login, desktop, lock screen, or disk layout.
- Problems appear beside the option that causes them, with a one-click fix.
- Neutral chrome, so the user's own theme is the only strong colour in view.

## 9. Delivery

| Milestone   | Contents                                                                       | Done when                                                                           |
| ----------- | ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| **M1, MVP** | core, catalog, engine, theme basics, Ubuntu backend, ISO, runner, GUI shell    | an ISO built from a configuration boots in QEMU                                     |
| **M2**      | all six backends, immutable mode, installer                                    | generated scripts pass checks for every base × desktop × model; install test passes |
| **M3**      | Visual Studio: toolkit themes, imports, boot, login, cursors, sounds, profiles | generated themes parse; previews use the same tokens as the output                  |
| **M4**      | cache, pause/resume, tests, reports, rebuild an existing ISO, USB              | cached rebuild reuses package stages; reproducibility check passes                  |
| **M5**      | desktop packaging, accessibility, documentation                                | keyboard-only pass, 200% scaling, packaged app starts                               |

## 10. Status

All five milestones are written. "Checked" below means it was run for real, in an emulated
computer without a graphics processor.

| Base            | Package names match the release's own lists | Installs and starts from disk | Encrypted disk | Read-only update and rollback |
| --------------- | ------------------------------------------- | ----------------------------- | -------------- | ----------------------------- |
| Ubuntu 26.04    | yes, also 26.10 and 24.04                   | GNOME, Xfce                   | yes            | yes                           |
| Fedora 45       | yes, also 44                                | KDE Plasma, Xfce              | yes            | yes                           |
| Arch            | yes                                         | Xfce                          | yes            | yes                           |
| Alpine 3.25     | yes, also 3.24                              | Xfce                          | yes            | yes                           |
| NixOS 26.11     | yes, also 26.05                             | text-only system              | not tried      | not tried                     |
| Linux Mint 22.3 | yes                                         | not tried                     | not tried      | not tried                     |

Every desktop on every base was built with the same generated theme, started live, and looked at:
the desktop itself, then a terminal and the launcher opened with their shortcuts.

| Desktop    | Arch   | Fedora | Ubuntu | Mint | NixOS  | Alpine |
| ---------- | ------ | ------ | ------ | ---- | ------ | ------ |
| GNOME      | yes    | yes    | yes    | yes  | yes    | yes    |
| KDE Plasma | yes    | yes    | yes    | yes  | yes    | yes    |
| Xfce       | yes    | yes    | yes    | yes  | yes    | yes    |
| Cinnamon   | yes    | yes    | yes    | yes  | yes    | -      |
| MATE       | yes    | yes    | yes    | yes  | yes    | yes    |
| Budgie     | yes    | yes    | yes    | -    | yes    | -      |
| LXQt       | yes    | yes    | yes    | yes  | yes    | yes    |
| COSMIC     | yes    | yes    | -      | -    | yes    | yes    |
| Hyprland   | yes    | yes    | yes    | -    | yes    | yes    |
| Sway       | yes    | yes    | yes    | yes  | yes    | yes    |
| niri       | window | window | -      | -    | window | window |
| labwc      | yes    | yes    | yes    | yes  | yes    | yes    |
| i3         | yes    | yes    | yes    | yes  | yes    | yes    |

"-" means that the base does not package the desktop, or packages one too old to use. Mint keeps
an older zenity than Budgie needs. "window" means that niri was looked at inside another desktop,
because it refuses to draw without a real graphics driver.

- GNOME takes minutes to start in an emulated computer, and GDM then shows its login screen in the
  middle. A session interrupted like that shows its desktop but takes no input. Signing in again
  works. This is how GNOME 51 behaves by itself.
- One of three starts of KDE Plasma on NixOS stayed black. The cause is not known.

The encrypted installs and the update runs were text-only systems. An update run installs a
package, updates everything, makes a change that fails, and goes back to the first version with
that version's own settings.

64-bit ARM: package names for Ubuntu, Fedora and Alpine match. Text-only images of
Ubuntu and Alpine started, installed, and started again from disk.
They were built on an x86 computer through emulation, which needs QEMU 10 or newer.

USB: the writer was run on an emulated USB drive. It refused a CD drive and a system device, and
the written drive started with both UEFI and BIOS.

Checked in the interface: building, pausing, continuing, the finished report, looking inside an
image, importing a theme by address. A changed image was rebuilt from a finished one and started.

COSMIC 1.12's launcher and app library close at once in a virtual machine that has no graphics
processor and imitates an old processor without F16C. They work with a newer processor model.

Undoing an update on an ordinary Ubuntu system was tried for real: the package manager took a
snapshot by itself, and going back removed the new program from the disk and from the package
list, brought back a changed system file, and left a personal file alone.

The community projects the catalog relies on (AUR, COPR, RPM Fusion) were looked up in their own
lists. Three had moved or closed and were corrected.

The NVIDIA driver from RPM Fusion was built into a Fedora image, which then started. Undoing an
update was tried on Ubuntu, Fedora, Arch and Alpine.

Not tried yet:

- real computers, real USB drives and real graphics processors, NVIDIA's included;
- Bluetooth and printing with real devices.
