import { IconButton } from "@earendil-works/elanor-react";
import { CloseIcon, HistoryIcon } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import css from "./projects.module.css";

export function Grip({
	name,
	width,
	min,
	max,
	set,
	reverse = false,
	reset,
}: {
	name: string;
	width: number;
	min: number;
	max: number;
	set: (value: number) => void;
	reverse?: boolean;
	reset: () => void;
}) {
	const drag = useRef<{ x: number; start: number } | null>(null);
	const sign = reverse ? -1 : 1;
	const update = (value: number) => set(Math.max(min, Math.min(max, Math.round(value))));
	return (
		<hr
			tabIndex={0}
			className={reverse ? css.divider : css.colGrip}
			aria-orientation="vertical"
			aria-label={name}
			aria-valuenow={width}
			aria-valuemin={min}
			aria-valuemax={max}
			title={`${name} · 双击复原`}
			onDoubleClick={reset}
			onPointerDown={(e) => {
				if (e.button !== 0) return;
				e.stopPropagation();
				e.preventDefault();
				e.currentTarget.setPointerCapture(e.pointerId);
				drag.current = { x: e.clientX, start: width };
				e.currentTarget.dataset.drag = "true";
			}}
			onPointerMove={(e) => {
				const d = drag.current;
				if (d && e.currentTarget.hasPointerCapture(e.pointerId)) update(d.start + sign * (e.clientX - d.x));
			}}
			onLostPointerCapture={(e) => {
				drag.current = null;
				delete e.currentTarget.dataset.drag;
			}}
			onKeyDown={(e) => {
				if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
					e.preventDefault();
					e.stopPropagation();
					update(width + sign * (e.key === "ArrowRight" ? 16 : -16));
				} else if (e.key === "Enter") reset();
			}}
		/>
	);
}
export function useSplit() {
	const panel = useRef<HTMLDivElement>(null);
	const [width, setWidth] = useState(0),
		[override, setOverride] = useState<boolean>(),
		[preferred, setPreferred] = useState<number>();
	useLayoutEffect(() => {
		const el = panel.current;
		if (!el) return;
		const measure = () => setWidth(el.clientWidth);
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(el);
		return () => observer.disconnect();
	}, []);
	const open = override ?? width >= 760;
	const min = Math.min(196, Math.floor(width * 0.4));
	const max = Math.max(min, width - Math.min(320, Math.floor(width * 0.46)) - 8);
	const size = Math.min(max, Math.max(min, preferred ?? Math.round(Math.min(360, Math.max(265, width * 0.25)))));
	return { panel, open, size, min, max, setPreferred, toggle: () => setOverride(!open) };
}
export function HistoryPanel({ split, children }: { split: ReturnType<typeof useSplit>; children: ReactNode }) {
	if (!split.open) return null;
	return (
		<>
			<Grip
				name="调整 Git 历史宽度"
				width={split.size}
				min={split.min}
				max={split.max}
				set={split.setPreferred}
				reverse
				reset={() => split.setPreferred(undefined)}
			/>
			<aside className={css.rail} style={{ width: split.size }} aria-label="Git 历史">
				<div className={css.railTitle}>
					<HistoryIcon />
					<strong>Git 历史</strong>
					<IconButton
						hierarchy="tertiary"
						density="compact"
						aria-label="收起 Git 历史"
						title="收起 Git 历史"
						onClick={split.toggle}
					>
						<CloseIcon />
					</IconButton>
				</div>
				{children}
			</aside>
		</>
	);
}
