import type { Option } from '@distrosmith/engine';

const LOCALES =
  'ar_SA az_AZ be_BY bg_BG bn_BD bs_BA ca_ES cs_CZ cy_GB da_DK de_AT de_CH de_DE el_GR en_AU en_CA en_GB en_IE en_IN en_NZ en_US en_ZA es_AR es_CL es_CO es_ES es_MX et_EE eu_ES fa_IR fi_FI fr_BE fr_CA fr_CH fr_FR ga_IE gl_ES he_IL hi_IN hr_HR hu_HU hy_AM id_ID is_IS it_IT ja_JP ka_GE kk_KZ ko_KR lt_LT lv_LV mk_MK ms_MY nb_NO nl_BE nl_NL nn_NO pl_PL pt_BR pt_PT ro_RO ru_RU sk_SK sl_SI sq_AL sr_RS sv_SE ta_IN te_IN th_TH tr_TR uk_UA ur_PK uz_UZ vi_VN zh_CN zh_HK zh_TW'.split(
    ' ',
  );
const KEYBOARDS: Record<string, string> = {
  us: 'English (US)',
  gb: 'English (UK)',
  'us:intl': 'English (US, international)',
  'us:dvorak': 'Dvorak',
  'us:colemak': 'Colemak',
  ara: 'Arabic',
  be: 'Belgian',
  br: 'Portuguese (Brazil)',
  bg: 'Bulgarian',
  ca: 'French (Canada)',
  hr: 'Croatian',
  cz: 'Czech',
  dk: 'Danish',
  nl: 'Dutch',
  ee: 'Estonian',
  fi: 'Finnish',
  fr: 'French',
  'fr:bepo': 'French (BÉPO)',
  de: 'German',
  ch: 'German (Switzerland)',
  'ch:fr': 'French (Switzerland)',
  gr: 'Greek',
  il: 'Hebrew',
  hu: 'Hungarian',
  is: 'Icelandic',
  in: 'Indian',
  ie: 'Irish',
  it: 'Italian',
  jp: 'Japanese',
  kz: 'Kazakh',
  kr: 'Korean',
  lv: 'Latvian',
  lt: 'Lithuanian',
  no: 'Norwegian',
  ir: 'Persian',
  pl: 'Polish',
  pt: 'Portuguese',
  ro: 'Romanian',
  ru: 'Russian',
  rs: 'Serbian',
  sk: 'Slovak',
  si: 'Slovenian',
  es: 'Spanish',
  latam: 'Spanish (Latin America)',
  se: 'Swedish',
  th: 'Thai',
  tr: 'Turkish',
  ua: 'Ukrainian',
  vn: 'Vietnamese',
};

const languages = new Intl.DisplayNames('en', { type: 'language', languageDisplay: 'standard' });
const once = <T>(make: () => T) => {
  let made: T | undefined;
  return () => (made ??= make());
};

export const localeOptions = once((): Option[] =>
  LOCALES.map((locale) => ({
    value: `${locale}.UTF-8`,
    label: languages.of(locale.replace('_', '-')) ?? locale,
  })).sort((a, b) => a.label.localeCompare(b.label)),
);
export const timezoneOptions = once((): Option[] =>
  ['UTC', ...Intl.supportedValuesOf('timeZone').filter((zone) => zone !== 'UTC')].map((zone) => ({
    value: zone,
    label: zone.replaceAll('_', ' ').replaceAll('/', ', '),
  })),
);
export const keyboardOptions = once((): Option[] =>
  Object.entries(KEYBOARDS).map(([value, label]) => ({ value, label })),
);
