'use strict';
// One issue for each shader. Knows neither the host (github.js) nor where the site is (site.js).
//
// An issue is known by its number, which talk.json keeps. A run that ended between opening an issue and
// keeping its number loses nothing: the last line of every issue's text names its shader, and the next run
// reads all issues before it opens any. Only issues we opened count there; anybody can write such a line.

// What strangers wrote (a shader's sentence) is shown as they wrote it and does nothing: every sign that Markdown
// knows is escaped, and the ones that make a mention, a reference or a link are followed by a blank of no width.
const plain = text => text.replace(/[!-/:-@[-`{-~]/g, c => `\\${c}${'@#/:._-'.includes(c) ? '\u200b' : ''}`);

const titleOf = s => `${s.name} by ${s.author}`;

// What an issue shows of a shader, and how the gallery's groups become labels: one calm colour for all.
const LABELS = {
	touch: 'Reacts to touch',
	tilt: 'Reacts to tilting the phone',
	sound: 'Listens to the microphone',
	camera: 'Uses the camera',
	clock: 'Knows the time of day',
	phone: 'Reads the phone: battery, light, notifications',
	multipass: 'Draws in several passes',
	wallpaper: 'Made for the home screen',
};
const COLOUR = 'bfd4f2';
const PICTURE_WIDTH = 180;   // the pictures are 270 x 600; at 400 high the links below are still on a phone's first screen

/** Whether a label is one of ours, which GitHub spells in any case. */
const ownLabel = name => Object.hasOwn(LABELS, name.toLowerCase());

/** The labels of a shader: its groups, in the order of LABELS. */
const labelsOf = s => Object.keys(LABELS).filter(g => s.groups.includes(g));

/** An address for a link of Markdown and an attribute of HTML, or null when it is no address of the web. */
function href(address) {
	let u;
	try { u = new URL(address); } catch (e) { return null; }
	if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
	return u.href.replace(/[&()'<>"`\\\s]/g, c => (c === '&' ? '&amp;' : '%' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')));
}

/** Text for the alternative text of a picture: every sign but letters, digits and a blank is a character reference. */
const alt = text => text.replace(/[^\p{L}\p{N} ]/gu, c => `&#x${c.codePointAt(0).toString(16)};`);

/**
 * The text of a shader's issue: the picture, its sentence, where to run it, read it and take it, who made it under what
 * licence, and what a thumb up is. `login`: the account of its author, who then hears of comments; or null.
 */
function bodyOf(s, login) {
	const run = href(s.links.run), picture = s.links.picture && href(s.links.picture), code = s.links.code && href(s.links.code);
	const zip = s.links.zip && href(s.links.zip), repository = href(s.repository);
	const licence = /^[A-Za-z0-9.+-]{1,40}$/.test(s.licence) && s.licence !== 'other' ? `${s.licence} licence` : 'its own licence';
	const links = [run && `[Run it](${run})`, code && `[Code](${code})`, zip && `[Download](${zip})`].filter(Boolean).join(' \u00b7 ');
	return [
		picture && run && `<a href="${run}"><img src="${picture}" width="${PICTURE_WIDTH}" alt="${alt(s.name)}"></a>`,
		plain(s.line),
		links,
		`By ${repository ? `[${plain(s.author)}](${repository})` : plain(s.author)}${login ? ` (@${login})` : ''} \u00b7 ${licence}`,
		'A thumb up is a like; comments are welcome.',
		`<!-- shader:${encodeURIComponent(s.id)}${login ? ' named' : ''} -->`,
	].filter(Boolean).join('\n\n');
}

/** What the last line of an issue's text says: { id, named }, or null. */
function markOf(body) {
	const m = /(?:^|\n)<!-- shader:([^\s<>]+)( named)? -->\s*$/.exec(body);
	try { return m && { id: decodeURIComponent(m[1]), named: !!m[2] }; } catch (e) { return null; }
}

/**
 * Bring the issues to what the site lists, and read their counts. `numbers` is a Map id -> number, changed in place.
 * At most `atMost` issues are opened or edited. Throws when the site or the issues cannot be read: then nothing was written.
 * Returns { issues: Map number -> issue, opened, edited, waiting, refused, ended }; `ended` is the error that ended the writing.
 */
async function talk({ site, host, numbers, atMost, log }) {
	const shaders = await site.shaders(), moved = await site.moved();
	const issues = new Map((await host.list()).map(i => [i.number, i]));
	const report = { issues, opened: 0, edited: 0, waiting: 0, refused: 0, ended: null };

	// Gone is only what the host says is gone: a list read in pages can miss one while another is deleted.
	for (const [id, number] of numbers) {
		if (issues.has(number)) continue;
		const issue = await host.get(number);
		if (issue) issues.set(number, issue); else { numbers.delete(id); log(`the issue ${number} of ${id} is gone`); }
	}
	// Opened by a run that could not keep the number. The oldest, should there be two.
	const kept = new Set(numbers.values());
	for (const i of [...issues.values()].sort((a, b) => a.number - b.number)) {
		const mark = i.ours && !kept.has(i.number) && markOf(i.body);
		if (mark && !numbers.has(mark.id)) { numbers.set(mark.id, i.number); log(`the issue ${i.number} is that of ${mark.id}`); }
	}
	// A renamed shader takes its issue along.
	const listed = new Set(shaders.map(s => s.id));
	for (const [from, to] of moved) {
		if (!numbers.has(from) || numbers.has(to) || !listed.has(to)) continue;
		numbers.set(to, numbers.get(from)); numbers.delete(from);
	}

	const todo = [];
	for (const s of shaders) {
		const issue = issues.get(numbers.get(s.id));
		const wanted = labelsOf(s);
		if (!issue) { todo.push({ s, title: titleOf(s), body: bodyOf(s, null), wanted, others: [] }); continue; }
		// The author is named with the first comment and not before: naming sends a mail, and so does every comment after it.
		const mark = markOf(issue.body);
		const login = issue.comments > 0 || (mark && mark.named) ? host.loginOf(s.repository) : null;
		const title = titleOf(s), body = bodyOf(s, login);
		// The labels of the groups are ours; any other label somebody put on the issue stays.
		const own = issue.labels.filter(l => ownLabel(l)), others = issue.labels.filter(l => !ownLabel(l));
		const sameLabels = own.length === wanted.length && wanted.every(g => own.some(l => l.toLowerCase() === g));
		if (issue.title !== title || issue.body !== body || !sameLabels) todo.push({ s, title, body, number: issue.number, wanted, others });
	}
	todo.sort((a, b) => !a.number - !b.number);   // edits first: a new issue can wait for a night, a first comment should not
	let budget = atMost;
	const batch = () => todo.slice(0, budget);

	// A label that is needed and not found is made, with a short description. It is a write like the others; GitHub would make
	// one by itself when an issue names it, but in a colour of its own.
	const known = new Map();
	if (budget > 0 && todo.length) {
		for (const name of await host.labels()) known.set(name.toLowerCase(), name);
		const needed = new Set(batch().flatMap(t => t.wanted));
		for (const group of Object.keys(LABELS).filter(g => needed.has(g) && !known.has(g))) {
			if (budget < 1) break;
			try {
				await host.createLabel(group, LABELS[group], COLOUR);
				known.set(group, group);
			} catch (e) {
				log(`label ${group}: ${e.message}`);
				if (e.status !== 422) { report.ended = e; budget = 0; break; }
				known.set(group, group);   // there already: it was made since the list was read
			}
			budget--;
		}
	}
	for (const { s, title, body, number, wanted, others } of batch()) {
		const labels = [...others, ...wanted.filter(g => known.has(g)).map(g => known.get(g))];
		try {
			const issue = number ? await host.edit(number, title, body, labels) : await host.open(title, body, labels);
			issues.set(issue.number, issue);
			numbers.set(s.id, issue.number);
			if (number) report.edited++; else report.opened++;
		} catch (e) {
			log(`${s.id}: ${e.message}`);
			if (e.status !== 422) { report.ended = e; break; }   // not valid is this shader's own trouble; anything else is everybody's
			report.refused++;
		}
	}
	report.waiting = todo.length - report.opened - report.edited - report.refused;
	return report;
}

// ---------------------------------------------------------------- talk.json, one line for each shader, sorted

const readNumbers = text => new Map(Object.entries(JSON.parse(text).shaders).map(([id, r]) => [id, r.issue]));

function format(numbers, issues) {
	const lines = [...numbers].sort(([a], [b]) => (a < b ? -1 : 1)).map(([id, number]) => {
		const { url, likes, dislikes, comments } = issues.get(number);
		return `${JSON.stringify(id)}: ${JSON.stringify({ issue: number, talk: url, likes, dislikes, comments })}`;
	});
	return `{\n"version": 1,\n"shaders": {\n${lines.join(',\n')}${lines.length ? '\n' : ''}}\n}\n`;
}

module.exports = { talk, plain, bodyOf, labelsOf, markOf, readNumbers, format };
