import { Button, IconButton, Input, Table } from "@earendil-works/elanor-react";
import {
	ArrowDownwardIcon,
	ArrowUpwardIcon,
	ExpandMoreIcon,
	LinkIcon,
	LockIcon,
	PersonIcon,
	Popover,
	TaskAltIcon,
	TitleIcon,
} from "@earendil-works/pi-roam/v1/web";
import { type CSSProperties, memo, useState } from "react";
import { useMoveHeaders, useOrder } from "./column-move.ts";
import { type Draft, Editable, isChoice, Label } from "./editor.tsx";
import { headers, type Row } from "./model.ts";
import css from "./projects.module.css";
import type { ScrollTarget } from "./scroll.tsx";
import { Grip } from "./split.tsx";

export type Sort = { column: number; desc: boolean };
export type Filters = Readonly<Record<number, string>>;
const collator = new Intl.Collator("zh-CN", { numeric: true, sensitivity: "base" });
// A category is selected as a whole. Longer free-form cells use a substring.
const category = new Set([1, 4, 5, 6, 8]);
const normalize = (s: string) => s.trim().toLowerCase();
export function displayRows(rows: readonly Row[], query: string, filters: Filters, sort?: Sort) {
	const q = normalize(query);
	const entries = Object.entries(filters).map(([column, value]) => [Number(column), normalize(value)] as const);
	const visible = rows.filter(
		(row) =>
			(!q || row.some((cell) => normalize(cell).includes(q))) &&
			entries.every(([k, v]) => (category.has(k) ? normalize(row[k]) === v : normalize(row[k]).includes(v))),
	);
	if (!sort) return visible;
	const { column: k, desc } = sort;
	return visible.sort((a, b) => {
		if (!a[k] || !b[k]) return Number(!a[k]) - Number(!b[k]);
		const rank = ["高", "中", "低"];
		const cmp = k === 8 ? rank.indexOf(a[k]) - rank.indexOf(b[k]) : collator.compare(a[k], b[k]);
		return desc ? -cmp : cmp;
	});
}
function ColumnFilter({
	column,
	rows,
	value,
	change,
}: {
	column: number;
	rows: Row[];
	value?: string;
	change: (x?: string) => void;
}) {
	const name = headers[column];
	const choices = category.has(column) ? Array.from(new Set(rows.map((r) => r[column]))) : null;
	return (
		<Popover.Root modal={false}>
			<Popover.Trigger
				render={
					<IconButton
						density="compact"
						hierarchy="tertiary"
						className={css.filter}
						data-active={value !== undefined}
						aria-label={`筛选${name}`}
						title={`筛选${name}`}
					/>
				}
			>
				<ExpandMoreIcon />
			</Popover.Trigger>
			<Popover.Portal>
				<Popover.Positioner align="start" sideOffset={4}>
					<Popover.Popup aria-label={`筛选${name}`} className={css.popup}>
						{choices ? (
							<div className={css.choices}>
								<Popover.Close render={<Button hierarchy="tertiary" onClick={() => change()} />}>
									全部{name}
								</Popover.Close>
								{choices.map((x) => (
									<Popover.Close
										key={x}
										render={
											<Button hierarchy="tertiary" aria-pressed={value === x} onClick={() => change(x)} />
										}
									>
										{x ? <Label column={column} value={x} /> : "（空白）"}
									</Popover.Close>
								))}
							</div>
						) : (
							<div className={css.block}>
								<Input
									aria-label={`${name}包含`}
									value={value ?? ""}
									placeholder={`筛选${name}`}
									onChange={(e) => change(e.currentTarget.value || undefined)}
								/>
								<div className={css.bar}>
									<Button hierarchy="tertiary" onClick={() => change()}>
										清除
									</Button>
									<Popover.Close render={<Button hierarchy="secondary" />}>完成</Popover.Close>
								</div>
							</div>
						)}
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}
const sizes = [130, 146, 175, 290, 144, 132, 155, 265, 130, 315, 220];
function Kind({ k }: { k: number }) {
	const Icon = k === 0 ? LockIcon : k === 5 ? PersonIcon : k === 10 ? LinkIcon : isChoice(k) ? TaskAltIcon : TitleIcon;
	return (
		<span className={css.kind} aria-hidden="true">
			<Icon />
		</span>
	);
}
export function useColumns() {
	const [widths, setWidths] = useState(sizes);
	const order = useOrder();
	return {
		...order,
		widths,
		resize(k: number, width: number) {
			setWidths((old) => old.map((v, i) => (i === k ? width : v)));
		},
	};
}
export function Requirements({
	columns,
	draft,
	grid,
	rows,
	all,
	filters,
	setFilters,
	sort,
	onSort,
}: {
	columns: ReturnType<typeof useColumns>;
	draft?: Draft;
	grid: ScrollTarget;
	rows: Row[];
	all: Row[];
	filters: Filters;
	setFilters: (f: Filters) => void;
	sort?: Sort;
	onSort: (sort?: Sort) => void;
}) {
	const { widths, resize, order } = columns;
	const drag = useMoveHeaders(grid, columns);
	function filter(column: number, value?: string) {
		const next = { ...filters };
		if (value === undefined) delete next[column];
		else next[column] = value;
		setFilters(next);
	}
	const visible = draft ? [...rows, ...draft.added] : rows;
	return (
		<Table.Container
			ref={grid}
			style={{ "--projects-frozen": `${widths[0]}px` } as CSSProperties}
			className={css.scroll}
			aria-label="需求清单横向滚动区"
			tabIndex={0}
		>
			<Table.Root className={css.grid} aria-label="需求清单" style={{ width: widths.reduce((a, b) => a + b, 0) }}>
				<colgroup>
					{order.map((k) => (
						<col key={headers[k]} style={{ width: widths[k] }} />
					))}
				</colgroup>
				<Table.Head>
					<Table.Row>
						{order.map((k) => {
							const h = headers[k];
							const active = sort?.column === k;
							return (
								<Table.HeaderCell
									{...drag(k)}
									key={h}
									data-col={k}
									aria-sort={active ? (sort.desc ? "descending" : "ascending") : "none"}
								>
									<div className={css.headCell}>
										<Kind k={k} />
										{draft ? (
											<span>{h}</span>
										) : (
											<>
												<Button
													hierarchy="tertiary"
													density="compact"
													className={css.sort}
													aria-label={`按${h}排序`}
													onClick={() =>
														onSort(
															active
																? sort.desc
																	? undefined
																	: { column: k, desc: true }
																: { column: k, desc: false },
														)
													}
												>
													{h}
												</Button>
												{active && (
													<span className={css.kind}>
														{sort.desc ? <ArrowDownwardIcon /> : <ArrowUpwardIcon />}
													</span>
												)}
												<ColumnFilter
													column={k}
													rows={all}
													value={filters[k]}
													change={(v) => filter(k, v)}
												/>
											</>
										)}
									</div>
									<Grip
										name={`调整${h}列宽`}
										width={widths[k]}
										min={k === 0 ? 116 : 120}
										max={k === 0 ? 175 : 700}
										set={(v) => resize(k, v)}
										reset={() => resize(k, sizes[k])}
									/>
								</Table.HeaderCell>
							);
						})}
					</Table.Row>
				</Table.Head>
				<Table.Body>
					{visible.map((source) => {
						const row = draft?.changes.get(source[0]) ?? source;
						return (
							<RecordRow
								order={order}
								key={row[0]}
								row={row}
								source={source}
								change={draft?.change}
								choices={draft?.choices}
							/>
						);
					})}
				</Table.Body>
			</Table.Root>
		</Table.Container>
	);
}

const RecordRow = memo(function RecordRow({
	order,
	row,
	source,
	change,
	choices,
}: {
	row: Row;
	order: number[];
	source: Row;
	change?: Draft["change"];
	choices?: Draft["choices"];
}) {
	return (
		<Table.Row data-row={row[0]}>
			{order.map((k) => (
				<Table.Cell key={headers[k]} data-col={k} data-changed={row[k] !== source[k] || undefined}>
					{change && k !== 0 ? (
						<Editable id={row[0]} column={k} value={row[k]} choices={choices?.[k]} change={change} />
					) : (
						<div className={css.value}>
							<Label column={k} value={row[k]} />
						</div>
					)}
				</Table.Cell>
			))}
		</Table.Row>
	);
});
