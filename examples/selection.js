const initialText = new WeakMap();

export function mount(root) {
	const listeners = [];
	const timers = new Set();
	let disposed = false;
	const listen = (target, type, listener, options) => {
		if (!target) return;
		target.addEventListener(type, listener, options);
		listeners.push(() =>
			target.removeEventListener(type, listener, options),
		);
	};
	const defer = (callback) => {
		const timer = setTimeout(() => {
			timers.delete(timer);
			if (!disposed) callback();
		}, 0);
		timers.add(timer);
	};
	const find = (id) =>
		[...root.querySelectorAll('[id]')].find((node) => node.id === id);
	const emptyText = (node, text) => {
		if (!initialText.has(node)) initialText.set(node, text);
		return initialText.get(node);
	};

	for (const form of root.querySelectorAll('form')) {
		listen(form, 'submit', (event) => event.preventDefault());
	}
	for (const log of root.querySelectorAll('[data-log-for]')) {
		const input = find(log.dataset.logFor);
		const label = log.querySelector('strong');
		if (!input || !label) continue;
		const emptyMessage = emptyText(
			log,
			label.nextSibling.textContent.trim(),
		);
		const update = () => {
			const names = Array.from(input.files, (file) => file.name);
			log.replaceChildren(label, ` ${names.join(', ') || emptyMessage}`);
		};
		listen(input, 'change', update);
		update();
		const form = input.form;
		listen(form, 'reset', (event) => {
			defer(() => {
				if (!event.defaultPrevented && input.form === form) update();
			});
		});
	}
	for (const log of root.querySelectorAll('[data-drop-for]')) {
		const dropzone = find(log.dataset.dropFor);
		if (!dropzone) continue;
		const results = [...log.querySelectorAll('[data-outcome]')];
		const emptyMessages = results.map((result) =>
			emptyText(result, result.textContent),
		);
		let dropGeneration = 0;
		let outcomeGeneration = 0;
		listen(
			dropzone,
			'drop',
			() => {
				dropGeneration += 1;
			},
			true,
		);
		listen(dropzone, 'form-dropzone:drop', ({ detail }) => {
			outcomeGeneration = dropGeneration;
			for (const [index, result] of results.entries()) {
				result.textContent =
					detail[result.dataset.outcome]
						.map((file) => file.name)
						.join(', ') || emptyMessages[index];
			}
		});
		const input = dropzone.querySelector('input');
		const form = input.form;
		listen(form, 'reset', (event) => {
			const generation = dropGeneration;
			defer(() => {
				if (
					!event.defaultPrevented &&
					input.form === form &&
					outcomeGeneration <= generation
				) {
					results.forEach((result, index) => {
						result.textContent = emptyMessages[index];
					});
				}
			});
		});
	}
	return () => {
		disposed = true;
		for (const remove of listeners) remove();
		for (const timer of timers) clearTimeout(timer);
		timers.clear();
	};
}
