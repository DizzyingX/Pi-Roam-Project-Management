export const headers: readonly string[] = [
	"需求编号",
	"功能模块",
	"功能点",
	"功能描述",
	"计划阶段",
	"责任人",
	"当前状态",
	"备注",
	"优先级",
	"验收标准",
	"需求来源",
];

export type Row = readonly string[];
export type Change = { id: string; before?: Row; after?: Row; fields: number[]; kind: string };

// Keep line numbers intact, but don't treat example tables or headings as project data.
function markdownLines(text: string): string[] {
	let fence = "";
	let comment = false;
	return text
		.replace(/^\uFEFF/, "")
		.split(/\r\n?|\n/)
		.map((raw) => {
			const line = raw.trim();
			if (comment) {
				comment = !line.includes("-->");
				return "";
			}
			if (fence) {
				if (line.startsWith(fence) && /^(`+|~+)$/.test(line)) fence = "";
				return "";
			}
			if (line.startsWith("<!--")) {
				comment = !line.includes("-->");
				return "";
			}
			fence = /^(?:`{3,}|~{3,})/.exec(line)?.[0] ?? "";
			return fence ? "" : line;
		});
}

// Keep the literal field text for editing, including spacing and Markdown escapes.
function rawCells(line: string) {
	const fields: string[] = [];
	let start = 0,
		escaped = false;
	for (let i = 0; i < line.length; i++) {
		const char = line[i];
		if (char === "|" && !escaped) {
			fields.push(line.slice(start, i));
			start = i + 1;
		}
		escaped = char === "\\" && !escaped;
	}
	fields.push(line.slice(start));
	return fields;
}
function cells(line: string) {
	const fields = rawCells(line);
	if (line.startsWith("|")) fields.shift();
	if (fields.at(-1) === "") fields.pop();
	return fields.map((field) => field.trim().replaceAll("\\|", "|"));
}

type Layout = { first: number; columns: number[] };
/** Report source coordinates only to the patcher; display rows always use canonical order. */
export function parseTable(
	text: string,
	locate?: (layout: Layout) => void,
): { title: string; rows: Row[]; errors: string[] } {
	const lines = markdownLines(text);
	const title =
		lines
			.find((line) => /^#\s+/.test(line))
			?.replace(/^#\s+/, "")
			.replace(/\s+#+$/, "") ?? "";
	const errors: string[] = [];
	const rows: Row[] = [];
	const result = { title, rows, errors };
	if (!title) errors.push("缺少项目标题（# PXX 项目名称 · 项目总览）");

	const tables: number[] = [];
	for (let i = 1; i < lines.length; i++) {
		const line = lines[i];
		if (!line.includes("|") || !lines[i - 1].includes("|") || !line.includes("-")) continue;
		if (cells(line).every((cell) => /^:?-+:?$/.test(cell))) tables.push(i - 1);
	}
	if (tables.length !== 1) {
		errors.push(
			tables.length
				? `存在多个表格（第 ${tables.map((i) => i + 1).join("、")} 行），只能有一张总表`
				: "未找到 Markdown 表格，请检查表头和分隔行",
		);
		return result;
	}

	const start = tables[0];
	const names = cells(lines[start]);
	const columns = headers.map((name) => names.indexOf(name));
	if (names.length !== headers.length || columns.includes(-1)) {
		const missing = headers.filter((_, i) => columns[i] === -1);
		errors.push(`第 ${start + 1} 行：表头应为 11 列${missing.length ? `，缺少${missing.join("、")}` : ""}`);
	}
	if (cells(lines[start + 1]).length !== headers.length) errors.push(`第 ${start + 2} 行：分隔行应为 11 列`);
	if (errors.length) return result;

	locate?.({ first: start + 2, columns });
	const seen = new Map<string, number>();
	let ended = false;
	for (let i = start + 2; i < lines.length; i++) {
		const line = lines[i];
		if (!line.includes("|") && (ended || !/^REQ-?\d/.test(line))) {
			ended = true;
			continue;
		}
		const values = cells(line);
		if (ended) {
			if (values.length === headers.length || /^REQ-?\d/.test(values[columns[0]] ?? ""))
				errors.push(`第 ${i + 1} 行：需求行不在连续的总表中`);
			continue;
		}
		if (values.length !== headers.length) {
			errors.push(`第 ${i + 1} 行：应有 11 列，实际 ${values.length} 列，单元格内的竖线请写成 \\|`);
			continue;
		}
		const row = columns.map((column) => values[column]);
		// Only the unambiguous legacy spelling is accepted. Never infer an ID from row position or name.
		const id = row[0].replace(/^REQ(\d{3})$/, "REQ-$1");
		if (!/^REQ-\d{3}$/.test(id) || id === "REQ-000") {
			errors.push(`第 ${i + 1} 行：${id ? `需求编号 ${id} 格式错误，应为 REQ-001 至 REQ-999` : "缺少需求编号"}`);
		} else if (seen.has(id)) {
			errors.push(`第 ${i + 1} 行：需求编号 ${id} 与第 ${seen.get(id)} 行重复`);
		} else {
			seen.set(id, i + 1);
			row[0] = id;
			rows.push(row);
		}
	}
	return result;
}

const scopes = {
	all: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
	biz: [1, 2, 3, 9],
	plan: [4, 5, 6, 8],
};

/** In target order, followed by missing IDs in their original order. */
export function compare(before: readonly Row[], after: readonly Row[], filter: keyof typeof scopes = "all"): Change[] {
	const previous = new Map(before.map((row) => [row[0], row]));
	const changes: Change[] = [];
	const scope = scopes[filter];
	for (const row of after) {
		const id = row[0];
		const old = previous.get(id);
		if (!old) {
			changes.push({ id, after: row, fields: scope.filter((i) => row[i]), kind: "新增" });
			continue;
		}
		previous.delete(id);
		const withdrawn = old[6] !== "已撤回" && row[6] === "已撤回";
		const fields = scopes.all.filter((i) => (scope.includes(i) || (withdrawn && i === 6)) && old[i] !== row[i]);
		let kind = "未变";
		if (withdrawn) kind = "撤回";
		else if (fields.length) kind = fields.some((i) => scopes.biz.includes(i) || i === 10) ? "修改" : "进度";
		changes.push({ id, before: old, after: row, fields, kind });
	}
	for (const [id, row] of previous)
		changes.push({ id, before: row, fields: scope.filter((i) => row[i]), kind: "缺失" });
	return changes;
}

export function nextId(rows: readonly Row[]) {
	const n = rows.reduce((max, row) => Math.max(max, Number(row[0].slice(4))), 0) + 1;
	return n <= 999 ? `REQ-${String(n).padStart(3, "0")}` : "";
}
// Replace only the changed fields. Preserve comments, alignment, original header order,
// legacy IDs, Markdown links, unrelated rows, and the file's final newline.
export function patchTable(source: string, edits: readonly Row[]) {
	let layout: Layout | undefined;
	const { rows, errors } = parseTable(source, (l) => {
		layout = l;
	});
	if (errors.length || !layout) throw Error(errors.join("；") || "未找到需求清单");
	const { first, columns } = layout;
	const lines = source.split(/(\r\n|\n|\r)/);
	const eol = lines[1] || "\n";
	const seen = new Set<string>();
	for (const edit of edits) {
		if (edit.length !== headers.length || edit.some((v) => /[\r\n\0]/.test(v) || !v.isWellFormed()))
			throw Error("每项需求应有 11 列，单元格不能包含换行或无效字符");
		const id = edit[0];
		if (seen.has(id)) throw Error("重复的需求编号");
		seen.add(id);
		const values = edit.map((v) => v.trim());
		const i = rows.findIndex((r) => r[0] === id);
		const encoded = values.map((v) => v.replaceAll("|", "\\|"));
		if (i < 0) {
			if (!id || id !== nextId(rows) || !values[2]) throw Error("新增需求必须按顺序编号并填写功能点");
			const index = (first + rows.length) * 2;
			const row = `| ${headers.map((_, j) => encoded[columns.indexOf(j)]).join(" | ")} |`;
			if (index > lines.length) lines.push(eol, row);
			else lines.splice(index, 0, row, eol);
			rows.push(values);
			continue;
		}
		const index = (first + i) * 2;
		const raw = lines[index];
		// Find actual table dividers, not escaped pipes.
		const parts = rawCells(raw);
		const offset = raw.trimStart().startsWith("|") ? 1 : 0;
		for (let k = 1; k < headers.length; k++) {
			if (values[k] === rows[i][k]) continue;
			const j = columns[k] + offset;
			const old = parts[j];
			const left = old.match(/^\s*/)?.[0] ?? "";
			const right = old.trim() ? (old.match(/\s*$/)?.[0] ?? "") : " ";
			parts[j] = left + encoded[k] + right;
		}
		lines[index] = parts.join("|");
		rows[i] = values;
	}
	const next = lines.join("");
	if (next === source) throw Error("没有可提交的修改");
	const check = parseTable(next);
	if (check.errors.length || JSON.stringify(check.rows) !== JSON.stringify(rows))
		throw Error("请检查表格中的竖线、反斜线和空值，修改无法无损保存");
	return next;
}
