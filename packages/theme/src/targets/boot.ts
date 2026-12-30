import { file, ini, script, type DistroId, type OsFile } from '@distrosmith/core';
import { loginTerminal, sessionCommand } from '@distrosmith/engine';
import { bare, hexAlpha, mix, parseHex } from '../color.ts';
import { nearestGnomeAccent } from './qt.ts';
import { markShape } from '../marks.ts';
import {
  circle,
  createImage,
  encodePng,
  fill,
  intersect,
  paint,
  ring,
  roundedRect,
  type Shape,
} from '../raster.ts';
import { systemThemeName, type Target, type Variant } from '../variant.ts';
import { SHELL } from '../shell.generated.ts';
import { renderWallpaper } from '../wallpaper.ts';
import { decodeDataUri } from './assets.ts';

const image =
  (width: number, height: number, shape: Shape, colour: string, alpha = 1) =>
  () =>
    encodePng(paint(createImage(width, height), shape, parseHex(colour), alpha));

/** How far the boot menu's wallpaper is mixed towards the background, so that text over it stays readable. */
export const BOOT_DIM = 0.4;
const everywhere: Shape = () => -Infinity;

/** The boot menu's background. A chosen picture is used as it is, because nothing here can decode JPEG. */
function bootBackground(
  { look: { wallpaper, bootMenu }, palette, dark }: Variant,
  directory: string,
): OsFile {
  const [width, height] = [1920, 1080];
  const base = parseHex(palette.background);
  if (bootMenu.background === 'wallpaper' && wallpaper.kind === 'file' && wallpaper.data)
    return file(`${directory}/background.jpg`, () => decodeDataUri(wallpaper.data));
  return file(`${directory}/background.png`, () =>
    encodePng(
      bootMenu.background === 'wallpaper' && wallpaper.kind === 'generated'
        ? paint(renderWallpaper(wallpaper, palette, width, height, dark), everywhere, base, BOOT_DIM)
        : fill(createImage(width, height), base),
    ),
  );
}

/** GRUB stretches nine image pieces around a box. */
function grubBox(directory: string, name: string, colour: string, radius: number, alpha: number): OsFile[] {
  const size = Math.max(4, Math.min(16, radius));
  const box = roundedRect(0, 0, size * 3, size * 3, radius);
  const pieces = {
    nw: [0, 0],
    n: [1, 0],
    ne: [2, 0],
    w: [0, 1],
    c: [1, 1],
    e: [2, 1],
    sw: [0, 2],
    s: [1, 2],
    se: [2, 2],
  } as const;
  return Object.entries(pieces).map(([piece, [column, row]]) =>
    file(
      `${directory}/${name}_${piece}.png`,
      image(size, size, (x, y) => box(x + column * size, y + row * size), colour, alpha),
    ),
  );
}

export const GRUB_THEME = '/usr/share/grub/themes/distrosmith';

/** Font names must match what `grub-mkfont` writes from the chosen interface font. */
export function grubTheme(variant: Variant, directory = GRUB_THEME): OsFile[] {
  const {
    palette: p,
    look,
    context: { config },
  } = variant;
  const { layout } = look.bootMenu;
  if (layout === 'text') return [];
  const centred = layout === 'center';
  const menu = centred
    ? { left: '25%', top: '38%', width: '50%', height: '42%' }
    : { left: '8%', top: '34%', width: '46%', height: '48%' };
  const properties = (values: Record<string, string | number>) =>
    Object.entries(values)
      .map(([key, value]) => `  ${key} = ${value}`)
      .join('\n');
  const background = bootBackground(variant, directory);
  return [
    background,
    ...grubBox(directory, 'select', p.accent, look.radius, 1),
    ...grubBox(directory, 'menu', p.surface, look.radius, Math.max(0.55, look.panelOpacity)),
    file(
      `${directory}/theme.txt`,
      `desktop-image: "${background.path.split('/').at(-1)}"
desktop-color: "${p.background}"
title-text: ""
terminal-font: "Distrosmith Regular 18"
+ label {
${properties({ left: menu.left, top: '20%', width: menu.width, height: 48, align: centred ? '"center"' : '"left"', text: `"${config.identity.name}"`, font: '"Distrosmith Regular 32"', color: `"${p.text}"` })}
}
+ boot_menu {
${properties({ ...menu, item_font: '"Distrosmith Regular 18"', item_color: `"${p.text}"`, selected_item_color: `"${p.accentText}"`, item_height: 42, item_padding: 16, item_spacing: 6, icon_width: 0, icon_height: 0, selected_item_pixmap_style: '"select_*.png"', menu_pixmap_style: '"menu_*.png"', scrollbar: 'false' })}
}
+ label {
${properties({ id: '"__timeout__"', left: menu.left, top: '88%', width: menu.width, height: 28, align: centred ? '"center"' : '"left"', text: '"Starting in %d seconds"', font: '"Distrosmith Regular 18"', color: `"${p.muted}"` })}
}
`,
    ),
  ];
}

export function limineTheme({ palette: p, look, context: { config } }: Variant): string {
  return `timeout: ${look.bootMenu.timeout}
interface_branding: ${config.identity.name}
term_background: ${bare(p.background)}
term_foreground: ${bare(p.text)}
term_palette: ${[p.raised, p.red, p.green, p.yellow, p.blue, p.magenta, p.cyan, p.text].map(bare).join(';')}
`;
}

function plymouthTheme(variant: Variant): OsFile[] {
  const {
    palette: p,
    look,
    context: { config },
  } = variant;
  const directory = '/usr/share/plymouth/themes/distrosmith';
  const { style, mark } = look.splash;
  const colour = (hex: string) =>
    parseHex(hex)
      .map((value) => (value / 255).toFixed(3))
      .join(', ');
  const shape = markShape(mark, 128);
  const arc: Shape = intersect(ring(24, 24, 18, 4), (x, y) => (x > 24 ? 24 - y - (x - 24) * 0.2 : 1) * -1);
  const frames: Record<string, string> = {
    spinner: `spinner.image = Image("spinner.png");
spinner.sprite = Sprite();
fun draw(time) {
  rotated = spinner.image.Rotate(time * 0.11);
  spinner.sprite.SetImage(rotated);
  spinner.sprite.SetPosition(centre.x - rotated.GetWidth() / 2, centre.y + 110 - rotated.GetHeight() / 2, 5);
}`,
    bar: `track.sprite = Sprite(Image("track.png"));
track.sprite.SetPosition(centre.x - 120, centre.y + 110, 4);
fill.image = Image("fill.png");
fill.sprite = Sprite();
fill.sprite.SetPosition(centre.x - 120, centre.y + 110, 5);
progress = 0;
fun draw(time) { width = Math.Int(240 * progress); if (width > 5) fill.sprite.SetImage(fill.image.Scale(width, 6)); }
fun on_progress(duration, value) { if (value > progress) progress = value; }
Plymouth.SetBootProgressFunction(on_progress);`,
    pulse: 'fun draw(time) { mark.sprite.SetOpacity(0.62 + 0.38 * Math.Cos(time * 0.06)); }',
    dots: `for (i = 0; i < 3; i++) { dot[i] = Sprite(Image("dot.png")); dot[i].SetPosition(centre.x - 34 + i * 26, centre.y + 110, 5); }
fun draw(time) { for (i = 0; i < 3; i++) dot[i].SetOpacity(0.3 + 0.7 * Math.Clamp(Math.Sin(time * 0.1 - i * 0.8), 0, 1)); }`,
  };
  return [
    file(
      `${directory}/distrosmith.plymouth`,
      ini({
        'Plymouth Theme': {
          Name: config.identity.name,
          Description: 'Generated by Distrosmith',
          ModuleName: 'script',
        },
        script: { ImageDir: directory, ScriptFile: `${directory}/distrosmith.script` },
      }),
    ),
    file(`${directory}/spinner.png`, image(48, 48, arc, p.accent)),
    file(`${directory}/track.png`, image(240, 6, roundedRect(0, 0, 240, 6, 3), p.border)),
    file(`${directory}/fill.png`, image(240, 6, roundedRect(0, 0, 240, 6, 3), p.accent)),
    file(`${directory}/dot.png`, image(16, 16, circle(8, 8, 6), p.accent)),
    file(
      `${directory}/mark.png`,
      shape ? image(128, 128, shape, p.accent) : () => encodePng(createImage(1, 1)),
    ),
    file(
      `${directory}/distrosmith.script`,
      `Window.SetBackgroundTopColor(${colour(mix(p.background, p.accent, 0.06))});
Window.SetBackgroundBottomColor(${colour(p.background)});
centre.x = Window.GetWidth() / 2;
centre.y = Window.GetHeight() / 2;
mark.image = Image("mark.png");
mark.sprite = Sprite(mark.image);
mark.sprite.SetPosition(centre.x - mark.image.GetWidth() / 2, centre.y - mark.image.GetHeight() / 2 - 20, 3);
time = 0;
${frames[style] ?? 'fun draw(time) { }'}
fun refresh() { time++; draw(time); }
Plymouth.SetRefreshFunction(refresh);

prompt.sprite = Sprite();
fun show_text(text, y) {
  rendered = Image.Text(text, ${colour(p.text)});
  prompt.sprite.SetImage(rendered);
  prompt.sprite.SetPosition(centre.x - rendered.GetWidth() / 2, y, 10);
}
fun on_password(label, count) {
  typed = "";
  for (i = 0; i < count; i++) typed += "*";
  show_text(label + "  " + typed, centre.y + 170);
}
fun on_message(text) { show_text(text, centre.y + 170); }
fun on_normal() { prompt.sprite.SetImage(Image.Text("", 1, 1, 1)); }
Plymouth.SetDisplayPasswordFunction(on_password);
Plymouth.SetMessageFunction(on_message);
Plymouth.SetDisplayNormalFunction(on_normal);
`,
    ),
  ];
}

function sddmTheme(variant: Variant): OsFile[] {
  const {
    palette: p,
    look,
    fonts,
    wallpaper,
    context: { config },
  } = variant;
  const { greeter } = look;
  const directory = '/usr/share/sddm/themes/distrosmith';
  const radius = look.radius;
  const corner = Math.round(radius * 0.6);
  const side = greeter.layout === 'left';
  return [
    file(
      `${directory}/metadata.desktop`,
      ini({
        SddmGreeterTheme: {
          Name: config.identity.name,
          Type: 'sddm-theme',
          MainScript: 'Main.qml',
          Version: '1.0',
          'Theme-Id': 'distrosmith',
          'Theme-API': '2.0',
          QtVersion: 6,
        },
      }),
    ),
    file(`${directory}/theme.conf`, ini({ General: { background: wallpaper } })),
    file(
      `${directory}/Main.qml`,
      `import QtQuick
import QtQuick.Controls

Rectangle {
    id: root
    width: 1280; height: 720
    color: "${p.background}"

    function login() { sddm.login(userName.text, password.text, sessionList.currentIndex) }

    Image {
        anchors.fill: parent
        visible: ${greeter.background === 'wallpaper'}
        source: ${greeter.background === 'wallpaper' ? 'config.background' : '""'}
        fillMode: Image.PreserveAspectCrop
    }
    Text {
        visible: ${greeter.clock}
        anchors { top: parent.top; ${side ? 'right: parent.right; margins: 48' : 'horizontalCenter: parent.horizontalCenter; topMargin: parent.height * 0.12'} }
        color: "${p.text}"; font { family: "${fonts.ui}"; pixelSize: 84; weight: Font.DemiBold }
        text: Qt.formatTime(clock.now, "HH:mm")
        Timer { id: clock; property date now: new Date(); interval: 1000; repeat: true; running: true; onTriggered: now = new Date() }
    }
    Rectangle {
        id: panel
        width: ${side ? 'Math.max(340, parent.width * 0.28)' : 360}; height: ${side ? 'parent.height' : 'form.height + 56'}
        ${side ? 'anchors { left: parent.left; top: parent.top }' : 'anchors.centerIn: parent'}
        color: ${greeter.layout === 'minimal' ? '"transparent"' : `"#${hexAlpha(p.surface, Math.max(0.7, look.panelOpacity)).replace(/^(.{6})(..)$/, '$2$1')}"`}
        radius: ${side ? 0 : radius}
        Column {
            id: form
            anchors { left: parent.left; right: parent.right; margins: 28; verticalCenter: parent.verticalCenter }
            spacing: 14
            Text { text: "${config.identity.name}"; color: "${p.text}"; font { family: "${fonts.ui}"; pixelSize: 24; weight: Font.DemiBold } }
            Row {
                visible: ${greeter.userList}
                spacing: 8
                Repeater {
                    id: users
                    model: userModel
                    delegate: Button {
                        id: userButton
                        required property string name
                        leftPadding: 14; rightPadding: 14; topPadding: 8; bottomPadding: 8
                        text: name; onClicked: { userName.text = name; password.forceActiveFocus() }
                        contentItem: Text { text: userButton.text; color: userName.text === userButton.name ? "${p.accentText}" : "${p.text}"; font.family: "${fonts.ui}" }
                        background: Rectangle { radius: ${corner}; color: userName.text === userButton.name ? "${p.accent}" : "${p.raised}" }
                    }
                }
            }
            component Input: TextField {
                width: form.width; height: 44; leftPadding: 14; rightPadding: 14; color: "${p.text}"; placeholderTextColor: "${p.muted}"; font { family: "${fonts.ui}"; pixelSize: 15 }
                background: Rectangle { radius: ${corner}; color: "${p.raised}"; border { width: 1; color: parent.activeFocus ? "${p.accent}" : "${p.border}" } }
                onAccepted: root.login()
            }
            Input { id: userName; text: userModel.lastUser; placeholderText: "User" }
            Input { id: password; placeholderText: "Password"; echoMode: TextInput.Password; focus: true }
            Text { id: problem; visible: text !== ""; color: "${p.red}"; font.family: "${fonts.ui}" }
            Button {
                id: signIn
                width: form.width; height: 44; text: "Log in"; onClicked: root.login()
                contentItem: Text { text: signIn.text; color: "${p.accentText}"; horizontalAlignment: Text.AlignHCenter; verticalAlignment: Text.AlignVCenter; font { family: "${fonts.ui}"; pixelSize: 15; weight: Font.DemiBold } }
                background: Rectangle { radius: ${corner}; color: signIn.down ? "${mix(p.accent, p.background, 0.2)}" : "${p.accent}" }
            }
            ComboBox {
                id: sessionList
                width: form.width; height: 40; model: sessionModel; textRole: "name"; currentIndex: sessionModel.lastIndex
                contentItem: Text { leftPadding: 14; text: sessionList.displayText; color: "${p.muted}"; verticalAlignment: Text.AlignVCenter; font { family: "${fonts.ui}"; pixelSize: 14 } }
                indicator: Text { anchors { right: parent.right; rightMargin: 14; verticalCenter: parent.verticalCenter } text: "\\u25be"; color: "${p.muted}"; font.pixelSize: 16 }
                background: Rectangle { radius: ${corner}; color: "transparent"; border { width: 1; color: sessionList.activeFocus ? "${p.accent}" : "${p.border}" } }
                delegate: ItemDelegate {
                    id: sessionItem
                    required property string name
                    required property int index
                    width: sessionList.width
                    contentItem: Text { text: sessionItem.name; color: "${p.text}"; font { family: "${fonts.ui}"; pixelSize: 14 } }
                    background: Rectangle { radius: ${corner}; color: sessionList.highlightedIndex === sessionItem.index ? "${p.raised}" : "transparent" }
                }
                popup.background: Rectangle { radius: ${corner}; color: "${p.surface}"; border { width: 1; color: "${p.border}" } }
            }
        }
    }
    Connections { target: sddm; function onLoginFailed() { password.text = ""; problem.text = "Wrong user name or password"; password.forceActiveFocus() } }
    Component.onCompleted: {
        if (!userName.text && users.count === 1) userName.text = users.itemAt(0).name
        password.forceActiveFocus()
    }
}
`,
    ),
    file(
      '/etc/sddm.conf.d/10-distrosmith.conf',
      ini({
        Theme: {
          Current: systemThemeName(look, 'sddm'),
          CursorTheme: variant.look.cursorTheme === 'generated' ? `${variant.id}-cursors` : '',
          CursorSize: look.cursorSize,
        },
      }),
    ),
  ];
}

function lightdm(variant: Variant): OsFile[] {
  const { look, palette: p, fonts, wallpaper, id } = variant;
  const position = {
    center: '50%,center 50%,center',
    left: '18%,center 50%,center',
    minimal: '50%,center 62%,center',
  }[look.greeter.layout];
  const indicators = look.greeter.clock
    ? '~host;~spacer;~clock;~spacer;~session;~power'
    : '~host;~spacer;~session;~power';
  return [
    file(
      '/etc/lightdm/lightdm-gtk-greeter.conf',
      ini({
        greeter: {
          'theme-name': look.gtkTheme === 'generated' ? id : 'Adwaita',
          'icon-theme-name': id,
          'font-name': `${fonts.ui} ${fonts.size}`,
          background: look.greeter.background === 'wallpaper' ? wallpaper : p.background,
          'user-background': false,
          position,
          indicators,
          'clock-format': '%A %d %B  %H:%M',
          'hide-user-image': !look.greeter.userList,
          'cursor-theme-size': look.cursorSize,
        },
      }),
    ),
    file(
      '/etc/lightdm/lightdm.conf.d/10-distrosmith.conf',
      ini({
        'Seat:*': { 'greeter-session': 'lightdm-gtk-greeter', 'greeter-hide-users': !look.greeter.userList },
      }),
    ),
  ];
}

/** The account each distribution's package creates for the login screen. */
const GREETER_ACCOUNT: Partial<Record<DistroId, string>> = {
  arch: 'greeter',
  fedora: 'greetd',
  alpine: 'greetd',
  ubuntu: '_greetd',
  mint: '_greetd',
};

function greetd({ context, look }: Variant): OsFile[] {
  const { primary, config, distro } = context;
  if (distro.id === 'nixos') return [];
  const start =
    primary.family === 'tiling' && primary.session === 'wayland' ? ` --cmd '${sessionCommand(context)}'` : '';
  return [
    file(
      '/etc/greetd/config.toml',
      `[terminal]
vt = ${loginTerminal(context)}

[default_session]
command = "tuigreet${look.greeter.clock ? ' --time' : ''}${look.greeter.userList ? ' --user-menu' : ''} --remember --asterisks --greeting '${config.identity.name.replaceAll("'", '')}' --theme 'border=cyan;text=white;prompt=green;action=blue;button=yellow'${start}"
user = "${GREETER_ACCOUNT[distro.id]}"
`,
    ),
  ];
}

/**
 * GDM draws its login screen with GNOME Shell and has no theme setting. This adds rules to the shell's own
 * stylesheet each time the login screen starts, so a GNOME update never leaves an outdated copy behind.
 */
const GREETER_STYLE = '/usr/share/distrosmith/greeter.css';

function gdm(variant: Variant): OsFile[] {
  const { look, palette: p, wallpaper, id, fonts } = variant;
  const picture =
    look.greeter.background === 'wallpaper'
      ? `background-image: url("file://${wallpaper}"); background-size: cover;`
      : '';
  return [
    file(
      '/etc/dconf/db/gdm.d/10-distrosmith',
      ini({
        'org/gnome/desktop/interface': {
          'cursor-theme': look.cursorTheme === 'generated' ? `'${id}-cursors'` : "'Adwaita'",
          'font-name': `'${fonts.ui} ${fonts.size}'`,
          'color-scheme': variant.dark ? "'prefer-dark'" : "'prefer-light'",
          'clock-format': "'24h'",
          'accent-color': `'${nearestGnomeAccent(p.accent)}'`,
        },
        'org/gnome/login-screen': {
          'disable-user-list': !look.greeter.userList,
          'banner-message-enable': false,
          logo: "''",
        },
      }),
    ),
    file(
      '/etc/dconf/profile/gdm',
      'user-db:user\nsystem-db:gdm\nfile-db:/usr/share/gdm/greeter-dconf-defaults\n',
    ),
    file(
      GREETER_STYLE,
      `
#overviewGroup, .login-dialog { background-color: ${p.background}; ${picture} }
.login-dialog, .login-dialog-not-listed-label, .login-dialog-message { color: ${p.text}; }
.login-dialog-user-list-view .login-dialog-user-list .login-dialog-user-list-item { background-color: ${p.surface}; color: ${p.text}; border-radius: ${look.radius}px; }
.login-dialog-user-list-view .login-dialog-user-list .login-dialog-user-list-item:focus,
.login-dialog-user-list-view .login-dialog-user-list .login-dialog-user-list-item:selected { background-color: ${p.accent}; color: ${p.accentText}; }
.login-dialog-prompt-entry { background-color: ${p.raised}; color: ${p.text}; border-radius: ${look.radius}px; }
.login-dialog-not-listed-button, .login-dialog-button.a11y-button, .login-dialog-button.cancel-button, .login-dialog-button.switch-user-button { background-color: ${p.raised}; color: ${p.text}; }
#panel, #panel.login-screen { background-color: transparent; color: ${p.text}; }
`,
    ),
    script('/usr/libexec/distrosmith-greeter-theme', SHELL['greeter-theme']),
    file(
      '/etc/systemd/user/org.gnome.Shell@gdm.service.d/10-distrosmith.conf',
      '[Service]\nExecStartPre=-/usr/libexec/distrosmith-greeter-theme %t/distrosmith-greeter\nEnvironment=G_RESOURCE_OVERLAYS=/org/gnome/shell/theme=%t/distrosmith-greeter\n',
    ),
  ];
}

export const boot: Target = (variant) => {
  const { context, look } = variant;
  const manager = context.slots.displayManager;
  return {
    files: [
      ...grubTheme(variant),
      ...(look.splash.style === 'none' ? [] : plymouthTheme(variant)),
      ...(manager === 'sddm'
        ? sddmTheme(variant)
        : manager === 'lightdm'
          ? lightdm(variant)
          : manager === 'greetd'
            ? greetd(variant)
            : []),
      ...(manager === 'gdm' ? gdm(variant) : []),
    ],
  };
};
