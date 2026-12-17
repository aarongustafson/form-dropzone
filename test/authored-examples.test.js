import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, expect, it, vi } from 'vitest';

const expectedIds = [
	'single-file-picker',
	'wrapping-label',
	'mixed-file-drop',
	'image-preview-grid',
	'english-drop-messages',
	'french-drop-messages',
	'shared-message-defaults',
	'styled-picker-previews',
	'esm-image-previews',
	'unpkg-pdf-picker',
];

afterEach(() => {
	document.body.replaceChildren();
	vi.useRealTimers();
});

it('compiles every existing example from native sources with deliberate adapter exclusions', async () => {
	const { buildExamples } = await import('../scripts/build-examples.js');
	const outputs = await buildExamples({ write: false });
	const catalog = JSON.parse(outputs.get('examples/catalog.json'));
	expect(catalog.examples.map(({ id }) => id)).toEqual(expectedIds);
	expect(catalog.component).toMatchObject({
		tagName: 'form-dropzone',
		registrationExport: './define.js',
	});
	expect(catalog.publicFiles).toEqual([
		'index.js',
		'define.js',
		'form-dropzone.js',
		'custom-elements.json',
	]);
	for (const example of catalog.examples) {
		const root = document.createElement('div');
		root.innerHTML = example.html;
		expect(root.querySelector('input[type="file"]')).not.toBeNull();
		for (const source of example.sources) {
			expect(source.code).not.toContain('<mark>');
			if (
				source.language === 'html' &&
				!source.file.includes('registration')
			) {
				const fragment = document.createElement('div');
				fragment.innerHTML = source.code;
				for (const input of fragment.querySelectorAll('input')) {
					const live = root.querySelector(`[name="${input.name}"]`);
					expect(live?.outerHTML).toBe(input.outerHTML);
				}
			}
		}
	}
	for (const [id, emphasized] of [
		['mixed-file-drop', ['accept=".pdf,text/plain,image/*"', 'multiple']],
		[
			'shared-message-defaults',
			[
				'data-form-dropzone-config',
				'"received-message"',
				'"one"',
				'"other"',
			],
		],
		['wrapping-label', ['<label>', '</label>']],
	]) {
		const example = catalog.examples.find((entry) => entry.id === id);
		const code = document.createElement('div');
		code.innerHTML = example.sources.find(
			(source) => source.language === 'html',
		).marked;
		const marks = [...code.querySelectorAll('mark')]
			.map((mark) => mark.textContent)
			.join('\n');
		for (const configuration of emphasized)
			expect(marks).toContain(configuration);
	}
	const excluded = catalog.examples.filter(
		(example) => example.storybook === false,
	);
	expect(excluded.map(({ id }) => id)).toEqual([
		'shared-message-defaults',
		'esm-image-previews',
		'unpkg-pdf-picker',
	]);
	const main = outputs.get('demo/index.html');
	for (const id of [
		'basic-picker',
		'accepted-file-types',
		'image-previews',
		'custom-messages',
		'shared-messages',
		'custom-styling',
		'api-reference',
	]) {
		expect(main).toContain(`id="${id}"`);
	}
	expect(main).toContain('lang="fr"');
	expect(main).toContain('Sélection');
	expect(main).not.toContain("document.querySelectorAll('form')");
});

it('mounts logs only inside the supplied root and disposes pending reset work and listeners', async () => {
	vi.useFakeTimers();
	const { mount } = await import('../examples/selection.js');
	const html = readFileSync(
		'examples/single-file-picker/example.html',
		'utf8',
	);
	const roots = [
		document.createElement('div'),
		document.createElement('div'),
	];
	for (const root of roots) {
		root.innerHTML = html;
		document.body.append(root);
	}
	const [first, second] = roots;
	const input = first.querySelector('input');
	Object.defineProperty(input, 'files', {
		configurable: true,
		value: [{ name: '<img src=x onerror=alert(1)>.pdf' }],
	});
	const cleanup = mount(first);
	expect(first.querySelector('[data-log-for]').textContent).toContain(
		'<img src=x',
	);
	expect(first.querySelector('[data-log-for] img')).toBeNull();
	expect(second.querySelector('[data-log-for]').textContent).toContain(
		'No files',
	);
	Object.defineProperty(input, 'files', {
		configurable: true,
		value: [{ name: 'later.pdf' }],
	});
	input.dispatchEvent(new Event('change'));
	expect(first.querySelector('[data-log-for]').textContent).toContain(
		'later.pdf',
	);
	const log = first.querySelector('[data-log-for]');
	const before = log.textContent;
	input.form.dispatchEvent(new Event('reset', { cancelable: true }));
	cleanup();
	Object.defineProperty(input, 'files', { configurable: true, value: [] });
	vi.runAllTimers();
	input.dispatchEvent(new Event('change'));
	expect(log.textContent).toBe(before);
	const dispose = mount(first);
	expect(log.textContent).toContain('No files');
	dispose();
});

it('keeps behavior modules and catalog in the published import closure without authoring inputs', async () => {
	const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
	expect(pkg.exports['./examples/catalog.json']).toBe(
		'./examples/catalog.json',
	);
	expect(pkg.files).toContain('examples/selection.js');
	expect(pkg.files).toContain('examples/catalog.json');
	expect(pkg.files).not.toContain('examples');
	const catalog = JSON.parse(readFileSync('examples/catalog.json', 'utf8'));
	for (const example of catalog.examples.filter(
		(entry) => entry.behaviorPath,
	)) {
		const moduleURL = pathToFileURL(
			resolve('demo', example.behaviorPath),
		).href;
		expect(
			typeof (await import(moduleURL))[example.live.behavior.export],
		).toBe('function');
	}
});
