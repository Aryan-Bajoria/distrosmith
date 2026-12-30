import { downloadJson, type HttpOptions } from './http.ts';

export interface StoreItem {
  title: string;
  author: string;
  summary: string;
  url: string;
  preview?: string;
  popularity: number;
}
export type StoreId = 'pling' | 'gnome-extensions' | 'github';
export interface StoreQuery {
  store: StoreId;
  kind: string;
  text: string;
  page: number;
}

const OCS = 'https://api.kde-look.org/ocs/v1';
/** Category numbers used by store.kde.org, gnome-look.org and pling.com, which share one catalogue. */
export const STORE_CATEGORIES: Record<string, string> = {
  gtk: '135',
  icons: '386',
  cursors: '107',
  kvantum: '123',
  'color-scheme': '112',
  plasma: '104',
  aurorae: '114',
  wallpaper: '300',
  grub: '109',
  plymouth: '108',
  sddm: '101',
  sounds: '316',
};
const GITHUB_TOPICS: Record<string, string> = {
  gtk: 'gtk-theme',
  icons: 'icon-theme',
  cursors: 'cursor-theme',
  kvantum: 'kvantum-theme',
  plasma: 'plasma-theme',
  grub: 'grub-theme',
  plymouth: 'plymouth-theme',
  sddm: 'sddm-theme',
  palette: 'color-scheme',
  wallpaper: 'wallpapers',
};

interface OcsItem {
  id: string;
  name: string;
  personid: string;
  summary?: string;
  description?: string;
  detailpage: string;
  previewpic1?: string;
  smallpreviewpic1?: string;
  downloads?: string;
  [key: `downloadlink${number}`]: string | undefined;
  [key: `downloadname${number}`]: string | undefined;
}
interface OcsAnswer {
  data?: OcsItem[];
}
interface ExtensionAnswer {
  extensions: Array<{
    name: string;
    creator: string;
    description: string;
    link: string;
    icon?: string;
    screenshot?: string;
    downloads?: number;
  }>;
}
interface GithubAnswer {
  items: Array<{
    full_name: string;
    owner: { login: string };
    description: string | null;
    html_url: string;
    stargazers_count: number;
  }>;
}

const plain = (markup = '') =>
  markup
    .replace(/<[^>]*>|\[[^\]]*\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);

const SEARCHES: Record<StoreId, (query: StoreQuery, options: HttpOptions) => Promise<StoreItem[]>> = {
  pling: async ({ kind, text, page }, options) => {
    const parameters = new URLSearchParams({
      categories: STORE_CATEGORIES[kind] ?? Object.values(STORE_CATEGORIES).join('x'),
      search: text,
      page: String(page),
      pagesize: '24',
      sortmode: text ? 'high' : 'down',
      format: 'json',
    });
    const { data = [] } = await downloadJson<OcsAnswer>(`${OCS}/content/data?${parameters}`, options);
    return data.map((item) => ({
      title: item.name,
      author: item.personid,
      summary: plain(item.summary || item.description),
      url: item.detailpage,
      preview: item.smallpreviewpic1 || item.previewpic1,
      popularity: Number(item.downloads ?? 0),
    }));
  },
  'gnome-extensions': async ({ text, page }, options) => {
    const parameters = new URLSearchParams({
      search: text,
      page: String(page + 1),
      n_per_page: '24',
      sort: text ? 'relevance' : 'popularity',
    });
    const { extensions } = await downloadJson<ExtensionAnswer>(
      `https://extensions.gnome.org/extension-query/?${parameters}`,
      options,
    );
    return extensions.map((item) => ({
      title: item.name,
      author: item.creator,
      summary: plain(item.description),
      url: `https://extensions.gnome.org${item.link}`,
      preview: item.screenshot && `https://extensions.gnome.org${item.screenshot}`,
      popularity: item.downloads ?? 0,
    }));
  },
  github: async ({ kind, text, page }, options) => {
    const parameters = new URLSearchParams({
      q: [text, `topic:${GITHUB_TOPICS[kind] ?? 'linux-theme'}`].filter(Boolean).join(' '),
      sort: 'stars',
      per_page: '24',
      page: String(page + 1),
    });
    const { items } = await downloadJson<GithubAnswer>(
      `https://api.github.com/search/repositories?${parameters}`,
      options,
    );
    return items.map((item) => ({
      title: item.full_name.split('/')[1]!,
      author: item.owner.login,
      summary: item.description ?? '',
      url: item.html_url,
      popularity: item.stargazers_count,
    }));
  },
};

export const searchStore = (query: StoreQuery, options: HttpOptions = {}): Promise<StoreItem[]> =>
  SEARCHES[query.store](query, { maxAgeMinutes: 60, ...options });

export interface Candidate {
  url: string;
  name: string;
}

/** Downloads that an address stands for, best first. */
export async function candidatesFor(address: string, options: HttpOptions = {}): Promise<Candidate[]> {
  const url = new URL(address);
  const parts = url.pathname.split('/').filter(Boolean);
  if (url.host === 'github.com' && parts.length >= 2) {
    const [owner, name, kind, reference] = parts as [string, string, string?, string?];
    if (kind === 'releases' && parts.includes('download')) return [{ url: address, name: parts.at(-1)! }];
    const repository = name.replace(/\.git$/, '');
    return [
      {
        url: `https://codeload.github.com/${owner}/${repository}/tar.gz/${kind === 'tree' && reference ? reference : 'HEAD'}`,
        name: repository,
      },
      ...(await releaseFiles(owner, repository, options)),
    ];
  }
  if (url.host === 'gitlab.com' && parts.length >= 2)
    return [
      {
        url: `https://gitlab.com/${parts[0]}/${parts[1]}/-/archive/HEAD/${parts[1]}.tar.gz`,
        name: parts[1]!,
      },
    ];
  if (url.host === 'extensions.gnome.org' && parts[0] === 'extension') {
    const { name, download_url: path } = await downloadJson<{
      name: string;
      download_url?: string;
      shell_version_map: Record<string, { pk: number }>;
      uuid: string;
    }>(`https://extensions.gnome.org/extension-info/?pk=${Number(parts[1])}`, options).then((info) => ({
      name: info.name,
      download_url:
        info.download_url ??
        `/download-extension/${info.uuid}.shell-extension.zip?version_tag=${Math.max(...Object.values(info.shell_version_map).map(({ pk }) => pk))}`,
    }));
    return [{ url: `https://extensions.gnome.org${path}`, name }];
  }
  const store = parts.indexOf('p');
  if (/(^|\.)(pling\.com|opendesktop\.org|[a-z-]+-look\.org|store\.kde\.org)$/.test(url.host) && store >= 0) {
    const { data } = await downloadJson<OcsAnswer>(
      `${OCS}/content/data/${Number(parts[store + 1])}?format=json`,
      options,
    );
    const item = data?.[0];
    return Array.from({ length: 12 }, (_, index) => index + 1).flatMap((index) => {
      const link = item?.[`downloadlink${index}`];
      return link ? [{ url: link, name: item?.[`downloadname${index}`] ?? item!.name }] : [];
    });
  }
  return [{ url: address, name: decodeURIComponent(parts.at(-1) ?? url.host) }];
}

/** Repositories often keep only sources, with finished themes attached to a release. */
async function releaseFiles(owner: string, name: string, options: HttpOptions): Promise<Candidate[]> {
  try {
    const { assets } = await downloadJson<{ assets: Array<{ name: string; browser_download_url: string }> }>(
      `https://api.github.com/repos/${owner}/${name}/releases/latest`,
      options,
    );
    return assets
      .filter((asset) => /\.(zip|tar\.\w+|tgz|txz)$/.test(asset.name))
      .slice(0, 6)
      .map((asset) => ({ url: asset.browser_download_url, name: asset.name }));
  } catch {
    return [];
  }
}
