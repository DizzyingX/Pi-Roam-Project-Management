import { Button, IconButton, Input, Text } from "@earendil-works/elanor-react";
import {
	ArrowBackIcon,
	DownloadIcon,
	EditIcon,
	HistoryIcon,
	KeepIcon,
	Popover,
	RefreshIcon,
	UndoIcon,
	useAction,
	usePopup,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { EditBar, useDraft } from "./editor.tsx";
import { downloadExcel, printPdf, type Sheet } from "./export.ts";
import { hasGuide } from "./guide.ts";
import { headers, parseTable } from "./model.ts";
import css from "./projects.module.css";
import type { Access } from "./projects.tsx";
import type { Commit } from "./repository.ts";
import { displayRows, type Filters, Requirements, type Sort, useColumns } from "./requirements.tsx";
import { ScrollButtons } from "./scroll.tsx";
import { HistoryPanel, useSplit } from "./split.tsx";
import { timeline } from "./timeline.ts";

type Props = { pin?: () => void; held: Access; root: string; leave: () => void; editing?: (value: boolean) => void };
const short = (c: Commit) => [...c.tags, c.hash.slice(0, 8)].join(" · ");
function History({
	locked,
	commits,
	selected,
	pick,
	busy,
	error,
}: {
	locked: boolean;
	commits: Commit[];
	selected: string;
	pick: (id: string) => void;
	busy: boolean;
	error: string;
}) {
	const graph = useMemo(() => timeline(commits), [commits]);
	return (
		<div className={css.history}>
			<div className={css.node}>
				<svg aria-hidden="true" width="24" height="60" viewBox="0 0 24 60" preserveAspectRatio="none">
					<circle cx="10" cy="30" r="4" fill="none" stroke="currentColor" strokeWidth="1.5" />
					{commits.length > 0 && <path stroke="currentColor" strokeDasharray="2 2" d="M10 35 V60" />}
				</svg>
				<Button
					hierarchy="tertiary"
					disabled={locked}
					className={css.nodeLabel}
					aria-current={!selected ? "true" : undefined}
					onClick={() => pick("")}
				>
					当前工作区
				</Button>
			</div>
			{busy ? (
				<Text>读取中…</Text>
			) : error ? (
				<Text>{error}</Text>
			) : !commits.length ? (
				<Text>暂无 Git 提交</Text>
			) : (
				graph.map(({ commit: c, lane, edges, width }, i) => (
					<div key={c.hash} className={css.node}>
						<svg
							aria-hidden="true"
							width={width * 14 + 10}
							height="60"
							viewBox={`0 0 ${width * 14 + 10} 60`}
							preserveAspectRatio="none"
						>
							{edges.map(({ from, to }) => (
								<path
									key={`${from}-${to}`}
									d={`M${from * 14 + 10} 0 V30 C${from * 14 + 10} 45 ${to * 14 + 10} 45 ${to * 14 + 10} 60`}
									stroke="currentColor"
									fill="none"
									strokeWidth="1.25"
								/>
							))}
							{!c.parents.length && (
								<path d={`M${10 + lane * 14} 0 V30`} stroke="currentColor" strokeWidth="1.25" />
							)}
							<circle cx={10 + 14 * lane} cy={30} r={c.tags.length || i === 0 ? 4.5 : 3} fill="currentColor" />
						</svg>
						<Button
							hierarchy="tertiary"
							disabled={locked}
							className={css.nodeLabel}
							aria-current={c.hash === selected ? "true" : undefined}
							title={`${c.date} · ${c.hash} · ${c.subject}`}
							onClick={() => pick(c.hash)}
						>
							<span className={css.commit}>
								<span>{c.subject || "无标题"}</span>
								<span className={css.meta}>
									{i === 0 && <b>HEAD 最新</b>}
									<span>{short(c)}</span>
									<time>{c.date}</time>
								</span>
							</span>
						</Button>
					</div>
				))
			)}
			{commits.length === 200 && <Text>已显示最近 200 次提交</Text>}
		</div>
	);
}
function Export({ sheet }: { sheet: Sheet }) {
	const [error, setError] = useState("");
	function save(pdf: boolean) {
		setError("");
		try {
			if (pdf) printPdf(sheet);
			else downloadExcel(sheet);
		} catch (e) {
			setError(String(e));
		}
	}
	// Non-modal: opening must not change the drawer scrollbar or the trigger's hit area.
	return (
		<>
			<Popover.Root modal={false}>
				<Popover.Trigger
					render={
						<Button
							hierarchy="tertiary"
							density="compact"
							iconStart={<DownloadIcon />}
							className={css.exportButton}
							title="导出"
							aria-label="导出"
						/>
					}
				>
					<span className={css.actionText}>导出</span>
				</Popover.Trigger>
				<Popover.Portal>
					<Popover.Positioner align="end" sideOffset={4}>
						<Popover.Popup className={css.popup} aria-label="导出格式">
							<div className={css.choices}>
								<Popover.Close render={<Button hierarchy="tertiary" onClick={() => save(false)} />}>
									Excel
								</Popover.Close>
								<Popover.Close render={<Button hierarchy="tertiary" onClick={() => save(true)} />}>
									打印 / PDF
								</Popover.Close>
							</div>
						</Popover.Popup>
					</Popover.Positioner>
				</Popover.Portal>
			</Popover.Root>
			{error && <Text>{error}</Text>}
		</>
	);
}
function GuideButton({ held, root, onDone }: { held: Access; root: string; onDone: (hash: string) => void }) {
	const [message, setMessage] = useState("");
	const action = useAction(held.plain);
	const popup = usePopup();
	const pending = action.pending;
	const valid = !!message.trim();
	async function submit(e: { preventDefault: () => void }) {
		e.preventDefault();
		if (!valid || pending) return;
		const r = await action.run((ctx) => held.plain.addGuide({ root, message: message.trim() }, ctx));
		if (r.kind === "done") {
			popup.onOpenChange(false);
			onDone(r.value);
		}
	}
	return (
		<Popover.Root popup={popup} modal={false}>
			<Popover.Trigger render={<Button density="compact" hierarchy="secondary" disabled={pending} />}>
				补充维护说明
			</Popover.Trigger>
			<Popover.Portal>
				<Popover.Positioner align="end" sideOffset={5}>
					<Popover.Popup className={`${css.popup} ${css.savePanel}`} aria-label="补充维护说明">
						<form className={css.block} onSubmit={submit}>
							<strong>追加固定的维护说明</strong>
							<Text>只追加到 Requirements.md 的表格下方，并创建一次 Git 提交；不修改现有需求行。</Text>
							<Input
								aria-label="Git 提交说明"
								placeholder="Git 提交说明（必填）"
								required
								value={message}
								maxLength={500}
								disabled={pending}
								onChange={(e) => setMessage(e.currentTarget.value)}
							/>
							{action.error && (
								<div role="alert" className={css.notice}>
									{action.error}
								</div>
							)}
							<div className={css.bar}>
								<Popover.Close render={<Button type="button" hierarchy="tertiary" disabled={pending} />}>
									取消
								</Popover.Close>
								<Button type="submit" hierarchy="primary" pending={pending} disabled={!valid || pending}>
									补充并提交
								</Button>
							</div>
						</form>
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}
export function Board({ held, root, leave, editing, pin }: Props) {
	const [base, setBase] = useState(""),
		[notice, setNotice] = useState("");
	const grid = useRef<HTMLDivElement>(null);
	const previousScroll = useRef(0);
	const begin = useAction(held.plain);
	const split = useSplit();
	const columns = useColumns();
	const showHistory = split.open;
	const [logRefresh, setLogRefresh] = useState(0);
	const [rev, setRev] = useState(""),
		[refresh, setRefresh] = useState(0);
	const [log, setLog] = useState<Commit[]>([]),
		[logError, setLogError] = useState(""),
		[busy, setBusy] = useState(true);
	const [query, setQuery] = useState(""),
		[filters, setFilters] = useState<Filters>({}),
		[sort, setSort] = useState<Sort>();
	const [document, setDocument] = useState<{ key: string; text: string; error: string; legacy?: boolean }>();
	const { overlap } = useAction(held.plain);
	const key = JSON.stringify([rev, refresh]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: Refresh requests a fresh HEAD even in an already open history.
	useEffect(() => {
		if (!showHistory) return;
		let live = true;
		setBusy(true);
		setLogError("");
		void overlap((ctx) => held.plain.history({ root }, ctx)).then((r) => {
			if (!live) return;
			setBusy(false);
			setLog(r.kind === "done" ? r.value : []);
			if (r.kind === "failed") setLogError(r.error);
		});
		return () => {
			live = false;
		};
	}, [showHistory, root, held, overlap, logRefresh]);
	useEffect(() => {
		let live = true;
		void overlap((ctx) => held.plain.requirements({ root, rev: rev || undefined }, ctx)).then((res) => {
			if (live)
				setDocument(res.kind === "done" ? { key, ...res.value, error: "" } : { key, text: "", error: res.error });
		});
		return () => {
			live = false;
		};
	}, [root, held, overlap, rev, key]);
	const parsed = useMemo(() => (document && !document.error ? parseTable(document.text) : undefined), [document]);
	const draft = useDraft(parsed?.rows ?? [], grid);
	const rows = useMemo(() => displayRows(parsed?.rows ?? [], query, filters, sort), [parsed, query, filters, sort]);
	const title = parsed?.title || root.split("/").at(-1) || "项目总览";
	const commit = log.find((c) => c.hash === rev);
	const version = commit ? short(commit) : rev ? rev.slice(0, 8) : "工作区";
	function clear() {
		setQuery("");
		setFilters({});
	}
	function pick(id: string) {
		previousScroll.current = grid.current?.scrollLeft ?? previousScroll.current;
		setNotice("");

		setRev(id);
		setRefresh((n) => n + 1);
		clear();
		setSort(undefined);
	}
	const locked = !!base || begin.pending;
	const ready = document?.key === key;
	const valid = !!(ready && parsed && !parsed.errors.length);
	const missingGuide = !!(valid && document && !document.legacy && !rev && !hasGuide(document.text));
	useLayoutEffect(() => {
		if (valid && grid.current) grid.current.scrollLeft = previousScroll.current;
	}, [valid]);
	async function edit() {
		if (!valid || rev || document?.legacy || begin.pending) return;
		setNotice("");
		const res = await begin.run((ctx) => held.plain.beginEdit({ root }, ctx));
		if (res.kind === "failed") {
			setNotice(res.error);
			return;
		}
		if (res.kind !== "done") return;
		if (res.value.text !== document?.text) {
			setNotice("清单已有变化，请刷新后再编辑");
			return;
		}
		setBase(res.value.base);
	}
	useEffect(() => {
		if (!base || !editing) return;
		editing(true);
		return () => editing(false);
	}, [editing, base]);
	function finish(hash?: string) {
		draft.reset();
		setBase("");
		if (hash) {
			setLogRefresh((n) => n + 1);
			pick("");
			setNotice(`已提交 ${hash.slice(0, 8)}`);
		}
	}
	return (
		<div className={css.board}>
			<div className={css.projectHeader}>
				<IconButton
					hierarchy="tertiary"
					disabled={locked}
					density="compact"
					onClick={leave}
					aria-label="切换项目"
					title="切换项目"
				>
					<ArrowBackIcon />
				</IconButton>
				<h1 title={root}>{title.replace(/\s*·\s*项目总览$/, "")}</h1>
				{pin && valid && !rev && (
					<IconButton
						hierarchy="tertiary"
						density="compact"
						aria-label="添加到项目中心"
						title="添加到项目中心"
						onClick={pin}
					>
						<KeepIcon />
					</IconButton>
				)}
				<IconButton
					density="compact"
					hierarchy="tertiary"
					aria-label="刷新"
					title="刷新"
					disabled={locked}
					onClick={() => {
						setNotice("");
						previousScroll.current = grid.current?.scrollLeft ?? 0;
						setLogRefresh((n) => n + 1);
						setRefresh((n) => n + 1);
					}}
				>
					<RefreshIcon />
				</IconButton>
				{!showHistory && (
					<Button
						hierarchy="tertiary"
						density="compact"
						aria-label="Git 历史"
						aria-expanded={split.open}
						iconStart={<HistoryIcon />}
						onClick={split.toggle}
					>
						Git 历史
					</Button>
				)}
			</div>
			<div className={css.split} ref={split.panel}>
				<div className={css.sheet}>
					<div className={css.toolbar}>
						<strong className={css.listTitle}>需求清单</strong>
						{valid && (
							<>
								{base ? (
									<EditBar held={held} root={root} base={base} draft={draft} finish={finish} />
								) : (
									<>
										<span className={css.count}>
											{rows.length === parsed.rows.length
												? `${rows.length} 条`
												: `${rows.length} / ${parsed.rows.length}`}
										</span>
										<Input
											className={css.query}
											aria-label="搜索需求"
											placeholder="搜索需求"
											value={query}
											onChange={(e) => setQuery(e.currentTarget.value)}
										/>
										{(query || Object.keys(filters).length > 0) && (
											<Button density="compact" hierarchy="tertiary" onClick={clear}>
												清除筛选
											</Button>
										)}
										{!rev && !document?.legacy && (
											<Button
												hierarchy="tertiary"
												density="compact"
												pending={begin.pending}
												onClick={edit}
												aria-label="编辑"
												title="编辑"
												iconStart={<EditIcon />}
											>
												<span className={css.actionText}>编辑</span>
											</Button>
										)}
										<Export sheet={{ title: `${title} ${version}`, headers, rows }} />
									</>
								)}
								{columns.reordered && (
									<IconButton
										hierarchy="tertiary"
										density="compact"
										aria-label="恢复列顺序"
										title="恢复列顺序"
										onClick={columns.reset}
									>
										<UndoIcon />
									</IconButton>
								)}
								<ScrollButtons grid={grid} />
							</>
						)}
					</div>
					{ready && document?.legacy && !rev && (
						<div className={css.notice}>
							旧版 README.md 仅供浏览。请将清单改名为 Requirements.md 并提交后刷新。
						</div>
					)}
					{notice && <output className={css.notice}>{notice}</output>}
					{missingGuide && !base && (
						<div className={css.bar}>
							<span>清单尚无固定维护说明。</span>
							<GuideButton
								held={held}
								root={root}
								onDone={(hash) => {
									setLogRefresh((n) => n + 1);
									setRefresh((n) => n + 1);
									setNotice(`已补充维护说明 ${hash.slice(0, 8)}`);
								}}
							/>
						</div>
					)}

					{base && draft.missing && <div className={css.notice}>{draft.missing[0]} 请填写功能点</div>}
					{rev && (
						<div className={css.bar}>
							<b title={commit?.subject}>{version}</b>
							<Button hierarchy="tertiary" density="compact" onClick={() => pick("")}>
								回到当前
							</Button>
						</div>
					)}
					{!ready ? (
						<Text>读取中…</Text>
					) : !valid ? (
						<div className={css.block}>
							<Text>{document?.error || parsed?.errors.join("；")}</Text>
							<Button hierarchy="secondary" onClick={leave}>
								选择其他项目
							</Button>
							{document?.text && (
								<details>
									<summary>Requirements.md</summary>
									<pre className={css.body}>{document.text}</pre>
								</details>
							)}
						</div>
					) : (
						<>
							<Requirements
								columns={columns}
								draft={base ? draft : undefined}
								grid={grid}
								rows={rows}
								all={parsed.rows}
								filters={filters}
								setFilters={setFilters}
								sort={sort}
								onSort={setSort}
							/>
							{!rows.length && (!base || !draft.added.length) && (
								<Text>{parsed.rows.length ? "没有匹配记录" : "总表暂无需求"}</Text>
							)}
						</>
					)}
				</div>
				<HistoryPanel split={split}>
					<History locked={locked} commits={log} selected={rev} pick={pick} busy={busy} error={logError} />
				</HistoryPanel>
			</div>
		</div>
	);
}
