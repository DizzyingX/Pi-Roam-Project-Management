import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { lstat, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it, type TestContext } from "node:test";
import {
	appendMaintenance,
	GUIDE_END,
	GUIDE_START,
	hasGuide,
	MAINTENANCE_GUIDE,
	projectDocument,
} from "../src/guide.ts";
import { parseTable } from "../src/model.ts";
import {
	addMaintenanceGuide,
	beginEdit,
	initializeProject,
	readRequirements,
	saveEdit,
	selectProject,
} from "../src/repository.ts";

async function withGitIdentity(t: TestContext) {
	const home = await mkdtemp(join(tmpdir(), "projects-home-"));
	const old = { home: process.env.HOME, xdg: process.env.XDG_CONFIG_HOME };
	await writeFile(join(home, ".gitconfig"), "[user]\n\tname = Init Tester\n\temail = init@example.com\n");
	process.env.HOME = home;
	process.env.XDG_CONFIG_HOME = join(home, ".config");
	t.after(async () => {
		process.env.HOME = old.home;
		if (old.xdg === undefined) delete process.env.XDG_CONFIG_HOME;
		else process.env.XDG_CONFIG_HOME = old.xdg;
		await rm(home, { recursive: true, force: true });
	});
}
async function tempDir(t: TestContext, prefix = "projects-init-") {
	const root = await mkdtemp(join(tmpdir(), prefix));
	t.after(() => rm(root, { recursive: true, force: true }));
	return root;
}
function git(root: string, ...args: string[]) {
	return execFileSync("git", args, { cwd: root, encoding: "utf8" }).trimEnd();
}

it("initializes a fresh directory with the fixed guide, complete scaffold and one Git commit", async (t) => {
	await withGitIdentity(t);
	const root = await tempDir(t);
	assert.equal((await selectProject(root)).state, "initialize");
	const result = await initializeProject(root, "PRJ-007", "订单整理", true);
	assert.match(result.commit, /^[a-f0-9]{40}$/);
	assert.deepEqual(result.skipped, []);
	const path = join(root, "Requirements.md");
	const text = await readFile(path, "utf8");
	assert.ok(text.startsWith("# PRJ-007 订单整理 · 项目总览\n"));
	assert.ok(hasGuide(text));
	assert.ok(text.endsWith(`${MAINTENANCE_GUIDE}\n`));
	assert.deepEqual(parseTable(text), { title: "PRJ-007 订单整理 · 项目总览", errors: [], rows: [] });
	for (const p of [
		".gitignore",
		"S01_产品定义/A01_客户资料/资料索引.md",
		"S02_工程研发/B02_源代码/.gitkeep",
		"S03_交付运维/C05_长期运维/.gitkeep",
	])
		assert.ok((await lstat(join(root, p))).isFile(), p);
	assert.equal(git(root, "rev-list", "--count", "HEAD"), "1");
	assert.equal(git(root, "log", "-1", "--format=%s"), "初始化 PRJ-007 项目模板");
	assert.equal(git(root, "status", "--porcelain"), "");
	assert.ok(!git(root, "ls-files").split("\n").includes(".env"));
	const { base } = await beginEdit(root);
	const row = ["REQ-001", "订单", "导入", "导入订单", "一期", "Wayne", "待确认", "", "中", "导入成功", "SRC-001"];
	await saveEdit(root, base, [row], "新增首条需求");
	const after = await readFile(path, "utf8");
	assert.deepEqual(parseTable(after).rows, [row]);
	assert.ok(after.endsWith(`${MAINTENANCE_GUIDE}\n`));
	assert.equal(git(root, "rev-list", "--count", "HEAD"), "2");
	await assert.rejects(initializeProject(root, "PRJ-008", "重复初始化", false), /已有需求清单/);
});

it("creates only missing files without Git and preserves existing content", async (t) => {
	const root = await tempDir(t);
	await mkdir(join(root, "S01_产品定义/A03_开发文档"), { recursive: true });
	const existing = join(root, "S01_产品定义/A03_开发文档/PRD.md");
	await writeFile(existing, "# 已有 PRD\n");
	await writeFile(join(root, "README.md"), "# 已有说明\n");
	const result = await initializeProject(root, "PRJ-003", "保留已有", false);
	assert.equal(result.commit, "");
	assert.deepEqual(result.skipped, ["S01_产品定义/A03_开发文档/PRD.md"]);
	assert.equal(await readFile(existing, "utf8"), "# 已有 PRD\n");
	assert.equal(await readFile(join(root, "README.md"), "utf8"), "# 已有说明\n");
	assert.ok(!(await readdir(root)).includes(".git"));
	assert.ok(hasGuide(await readFile(join(root, "Requirements.md"), "utf8")));
	assert.equal((await selectProject(root)).state, "ready");
	await assert.rejects(beginEdit(root), /初始化 Git/);
});

it("commits only new scaffold paths in an existing repository, keeping other staged work", async (t) => {
	const root = await tempDir(t);
	git(root, "init", "-q", "--initial-branch=main");
	git(root, "config", "user.name", "Existing Repo");
	git(root, "config", "user.email", "existing@example.com");
	await writeFile(join(root, "other.txt"), "staged by another task\n");
	git(root, "add", "other.txt");
	const result = await initializeProject(root, "PRJ-004", "已有仓库", true);
	assert.equal(git(root, "rev-parse", "HEAD"), result.commit);
	assert.equal(git(root, "rev-list", "--count", "HEAD"), "1");
	assert.ok(!git(root, "ls-tree", "-r", "--name-only", "HEAD").split("\n").includes("other.txt"));
	assert.equal(git(root, "status", "--porcelain"), "A  other.txt");
	assert.equal(git(root, "diff", "--cached", "--name-only"), "other.txt");
});

it("refuses a nested repository with Git but can still create plain files", async (t) => {
	const outer = await tempDir(t);
	git(outer, "init", "-q", "--initial-branch=main");
	const root = join(outer, "nested-project");
	await mkdir(root);
	const choice = await selectProject(root);
	assert.equal(choice.state, "initialize");
	assert.equal(choice.git, "nested");
	await assert.rejects(initializeProject(root, "PRJ-005", "嵌套目录", true), /其他 Git 仓库/);
	assert.deepEqual(await readdir(root), []);
	assert.equal((await initializeProject(root, "PRJ-005", "嵌套目录", false)).commit, "");
	assert.ok((await lstat(join(root, "Requirements.md"))).isFile());
	assert.ok(!(await readdir(root)).includes(".git"));
});

it("rolls back files, directories and the new repository when Git identity is missing", async (t) => {
	const root = await tempDir(t);
	const home = await tempDir(t, "projects-empty-home-");
	const old = { home: process.env.HOME, xdg: process.env.XDG_CONFIG_HOME };
	process.env.HOME = home;
	process.env.XDG_CONFIG_HOME = join(home, ".config");
	try {
		await assert.rejects(initializeProject(root, "PRJ-006", "无身份", true), /user\.name|用户名|Git/);
	} finally {
		process.env.HOME = old.home;
		if (old.xdg === undefined) delete process.env.XDG_CONFIG_HOME;
		else process.env.XDG_CONFIG_HOME = old.xdg;
	}
	assert.deepEqual(await readdir(root), []);
});

it("appends the fixed guide to an existing clean requirements file as an explicit commit", async (t) => {
	const root = await tempDir(t);
	git(root, "init", "-q", "--initial-branch=main");
	git(root, "config", "user.name", "Guide Tester");
	git(root, "config", "user.email", "guide@example.com");
	const original = `${projectDocument("PRJ-002", "说明迁移").split(GUIDE_START)[0].trimEnd()}\n`;
	await writeFile(join(root, "Requirements.md"), original);
	git(root, "add", "Requirements.md");
	git(root, "commit", "-qm", "initial");
	await assert.rejects(addMaintenanceGuide(root, "   "), /Git 提交说明/);
	const hash = await addMaintenanceGuide(root, "补充固定维护说明");
	assert.equal(git(root, "rev-parse", "HEAD"), hash);
	assert.equal(git(root, "rev-list", "--count", "HEAD"), "2");
	const next = await readFile(join(root, "Requirements.md"), "utf8");
	assert.ok(hasGuide(next));
	assert.ok(next.startsWith(original.trimEnd()));
	assert.ok(next.endsWith(`${MAINTENANCE_GUIDE}\n`));
	await assert.rejects(addMaintenanceGuide(root, "重复"), /已有维护说明标记/);
	assert.deepEqual(await readRequirements(root), { text: next, legacy: false });
});

it("guide helpers keep the single table valid and refuse duplicate markers", () => {
	const doc = projectDocument("PRJ-001", "说明测试");
	assert.deepEqual(parseTable(doc).rows, []);
	assert.ok(hasGuide(doc));
	assert.throws(() => appendMaintenance(doc), /标记/);
	const older = doc
		.replace(GUIDE_START, "<!-- older.product:maintenance:start -->")
		.replace(GUIDE_END, "<!-- older.product:maintenance:end -->");
	assert.ok(hasGuide(older));
	assert.throws(() => appendMaintenance(older), /标记/);
});
