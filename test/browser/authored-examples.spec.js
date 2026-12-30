import { test, expect } from '@playwright/test';

test('does not fetch behaviors when their example roots are absent', async ({
	page,
}) => {
	const requests = [];
	page.on('request', (request) => {
		if (/\/examples\/.*\.js$/.test(request.url()))
			requests.push(request.url());
	});
	await page.route('**/demo/behavior-scope.html', (route) =>
		route.fulfill({
			contentType: 'text/html',
			body: '<!doctype html><title>Behavior scope</title><main>Native fallback</main>',
		}),
	);
	await page.goto('/demo/behavior-scope.html');
	await page.evaluate(
		() => import(new URL('./example-behaviors.js', location.href).href),
	);
	await expect(page.getByRole('main')).toHaveText('Native fallback');
	expect(requests).toEqual([]);
});

for (const name of ['index', 'esm', 'unpkg']) {
	test(`loads the staged ${name} page with native runtime requests and useful optional-enhancement failure`, async ({
		page,
		browserName,
	}) => {
		const failures = [];
		const modules = new Set();
		page.on('response', (response) => {
			if (!response.url().includes('/_site/')) return;
			if (response.status() >= 400) failures.push(response.url());
			if (response.url().endsWith('.js'))
				modules.add(new URL(response.url()).pathname);
		});
		await page.route('https://cdn.jsdelivr.net/**', (route) =>
			route.abort(),
		);
		await page.route('https://esm.sh/**', (route) =>
			route.fulfill({
				contentType: 'text/javascript',
				body: 'export * from "http://127.0.0.1:4178/_site/form-dropzone.js";',
			}),
		);
		await page.route('https://unpkg.com/**', (route) =>
			route.fulfill({
				contentType: 'text/javascript',
				body: 'export * from "http://127.0.0.1:4178/_site/define.js";',
			}),
		);
		await page.goto(`/_site/demo/${name}.html`);
		await expect(page.locator('form-dropzone').first()).toHaveClass(
			/form-dropzone--enhanced/,
		);
		await expect(page.locator('#microlighter-status')).toContainText(
			'could not load',
		);
		await expect(
			page.locator('tabbed-interface[data-demo-tabs]').first(),
		).toHaveAttribute('presentation', 'linear');
		const picker = page.locator('.demo input[type="file"]').first();
		await picker.focus();
		await expect(picker).toBeFocused();
		await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
		await page.keyboard.press(
			browserName === 'webkit' ? 'Alt+Shift+Tab' : 'Shift+Tab',
		);
		await expect(picker).toBeFocused();
		await picker.setInputFiles({
			name: 'report.pdf',
			mimeType: 'application/pdf',
			buffer: Buffer.from('synthetic report'),
		});
		expect(await picker.evaluate((input) => input.files[0].name)).toBe(
			'report.pdf',
		);
		if (name === 'index') {
			await expect(
				page.locator('[data-log-for="basic-file"]'),
			).toContainText('report.pdf');
			await expect(
				page.locator('#french-drop-messages .demo'),
			).toHaveAttribute('lang', 'fr');
			await expect(page.locator('#french-pdf')).toHaveAccessibleName(
				'Choisir un PDF',
			);
			await expect(
				page.locator('#french-drop-messages .form-dropzone__prompt'),
			).toContainText('Déposez');
			expect(modules.has('/_site/examples/selection.js')).toBe(true);
			expect(modules.has('/_site/demo/example-behaviors.js')).toBe(true);
		}
		expect(modules.has('/_site/form-dropzone.js')).toBe(true);
		expect(failures).toEqual([]);
		await page.setViewportSize({ width: 320, height: 800 });
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		).toBe(true);
	});
}

test('preserves a file selected before the behavior module arrives and initializes its log', async ({
	page,
}) => {
	let release;
	let requested;
	const gate = new Promise((resolve) => {
		release = resolve;
	});
	const blocked = new Promise((resolve) => {
		requested = resolve;
	});
	await page.route('https://cdn.jsdelivr.net/**', (route) => route.abort());
	await page.route('**/_site/examples/selection.js', async (route) => {
		requested();
		await gate;
		await route.continue();
	});
	try {
		await page.goto('/_site/demo/index.html', { waitUntil: 'commit' });
		await blocked;
		const picker = page.locator('#basic-file');
		const original = await picker.elementHandle();
		await picker.setInputFiles({
			name: 'before-mount.pdf',
			mimeType: 'application/pdf',
			buffer: Buffer.from('synthetic report'),
		});
		const log = page.locator('[data-log-for="basic-file"]');
		await expect(log).toContainText('No files');
		release();
		await expect(log).toContainText('before-mount.pdf');
		expect(
			await picker.evaluate((input, saved) => input === saved, original),
		).toBe(true);
		expect(await picker.evaluate((input) => input.files[0].name)).toBe(
			'before-mount.pdf',
		);
	} finally {
		release();
	}
});

test('staged markup keeps every native picker and French labels without JavaScript', async ({
	browser,
}) => {
	const context = await browser.newContext({
		javaScriptEnabled: false,
		viewport: { width: 320, height: 800 },
	});
	try {
		const page = await context.newPage();
		await page.goto('http://127.0.0.1:4178/_site/demo/index.html');
		await expect(page.locator('.demo input[type="file"]')).toHaveCount(9);
		for (const input of await page
			.locator('.demo input[type="file"]')
			.all()) {
			await expect(input).toBeVisible();
		}
		await expect(page.locator('#french-pdf')).toHaveAccessibleName(
			'Choisir un PDF',
		);
		await expect(
			page.getByRole('button', { name: 'Clear both selections' }),
		).toBeVisible();
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		).toBe(true);
	} finally {
		await context.close();
	}
});
