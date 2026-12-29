import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { projectRoot, readFileText, readHistory, readSnapshot } from "../src/repository.ts";

it("reads worktree and commits separately and confines previews", async (t) => {
	const root = await mkdtemp(join(tmpdir(), "projects-"));
	t.after(() => rm(root, { force: true, recursive: true }));
	const path = "S01_产品定义/说明.md";
	const git = (...args: string[]) =>
		execFileSync(
			"git",
			["-c", "user.name=Test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false", ...args],
			{ cwd: root },
		);
	await mkdir(join(root, "S01_产品定义"));
	await writeFile(join(root, "Requirements.md"), "old");
	await writeFile(join(root, path), "old");
	assert.equal(projectRoot(join(root, "S02_工程研发/B02_源代码/app")), root);
	assert.deepEqual(await readHistory(root), []);
	git("init", "-q");
	git("add", ".");
	git("commit", "-qm", "one");
	git("tag", "REV-001");
	await writeFile(join(root, path), "new");
	git("add", ".");
	git("commit", "-qm", "two");
	await writeFile(join(root, "Requirements.md"), "new");
	const [current, previous] = await readHistory(root);
	assert.deepEqual(current.parents, [previous.hash]);
	assert.deepEqual(previous.tags, ["REV-001"]);
	assert.equal((await readSnapshot(root)).requirements, "new");
	assert.deepEqual((await readSnapshot(root, previous.hash)).files, [path]);
	assert.equal(await readFileText(root, path, previous.hash), "old");
	assert.equal(await readFileText(root, path), "new");
	await symlink(join(root, "Requirements.md"), join(root, "S01_产品定义/link.md"));
	await assert.rejects(readFileText(root, "S01_产品定义/link.md"));
	await assert.rejects(readFileText(root, "S01_产品定义/../Requirements.md"));
	await assert.rejects(readSnapshot(root, "HEAD"));
	assert.equal((await readSnapshot(root)).requirements, "new");
});

import { relatedFiles } from "../src/repository.ts";

it("finds supporting evidence by whole IDs and skips unrelated files", async (t) => {
	const root = await mkdtemp(join(tmpdir(), "projects-"));
	t.after(() => rm(root, { force: true, recursive: true }));
	await mkdir(join(root, "S03_交付运维"));
	await writeFile(join(root, "Requirements.md"), "test");
	for (const [file, content] of [
		["测试.md", "复测 REQ-012。"],
		["旧测试.md", "REQ-0123"],
		["TST-003.txt", "复测结果"],
	])
		await writeFile(join(root, "S03_交付运维", file), content);
	const res = await relatedFiles(root, undefined, ["REQ-012", "TST-003"]);
	assert.equal(res.files.length, 2);
	assert.ok(!res.files.some((f) => f.includes("旧测试")));
});
