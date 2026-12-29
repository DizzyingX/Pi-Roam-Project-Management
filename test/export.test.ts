import assert from "node:assert/strict";
import { test } from "node:test";
import { strFromU8, unzipSync } from "fflate";
import { workbook } from "../src/export.ts";
import { timeline } from "../src/timeline.ts";

test("XLSX entries preserve strings and do not interpret formulas", () => {
	const archive = unzipSync(
		workbook({ title: "评审表", headers: ["需求编号", "功能点"], rows: [["REQ-001", "=1+1 <测试> &"]] }),
	);
	const xml = strFromU8(archive["xl/worksheets/sheet1.xml"]);
	assert.match(xml, /REQ-001/);
	assert.match(xml, /=1\+1 &lt;测试&gt; &amp;/);
	assert.doesNotMatch(xml, /<f>/);
	assert.match(xml, /autoFilter ref="A1:B2"/);
});
test("Git graph follows both parents across a merge", () => {
	const commit = (hash: string, parents: string[]) => ({ hash, parents, subject: "", date: "", tags: [] });
	const graph = timeline([
		commit("merge", ["main", "side"]),
		commit("side", ["root"]),
		commit("main", ["root"]),
		commit("root", []),
	]);
	assert.equal(graph[0].edges.length, 2);
	assert.equal(graph[1].lane, 1);
	assert.equal(graph[3].width, 1);
});
