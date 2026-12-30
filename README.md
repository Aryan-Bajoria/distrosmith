# Distrosmith

Design a Linux distribution in a window, watch it take shape, and build it into a bootable ISO.

Choose a base (Arch, Fedora, Linux Mint, Ubuntu, NixOS or Alpine), a desktop, a look, the
software and the system underneath. Distrosmith writes the real thing: packages, kernel,
bootloader, login screen, themes, a live session and an installer. It is not a dotfile manager.

## Run it

You need Linux and Node.js 22.15 or newer.

```bash
npm install
```

```bash
npm run build
```

```bash
npm start
```

Open the address it prints. `npm run desktop` opens the same interface in its own window, and
`npm run package` makes an AppImage and a tar.gz in `release/`.

### What building needs

| For                             | You need                                                                                                                                                                                            |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Any base, on any Linux computer | Podman or Docker. Each build runs in a container of the target distribution.                                                                                                                        |
| Building without containers     | Root, plus the tools of the base: `mmdebstrap` for Ubuntu and Mint, `pacstrap` for Arch, `dnf` for Fedora, `apk` for Alpine, `nix` for NixOS. All need `mksquashfs`, `xorriso` and `grub-mkrescue`. |
| Testing in a virtual machine    | QEMU, and OVMF for UEFI. Without KVM it works but takes many minutes.                                                                                                                               |
| Disk space                      | About three times the installed size. The build page tells you before you start.                                                                                                                    |

## Command line

A project is one JSON file, saved from the project menu.

```bash
node dist/distrosmith.mjs check my-distro.json
```

```bash
node dist/distrosmith.mjs build my-distro.json
```

```bash
node dist/distrosmith.mjs test my-distro.iso --install --firmware uefi
```

`plan` prints the exact commands and files of every stage, and `inspect` shows what is inside an image.

## How it is put together

| Package                    | Does                                                                                       |
| -------------------------- | ------------------------------------------------------------------------------------------ |
| `core`                     | The configuration, its history and migrations                                              |
| `catalog`                  | Distributions, releases, desktops, components, applications, presets                       |
| `engine`                   | Options, dependency resolution, validation, search, size estimates                         |
| `theme`                    | Palettes and every generated theme: GTK, Qt, Kvantum, shells, cursors, sounds, boot, login |
| `distros`                  | One build backend per distribution                                                         |
| `iso`                      | Live start, installer, image assembly, read-only updates                                   |
| `integrations`             | Real package lists, release detection, theme import                                        |
| `builder`                  | Runs stages with a layer cache; pause, resume, tests, USB writing                          |
| `server`, `gui`, `desktop` | Local service and command line, interface, window                                          |

Everything up to `iso` turns a configuration into files and scripts without touching the disk.
That is why previews are immediate and why every combination can be checked by the tests.
[docs/PLAN.md](docs/PLAN.md) has the reasoning.

### Adding things

- **A new release of a base:** releases are detected from the distributions themselves and use
  the newest known rules. To record what changed, add a row in `packages/catalog/src/distros.ts`.
- **A component or application:** add an entry in `packages/catalog/src`, then run
  `npm run verify-catalog -- ubuntu/26.04` to look its packages up in the real archive.
- **An option:** add one entry in `packages/engine/src/fields.ts`. The form, search, command
  line and validation read it from there. If it only works on some desktops, say so in
  `support.ts`; a test fails when a visible option changes nothing in the finished system.
- **A rule about choices that clash:** add an entry in `packages/engine/src/rules.ts`. With a fix,
  it is also applied by itself when a new base or desktop causes the clash.
- **A distribution:** implement the interface in `packages/distros/src/backend.ts`.

## Checks

```bash
npm run check
```

This checks the formatting and types and runs the tests, which plan every desktop on every base,
check the syntax of every generated script, and try every visible option to see that it does something.
`npm run format` tidies the code.

```bash
npm run verify-catalog
```

This looks up every package the catalog names, in the distributions and in the community projects
it relies on (AUR, COPR, RPM Fusion). Run it now and then: community projects come and go.

## Undoing an update

Systems on Btrfs keep copies from before the last five updates:

```bash
sudo system-snapshot
```

```bash
sudo system-snapshot restore 3
```

Read-only systems do the same with `system-update rollback`.

## Good to know

- Images are not signed, so Secure Boot has to be off to start them.
- The interface only answers this computer, and only with the token in its address.
- Imported themes are unpacked into their own folder. Nothing in them runs while importing.
- Writing to a USB drive erases it. Only removable drives that hold no part of the running
  system are offered.
