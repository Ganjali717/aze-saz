// The only place the visible brand and the public domain live in the frontend.
// Never hard-code the name, tagline, domain or credit anywhere else. The
// backend's counterpart is BASE_URL in internal/config.
// Logo: header mark = assets/brand/logo-mark.svg (variant A "Saz və göl");
// favicon / app icon = public/favicon.svg (variant C "Səkkizguşə").
export const brand = {
  name: 'Göyçə Aşıq Mühiti',
  tagline: 'SÖZ · SAZ · YADDAŞ',
  fullName: 'Göyçə Aşıq Mühiti — Mədəni İrs Portalı',
  siteUrl: 'https://goycheashig.az',
  credit: { label: 'Developed by', name: 'Ganjali Imanov' } as { label: string; name: string; url?: string },
} as const;
