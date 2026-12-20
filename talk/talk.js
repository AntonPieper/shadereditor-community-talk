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

/** The text of a shader's issue. `login`: the account of its author, who then hears of comments; or null. */
function bodyOf(s, link, login) {
	return [
		plain(s.line),
		`[See it run in the gallery](${link})`,
		'A thumb up here is a like, and comments are welcome.',
		`By ${s.author}${login ? ` (@${login})` : ''}.`,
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
		if (!issue) { todo.push({ s, title: titleOf(s), body: bodyOf(s, site.linkTo(s.id), null) }); continue; }
		// The author is named with the first comment and not before: naming sends a mail, and so does every comment after it.
		const mark = markOf(issue.body);
		const login = issue.comments > 0 || (mark && mark.named) ? host.loginOf(await site.repositoryOf(s.author)) : null;
		const title = titleOf(s), body = bodyOf(s, site.linkTo(s.id), login);
		if (issue.title !== title || issue.body !== body) todo.push({ s, title, body, number: issue.number });
	}
	todo.sort((a, b) => !a.number - !b.number);   // edits first: a new issue can wait for a night, a first comment should not
	for (const { s, title, body, number } of todo.slice(0, atMost)) {
		try {
			const issue = number ? await host.edit(number, title, body) : await host.open(title, body);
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

module.exports = { talk, plain, bodyOf, markOf, readNumbers, format };
