import { test, expect } from '@playwright/test';

const errors = new WeakMap();
test.beforeEach(async ({ page }) => {
  const list = []; errors.set(page, list);
  page.on('pageerror', e => list.push(e.message));
  page.on('console', m => { if (/Content Security Policy/i.test(m.text())) list.push(m.text()); });
  await page.clock.setSystemTime(new Date('2026-12-24T10:00:00+03:00'));
  await page.route('https://geocoding-api.open-meteo.com/**', r => r.fulfill({ json: { results: [{ name: 'İstanbul', latitude: 41, longitude: 29 }] } }));
  await page.route('https://api.open-meteo.com/**', r => r.fulfill({ json: {
    current: { temperature_2m: 8.4, weather_code: 61, wind_speed_10m: 12 },
    daily: { time: ['2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28'], temperature_2m_max: [10, 9, 7, 11, 12], temperature_2m_min: [5, 4, 2, 6, 7], weather_code: [61, 3, 71, 0, 1] },
  } }));
  await page.goto('/');
});
test.afterEach(({ page }) => { expect(errors.get(page)).toEqual([]); });

const register = async (page, name = 'yunus') => {
  if (await page.locator('#login-submit').textContent() !== 'Hesap oluştur') await page.locator('#login-switch').click();
  await page.fill('#name', name); await page.fill('#password', 'deneme1');
  await page.click('#login-submit'); await expect(page.locator('#app')).toBeVisible();
};
const say = async (page, text) => { await page.fill('#intent', text); await page.press('#intent', 'Enter'); };
const keep = async (page, text) => { await say(page, text); await page.click('#yes'); await expect(page.locator('#yes')).toHaveCount(0); };
const cards = page => page.locator('.card');
const card = (page, type) => page.locator(`.card[data-type=${type}]`);
const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem('niyet:v1:canvas:yunus') ?? '[]').map(w => ({ type: w.spec.type, x: w.spec.x, y: w.spec.y, w: w.spec.w, h: w.spec.h })));

test('Z1 Z2: her kullanıcı kendi boş tuvaliyle başlar, yalnızca kendininkini görür', async ({ page }) => {
  await register(page); await expect(cards(page)).toHaveCount(0);
  await keep(page, 'Not al: gizli'); await expect(cards(page)).toHaveCount(1);
  await page.click('#logout'); await register(page, 'ayşe'); await expect(cards(page)).toHaveCount(0);
  await page.click('#logout');
  await page.fill('#name', 'yunus'); await page.fill('#password', 'yanlış'); await page.click('#login-submit');
  await expect(page.locator('#login-error')).toContainText('yanlış');
  await page.fill('#password', 'deneme1'); await page.click('#login-submit');
  await expect(card(page, 'note').locator('textarea')).toHaveValue('gizli');
});

test('Z3 Z4: önizleme gelir, Hayır kaybeder, Evet saklar, eksik bilgi sorulur', async ({ page }) => {
  await register(page);
  await say(page, 'İstanbul hava durumu');
  await expect(page.locator('.strip.question')).toContainText('Saklayayım mı?');
  await expect(card(page, 'weather')).toContainText('8°');
  expect(await saved(page)).toEqual([]);
  await page.click('#no'); await expect(cards(page)).toHaveCount(0);

  await say(page, 'Final sınavıma geri sayım koy');
  await expect(page.locator('.strip.ask')).toContainText('Hangi güne');
  await say(page, '15 Ocak 09:00'); await expect(card(page, 'countdown')).toContainText('21');
  await say(page, 'daha büyük olsun'); await expect(card(page, 'countdown')).toHaveCount(1);
  await say(page, 'evet');
  expect(await saved(page)).toEqual([{ type: 'countdown', x: 0, y: 0, w: 6, h: 3 }]);
});

test('Z5 Z7: sürükle, boyutlandır, yenile; yer ve boyut korunur', async ({ page }) => {
  await register(page); await keep(page, 'Not al: taşı beni');
  const drag = async (loc, dx, dy) => {
    const b = await loc.boundingBox(), x = b.x + Math.min(60, b.width / 2), y = b.y + b.height / 2;
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 6 }); await page.mouse.move(x + dx, y + dy, { steps: 6 }); await page.mouse.up();
  };
  await drag(page.locator('.card-head'), 420, 190);
  await expect.poll(async () => (await saved(page))[0].x).toBeGreaterThan(2);
  await page.locator('.grid-stack-item').hover();
  await drag(page.locator('.ui-resizable-se'), 210, 100);
  await expect.poll(async () => (await saved(page))[0].w).toBeGreaterThan(3);
  const before = await saved(page), rect = await card(page, 'note').boundingBox();
  expect(before[0].y).toBeGreaterThan(0); expect(before[0].h).toBeGreaterThan(2);
  await page.reload(); await expect(cards(page)).toHaveCount(1);
  expect(await saved(page)).toEqual(before);
  expect(await card(page, 'note').boundingBox()).toEqual(rect);
  await card(page, 'note').focus(); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('Shift+ArrowDown');
  expect((await saved(page))[0]).toMatchObject({ x: before[0].x - 1, h: before[0].h + 1 });
});

test('Z6: iyileştir, geçmişe dön, sil, geri al', async ({ page }) => {
  await register(page); await keep(page, 'Yılbaşına geri sayım');
  await say(page, 'geri sayıma ilerleme çubuğu ekle'); await expect(page.locator('.bar')).toBeVisible();
  await page.click('#no'); await expect(page.locator('.bar')).toHaveCount(0);
  await keep(page, 'geri sayıma ilerleme çubuğu ekle'); await expect(page.locator('.bar')).toBeVisible();
  await cards(page).hover(); await page.getByRole('button', { name: 'Yılbaşı: Nasıl oluştu?' }).click();
  await expect(page.locator('.history li')).toHaveCount(2);
  await page.getByRole('button', { name: 'Bu hâle dön' }).click(); await expect(page.locator('.bar')).toHaveCount(0);
  await cards(page).hover(); await page.getByRole('button', { name: 'Yılbaşı: Düzelt' }).click();
  await keep(page, 'kırmızı yap'); await expect(page.locator('.c-coral')).toHaveCount(1);
  await say(page, 'geri sayımı sil'); await page.click('#no'); await expect(cards(page)).toHaveCount(1);
  await say(page, 'geri sayımı sil'); await page.click('#yes'); await expect(cards(page)).toHaveCount(0);
  await keep(page, 'Not al: x'); await cards(page).hover(); await page.getByRole('button', { name: 'Not: Sil' }).click();
  await expect(cards(page)).toHaveCount(0); await page.getByRole('button', { name: 'Geri al' }).click(); await expect(cards(page)).toHaveCount(1);
  await page.reload(); await expect(cards(page)).toHaveCount(1);
});

test('kutu içi değişiklikler kalıcıdır', async ({ page }) => {
  await register(page); await keep(page, 'Bugünkü yapılacaklarım: rapor yaz'); await keep(page, '8 bardak su sayacı');
  await page.getByLabel('rapor yaz', { exact: true }).check();
  await page.fill('.todo-add input', 'spora git'); await page.press('.todo-add input', 'Enter');
  await expect(page.locator('.todo-add input')).toBeFocused();
  await page.locator('.plus').click(); await page.locator('.plus').click();
  await page.reload();
  await expect(page.getByLabel('rapor yaz', { exact: true })).toBeChecked(); await expect(page.locator('.todo li')).toHaveCount(2);
  await expect(card(page, 'counter').locator('.big')).toHaveText('2');
});

test.describe('Z9: yapay zekâ hataları tuvali bozmaz', () => {
  const cases = [
    ['sunucu hatası', r => r.fulfill({ status: 502, json: { error: 'server' } }), 'servisi hata verdi'],
    ['kota', r => r.fulfill({ status: 429, json: { error: 'quota' } }), 'kota'],
    ['ağ kesik', r => r.abort(), 'ulaşılamadı'],
    ['bozuk yanıt', r => r.fulfill({ body: '<html>' }), 'bozuk bir yanıt'],
    ['şema dışı kutu', r => r.fulfill({ json: { raw: { action: 'create', message: 'x', widget: { type: 'iframe', title: 'x' } } } }), 'kataloğa uymayan'],
  ];
  for (const [name, reply, text] of cases) test(name, async ({ page }) => {
    await register(page); await keep(page, 'Not al: duruyorum');
    await page.route('**/api/intent', r => (r.request().method() === 'GET' ? r.fulfill({ json: { ready: true, model: 'sahte-model' } }) : reply(r)));
    await page.reload(); await expect(page.locator('#engine')).toHaveText('sahte-model');
    await say(page, '25 dakikalık pomodoro');
    await expect(page.locator('.strip.error')).toContainText(text); await expect(cards(page)).toHaveCount(1);
    await expect(page.locator('#intent')).toHaveValue('25 dakikalık pomodoro');
    await page.getByRole('button', { name: 'Yerel kurallarla dene' }).click(); await expect(card(page, 'timer')).toBeVisible();
  });
});

test('LLM kararı aynı onay akışından geçer, HTML metin olarak kalır', async ({ page }) => {
  let sent;
  await page.route('**/api/intent', r => {
    if (r.request().method() === 'GET') return r.fulfill({ json: { ready: true, model: 'sahte-model' } });
    sent = r.request().postDataJSON();
    return r.fulfill({ json: { raw: { action: 'create', message: 'Listen hazır.', widget: { type: 'todo', title: '<img src=x onerror=alert(1)>', items: [{ text: '<b>x</b>' }] } }, usage: { input: 1200, output: 90 }, model: 'gemini-3.1-flash-lite' } });
  });
  await page.reload(); await register(page); await say(page, 'bana liste yap');
  await expect(page.locator('.card h2')).toHaveText('<img src=x onerror=alert(1)>'); await expect(page.locator('.card img')).toHaveCount(0);
  expect(sent).toMatchObject({ intent: 'bana liste yap', now: '2026-12-24T10:00', timezone: 'Europe/Istanbul' });
  await page.click('#yes'); await page.click('#engine'); await expect(page.locator('dialog')).toContainText('1200 giriş');
});

test('bozuk kayıt sayfayı çökertmez', async ({ page }) => {
  await register(page); await keep(page, 'Not al: sağlam');
  await page.evaluate(() => { const k = 'niyet:v1:canvas:yunus', w = JSON.parse(localStorage.getItem(k)); w.push({ id: 'z', spec: { type: 'yok' } }, null); localStorage.setItem(k, JSON.stringify(w)); });
  await page.reload(); await expect(cards(page)).toHaveCount(1);
});

const fill = async page => {
  for (const t of ['Final sınavıma geri sayım koy, 15 Ocak 2027 saat 09:00, ilerleme çubuğu olsun', 'Bugünkü yapılacaklarım: YZM301 raporu, spora git, annemi ara', 'İstanbul hava durumu',
    'Çalışma saatleri grafiği: Pzt 2, Sal 4, Çar 3, Per 5, Cum 1', 'Günde 8 bardak su', 'Ders programı: Pazartesi 09:00 YZM301, Pazartesi 13:00 Fizik, Çarşamba 10:00 Algoritmalar', '25 dakikalık pomodoro', 'Not al: hocaya proje konusunu sor']) await keep(page, t);
  await page.getByLabel('spora git', { exact: true }).check();
  await page.locator('.plus').click(); await page.locator('.plus').click(); await page.locator('.plus').click();
};
test('ekran görüntüsü: boş, önizleme, dolu', async ({ page }) => {
  await register(page); await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot('bos-tuval.png');
  await fill(page); await page.mouse.move(2, 2); await page.evaluate(() => scrollTo(0, 0));
  await expect(page.locator('body')).not.toContainText('[object');
  await expect(page).toHaveScreenshot('dolu-tuval.png', { fullPage: true });
  await say(page, 'geri sayımı büyüt'); await page.evaluate(() => scrollTo(0, 0));
  await expect(page).toHaveScreenshot('onizleme.png');
});
test('telefon: tek sütun, taşma yok, masaüstü yerleşimi bozulmaz', async ({ page }) => {
  await register(page); await fill(page); const before = await saved(page);
  await page.setViewportSize({ width: 390, height: 800 }); await expect(page.locator('.gs-1')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(await saved(page)).toEqual(before);
  const send = await page.locator('#send').boundingBox(); expect(send.x + send.width).toBeLessThanOrEqual(390);
  await say(page, 'Ankara haftalık hava durumu'); await expect(page.locator('.forecast li')).toHaveCount(4);
  await expect.poll(async () => { const c = await page.locator('.is-create').boundingBox(), q = await page.locator('.strip.question').boundingBox(); return c.y + c.height <= q.y; }).toBe(true); await page.screenshot({ path: 'docs/telefon.png' });
});
