import {
  siAlpinelinux,
  siArchlinux,
  siCinnamon,
  siFedora,
  siGnome,
  siHyprland,
  siI3,
  siKdeplasma,
  siLinuxmint,
  siNixos,
  siSway,
  siUbuntu,
  siXfce,
} from 'simple-icons';

const LOGOS: Record<string, { path: string }> = {
  alpine: siAlpinelinux,
  arch: siArchlinux,
  fedora: siFedora,
  mint: siLinuxmint,
  nixos: siNixos,
  ubuntu: siUbuntu,
  gnome: siGnome,
  kde: siKdeplasma,
  xfce: siXfce,
  cinnamon: siCinnamon,
  hyprland: siHyprland,
  sway: siSway,
  i3: siI3,
};

export const Logo = ({ id, size = 20 }: { id: string; size?: number }) =>
  LOGOS[id] ? (
    <svg className="logo" viewBox="0 0 24 24" width={size} height={size} aria-hidden>
      <path d={LOGOS[id].path} fill="currentColor" />
    </svg>
  ) : null;
