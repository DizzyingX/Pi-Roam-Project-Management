import {
	type KeyboardEvent,
	type MouseEvent,
	type PointerEvent as ReactPointer,
	useEffect,
	useRef,
	useState,
} from "react";
import { headers } from "./model.ts";
import type { ScrollTarget } from "./scroll.tsx";

const initial = headers.map((_, k) => k);
// Order is a permutation of field indices, never the Markdown or draft row itself.
export function moveColumn(order: number[], column: number, before: number) {
	const start = order.indexOf(column);
	if (start <= 0 || before < 1 || before > order.length || before === start || before === start + 1) return order;
	const next = order.slice();
	next.splice(start, 1);
	next.splice(before > start ? before - 1 : before, 0, column);
	return next;
}
export function useOrder() {
	const [order, setOrder] = useState(initial);
	return {
		order,
		reordered: order.some((v, i) => i !== v),
		reset: () => setOrder(initial),
		move: (id: number, before: number) => setOrder((old) => moveColumn(old, id, before)),
	};
}
type Drag = {
	id: number;
	pointer: number;
	start: number;
	x: number;
	active: boolean;
	at: number;
	timer: number;
	frame: number;
};
export function useMoveHeaders(grid: ScrollTarget, { order, move }: ReturnType<typeof useOrder>) {
	const drag = useRef<Drag | null>(null);
	const skipClick = useRef(false);
	const [marker, mark] = useState<{ id: number; at: number }>();
	useEffect(
		() => () => {
			const d = drag.current;
			if (d) {
				clearTimeout(d.timer);
				cancelAnimationFrame(d.frame);
			}
		},
		[],
	);
	function locate(d: Drag) {
		const el = grid.current;
		if (!el) return;
		const cells = Array.from(el.querySelectorAll("th"));
		if (!cells.length) return;
		const bounds = el.getBoundingClientRect();
		const left = getComputedStyle(cells[0]).left === "auto" ? bounds.left : cells[0].getBoundingClientRect().right;
		const delta = d.x < left + 20 ? -12 : d.x > bounds.right - 20 ? 12 : 0;
		if (delta) el.scrollLeft += delta;
		const at = cells.findIndex((cell, i) => {
			const box = cell.getBoundingClientRect();
			return i > 0 && d.x < box.left + box.width / 2;
		});
		const index = at < 0 ? cells.length : at;
		if (d.at !== index) {
			d.at = index;
			mark({ id: d.id, at: index });
		}
	}
	function start(d: Drag) {
		if (drag.current !== d || d.active) return;
		d.active = true;
		skipClick.current = true;

		const tick = () => {
			if (drag.current !== d) return;
			locate(d);
			d.frame = requestAnimationFrame(tick);
		};
		tick();
	}
	function finish(e: ReactPointer, drop: boolean) {
		const d = drag.current;
		if (!d || d.pointer !== e.pointerId) return;
		clearTimeout(d.timer);
		cancelAnimationFrame(d.frame);
		drag.current = null;
		if (d.active) {
			if (drop) {
				d.x = e.clientX;
				locate(d);
				move(d.id, d.at);
			}
			mark(undefined);
		}
	}
	return (id: number) => {
		if (!id) return {};
		const pos = order.indexOf(id);
		return {
			"data-moving": marker?.id === id || undefined,
			"data-insert":
				marker?.at === pos
					? "before"
					: marker?.at === order.length && pos === order.length - 1
						? "after"
						: undefined,
			title: "按住拖动列 · Alt + ← / → 移动",
			onPointerDown: (e: ReactPointer<HTMLElement>) => {
				if (!e.isPrimary || e.button !== 0 || drag.current) return;
				skipClick.current = false;
				if ((e.target as Element).closest("[aria-haspopup],hr")) return;
				const d: Drag = {
					id,
					pointer: e.pointerId,
					start: e.clientX,
					x: e.clientX,
					at: -1,
					active: false,
					frame: 0,
					timer: 0,
				};
				drag.current = d;
				// Keep tracking a fast drag outside this header. A short click still targets its original sort button.
				const surface = (e.target as Element).closest("button") ?? e.currentTarget;
				surface.setPointerCapture(e.pointerId);

				d.timer = window.setTimeout(() => start(d), 260);
			},
			onPointerMove: (e: ReactPointer) => {
				const d = drag.current;
				if (!d || d.pointer !== e.pointerId) return;
				d.x = e.clientX;
				if (Math.abs(d.x - d.start) > 5) start(d);
			},
			onPointerUp: (e: ReactPointer) => finish(e, true),
			onPointerCancel: (e: ReactPointer) => finish(e, false),
			onLostPointerCapture: (e: ReactPointer) => finish(e, false),
			onClickCapture: (e: MouseEvent) => {
				if (skipClick.current && e.detail) {
					skipClick.current = false;
					e.preventDefault();
					e.stopPropagation();
				}
			},
			onContextMenu: (e: MouseEvent) => {
				if (drag.current) e.preventDefault();
			},
			onKeyDown: (e: KeyboardEvent) => {
				if (!e.altKey || !["ArrowLeft", "ArrowRight"].includes(e.key) || (e.target as Element).closest("hr"))
					return;
				e.preventDefault();
				e.stopPropagation();
				move(id, e.key === "ArrowLeft" ? pos - 1 : pos + 2);
			},
		};
	};
}
