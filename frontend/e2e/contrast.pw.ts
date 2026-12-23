import { expect, test, type CDPSession, type Page } from '@playwright/test';
import { stub } from './cmsStub';
import { routes } from './routes';

// Design audit (EM 22.12, D-001): text contrast in EVERY state of every
// interactive element — normal, :hover, :focus-visible, :active — measured on
// the computed colours. The pseudo-classes are forced through the DevTools
// protocol (CSS.forcePseudoState), so a hover rule that makes the text
// vanish on the current item (D-001) fails here.
// WCAG 2.2 AA: 4.5:1, large text (≥ 24 px, or ≥ 18.66 px bold) 3:1.
// Disabled controls are exempt (WCAG 1.4.3).

const SELECTOR = 'a[href], button, [role="tab"], [role="option"], [role="menuitem"], .chip, .facet-opt, .abc, input, select, textarea, summary';
const STATES: string[][] = [[], ['hover'], ['focus', 'focus-visible'], ['active'], ['hover', 'focus', 'focus-visible']];

interface Finding {
  route: string;
  state: string;
  text: string;
  ratio: number;
  need: number;
  fg: string;
  bg: string;
}

async function nodeIds(cdp: CDPSession): Promise<number[]> {
  const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: false });
  const { nodeIds: ids } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: SELECTOR });
  return ids;
}

type Measured = { ratio: number; need: number; fg: string; bg: string; text: string };

// measureAll runs in the page over the elements marked data-contrast-probe.
function measureAll(): (Measured | null)[] {
  return Array.from(document.querySelectorAll<HTMLElement>('[data-contrast-probe]')).map((el) => measureOne(el));
  function measureOne(el: HTMLElement): Measured | null {
  const r = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  if (r.width < 2 || r.height < 2 || cs.visibility === 'hidden' || cs.display === 'none') return null;
  if ((el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') return null;
  // Text of the element itself: inputs show their value or placeholder.
  const text = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el.value || el.placeholder : (el.innerText || '').trim();
  if (!text || el instanceof HTMLSelectElement) return null;
  type RGBA = [number, number, number, number];
  const parse = (c: string): RGBA => {
    // What color-mix() computes to: color(srgb r g b / a), each 0–1.
    const x = /color\(srgb ([^)]+)\)/.exec(c);
    if (x) {
      const q = x[1].split(/[ /]+/).filter(Boolean).map(Number);
      return [q[0] * 255, q[1] * 255, q[2] * 255, q.length > 3 ? q[3] : 1];
    }
    const m = /rgba?\(([^)]+)\)/.exec(c);
    // Not «transparent»: an unknown colour would hide what is wrong.
    if (!m) throw new Error(`cannot read the colour ${c}`);
    const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
  };
  const over = (top: RGBA, under: RGBA): RGBA => {
    const a = top[3] + under[3] * (1 - top[3]);
    if (a === 0) return [0, 0, 0, 0];
    return [0, 1, 2].map((i) => (top[i] * top[3] + under[i] * under[3] * (1 - top[3])) / a).concat(a) as RGBA;
  };
  // The effective background: own and ancestors' colours, composited, up to
  // an opaque one. A background image or gradient on the way cannot be
  // measured from colours: such elements are skipped (screenshot review).
  let bg: RGBA = [0, 0, 0, 0];
  let opacity = 1;
  for (let n: HTMLElement | null = el; n; n = n.parentElement) {
    const s = getComputedStyle(n);
    opacity *= Number(s.opacity);
    if (s.backgroundImage !== 'none') return null;
    bg = over(bg, parse(s.backgroundColor));
    if (bg[3] >= 0.999) break;
  }
  bg = over(bg, [255, 255, 255, 1]);
  let fg = parse(cs.color);
  fg = [fg[0], fg[1], fg[2], fg[3] * opacity];
  fg = over(fg, bg);
  const lum = (c: RGBA) => {
    const ch = c.slice(0, 3).map((v) => {
      const x = v / 255;
      return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  };
  const [l1, l2] = [lum(fg), lum(bg)].sort((a, b) => b - a);
  const size = parseFloat(cs.fontSize);
  const bold = Number(cs.fontWeight) >= 700;
  const large = size >= 24 || (bold && size >= 18.66);
  const hex = (c: RGBA) => `rgb(${c.slice(0, 3).map(Math.round).join(',')})`;
  return { ratio: (l1 + 0.05) / (l2 + 0.05), need: large ? 3 : 4.5, fg: hex(fg), bg: hex(bg), text: text.slice(0, 40) };
  }
}

// audit forces one state on every interactive element at once and measures
// them all in one pass: a few protocol calls per state, not per element.
async function audit(page: Page, route: string): Promise<Finding[]> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  // Colours are measured at rest: a transition caught half-way (0.15s on
  // chips and cards) would report a mix of two states.
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
  const ids = await nodeIds(cdp);
  await page.evaluate((sel) => {
    document.querySelectorAll(sel).forEach((e) => {
      e.setAttribute('data-contrast-probe', '');
    });
  }, SELECTOR);
  const out: Finding[] = [];
  const seen = new Set<string>();
  for (const st of STATES) {
    await Promise.all(ids.map((nodeId) => cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: st }).catch(() => undefined)));
    const all = await page.evaluate(measureAll);
    for (const m of all) {
      const state = st.join('+') || 'normal';
      const key = `${state}|${m?.text ?? ''}|${m?.fg ?? ''}|${m?.bg ?? ''}`;
      if (m && m.ratio + 0.01 < m.need && !seen.has(key)) {
        seen.add(key);
        out.push({ route, state, text: m.text, ratio: Math.round(m.ratio * 100) / 100, need: m.need, fg: m.fg, bg: m.bg });
      }
    }
  }
  await Promise.all(ids.map((nodeId) => cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] }).catch(() => undefined)));
  await cdp.detach();
  return out;
}

for (const width of [1440, 375]) {
  test.describe(`contrast ${String(width)}`, () => {
    test.use({ viewport: { width, height: 900 }, hasTouch: width < 500, reducedMotion: 'reduce', bypassCSP: true });
    for (const r of routes) {
      test(r.name, async ({ page }) => {
        await page.goto(r.path);
        await page.locator('.page-loading').first().waitFor({ state: 'detached', timeout: 15_000 }).catch(() => undefined);
        await page.waitForLoadState('networkidle');
        const found = await audit(page, r.path);
        expect(found, JSON.stringify(found, null, 1)).toEqual([]);
      });
    }
    // The CMS with its own palette (EM 23.12).
    for (const path of ['login', 'panel', 'material', 'material/news/news-numune', 'yeni', 'ayarlar', 'moderasiya', 'audit']) {
      test(`cms/${path}`, async ({ page }) => {
        if (path !== 'login') await stub(page);
        else await page.route('**/api/v1/cms/**', (r) => r.fulfill({ status: 401, json: { error: { code: 'unauthorized', message: 'x' } } }));
        await page.goto(`/cms/${path}`);
        await expect(page.locator(path === 'login' ? '.cms-auth' : '.cms-rail')).toBeVisible();
        await page.waitForLoadState('networkidle');
        const found = await audit(page, path);
        expect(found, JSON.stringify(found, null, 1)).toEqual([]);
      });
    }
  });
}
