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
	createProject,
	inspectParent,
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

it("creates a new PXX-name folder with the fixed guide, complete scaffold and one Git commit", async (t) => {
	await withGitIdentity(t);
	const parent = await tempDir(t);
	await writeFile(join(parent, "README.md"), "# 上级目录说明\n");
	assert.equal((await selectProject(parent)).state, "missing");
	assert.match((await selectProject(parent)).message, /新建项目/);
	assert.deepEqual(await inspectParent(parent), { parent, nextId: "P01", git: "new" });
	const result = await createProject(parent, "P07", "订单整理", true);
	const root = join(parent, "P07-订单整理");
	assert.equal(result.root, root);
	assert.match(result.commit, /^[a-f0-9]{40}$/);
	assert.deepEqual(result.skipped, []);
	assert.equal(await readFile(join(parent, "README.md"), "utf8"), "# 上级目录说明\n");
	const path = join(root, "Requirements.md");
	const text = await readFile(path, "utf8");
	assert.ok(text.startsWith("# P07 订单整理 · 项目总览\n"));
	assert.ok(hasGuide(text));
	assert.ok(text.endsWith(`${MAINTENANCE_GUIDE}\n`));
	assert.deepEqual(parseTable(text), { title: "P07 订单整理 · 项目总览", errors: [], rows: [] });
	for (const p of [
		".gitignore",
		"S01_产品定义/A01_客户资料/资料索引.md",
		"S02_工程研发/B02_源代码/.gitkeep",
		"S03_交付运维/C05_长期运维/.gitkeep",
	])
		assert.ok((await lstat(join(root, p))).isFile(), p);
	assert.equal(git(root, "rev-list", "--count", "HEAD"), "1");
	assert.equal(git(root, "log", "-1", "--format=%s"), "新建 P07 项目模板");
	assert.equal(git(root, "status", "--porcelain"), "");
	assert.ok(!git(root, "ls-files").split("\n").includes(".env"));
	assert.equal((await selectProject(root)).state, "ready");
	const { base } = await beginEdit(root);
	const row = ["REQ-001", "订单", "导入", "导入订单", "一期", "Wayne", "待确认", "", "中", "导入成功", "SRC-001"];
	await saveEdit(root, base, [row], "新增首条需求");
	const after = await readFile(path, "utf8");
	assert.deepEqual(parseTable(after).rows, [row]);
	assert.ok(after.endsWith(`${MAINTENANCE_GUIDE}\n`));
	assert.equal(git(root, "rev-list", "--count", "HEAD"), "2");
});

it("keeps PXX unique among sibling directories and validates id and folder names", async (t) => {
	const parent = await tempDir(t);
	await mkdir(join(parent, "P99_已有项目"));
	assert.equal((await inspectParent(parent)).nextId, "P01");
	const first = await createProject(parent, "p01", "订单管理", false);
	assert.equal(first.root, join(parent, "P01-订单管理"));
	assert.equal((await inspectParent(parent)).nextId, "P02");
	await assert.rejects(createProject(parent, "P01", "另一个名字", false), /已被同级目录 P01-订单管理 使用/);
	await assert.rejects(createProject(parent, "P99", "重复演示", false), /已被同级目录 P99_已有项目 使用/);
	await assert.rejects(createProject(parent, "PRJ-001", "旧编号", false), /P00 至 P99/);
	await assert.rejects(createProject(parent, "P100", "过长编号", false), /P00 至 P99/);
	await assert.rejects(createProject(parent, "P02", "非法/名称", false), /项目名称/);
	await assert.rejects(createProject(parent, "P02", "非法:名称", false), /项目名称/);
	await assert.rejects(createProject(parent, "P02", "   ", false), /项目名称/);
	assert.deepEqual((await readdir(parent)).sort(), ["P01-订单管理", "P99_已有项目"]);
	assert.equal((await createProject(parent, "P00", "起始编号", false)).root, join(parent, "P00-起始编号"));
});

it("refuses a nested new repository in a Git parent but can create plain files", async (t) => {
	const parent = await tempDir(t);
	git(parent, "init", "-q", "--initial-branch=main");
	git(parent, "config", "user.name", "Existing Repo");
	git(parent, "config", "user.email", "existing@example.com");
	await writeFile(join(parent, "other.txt"), "staged by another task\n");
	git(parent, "add", "other.txt");
	assert.equal((await inspectParent(parent)).git, "nested");
	await assert.rejects(createProject(parent, "P05", "嵌套目录", true), /其他 Git 仓库/);
	assert.ok(!(await readdir(parent)).includes("P05-嵌套目录"));
	const result = await createProject(parent, "P05", "嵌套目录", false);
	assert.equal(result.commit, "");
	const root = result.root;
	assert.ok((await lstat(join(root, "Requirements.md"))).isFile());
	assert.ok(!(await readdir(root)).includes(".git"));
	assert.match(git(parent, "status", "--porcelain"), /^A {2}other\.txt\n\?\? /);
	assert.equal((await selectProject(root)).state, "ready");
});

it("rolls back the new project folder when Git identity is missing", async (t) => {
	const parent = await tempDir(t);
	const home = await tempDir(t, "projects-empty-home-");
	const old = { home: process.env.HOME, xdg: process.env.XDG_CONFIG_HOME };
	process.env.HOME = home;
	process.env.XDG_CONFIG_HOME = join(home, ".config");
	try {
		await assert.rejects(createProject(parent, "P06", "无身份", true), /user\.name|用户名|Git/);
	} finally {
		process.env.HOME = old.home;
		if (old.xdg === undefined) delete process.env.XDG_CONFIG_HOME;
		else process.env.XDG_CONFIG_HOME = old.xdg;
	}
	assert.deepEqual(await readdir(parent), []);
});

it("appends the fixed guide to an existing clean requirements file as an explicit commit", async (t) => {
	const root = await tempDir(t);
	git(root, "init", "-q", "--initial-branch=main");
	git(root, "config", "user.name", "Guide Tester");
	git(root, "config", "user.email", "guide@example.com");
	const original = `${projectDocument("P02", "说明迁移").split(GUIDE_START)[0].trimEnd()}\n`;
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
	const doc = projectDocument("P00", "说明测试");
	assert.deepEqual(parseTable(doc).rows, []);
	assert.ok(hasGuide(doc));
	assert.throws(() => appendMaintenance(doc), /标记/);
	const older = doc
		.replace(GUIDE_START, "<!-- older.product:maintenance:start -->")
		.replace(GUIDE_END, "<!-- older.product:maintenance:end -->");
	assert.ok(hasGuide(older));
	assert.throws(() => appendMaintenance(older), /标记/);
});
