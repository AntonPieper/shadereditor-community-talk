'use strict';
// The published site (the FORMAT.md of shadereditor-community, version 1): which shaders there are.

/** `address` is the folder of the site. */
function site(address) {
	const base = address.replace(/\/*$/, '/');
	async function read(rel) {
		const r = await fetch(base + rel, { signal: AbortSignal.timeout(60000) });
		if (!r.ok) throw new Error(`${base}${rel}: ${r.status}`);
		return r.json();
	}
	const version1 = (j, rel) => { if (!j || j.version !== 1) throw new Error(`${base}${rel} is not of version 1`); return j; };
	const owners = new Map();
	return {
		/** Every shader: [{ id, name, line, author }]. One file, so that no build in between can tear it. */
		async shaders() {
			const { fields, shaders } = version1(await read('search.json'), 'search.json');
			return shaders.map(s => Object.fromEntries(['id', 'name', 'line', 'author'].map(f => [f, String(s[fields.indexOf(f)])])));
		},
		/** The ids that were renamed: [[old, new]]. */
		async moved() { return Object.entries(version1(await read('moved-ids.json'), 'moved-ids.json').moved); },
		/** The address of an author's repository. */
		repositoryOf(author) {
			if (!owners.has(author)) owners.set(author, read(`lists/by-${author}-1.json`).then(p => p.shaders[0].repository));
			return owners.get(author);
		},
		/** Where a visitor sees the shader. */
		linkTo: id => `${base}#${id.split('/').map(encodeURIComponent).join('/').replace(/[()]/g, c => (c === '(' ? '%28' : '%29'))}`,
	};
}

module.exports = { site };
