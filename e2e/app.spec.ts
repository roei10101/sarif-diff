import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

interface Result {
  text: string;
  uri?: string;
  line?: number;
  rule?: object;
}

/** Builds a SARIF file with one result per entry, ready for setInputFiles. */
function sarif(name: string, results: Result[]) {
  const run = {
    tool: { driver: { name: 'scanner', rules: results.map((r) => ({ id: 'R1', ...r.rule })) } },
    results: results.map(({ text, uri = 'a.ts', line = 1 }, ruleIndex) => ({
      ruleIndex,
      message: { text },
      locations: [{ physicalLocation: { artifactLocation: { uri }, region: { startLine: line } } }],
    })),
  };
  const content = JSON.stringify({ version: '2.1.0', runs: [run] });
  return { name, mimeType: 'application/json', buffer: Buffer.from(content) };
}

const status = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Status' }).getByRole('button', { name });
const rows = (page: Page) => page.locator('.row');
const details = (page: Page) => page.getByRole('article', { name: 'Finding' });

async function openExample(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try it with an example' }).click();
  await expect(rows(page)).toHaveCount(3);
}

test('compares two files that the user picks', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Base').setInputFiles(sarif('old.sarif', [{ text: 'Kept' }]));
  await expect(page.getByText('old.sarif: 1 finding')).toBeVisible();
  await page
    .getByLabel('Head')
    .setInputFiles(sarif('new.sarif', [{ text: 'Kept' }, { text: 'Added', line: 9 }]));

  await expect(status(page, 'new')).toHaveText('1 new');
  await expect(status(page, 'unchanged')).toHaveText('1 unchanged');
  await expect(details(page)).toContainText('Added');

  await page.getByRole('button', { name: 'Swap' }).click();
  await expect(status(page, 'fixed')).toHaveText('1 fixed');
});

test('offers to compare two checkouts by relative path', async ({ page }) => {
  await page.goto('/');
  await page
    .getByLabel('Base')
    .setInputFiles(sarif('old.sarif', [{ text: 'Kept', uri: 'file:///work/base/src/a.ts' }]));
  await page
    .getByLabel('Head')
    .setInputFiles(sarif('new.sarif', [{ text: 'Kept', uri: 'file:///work/head/src/a.ts' }]));
  await expect(status(page, 'new')).toHaveText('1 new');
  await expect(status(page, 'fixed')).toHaveText('1 fixed');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await page.getByRole('button', { name: 'Compare relative paths' }).click();
  await expect(status(page, 'new')).toHaveText('0 new');
  await status(page, 'unchanged').click();
  await expect(details(page)).toContainText('src/a.ts:1');
  await expect(details(page)).not.toContainText('/work');

  await page.getByRole('button', { name: 'Show full paths' }).click();
  await expect(status(page, 'unchanged')).toHaveText('0 unchanged');
});

test('follows findings into renamed files', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Base').setInputFiles(sarif('old.sarif', [{ text: 'Kept', uri: 'a.ts' }]));
  await page
    .getByLabel('Head')
    .setInputFiles(sarif('new.sarif', [{ text: 'Kept', uri: 'lib/b.ts' }]));
  await expect(status(page, 'new')).toHaveText('1 new');
  await expect(page.getByText('Some files may have been renamed.')).toBeVisible();

  const choose = async (content: string) => {
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Add renames' }).click();
    const buffer = Buffer.from(content);
    await (await chooser).setFiles({ name: 'renames.txt', mimeType: 'text/plain', buffer });
  };
  await choose('a.ts -> lib/b.ts\n');
  await expect(page.getByRole('alert')).toContainText('renames.txt: line 1 is not in the format');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await choose('R100\ta.ts\tlib/b.ts\n');
  await expect(page.getByText('followed into 1 renamed file from renames.txt')).toBeVisible();
  await expect(status(page, 'new')).toHaveText('0 new');
  await expect(status(page, 'unchanged')).toHaveText('1 unchanged');

  await page.getByRole('button', { name: 'Swap' }).click();
  await expect(status(page, 'unchanged')).toHaveText('1 unchanged');

  await page.getByRole('button', { name: 'Ignore renames' }).click();
  await expect(status(page, 'unchanged')).toHaveText('0 unchanged');
});

test('explains what is wrong with a file and lets the user try again', async ({ page }) => {
  await page.goto('/');
  const base = page.getByLabel('Base');
  await base.setInputFiles({ name: 'x.sarif', mimeType: '', buffer: Buffer.from('{}') });
  await expect(page.getByText('x.sarif: not a SARIF file')).toBeVisible();
  await base.setInputFiles(sarif('x.sarif', []));
  await expect(page.getByText('x.sarif: 0 findings')).toBeVisible();
});

test('filters, searches and groups the findings', async ({ page }) => {
  await openExample(page);
  await page.getByRole('searchbox').fill('sql');
  await expect(rows(page)).toHaveCount(1);
  await expect(details(page)).toContainText('B608');
  await page.getByRole('searchbox').fill('nothing like this');
  await expect(page.getByText('No finding matches the filter.')).toBeVisible();
  await page.getByRole('searchbox').fill('');

  await status(page, 'unchanged').click();
  await expect(rows(page)).toHaveCount(5);
  await page.getByRole('button', { name: 'low 1' }).click();
  await expect(rows(page)).toHaveCount(1);

  await status(page, 'fixed').click();
  await page.getByLabel('Group by').selectOption('rule');
  await expect(page.getByRole('heading', { name: 'Bandit/B501' })).toBeVisible();
});

test('shows how an unchanged finding was recognised', async ({ page }) => {
  await openExample(page);
  await status(page, 'unchanged').click();
  await page.getByRole('searchbox').fill('md5 bandit');
  await expect(details(page)).toContainText('exports.py:21 was exports.py:16');
  await expect(details(page)).toContainText('Same rule and code in the same file.');
});

test('can be used with the keyboard', async ({ page }) => {
  await openExample(page);
  await rows(page).first().focus();
  await page.keyboard.press('ArrowDown');
  await expect(rows(page).nth(1)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(rows(page).nth(1)).toHaveAttribute('aria-current', 'true');
});

test('treats the text of a report as text', async ({ page }) => {
  const markup = '<img src=x onerror="document.title=\'owned\'">';
  const rule = { helpUri: 'javascript:document.title="owned"', help: { text: markup } };
  await page.goto('/');
  await page.getByLabel('Base').setInputFiles(sarif('old.sarif', []));
  await page.getByLabel('Head').setInputFiles(sarif('new.sarif', [{ text: markup, rule }]));
  await expect(details(page).getByRole('heading')).toHaveText(markup);
  await expect(details(page).getByRole('link')).toHaveCount(0);
  await expect(page).toHaveTitle('sarif-diff');
});

test('the page cannot connect anywhere', async ({ page }) => {
  const violations: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') violations.push(message.text());
  });
  await openExample(page);
  // The app itself works without breaking its own policy.
  expect(violations).toEqual([]);

  const outcome = await page.evaluate(() =>
    fetch(location.href).then(
      () => 'connected',
      () => 'refused',
    ),
  );
  expect(outcome).toBe('refused');
  expect(violations.join()).toContain('Content Security Policy');
});

test('keeps a long list responsive', async ({ page }) => {
  const results = Array.from({ length: 25_000 }, (_, line) => ({ text: `Finding ${line}`, line }));
  await page.goto('/');
  await page.getByLabel('Base').setInputFiles(sarif('old.sarif', []));
  await page.getByLabel('Head').setInputFiles(sarif('new.sarif', results));
  await expect(status(page, 'new')).toHaveText('25,000 new');
  await expect(rows(page)).toHaveCount(200);
  await page.getByRole('button', { name: 'Show 200 more of 24,800' }).click();
  await expect(rows(page)).toHaveCount(400);
});

test('remembers the theme', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Dark mode' }).click();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('button', { name: 'Dark mode' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`has no accessibility violations (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto('/');
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await openExample(page);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });
}

test('does not scroll sideways', async ({ page }) => {
  await openExample(page);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
});
