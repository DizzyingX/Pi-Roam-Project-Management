import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it, type TestContext } from "node:test";
import { parseTable } from "../src/model.ts";
import { beginEdit, readHistory, saveEdit } from "../src/repository.ts";

async function fixture(t: TestContext) {
	const root = await mkdtemp(join(tmpdir(), "projects-edit-"));
	t.after(() => rm(root, { recursive: true, force: true }));
	const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trimEnd();
	const file = join(root, "Requirements.md");
	const text = await readFile(new URL("./fixtures/sample-requirements.md", import.meta.url), "utf8");
	await writeFile(file, text);
	await assert.rejects(beginEdit(root), /Git/);
	git("init", "-q");
	git("config", "user.name", "Editor");
	git("config", "user.email", "test@example.com");
	git("config", "commit.gpgsign", "false");
	git("config", "core.hooksPath", ".git/hooks");
	git("add", "Requirements.md");
	git("commit", "-qm", "initial");
	git("tag", "REV-001");
	const { base } = await beginEdit(root);
	const edits = parseTable(text)
		.rows.slice(0, 2)
		.map((row) => row.map((v, i) => (i === 7 ? "备注 | 已核实" : v)));
	return { root, base, text, file, edits, git };
}
it("one commit for multiple rows, no staged files swept in, latest is HEAD not tag", async (t) => {
	const { root, base, text, file, edits, git } = await fixture(t);
	await writeFile(join(root, "other"), "staged");
	git("add", "other");
	await assert.rejects(saveEdit(root, base, edits, "   "), /Git 提交说明/);
	assert.equal(await readFile(file, "utf8"), text);
	const hash = await saveEdit(root, base, edits, "更新两条需求");
	assert.equal(git("rev-parse", "HEAD"), hash);
	assert.equal(git("rev-list", "--count", "HEAD"), "2");
	assert.equal(git("diff", "--name-only", "HEAD^", "HEAD"), "Requirements.md");
	assert.equal(git("diff", "--cached", "--name-only"), "other");
	assert.equal(git("diff", "--name-only"), "");
	const log = await readHistory(root);
	assert.equal(log[0].hash, hash);
	assert.equal(log[0].subject, "更新两条需求");
	assert.deepEqual(log[1].tags, ["REV-001"]);
	assert.deepEqual(parseTable(await readFile(file, "utf8")).rows.slice(0, 2), edits);
	await assert.rejects(saveEdit(root, base, edits, "repeat"), /最新提交已变化/);
});
it("rejects external worktree and staged Requirements changes and branch changes", async (t) => {
	const { root, base, text, file, edits, git } = await fixture(t);
	await writeFile(file, `${text}\nexternal`);
	await assert.rejects(saveEdit(root, base, edits, "a"), /未提交/);
	assert.equal(await readFile(file, "utf8"), `${text}\nexternal`);
	git("add", "Requirements.md");
	await writeFile(file, text);
	await assert.rejects(beginEdit(root), /未提交/);
	git("restore", "--staged", "Requirements.md");
	git("switch", "-q", "-c", "other");
	await assert.rejects(saveEdit(root, base, edits, "b"), /分支/);
	assert.equal(git("rev-list", "--count", "HEAD"), "1");
});
it("failed Git commit restores original Requirements and allows retry", async (t) => {
	const { root, base, text, file, edits, git } = await fixture(t);
	const hook = join(root, ".git/hooks/pre-commit");
	await writeFile(hook, "#!/bin/sh\nexit 1\n", { mode: 0o755 });
	await assert.rejects(saveEdit(root, base, edits, "a"), /提交失败/);
	assert.equal(await readFile(file, "utf8"), text);
	assert.equal(git("status", "--short"), "");
	await rm(hook);
	await saveEdit(root, base, edits, "b");
	assert.equal(git("log", "-1", "--format=%s"), "b");
});

import { readRequirements, selectProject } from "../src/repository.ts";

it("recognizes historic README only when valid and never edits it", async (t) => {
	const { root, text, git, file, edits } = await fixture(t);
	git("mv", "Requirements.md", "README.md");
	git("commit", "-qm", "legacy project");
	const legacy = git("rev-parse", "HEAD");
	assert.deepEqual(await readRequirements(root), { text, legacy: true });
	await assert.rejects(beginEdit(root));
	await writeFile(file, "invalid");
	assert.equal((await readRequirements(root)).text, "invalid");
	assert.equal((await selectProject(root)).state, "invalid");
	await writeFile(file, text);
	await writeFile(join(root, "README.md"), "# introduction");
	git("add", ".");
	git("commit", "-qm", "migrate");
	const selected = await selectProject(root);
	assert.equal(selected.root, root);
	assert.equal(selected.state, "ready");
	assert.deepEqual(await readRequirements(root, legacy), { text, legacy: true });
	assert.deepEqual(await readRequirements(root, git("rev-parse", "HEAD")), { text, legacy: false });
	const { base } = await beginEdit(root);
	await saveEdit(root, base, edits, "更新备注");
	assert.equal(await readFile(join(root, "README.md"), "utf8"), "# introduction");
	await rm(file);
	await assert.rejects(readRequirements(root), /Requirements.md/);
});
