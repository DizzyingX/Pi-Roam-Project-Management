import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { compare, headers, parseTable, type Row } from "../src/model.ts";

const title = "PRJ-001 订单管理系统 · 项目总览";
const line = (row: Row) => `| ${row.join(" | ")} |`;
const divider = line(headers.map(() => "---"));
const table = (...body: string[]) => [`# ${title}`, "", line(headers), divider, ...body].join("\n");
const order = ["REQ-012", "订单管理", "订单导出", "导出所有订单", "一期", "", "待测试", "", "高", "103 条", "SRC-001"];
function edit(values: Record<number, string>): Row {
	return order.map((value, i) => values[i] ?? value);
}

test("project template is valid even without rows; real sample preserves empty cells", () => {
	const template = parseTable(readFileSync(new URL("./fixtures/template-requirements.md", import.meta.url), "utf8"));
	assert.deepEqual(template, { title: "PRJ-001 项目名称 · 项目总览", errors: [], rows: [] });
	const sample = parseTable(readFileSync(new URL("./fixtures/sample-requirements.md", import.meta.url), "utf8"));
	assert.deepEqual(sample.errors, []);
	assert.equal(sample.rows.length, 4);
	assert.equal(sample.rows[2][5], "");
	assert.equal(sample.rows[2][6], "已撤回");
	assert.equal(sample.rows[3][7], "");
});

test("canonicalizes header order, CRLF, alignment, legacy IDs and table escapes, retaining Markdown", () => {
	const link = "[复测](../测试/TST-001_复测.md#导出)";
	const row = edit({ 0: "REQ012", 3: "导出 A\\|B", 7: link });
	const input = [
		`\uFEFF# ${title} ###`,
		"",
		[...headers].reverse().join("|"),
		headers.map(() => ":---:").join(" | "),
		[...row].reverse().join("  |  "),
		"",
		"其他内容",
	].join("\r\n");
	assert.deepEqual(parseTable(input), { title, errors: [], rows: [edit({ 3: "导出 A|B", 7: link })] });
});

test("ignores fenced examples and block comments, rejects absent or multiple tables and absent title", () => {
	const example = table(line(order));
	const masked = ["````md", example, "```", example, "````", "~~~", example, "~~~", "<!--", example, "-->"].join("\n");
	assert.deepEqual(parseTable(`${masked}\n${table()}`), { title, errors: [], rows: [] });
	assert.match(parseTable(masked).errors.join(), /未找到/);
	assert.match(parseTable(`${example}\n\n|名称|说明|\n|---|---|`).errors.join(), /多个表格/);
	assert.match(parseTable(example.slice(example.indexOf("\n"))).errors.join(), /标题/);
});

test("reports bad header, divider, field count, missing, malformed and duplicate IDs at their source lines", () => {
	assert.match(parseTable(table().replace("优先级", "责任人")).errors.join(), /第 3 行.*优先级/);
	assert.match(parseTable(table().replace(divider, "|---|---|")).errors.join(), /第 4 行.*11/);
	const parsed = parseTable(
		table(
			line(order),
			line(edit({ 0: "REQ012" })),
			line(edit({ 0: "" })),
			line(edit({ 0: "REQ-0077" })),
			line(edit({ 0: "REQ-000" })),
			line(order.slice(0, 10)),
			line(edit({ 3: "A|B" })),
			"",
			line(edit({ 0: "REQ-019" })),
		),
	);
	assert.deepEqual(parsed.rows, [order]);
	assert.equal(parsed.errors.length, 7);
	assert.match(parsed.errors[0], /第 6 行.*REQ-012.*第 5 行.*重复/);
	assert.match(parsed.errors[1], /第 7 行.*缺少/);
	assert.match(parsed.errors[2], /第 8 行.*REQ-0077/);
	assert.match(parsed.errors[3], /第 9 行.*REQ-000/);
	assert.match(parsed.errors[4], /第 10 行.*10 列/);
	assert.match(parsed.errors[5], /第 11 行.*12 列/);
	assert.match(parsed.errors[6], /第 13 行.*连续/);
});

test("matches by ID, ignoring padding and reorder; additions and absences are distinct from withdrawal", () => {
	const other = edit({ 0: "REQ-013" });
	const missing = edit({ 0: "REQ-014" });
	const added = edit({ 0: "REQ-015", 6: "已撤回" });
	const after = parseTable(table(line(other), line(order).replaceAll("|", "   |   "), line(added))).rows;
	const delta = compare([order, other, missing], after, "biz");
	assert.deepEqual(
		delta.map(({ id, kind }) => [id, kind]),
		[
			["REQ-013", "未变"],
			["REQ-012", "未变"],
			["REQ-015", "新增"],
			["REQ-014", "缺失"],
		],
	);
	assert.deepEqual(delta[0].fields, []);
	assert.deepEqual(delta[2].fields, [1, 2, 3, 9]);
	assert.equal(delta[2].before, undefined);
	assert.equal(delta[3].after, undefined);
	assert.deepEqual(delta[3].before, missing);
});

test("scopes separate content from progress; source and remarks are all-only", () => {
	const changed = edit({
		1: "财务",
		2: "账单",
		3: "导出明细",
		4: "二期",
		5: "Wayne",
		6: "测试通过",
		7: "复测",
		8: "中",
		9: "103 行",
		10: "SRC-002",
	});
	const check = (row: Row, filter: "all" | "biz" | "plan", kind: string, fields: number[]) => {
		assert.deepEqual(compare([order], [row], filter), [{ id: order[0], before: order, after: row, kind, fields }]);
	};
	check(changed, "all", "修改", [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
	check(changed, "biz", "修改", [1, 2, 3, 9]);
	check(changed, "plan", "进度", [4, 5, 6, 8]);
	check(edit({ 6: "测试通过", 7: "通过" }), "all", "进度", [6, 7]);
	check(edit({ 7: "通过", 10: "SRC-003" }), "plan", "未变", []);
	check(edit({ 6: "已取消", 7: "取消", 10: "SRC-003" }), "biz", "未变", []);
	check(edit({ 6: "已撤回", 7: "客户撤回" }), "biz", "撤回", [6]);
	const withdrawn = edit({ 6: "已撤回" });
	assert.equal(compare([withdrawn], [withdrawn])[0].kind, "未变");
});

import { patchTable } from "../src/model.ts";

test("patching preserves bytes outside edited cells, including alternate header order and escaped pipes", () => {
	const body = edit({ 0: "REQ012", 3: "A\\|B", 7: "[详情](./说明.md)" });
	const source = [
		"\uFEFF# 需求",
		"",
		line([...headers].reverse()),
		divider,
		line([...body].reverse()),
		"",
		"<!-- 保留 -->",
		"",
	].join("\r\n");
	const { rows } = parseTable(source);
	const updated = patchTable(source, [rows[0].map((v, i) => (i === 2 ? "导出 A|B" : v))]);
	assert.equal(updated, source.replace("订单导出", "导出 A\\|B"));
	assert.throws(() => patchTable(source, rows), /没有可提交/);
	assert.throws(() => patchTable(source, [edit({ 2: "a\nb" })]), /换行/);
	assert.throws(() => patchTable(source, [edit({ 0: "REQ-999" })]), /按顺序/);
	const appended = patchTable(source, [edit({ 0: "REQ-013" })]);
	assert.deepEqual(parseTable(appended).rows, [rows[0], edit({ 0: "REQ-013" })]);
	assert.ok(appended.endsWith("\r\n\r\n<!-- 保留 -->\r\n"));
	const empty = patchTable(table(), [edit({ 0: "REQ-001" })]);
	assert.equal(empty, table(line(edit({ 0: "REQ-001" }))));
});
