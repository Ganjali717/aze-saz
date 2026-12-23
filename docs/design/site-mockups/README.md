# Public site mockups — FINAL (23.12)

Source: Design canvas "Göyçə Aşıq Məktəbi — sayt redizaynı", single page «Final». This set is the
only reference for the public site redesign. Site work is paused until the CMS phases are done;
do not start it without an EM prompt.

Motif: **buta + rhombus**. The eight-pointed star is removed from all page design (owner decision). Exception: the favicon «Səkkizguşə» stays as is.

| File | Screen |
|---|---|
| V2Home | Home |
| S01Asiqlar / S02Asiq | Ashiqs list / ashiq page (quote, life timeline, poems, havas, ustad–şəyird) |
| S03Havalar / S04Hava | Havas list / hava page with player |
| S05Seirler / S06Seir | Poems list / poem page |
| S07ElmiIrs / S08Nesr | Scholarly heritage / publication page |
| S09Arxiv / S10Media | Archive / media |
| S11Notlar / S12Aletler | Sheet music / instruments (saz scheme) |
| S13Goyce / S14Kend | Göyçə map / village page |
| S15Tedris / S16Ders | Teaching / lesson |
| S17Xeberler / S18Xeber | News list / news item |
| S19Axtaris … S23NotFound | Search, about, submit material, contact, 404 |
| S24Gorme | Vision mode panel (accessibility) |
| M01Asiqlar, M02Hava, M03Seir | Mobile (390 px) |

Portraits without a photo use the coloured medallion (buta + initial + «portret yoxdur»). Names and numbers are placeholders.

## Keep as is

- **«Saz necə qurulub?»** (interactive saz with numbered parts, list on the left, dark info card) — the existing
  component stays unchanged in the redesign (owner decision). Do not restyle or replace it; S12 shows it as a screenshot.
- **Home: «Portalda yeniliklər» and «Arxivinizdə foto…» CTA** — existing blocks stay unchanged (shown as a screenshot in V2Home).
- **Footer** — the existing footer (logo, 3 link columns İRS / ARXİV VƏ ELM / PORTAL, bottom line) stays; mockups reproduce it.

## Palette (softer, less tiring)

Page background `#faf9f6` (was cream `#fbf7ef`), band `#f1eee8`, secondary text `#5a544b` (darker for contrast). All colours must come from theme tokens: the admin «Görünüş və rənglər» screen (A21Tema) edits them.

## Vision mode (accessibility) — S24Gorme

Header button (half-filled circle, next to search; Alt+A) opens a panel: text size A…A+++, colour mode (normal / high contrast / dark / greyscale), colour-blind palette (red-green, blue-yellow), underline links, readable font, wider spacing, stop animation, strong focus. Stored per browser (localStorage, try/catch). Implement as CSS variables / classes on `<html>`. Information never by colour alone. AA everywhere, AAA in high contrast.
