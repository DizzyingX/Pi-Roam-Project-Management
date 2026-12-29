import { it } from "node:test";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { Projects } from "../src/projects.tsx";

it("opens Projects in an owner page", async () => {
	const page = await componentPage({ as: "owner" });
	page.render(<Projects />);
	await page.loaded();
	await page.screen.findByText("项目中心");
	await page.loaded();
	await page.user.click(await page.screen.findByText("添加项目"));
	await page.user.click(await page.screen.findByText("打开目录"));
	await page.loaded();
});
it("rejects non-owners", async () => {
	const page = await componentPage({ as: "viewer" });
	page.render(<Projects />);
	await page.screen.findByText(/仅 Pi 所有者/);
});

import { Project } from "@earendil-works/pi-roam/v1/coding";
import { hasGuide } from "../src/guide.ts";
import { parseTable } from "../src/model.ts";
import {
	editablePath,
	emptyProjectPath,
	longProjectPath,
	readProjectFile,
	removeProjectFolder,
	samplePath,
} from "./fixture.node.ts";

it("opens a real local Coding project without Git and shows every field", async () => {
	const page = await componentPage({ as: "owner" });
	const workspace = await page.things.makeWorkspace({
		kind: Project.name,
		workspace: page.pi,
		name: "订单系统",
		input: { folder: await samplePath() },
		by: { kind: "person", person: page.person },
	});
	page.render(<Projects />);
	await page.user.click(await page.screen.findByText("添加项目"));
	await page.user.click(await page.screen.findByText("订单系统"));
	await page.screen.findByText("订单导出");
	await page.screen.findByText(/导出全部 103 条/);
	if (!page.screen.queryByRole("complementary", { name: "Git 历史" }))
		await page.user.click(page.screen.getByRole("button", { name: "Git 历史" }));
	await page.screen.findByText("暂无 Git 提交");
	await page.user.click(page.screen.getByText("当前工作区"));
	await page.screen.findByText("订单导出");
	await page.user.click(page.screen.getByRole("button", { name: "切换项目" }));
	await page.screen.findByText("sample");
	page.render(<div />);
	await page.loaded();
	page.render(<Projects />);
	await page.user.click(await page.screen.findByRole("button", { name: "移除 sample" }));
	await page.user.click(await page.screen.findByText("确认移除"));
	await page.screen.findByText(/暂无项目/);
	page.render(<Projects workspace={workspace} />);
	await page.screen.findByText("REQ-012");
});
it("scrolls all columns in a narrow pane and combines sorting with a status filter", async () => {
	const page = await componentPage({ as: "owner" });
	const workspace = await page.things.makeWorkspace({
		kind: Project.name,
		workspace: page.pi,
		name: "订单项目",
		input: { folder: await samplePath() },
		by: { kind: "person", person: page.person },
	});
	page.render(
		<div style={{ width: 350 }}>
			<Projects workspace={workspace} />
		</div>,
	);
	await page.screen.findByText("订单导出");
	await page.loaded();
	const table = page.screen.getByRole("table");
	const area = page.screen.getByLabelText("需求清单横向滚动区");
	assert.equal(table.querySelectorAll("th").length, 11);
	assert.equal(page.screen.queryByRole("complementary", { name: "Git 历史" }), null);
	const resize = page.screen.getByRole("separator", { name: "调整功能点列宽" });
	const before = table.querySelectorAll("th")[2].getBoundingClientRect().width;
	resize.focus();
	await page.user.keyboard("{ArrowRight}");
	assert.equal(table.querySelectorAll("th")[2].getBoundingClientRect().width, before + 16);
	await page.user.click(page.screen.getByRole("button", { name: "Git 历史" }));
	await page.screen.findByRole("complementary", { name: "Git 历史" });
	assert.equal(page.screen.getByRole("table"), table);
	await page.user.click(page.screen.getByRole("button", { name: "收起 Git 历史" }));
	assert.ok(area.scrollWidth > area.clientWidth);
	const first = table.querySelector("td")!;
	const x = first.getBoundingClientRect().left;
	await page.user.click(await page.screen.findByRole("button", { name: "向右滚动" }));
	assert.ok(area.scrollLeft > 0);
	assert.equal(first.getBoundingClientRect().left, x);
	const trigger = page.screen.getByRole("button", { name: "导出" });
	const box = trigger.getBoundingClientRect().toJSON();
	await page.user.click(trigger);
	await page.screen.findByText("Excel");
	assert.deepEqual(trigger.getBoundingClientRect().toJSON(), box);
	await page.user.click(trigger);
	const sort = page.screen.getByRole("button", { name: "按需求编号排序" });
	await page.user.click(sort);
	await page.user.click(sort);
	if (document.querySelector("tbody tr")?.getAttribute("data-row") !== "REQ-015") throw new Error("排序错误");
	await page.user.click(page.screen.getByRole("button", { name: "筛选当前状态" }));
	await page.user.click(await page.screen.findByRole("button", { name: "待测试" }));
	await page.loaded();
	if (document.querySelectorAll("tbody tr").length !== 1) throw new Error("筛选错误");
});

import assert from "node:assert/strict";

it("scrolls long tables vertically inside the table area while keeping the header visible", async () => {
	const page = await componentPage({ as: "owner" });
	const workspace = await page.things.makeWorkspace({
		kind: Project.name,
		workspace: page.pi,
		name: "长清单",
		input: { folder: await samplePath() },
		by: { kind: "person", person: page.person },
	});
	page.render(
		<div style={{ height: 200 }}>
			<Projects workspace={workspace} />
		</div>,
	);
	await page.screen.findByText("订单导出");
	await page.loaded();
	const area = page.screen.getByLabelText("需求清单横向滚动区");
	assert.ok(area.scrollHeight > area.clientHeight, "表格区域应产生纵向滚动");
	assert.equal(getComputedStyle(area).overflowY, "auto");
	const heading = page.screen.getByRole("button", { name: "按需求编号排序" });
	const top = heading.getBoundingClientRect().top;
	area.scrollTop = 40;
	assert.ok(area.scrollTop > 0, "表格区域应能上下滚动");
	await page.loaded();
	assert.equal(heading.getBoundingClientRect().top, top, "滚动时表头应保持可见");
});

it("moves the table with the mouse wheel inside a Coding side pane", async (t) => {
	const folder = await longProjectPath();
	t.after(() => removeProjectFolder(folder));
	const page = await componentPage({ as: "owner" });
	const workspace = await page.things.makeWorkspace({
		kind: Project.name,
		workspace: page.pi,
		name: "侧栏长清单",
		input: { folder },
		by: { kind: "person", person: page.person },
	});
	page.render(
		<div data-pane-body="" style={{ height: "calc(100dvh - 3rem)", overflow: "auto" }}>
			<div style={{ minHeight: "100%", display: "flex", flexDirection: "column" }}>
				<Projects workspace={workspace} />
			</div>
		</div>,
	);
	const first = await page.screen.findByText("滚轮测试 1");
	await page.loaded();
	const area = page.screen.getByLabelText("需求清单横向滚动区");
	const shell = area.closest("section")!;
	const board = shell.firstElementChild as HTMLElement;
	const boardWidth = board.getBoundingClientRect().width;
	const shellWidth = shell.getBoundingClientRect().width;
	assert.ok(Math.abs(boardWidth - shellWidth) < 2, `工作区应铺满面板宽度: board=${boardWidth}, shell=${shellWidth}`);
	assert.ok(area.scrollHeight > area.clientHeight, "侧栏中的表格区域应产生纵向滚动");
	await page.user.hover(first);
	await page.user.mouse.wheel(160);
	await page.loaded();
	assert.ok(area.scrollTop > 0, "滚轮应推动表格内容上下移动");
});

it("requires a Git subject, confirms discard, submits a new HEAD and keeps old snapshots read-only", async () => {
	const page = await componentPage({ as: "owner" });
	const workspace = await page.things.makeWorkspace({
		kind: Project.name,
		workspace: page.pi,
		name: "编辑样例",
		input: { folder: await editablePath() },
		by: { kind: "person", person: page.person },
	});
	page.render(<Projects workspace={workspace} />);
	const click = async (name: string) => page.user.click(await page.screen.findByRole("button", { name }));
	const header = await page.screen.findByRole("button", { name: "按责任人排序" });
	header.focus();
	await page.user.keyboard("{Alt>}{ArrowLeft}{/Alt}");
	assert.equal(document.querySelectorAll("th")[4].getAttribute("data-col"), "5");
	assert.equal(document.querySelectorAll("tbody tr")[0].querySelectorAll("td")[4].textContent, "Wayne");
	await click("编辑");
	assert.equal(document.querySelectorAll("tbody textarea,tbody input").length, 0);
	await click("REQ-015 功能点");
	await page.user.keyboard("x{Escape}");
	assert.equal(page.screen.getByRole("button", { name: "REQ-015 功能点" }).textContent, "空结果提示");
	await click("REQ-015 备注");
	await page.user.type(await page.screen.findByRole("textbox", { name: "REQ-015 备注" }), "取消测试");
	await click("取消");
	await click("确认放弃");
	await click("编辑");
	await click("REQ-015 责任人");
	await page.user.type(await page.screen.findByRole("textbox", { name: "REQ-015 责任人" }), "X");
	await click("REQ-015 当前状态");
	await click("开发中");
	await click("REQ-015 优先级");
	await click("高");
	await click("REQ-015 计划阶段");
	await click("二期");
	await click("REQ-015 备注");
	const notes = await page.screen.findByRole("textbox", { name: "REQ-015 备注" });
	assert.equal((notes as HTMLTextAreaElement).value, "");
	await page.user.type(notes, "新增记录");
	assert.equal(page.screen.queryByLabelText("Git 提交说明"), null);
	await click("保存");
	const save = (await page.screen.findByRole("button", { name: "保存并提交" })) as HTMLButtonElement;
	const message = page.screen.getByLabelText("Git 提交说明");
	await page.user.type(message, "  ");
	assert.ok(save.disabled);
	await page.user.type(message, "人工更新备注");
	assert.ok(!save.disabled);
	await page.user.click(save);
	await page.screen.findByText(/已提交 [0-9a-f]{8}/);
	await page.screen.findByText("新增记录");
	if (!page.screen.queryByRole("complementary", { name: "Git 历史" }))
		await page.user.click(page.screen.getByRole("button", { name: "Git 历史" }));
	await page.screen.findByText("人工更新备注");
	assert.equal(page.screen.getAllByRole("table").length, 1);
	assert.equal(document.querySelector('tr[data-row="REQ-015"] td[data-col="6"]')?.textContent, "开发中");
	assert.equal(document.querySelectorAll("th")[4].getAttribute("data-col"), "5");
	await click("恢复列顺序");
	assert.equal(document.querySelectorAll("th")[4].getAttribute("data-col"), "4");
	assert.equal(document.querySelector('tr[data-row="REQ-015"] td[data-col="5"]')?.textContent, "WayneX");
	const splitter = page.screen.getByRole("separator", { name: "调整 Git 历史宽度" });
	const oldWidth = splitter.getAttribute("aria-valuenow");
	splitter.focus();
	await page.user.keyboard("{ArrowRight}");
	assert.notEqual(splitter.getAttribute("aria-valuenow"), oldWidth);
	await page.screen.findByText(/HEAD 最新/);
	await page.user.click(page.screen.getByText("初版"));
	await page.screen.findByText("订单导出");
	assert.equal(page.screen.queryByRole("button", { name: "编辑" }), null);
	assert.equal(page.screen.queryByText("新增记录"), null);
	await click("回到当前");
	await page.screen.findByText("新增记录");
});

it("offers initialization for an empty directory and creates a valid table with the fixed guide", async (t) => {
	const folder = await emptyProjectPath();
	t.after(() => removeProjectFolder(folder));
	const page = await componentPage({ as: "owner" });
	const workspace = await page.things.makeWorkspace({
		kind: Project.name,
		workspace: page.pi,
		name: "空白项目",
		input: { folder },
		by: { kind: "person", person: page.person },
	});
	page.render(<Projects />);
	await page.user.click(await page.screen.findByText("添加项目"));
	await page.user.click(await page.screen.findByText("空白项目"));
	await page.screen.findByText("初始化项目");
	await page.user.type(await page.screen.findByLabelText("项目编号"), "PRJ-009");
	const git = page.screen.getByRole("checkbox");
	assert.equal(git.getAttribute("aria-checked"), "true");
	await page.user.click(git);
	await page.user.click(page.screen.getByRole("button", { name: "创建项目" }));
	await page.screen.findByText("总表暂无需求");
	const text = await readProjectFile(folder, "Requirements.md");
	assert.ok(hasGuide(text));
	assert.deepEqual(parseTable(text), {
		title: `PRJ-009 ${folder.split("/").at(-1)} · 项目总览`,
		errors: [],
		rows: [],
	});
	assert.ok(workspace);
});
