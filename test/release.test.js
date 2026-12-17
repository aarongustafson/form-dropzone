import { execFileSync } from 'node:child_process';
import {
	cpSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { it, expect } from 'vitest';

it('trims block-edge margins inside demo sections', () => {
	const styles = readFileSync('demo/demo-shell.css', 'utf8');
	expect(styles).toMatch(
		/\.demo-section(?:,\s*\.api-reference)?\s*\{[^}]*\bmargin-trim:\s*block;/,
	);
});

it('publishes the reflected configuration, read-only enhancement state, refresh, and drop outcome contract', () => {
	const manifest = JSON.parse(readFileSync('custom-elements.json', 'utf8'));
	const declaration = manifest.modules.find(
		(module) => module.path === 'form-dropzone.js',
	).declarations[0];
	for (const attribute of [
		'drop-label',
		'separator-label',
		'received-message',
		'rejected-type-message',
		'rejected-multiple-message',
		'preview-images',
	]) {
		expect(
			declaration.members.find((member) => member.attribute === attribute)
				?.reflects,
		).toBe(true);
	}
	expect(
		declaration.members.find((member) => member.name === 'enhanced'),
	).toMatchObject({
		readonly: true,
		type: { text: 'boolean' },
	});
	expect(
		declaration.members.find((member) => member.name === 'refresh')?.return
			.type.text,
	).toBe('boolean');
	expect(
		declaration.members.find((member) => member.name === 'isSupported')
			?.static,
	).toBe(true);
	expect(declaration.events).toMatchObject([
		{
			name: 'form-dropzone:drop',
			bubbles: true,
			composed: true,
			cancelable: false,
		},
	]);
});

it('documents native lang provenance and authored plural selection without inheriting component accessors', () => {
	const manifest = JSON.parse(readFileSync('custom-elements.json', 'utf8'));
	const declaration = manifest.modules
		.find((module) => module.path === 'form-dropzone.js')
		.declarations.find((entry) => entry.name === 'FormDropzoneElement');
	const language = declaration.attributes.find(
		(attribute) => attribute.name === 'lang',
	);
	expect(language).toMatchObject({
		type: { text: 'string' },
		inheritedFrom: { name: 'HTMLElement', package: 'global:' },
	});
	for (const behavior of [
		/Intl\.PluralRules/,
		/host.*ancestor.*shadow host/i,
		/empty.*missing.*runtime.default/i,
		/invalid.*logged.*authored other/i,
		/instance.*shared/i,
		/next drop/i,
		/refresh\(\).*does not/i,
		/does not fetch or translate/i,
	]) {
		expect(language.description).toMatch(behavior);
	}
	for (const member of declaration.members.filter(
		(entry) => entry.attribute,
	)) {
		expect(member.inheritedFrom).toBeUndefined();
		expect(
			declaration.attributes.find(
				(attribute) => attribute.name === member.attribute,
			).inheritedFrom,
		).toBeUndefined();
	}
});

it('rebuilds and stages every authored output and CDN registration during the version lifecycle without pushing', () => {
	const source = join(dirname(fileURLToPath(import.meta.url)), '..');
	const root = mkdtempSync(join(source, '.version-fixture-'));
	try {
		for (const file of [
			'scripts',
			'examples',
			'demo',
			'package.json',
			'.prettierrc',
			'index.js',
			'define.js',
			'form-dropzone.js',
			'custom-elements.json',
		]) {
			cpSync(join(source, file), join(root, file), { recursive: true });
		}
		writeFileSync(join(root, '.gitignore'), 'node_modules/\n');
		symlinkSync(
			join(source, 'node_modules'),
			join(root, 'node_modules'),
			'dir',
		);
		const git = (...args) =>
			execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
		git('init', '--quiet');
		git('config', 'user.name', 'Version fixture');
		git('config', 'user.email', 'fixture@example.invalid');
		const generated = [
			'demo/index.html',
			'demo/esm.html',
			'demo/unpkg.html',
			'demo/styles.css',
			'demo/example-behaviors.js',
			'examples/catalog.json',
		];
		for (const file of generated)
			writeFileSync(join(root, file), 'stale\n');
		git('add', '.');
		git('commit', '--quiet', '-m', 'Fixture baseline');
		const packageJSON = JSON.parse(
			readFileSync(join(source, 'package.json'), 'utf8'),
		);
		expect(packageJSON.scripts.version).toBe(
			'node scripts/update-demo-versions.js && node scripts/build-examples.js --stage && git add examples/esm/registration.html',
		);
		expect(packageJSON.scripts.postversion).toBe('git push --follow-tags');
		packageJSON.version = '9.8.7';
		writeFileSync(join(root, 'package.json'), JSON.stringify(packageJSON));
		execFileSync('npm', ['run', '--ignore-scripts', 'version'], {
			cwd: root,
			stdio: 'pipe',
		});
		const demo = readFileSync(join(root, 'demo/esm.html'), 'utf8');
		expect(demo.match(/form-dropzone@9\.8\.7\//g)).toHaveLength(2);
		expect(
			readFileSync(join(root, 'examples/esm/registration.html'), 'utf8'),
		).toContain('form-dropzone@9.8.7/');
		expect(
			git('diff', '--cached', '--name-only').split('\n').sort(),
		).toEqual([...generated, 'examples/esm/registration.html'].sort());
		expect(git('tag')).toBe('');
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});
