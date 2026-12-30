import { execFileSync } from 'node:child_process';

export interface UsbDrive {
  path: string;
  name: string;
  size: number;
  mounted: string[];
}
interface BlockDevice {
  path: string;
  model: string | null;
  vendor: string | null;
  size: number;
  type: string;
  tran: string | null;
  rm: boolean;
  ro: boolean;
  mountpoints: Array<string | null>;
  children?: BlockDevice[];
}

const SYSTEM_MOUNTS = /^(\/|\/boot.*|\/home|\/usr.*|\/var.*|\[SWAP\])$/;
const mountsOf = ({ mountpoints, children = [] }: BlockDevice): string[] => [
  ...mountpoints.filter((mount) => mount !== null),
  ...children.flatMap(mountsOf),
];

/** Drives that can be unplugged and that this computer is not running from. */
export function listUsbDrives(
  read = () =>
    execFileSync('lsblk', ['-Jbo', 'PATH,MODEL,VENDOR,SIZE,TYPE,TRAN,RM,RO,MOUNTPOINTS'], {
      encoding: 'utf8',
    }),
): UsbDrive[] {
  const { blockdevices } = JSON.parse(read()) as { blockdevices: BlockDevice[] };
  return blockdevices
    .filter(
      (device) =>
        device.type === 'disk' && !device.ro && device.size > 0 && (device.tran === 'usb' || device.rm),
    )
    .map((device) => ({
      path: device.path,
      name:
        [device.vendor, device.model]
          .filter(Boolean)
          .map((part) => part!.trim())
          .join(' ') || 'USB drive',
      size: device.size,
      mounted: mountsOf(device),
    }))
    .filter(({ mounted }) => !mounted.some((mount) => SYSTEM_MOUNTS.test(mount)));
}
