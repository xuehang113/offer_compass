/**
 * First-visit data for the hosted copy. A browser whose app store is empty can unlock ./seed.enc.json
 * (AES-256-GCM, key derived from a passphrase with PBKDF2) and write the localStorage entries the
 * stores read. The passphrase and the plaintext never leave the browser. No seed file, or a browser
 * that already holds data, means nothing happens. Resume PDFs are never part of the seed.
 */
const SEED_URL = './seed.enc.json';
const DONE_KEY = 'offer_compass_seeded';
const STORE_KEYS = ['job_applications', 'application_plans', 'resume_meta'] as const;
const AAD = new TextEncoder().encode('offer-compass-seed-v1');

interface SeedFile {
  v: number;
  iter: number;
  salt: string;
  iv: string;
  ct: string;
}

const fromBase64 = (value: string) => Uint8Array.from(atob(value), char => char.charCodeAt(0));

const hasData = (key: string): boolean => {
  const raw = localStorage.getItem(key);
  if (!raw) return false;
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.length > 0 : Boolean(parsed);
  } catch {
    return true;
  }
};

const decrypt = async (seed: SeedFile, passphrase: string): Promise<Record<string, unknown>> => {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: fromBase64(seed.salt), iterations: seed.iter, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  );
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64(seed.iv), additionalData: AAD },
    key,
    fromBase64(seed.ct)
  );
  return JSON.parse(new TextDecoder().decode(plain)) as Record<string, unknown>;
};

const element = <K extends keyof HTMLElementTagNameMap>(tag: K, css: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  node.style.cssText = css;
  if (text !== undefined) node.textContent = text;
  return node;
};

/** A small masked-input dialog, built by hand because it runs before React. Resolves false when skipped. */
const askToUnlock = (tryUnlock: (passphrase: string) => Promise<boolean>): Promise<boolean> =>
  new Promise(resolve => {
    const overlay = element('div', 'position:fixed;inset:0;z-index:2000;display:flex;align-items:center;justify-content:center;padding:20px;background:#f4f5f8;');
    const card = element('form', 'width:100%;max-width:360px;background:#fff;border:1px solid rgba(28,33,60,0.10);border-radius:18px;box-shadow:0 16px 40px -16px rgba(20,23,43,0.22);padding:22px;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;color:#14172b;');
    const title = element('h1', 'font-size:18px;font-weight:700;margin:0 0 6px;', '载入加密数据');
    const note = element('p', 'font-size:13.5px;line-height:1.55;color:#7a819a;margin:0 0 16px;', '这个浏览器里还没有数据。输入口令，把投递记录载入到这台设备，数据只保存在本机。');
    const input = element('input', 'width:100%;box-sizing:border-box;padding:12px;font-size:16px;border:1px solid rgba(28,33,60,0.18);border-radius:10px;outline:none;background:#fff;color:#14172b;');
    input.type = 'password';
    input.placeholder = '口令（区分大小写，可粘贴）';
    input.autocomplete = 'off';
    input.setAttribute('autocapitalize', 'off');
    input.setAttribute('autocorrect', 'off');
    input.spellcheck = false;
    input.setAttribute('aria-label', '口令');
    const error = element('p', 'min-height:20px;font-size:13px;color:#dc4667;margin:8px 0 12px;');
    error.setAttribute('role', 'alert');
    const row = element('div', 'display:flex;gap:10px;');
    const buttonCss = 'flex:1;height:44px;border-radius:10px;font-size:15px;font-weight:600;cursor:pointer;';
    const skip = element('button', `${buttonCss}border:1px solid rgba(28,33,60,0.18);background:#fff;color:#464b66;`, '跳过');
    skip.type = 'button';
    const unlock = element('button', `${buttonCss}border:none;background:#5b6ff5;color:#fff;`, '解锁');
    unlock.type = 'submit';
    row.append(skip, unlock);
    card.append(title, note, input, error, row);
    overlay.append(card);
    document.body.append(overlay);
    input.focus();

    const finish = (unlocked: boolean) => {
      overlay.remove();
      resolve(unlocked);
    };
    skip.addEventListener('click', () => finish(false));
    card.addEventListener('submit', async event => {
      event.preventDefault();
      if (unlock.disabled) return;
      unlock.disabled = true;
      unlock.textContent = '解锁中…';
      error.textContent = '';
      const ok = await tryUnlock(input.value.replace(/[\s-]/g, ''));
      if (ok) {
        finish(true);
        return;
      }
      unlock.disabled = false;
      unlock.textContent = '解锁';
      error.textContent = '口令不对，请检查大小写后重试';
      input.select();
    });
  });

export const seedIfNeeded = async (): Promise<void> => {
  try {
    if (localStorage.getItem(DONE_KEY) || STORE_KEYS.some(hasData)) return;
    if (!window.crypto || !window.crypto.subtle) return;

    const response = await fetch(SEED_URL, { cache: 'no-store' });
    if (!response.ok) return;
    const seed = (await response.json()) as SeedFile;
    if (seed.v !== 1) return;

    await askToUnlock(async passphrase => {
      try {
        const data = await decrypt(seed, passphrase);
        STORE_KEYS.forEach(key => {
          const value = data[key];
          if (typeof value === 'string') localStorage.setItem(key, value);
        });
        localStorage.setItem(DONE_KEY, new Date().toISOString());
        return true;
      } catch {
        return false;
      }
    });
  } catch {
    // Not a hosted copy (the dev server answers with its index page), or storage is unavailable: start empty.
  }
};
