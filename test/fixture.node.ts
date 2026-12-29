import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
export async function samplePath() {
	return resolve("sample");
}

export async function editablePath() {
	return resolve("editable");
}

export async function emptyProjectPath() {
	return mkdtemp(join(tmpdir(), "projects-ui-init-"));
}

export async function readProjectFile(folder: string, name: string) {
	return readFile(join(folder, name), "utf8");
}

export async function removeProjectFolder(folder: string) {
	await rm(folder, { force: true, recursive: true });
}

export async function longProjectPath() {
	const folder = await mkdtemp(join(tmpdir(), "projects-ui-long-"));
	const base = await readFile(resolve("test/fixtures/sample-requirements.md"), "utf8");
	const guide = base.slice(base.indexOf("<!-- pi-roam-project-management:maintenance:start -->"));
	const table = [
		"# PRJ-009 长清单演示 · 项目总览",
		"",
		"| 需求编号 | 功能模块 | 功能点 | 功能描述 | 计划阶段 | 责任人 | 当前状态 | 备注 | 优先级 | 验收标准 | 需求来源 |",
		"| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
	];
	for (let n = 1; n <= 60; n++) {
		const id = String(n).padStart(3, "0");
		table.push(
			`| REQ-${id} | 订单管理 | 滚轮测试 ${n} | 用于验证滚轮纵向滚动。 | 一期 | Wayne | 待测试 |  | 中 | 可以滚动到第 ${n} 行。 | SRC-001 |`,
		);
	}
	await writeFile(join(folder, "Requirements.md"), `${table.join("\n")}\n\n${guide}`);
	return folder;
}
