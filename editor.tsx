import { Button, Input } from "@earendil-works/elanor-react";
import { AddIcon, CheckIcon, ExpandMoreIcon, Popover, useAction, usePopup } from "@earendil-works/pi-roam/v1/web";
import { type KeyboardEvent, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { headers, nextId, type Row } from "./model.ts";
import css from "./projects.module.css";
import type { Access } from "./projects.tsx";
import type { ScrollTarget } from "./scroll.tsx";

const options: Record<number, string[]> = {
	4: ["待规划", "一期", "二期", "三期"],
	6: [
		"待澄清",
		"待评审",
		"待确认",
		"已确认",
		"待开发",
		"开发中",
		"待测试",
		"测试失败",
		"修复中",
		"待复测",
		"测试通过",
		"待验收",
		"已验收",
		"已撤回",
	],
	8: ["高", "中", "低"],
};
export const isChoice = (column: number) => Object.hasOwn(options, column);
function tone(k: number, v: string) {
	if (k === 4) return v === "待规划" ? "gray" : v === "一期" ? "blue" : v === "二期" ? "purple" : "teal";
	if (["高", "测试失败"].includes(v)) return "red";
	if (["待测试", "待复测", "待验收", "中", "修复中"].includes(v)) return "orange";
	if (["测试通过", "已验收", "已确认"].includes(v)) return "green";
	if (["待开发", "开发中", "待确认"].includes(v)) return "blue";
	return "gray";
}
export function Label({ column, value }: { column: number; value: string }) {
	return value && isChoice(column) ? (
		<span className={css.chip} data-tone={tone(column, value)}>
			{value}
		</span>
	) : (
		value
	);
}
export function useDraft(all: Row[], grid: ScrollTarget) {
	const [changes, setChanges] = useState<Map<string, Row>>(() => new Map());
	const [added, setAdded] = useState<Row[]>([]);
	const original = useMemo(() => new Map(all.map((row) => [row[0], row])), [all]);
	const change = useCallback(
		(id: string, column: number, value: string) => {
			setChanges((old) => {
				const prev = original.get(id);
				const data = old.get(id) ?? prev;
				if (!data) return old;
				const row = data.slice();
				row[column] = value;
				const next = new Map(old);
				if (prev && row.every((v, i) => v === prev[i])) next.delete(id);
				else next.set(id, row);
				return next;
			});
		},
		[original],
	);
	const dirty = changes.size > 0;
	useEffect(() => {
		if (!dirty) return;
		const warn = (e: BeforeUnloadEvent) => {
			e.preventDefault();
			e.returnValue = true;
		};
		window.addEventListener("beforeunload", warn);
		return () => window.removeEventListener("beforeunload", warn);
	}, [dirty]);
	const id = nextId([...all, ...added]);
	function add() {
		if (!id) return;
		const row = headers.map((_, i) => (i === 0 ? id : ""));
		setChanges((old) => new Map(old).set(id, row));
		setAdded([...added, row]);
		requestAnimationFrame(() => {
			const el = grid.current?.querySelector<HTMLButtonElement>(`[data-row="${id}"] td[data-col="2"] button`);
			el?.scrollIntoView({ block: "nearest", inline: "nearest" });
			el?.click();
		});
	}
	function undo() {
		const last = added.at(-1);
		if (!last) return;
		setAdded(added.slice(0, -1));
		const next = new Map(changes);
		next.delete(last[0]);
		setChanges(next);
	}
	// Only recalculate the option lists when a single-select value changes.
	const customPhase = JSON.stringify([...new Set(Array.from(changes.values(), (r) => r[4]).filter(Boolean))]);
	const choices = useMemo(() => {
		const list: Record<number, string[]> = {};
		for (const [key, defaults] of Object.entries(options)) {
			const k = Number(key);
			list[k] = Array.from(
				new Set(
					[...defaults, ...all.map((row) => row[k]), ...(k === 4 ? JSON.parse(customPhase) : [])].filter(Boolean),
				),
			);
		}
		return list;
	}, [all, customPhase]);
	const missing = added.find((r) => !changes.get(r[0])?.[2].trim());
	return {
		grid,
		add,
		id,
		undo,
		missing,
		added,
		change,
		changes,
		choices,
		reset() {
			setAdded([]);
			setChanges(new Map());
		},
	};
}
export type Draft = ReturnType<typeof useDraft>;
export function EditBar({
	held,
	root,
	base,
	draft,
	finish,
}: {
	held: Access;
	root: string;
	base: string;
	draft: Draft;
	finish: (hash?: string) => void;
}) {
	const [message, setMessage] = useState("");
	const action = useAction(held.plain);
	const savePopup = usePopup(),
		cancelPopup = usePopup();
	const { changes, missing } = draft;
	const pending = action.pending;
	useLayoutEffect(() => {
		if (!pending) return;
		const el = draft.grid.current;
		if (!el) return;
		el.inert = true;
		return () => {
			el.inert = false;
		};
	}, [pending, draft.grid]);
	const valid = changes.size > 0 && message.trim() && !missing;
	async function save() {
		if (!valid || pending) return;
		const result = await action.run((ctx) =>
			held.plain.saveEdit(
				{ root, base, message: message.trim(), edits: [...changes.values()].map((r) => r.slice()) },
				ctx,
			),
		);
		if (result.kind === "done") finish(result.value);
	}
	return (
		<>
			<Button
				density="compact"
				hierarchy="tertiary"
				disabled={pending || !draft.id}
				iconStart={<AddIcon />}
				onClick={draft.add}
			>
				新增需求
			</Button>
			{!!draft.added.length && (
				<Button density="compact" hierarchy="tertiary" disabled={pending} onClick={draft.undo}>
					撤销新增
				</Button>
			)}
			<span className={css.count}>{changes.size ? `${changes.size} 项修改` : "编辑中"}</span>
			{!changes.size ? (
				<Button density="compact" hierarchy="tertiary" onClick={() => finish()}>
					取消
				</Button>
			) : (
				<Popover.Root popup={cancelPopup} modal={false}>
					<Popover.Trigger render={<Button density="compact" hierarchy="tertiary" disabled={pending} />}>
						取消
					</Popover.Trigger>
					<Popover.Portal>
						<Popover.Positioner align="end" sideOffset={5}>
							<Popover.Popup className={css.popup}>
								<div className={css.block}>
									放弃 {changes.size} 项未提交的修改？
									<div className={css.bar}>
										<Popover.Close render={<Button hierarchy="tertiary" />}>继续编辑</Popover.Close>
										<Button hierarchy="secondary" onClick={() => finish()}>
											确认放弃
										</Button>
									</div>
								</div>
							</Popover.Popup>
						</Popover.Positioner>
					</Popover.Portal>
				</Popover.Root>
			)}
			<Popover.Root popup={savePopup} modal={false}>
				<Popover.Trigger
					render={
						<Button density="compact" hierarchy="primary" disabled={!changes.size || !!missing || pending} />
					}
				>
					保存
				</Popover.Trigger>
				<Popover.Portal>
					<Popover.Positioner align="end" sideOffset={6}>
						<Popover.Popup className={`${css.popup} ${css.savePanel}`} aria-label="提交需求修改">
							<form
								className={css.block}
								onSubmit={(e) => {
									e.preventDefault();
									void save();
								}}
							>
								<strong>提交 {changes.size} 项修改</strong>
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
										继续编辑
									</Popover.Close>
									<Button type="submit" hierarchy="primary" pending={pending} disabled={!valid || pending}>
										保存并提交
									</Button>
								</div>
							</form>
						</Popover.Popup>
					</Popover.Positioner>
				</Popover.Portal>
			</Popover.Root>
		</>
	);
}

type CellProps = { id: string; column: number; value: string; change: Draft["change"]; choices?: string[] };
function Choice({
	name,
	value,
	options,
	column,
	select,
}: {
	name: string;
	value: string;
	column: number;
	options: string[];
	select: (value: string) => void;
}) {
	const popup = usePopup();
	const [q, setQ] = useState("");
	const needle = q.trim();
	const matches = !popup.open ? [] : options.filter((x) => x.toLowerCase().includes(needle.toLowerCase()));
	const custom = column === 4 && needle && !options.includes(needle);
	function pick(v: string) {
		select(v);
		popup.onOpenChange(false);
		setQ("");
	}
	useEffect(() => {
		if (!popup.open) setQ("");
	}, [popup.open]);
	return (
		<Popover.Root popup={popup} modal={false}>
			<Popover.Trigger render={<button type="button" className={css.cellButton} aria-label={name} />}>
				<Label column={column} value={value} />
				<ExpandMoreIcon />
			</Popover.Trigger>
			<Popover.Portal>
				<Popover.Positioner sideOffset={3} align="start">
					<Popover.Popup className={`${css.popup} ${css.optionPanel}`} aria-label={`选择${headers[column]}`}>
						{column !== 8 && (
							<Input
								aria-label={`搜索${headers[column]}`}
								placeholder={column === 4 ? "搜索或新增阶段" : "搜索状态"}
								value={q}
								onChange={(e) => setQ(e.currentTarget.value)}
								onKeyDown={(e) => {
									if (e.key === "Enter" && !e.nativeEvent.isComposing) {
										if (matches.length === 1) pick(matches[0]);
										else if (custom) pick(needle);
									}
								}}
							/>
						)}
						<div className={css.choices}>
							{matches.map((item) => (
								<Button
									key={item}
									hierarchy="tertiary"
									aria-label={item}
									aria-pressed={item === value}
									onClick={() => pick(item)}
									iconEnd={value === item ? <CheckIcon /> : undefined}
								>
									<Label column={column} value={item} />
								</Button>
							))}
							{custom && (
								<Button hierarchy="tertiary" iconStart={<AddIcon />} onClick={() => pick(needle)}>
									{needle}
								</Button>
							)}
							{!matches.length && !custom && <span>无匹配选项</span>}
						</div>
						{!!value && (
							<Button hierarchy="tertiary" density="compact" onClick={() => pick("")}>
								清空选项
							</Button>
						)}
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}
export const Editable = memo(function Editable({ id, column, value, change, choices }: CellProps) {
	const [start, setStart] = useState<string>();
	const ref = useRef<HTMLTextAreaElement>(null);
	const name = `${id} ${headers[column]}`;
	const select = (v: string) => change(id, column, v);
	useLayoutEffect(() => {
		if (start !== undefined) {
			ref.current?.focus();
			ref.current?.setSelectionRange(start.length, start.length);
		}
	}, [start]);
	if (choices) return <Choice name={name} column={column} value={value} options={choices} select={select} />;
	function key(e: KeyboardEvent<HTMLTextAreaElement>) {
		if (e.nativeEvent.isComposing) return;
		if (!["Enter", "Escape", "Tab"].includes(e.key)) return;
		e.preventDefault();
		e.stopPropagation();
		if (e.key === "Escape") select(start ?? "");
		const cell = e.currentTarget.closest("td");
		const row = cell?.closest("tr");
		const target =
			e.key === "Tab"
				? e.shiftKey
					? cell?.previousElementSibling
					: cell?.nextElementSibling
				: e.key === "Enter"
					? (e.shiftKey ? row?.previousElementSibling : row?.nextElementSibling)?.querySelector(
							`td[data-col="${column}"]`,
						)
					: null;
		const next = target?.querySelector("button");
		if (next) {
			if (e.key === "Tab" && !isChoice(Number(target?.getAttribute("data-col")))) next.click();
			else next.focus();
		} else cell?.querySelector("button")?.focus();
		setStart(undefined);
	}
	return (
		<>
			<button
				type="button"
				aria-label={name}
				tabIndex={start !== undefined ? -1 : 0}
				aria-hidden={start !== undefined}
				className={css.cellButton}
				data-editing={start !== undefined}
				onClick={() => setStart(value)}
			>
				{value}
			</button>
			{start !== undefined && (
				<textarea
					aria-label={name}
					className={css.activeCell}
					ref={ref}
					rows={1}
					value={value}
					onKeyDown={key}
					onBlur={() => setStart(undefined)}
					onChange={(e) => select(e.currentTarget.value.replace(/\r?\n/g, " "))}
				/>
			)}
		</>
	);
});
