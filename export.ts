import { strToU8, zipSync } from "fflate";
export type Sheet = { title: string; headers: readonly string[]; rows: readonly (readonly string[])[] };
const escapeText = (s: string) =>
	s
		// biome-ignore lint/suspicious/noControlCharactersInRegex: Strip invalid XML control characters.
		.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;");
const base = "http://schemas.openxmlformats.org/";
const ns = `${base}spreadsheetml/2006/main`;
const rel = `${base}officeDocument/2006/relationships`;
const rels = (kind: string, target: string) =>
	`<Relationships xmlns="${base}package/2006/relationships"><Relationship Id="rId1" Type="${rel}/${kind}" Target="${target}"/></Relationships>`;
// Inline strings (including leading =, +, @ or -) never become spreadsheet formulas.
export function workbook(s: Sheet) {
	const cols = s.headers
		.map(
			(h, i) =>
				`<col min="${i + 1}" max="${i + 1}" width="${/描述|标准|备注|来源|版本|内容|原值|新值/.test(h) ? 42 : 17}" customWidth="1"/>`,
		)
		.join("");
	const rows = [s.headers, ...s.rows]
		.map(
			(r, i) =>
				`<row r="${i + 1}">${r
					.map((v, j) => {
						if (v.length > 32767) throw new Error("单元格超过 Excel 长度限制");
						return `<c r="${String.fromCharCode(65 + j)}${i + 1}" t="inlineStr"><is><t xml:space="preserve">${escapeText(v)}</t></is></c>`;
					})
					.join("")}</row>`,
		)
		.join("");
	const parts = {
		"[Content_Types].xml": `<Types xmlns="${base}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
		"_rels/.rels": rels("officeDocument", "xl/workbook.xml"),
		"xl/workbook.xml": `<workbook xmlns="${ns}" xmlns:r="${rel}"><sheets><sheet name="${escapeText(s.title.replace(/[\\/?*:[\]]/g, "_").slice(-31))}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
		"xl/_rels/workbook.xml.rels": rels("worksheet", "worksheets/sheet1.xml"),
		"xl/worksheets/sheet1.xml": `<worksheet xmlns="${ns}"><sheetViews><sheetView workbookViewId="0"><pane xSplit="1" ySplit="1" topLeftCell="B2" state="frozen"/></sheetView></sheetViews><cols>${cols}</cols><sheetData>${rows}</sheetData><autoFilter ref="A1:${String.fromCharCode(64 + s.headers.length)}${s.rows.length + 1}"/></worksheet>`,
	};
	return zipSync(Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, strToU8(v)])));
}
export function downloadExcel(sheet: Sheet) {
	const a = document.createElement("a");
	const url = URL.createObjectURL(
		new Blob([new Uint8Array(workbook(sheet))], {
			type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
		}),
	);
	a.href = url;
	a.download = `${sheet.title.replace(/[\\/:*?"<>|]/g, "_")}.xlsx`;
	a.click();
	setTimeout(() => URL.revokeObjectURL(url), 30000);
}
// Compose a printable document with text nodes. Never inject user Markdown as HTML.
export function printPdf(sheet: Sheet) {
	const frame = document.createElement("iframe");
	frame.title = "打印项目总览";
	Object.assign(frame.style, {
		position: "fixed",
		left: "-200vw",
		top: "0",
		width: "1100px",
		height: "740px",
		border: "0",
	});
	document.body.append(frame);
	const win = frame.contentWindow,
		doc = frame.contentDocument;
	if (!win || !doc) {
		frame.remove();
		throw Error("此页面无法打开打印预览");
	}
	doc.title = sheet.title;
	const title = doc.createElement("h1");
	title.textContent = sheet.title;
	const table = doc.createElement("table");
	doc.body.append(title, table);
	const heading = table.createTHead().insertRow();
	for (const label of sheet.headers) {
		const cell = doc.createElement("th");
		cell.textContent = label;
		heading.append(cell);
	}
	const body = table.createTBody();
	for (const values of sheet.rows) {
		const line = body.insertRow();
		for (const value of values) line.insertCell().textContent = value;
	}
	const print = new (win as Window & typeof globalThis).CSSStyleSheet();
	print.replaceSync(
		`@page{size:A4 landscape;margin:10mm}body{font:11px/1.55 system-ui;color:#161616}table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{border:1px solid #ccc;text-align:left;vertical-align:top;padding:5px;overflow-wrap:anywhere;white-space:pre-wrap}tr{break-inside:avoid}th{background:#eee}th:nth-child(4),th:nth-last-child(2){width:17%}`,
	);
	doc.adoptedStyleSheets = [print];
	win.onafterprint = () => frame.remove();
	setTimeout(() => frame.remove(), 180000);
	win.focus();
	win.print();
}
