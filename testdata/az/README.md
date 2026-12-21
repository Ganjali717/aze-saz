# Azerbaijani text test vectors

Shared by the Go backend (`backend/internal/search`) and the frontend
(`frontend/src/lib/azNormalize.ts`, M2). Both test suites read these files, so
the two implementations cannot drift apart. Strings are NFC.

| File | Function | Rule |
|---|---|---|
| `case.json` | `Upper`, `Lower` | Azerbaijani case mapping: i ↔ İ, ı ↔ I |
| `fold.json` | `Fold` | lower case, ə→e ı→i ö→o ü→u ş→s ç→c ğ→g, whitespace collapsed |
| `slug.json` | `Slug` | fold, non-alphanumerics → single hyphen |
| `letter.json` | `Letter` | first letter of the 32-letter alphabet |
| `sort.json` | `Compare` | order by the alphabet A B C Ç D E Ə F G Ğ H X I İ J K Q L M N O Ö P R S Ş T U Ü V Y Z |
| `ashiq-name.json` | `StripAshiqPrefix` | sort and letter use the name without the "Aşıq" title |
