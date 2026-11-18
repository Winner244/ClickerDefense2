export type Point = { x: number; y: number };
export type BlockedFn = (px: number, py: number) => boolean;

/** Поиск пути A* по сетке вокруг старта и цели (8 направлений, без срезания углов) */
export class Pathfinder {
    static readonly CELL: number = 16; //базовый размер клетки сетки (px мира)
    private static readonly MARGIN: number = 480; //запас вокруг старта и цели, в котором ищем обход
    private static readonly MAX_SIDE: number = 220; //максимум клеток по стороне (дальше — клетка крупнее)
    private static readonly MAX_EXPANDED: number = 40000; //предел раскрытых клеток

    /** Свободна ли прямая между точками (проверка с шагом в несколько px) */
    static isLineClear(x1: number, y1: number, x2: number, y2: number, isBlocked: BlockedFn, stepPx: number = 6): boolean {
        const len = Math.hypot(x2 - x1, y2 - y1);
        const n = Math.max(1, Math.ceil(len / stepPx));
        for (let i = 1; i <= n; i++) {
            const t = i / n;
            if (isBlocked(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t)) {
                return false;
            }
        }
        return true;
    }

    /**
     * Путь от старта к цели: список точек (без стартовой), последняя — цель
     * (или ближайшая к ней свободная точка, если цель внутри препятствия). null — пути нет.
     */
    static findPath(sx: number, sy: number, gx: number, gy: number, isBlocked: BlockedFn): Point[] | null {
        const m = Pathfinder.MARGIN;
        const left = Math.min(sx, gx) - m;
        const top = Math.min(sy, gy) - m;
        const spanW = Math.abs(gx - sx) + m * 2;
        const spanH = Math.abs(gy - sy) + m * 2;
        const cell = Math.max(Pathfinder.CELL, Math.ceil(Math.max(spanW, spanH) / Pathfinder.MAX_SIDE));
        const cols = Math.ceil(spanW / cell) + 1;
        const rows = Math.ceil(spanH / cell) + 1;
        const total = cols * rows;

        const cx = (c: number) => left + c * cell + cell / 2;
        const cy = (r: number) => top + r * cell + cell / 2;
        const toCol = (x: number) => Math.min(cols - 1, Math.max(0, Math.floor((x - left) / cell)));
        const toRow = (y: number) => Math.min(rows - 1, Math.max(0, Math.floor((y - top) / cell)));

        // 0 — не проверено, 1 — свободно, 2 — занято
        const state = new Uint8Array(total);
        const blocked = (i: number): boolean => {
            if (state[i] === 0) {
                state[i] = isBlocked(cx(i % cols), cy(Math.floor(i / cols))) ? 2 : 1;
            }
            return state[i] === 2;
        };

        const start = toRow(sy) * cols + toCol(sx);
        let goal = toRow(gy) * cols + toCol(gx);
        const goalFree = !isBlocked(gx, gy);
        if (blocked(goal)) {
            const free = Pathfinder.nearestFree(goal, cols, rows, blocked);
            if (free < 0) {
                return null;
            }
            goal = free;
        }

        const g = new Float32Array(total).fill(Infinity);
        const parent = new Int32Array(total).fill(-1);
        const closed = new Uint8Array(total);
        const goalC = goal % cols;
        const goalR = Math.floor(goal / cols);
        const h = (i: number): number => {
            const dx = Math.abs(i % cols - goalC);
            const dy = Math.abs(Math.floor(i / cols) - goalR);
            return (dx + dy + (Math.SQRT2 - 2) * Math.min(dx, dy)) * cell;
        };

        const heap = new MinHeap();
        g[start] = 0;
        heap.push(start, h(start));
        let expanded = 0;
        let found = false;
        while (heap.size > 0) {
            const cur = heap.pop();
            if (closed[cur]) {
                continue;
            }
            if (cur === goal) {
                found = true;
                break;
            }
            closed[cur] = 1;
            if (++expanded > Pathfinder.MAX_EXPANDED) {
                break;
            }
            const c = cur % cols;
            const r = Math.floor(cur / cols);
            for (let dy = -1; dy <= 1; dy++) {
                for (let dx = -1; dx <= 1; dx++) {
                    if (dx === 0 && dy === 0) {
                        continue;
                    }
                    const nc = c + dx;
                    const nr = r + dy;
                    if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) {
                        continue;
                    }
                    const ni = nr * cols + nc;
                    if (closed[ni] || (blocked(ni) && ni !== start)) {
                        continue;
                    }
                    // по диагонали — только если обе соседние клетки свободны (не срезаем угол препятствия)
                    if (dx !== 0 && dy !== 0 && (blocked(r * cols + nc) || blocked(nr * cols + c))) {
                        continue;
                    }
                    const ng = g[cur] + (dx !== 0 && dy !== 0 ? Math.SQRT2 : 1) * cell;
                    if (ng < g[ni]) {
                        g[ni] = ng;
                        parent[ni] = cur;
                        heap.push(ni, ng + h(ni));
                    }
                }
            }
        }
        if (!found) {
            return null;
        }

        const cells: Point[] = [];
        for (let i = goal; i !== -1 && i !== start; i = parent[i]) {
            cells.push({ x: cx(i % cols), y: cy(Math.floor(i / cols)) });
        }
        cells.reverse();
        if (goalFree) {
            //точно в цель, а не в центр клетки
            if (cells.length === 0) {
                cells.push({ x: gx, y: gy });
            }
            else {
                cells[cells.length - 1] = { x: gx, y: gy };
            }
        }
        return Pathfinder.smooth(sx, sy, cells, isBlocked);
    }

    /** Выпрямление пути: от каждой точки сразу к самой дальней видимой */
    private static smooth(sx: number, sy: number, points: Point[], isBlocked: BlockedFn): Point[] {
        const result: Point[] = [];
        let fromX = sx;
        let fromY = sy;
        let i = 0;
        while (i < points.length) {
            let j = points.length - 1;
            while (j > i && !Pathfinder.isLineClear(fromX, fromY, points[j].x, points[j].y, isBlocked)) {
                j--;
            }
            result.push(points[j]);
            fromX = points[j].x;
            fromY = points[j].y;
            i = j + 1;
        }
        return result;
    }

    /** Ближайшая свободная клетка (поиск расширяющимися кольцами) */
    private static nearestFree(index: number, cols: number, rows: number, blocked: (i: number) => boolean): number {
        const c0 = index % cols;
        const r0 = Math.floor(index / cols);
        const maxR = Math.max(cols, rows);
        for (let rad = 1; rad < maxR; rad++) {
            let best = -1;
            let bestD = Infinity;
            for (let dy = -rad; dy <= rad; dy++) {
                for (let dx = -rad; dx <= rad; dx++) {
                    if (Math.max(Math.abs(dx), Math.abs(dy)) !== rad) {
                        continue;
                    }
                    const c = c0 + dx;
                    const r = r0 + dy;
                    if (c < 0 || r < 0 || c >= cols || r >= rows) {
                        continue;
                    }
                    const i = r * cols + c;
                    const d = dx * dx + dy * dy;
                    if (d < bestD && !blocked(i)) {
                        best = i;
                        bestD = d;
                    }
                }
            }
            if (best >= 0) {
                return best;
            }
        }
        return -1;
    }
}

/** Двоичная куча индексов по приоритету */
class MinHeap {
    private items: number[] = [];
    private prio: number[] = [];

    get size(): number {
        return this.items.length;
    }

    push(item: number, p: number): void {
        const items = this.items;
        const prio = this.prio;
        let i = items.length;
        items.push(item);
        prio.push(p);
        while (i > 0) {
            const parent = (i - 1) >> 1;
            if (prio[parent] <= p) {
                break;
            }
            items[i] = items[parent];
            prio[i] = prio[parent];
            i = parent;
        }
        items[i] = item;
        prio[i] = p;
    }

    pop(): number {
        const items = this.items;
        const prio = this.prio;
        const top = items[0];
        const lastItem = items.pop() as number;
        const lastPrio = prio.pop() as number;
        const n = items.length;
        if (n > 0) {
            let i = 0;
            while (true) {
                const l = i * 2 + 1;
                if (l >= n) {
                    break;
                }
                const r = l + 1;
                const child = r < n && prio[r] < prio[l] ? r : l;
                if (prio[child] >= lastPrio) {
                    break;
                }
                items[i] = items[child];
                prio[i] = prio[child];
                i = child;
            }
            items[i] = lastItem;
            prio[i] = lastPrio;
        }
        return top;
    }
}
