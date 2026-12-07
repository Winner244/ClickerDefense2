import { Draw } from './Draw';
import { Building } from '../buildings/Building';
import { ResourceMined } from '../resources/mined/ResourceMined';
import { Villager } from '../units/Villager';
import { AttackedObject } from '../../models/objects/AttackedObject';
import { DayNight } from './DayNight';
import { AnimalsNight } from '../animals/AnimalsNight';

type Box = { x: number; y: number; width: number; height: number };

/** Полупрозрачность объектов (деревья, кусты, строения), за которыми стоит животное или юнит */
export class Occlusion {
	static readonly HIDDEN_ALPHA: number = 0.7; //прозрачность объекта, перекрывающего животное/юнита
	static readonly FADE_DURATION_MS: number = 1500; //длительность плавного перехода прозрачности (1 <-> HIDDEN_ALPHA)
	static readonly FADE_PER_MS: number = (1 - Occlusion.HIDDEN_ALPHA) / Occlusion.FADE_DURATION_MS;

	static readonly MIN_COVERED_PART: number = 0.2; //объект становится прозрачным, если закрыто хотя бы 20% силуэта
	private static readonly GRID: number = 6; //сетка точек проверки внутри рамки животного/юнита (GRID x GRID)

	private static _alpha: WeakMap<object, number> = new WeakMap();

	/** Пересчитать прозрачность перекрывающих объектов: movers — животные и юниты */
	static update(occluders: (ResourceMined | Building)[], movers: Box[], drawsDiffMs: number): void {
		const step = Math.max(0, drawsDiffMs) * Occlusion.FADE_PER_MS;
		for (const obj of occluders) {
			const target = Occlusion.isOccluding(obj, movers) ? Occlusion.HIDDEN_ALPHA : 1;
			const current = Occlusion._alpha.get(obj) ?? 1;
			const next = current < target ? Math.min(target, current + step) : Math.max(target, current - step);
			if (next >= 1) {
				Occlusion._alpha.delete(obj);
			}
			else {
				Occlusion._alpha.set(obj, next);
			}
		}
	}

	/** Нарисовать объект с учётом его текущей прозрачности */
	static drawWithAlpha(obj: object, draw: () => void): void {
		const alpha = (Occlusion._alpha.get(obj) ?? 1) * (DayNight.fadeAlpha.get(obj) ?? 1); //просвечивание × плавное исчезновение
		if (alpha >= 1) {
			draw();
			return;
		}
		const area = obj instanceof Building ? obj.seeThroughRect : null;
		if (obj instanceof Building && area && !DayNight.fadeAlpha.has(obj)) {
			//просвечивает только своя часть (мельница), остальное (поле) рисуется плотным
			const ctx = Draw.ctx;
			const outer = { x: obj.x - 100, y: obj.y - 100, w: obj.width + 200, h: obj.height + 200 }; //с запасом: полоска прочности над картинкой
			const inner = () => ctx.rect(area.left, area.top, area.right - area.left, area.bottom - area.top);
			ctx.save();
			ctx.beginPath();
			ctx.rect(outer.x, outer.y, outer.w, outer.h);
			inner();
			ctx.clip('evenodd');
			draw();
			ctx.restore();
			ctx.save();
			ctx.beginPath();
			inner();
			ctx.clip();
			ctx.globalAlpha *= alpha;
			draw();
			ctx.restore();
			return;
		}
		Draw.ctx.save();
		Draw.ctx.globalAlpha *= alpha;
		draw();
		Draw.ctx.restore();
	}

	private static isOccluding(obj: ResourceMined | Building, movers: Box[]): boolean {
		const objBottom = obj.y + obj.height;
		const objBase = obj instanceof Building ? obj.sortY : objBottom;
		for (const m of movers) {
			if (AnimalsNight.isHiding(m)) {
				continue; //зверь прячется за укрытием на закате — укрытие остаётся плотным
			}
			//объект рисуется поверх только тех, кто стоит выше его основания
			if (m.y + m.height >= objBase) {
				continue;
			}
			if (m.x + m.width <= obj.x || m.x >= obj.x + obj.width || m.y + m.height <= obj.y || m.y >= objBottom) {
				continue;
			}
			let total = 0; //точек силуэта животного/юнита
			let covered = 0; //из них закрыто объектом
			const n = Occlusion.GRID;
			for (let ix = 0; ix < n; ix++) {
				for (let iy = 0; iy < n; iy++) {
					const px = m.x + m.width * (ix + 0.5) / n;
					const py = m.y + m.height * (iy + 0.5) / n;
					if (!Occlusion.isMoverPoint(m, px, py)) {
						continue;
					}
					total++;
					if (px <= obj.x || px >= obj.x + obj.width || py <= obj.y || py >= objBottom) {
						continue;
					}
					const area = obj instanceof Building ? obj.seeThroughRect : null;
					if (area && (px < area.left || px > area.right || py < area.top || py > area.bottom)) {
						continue; //за полем можно стоять: просвечивает только мельница
					}
					const isHit = obj instanceof Building
						? obj.containsImagePoint(px, py)
						: AttackedObject.prototype.containsPoint.call(obj, px - obj.x, py - obj.y); //весь силуэт, а не зона клика (у Tree она уже)
					if (isHit) {
						covered++;
					}
				}
			}
			if (total > 0 && covered / total >= Occlusion.MIN_COVERED_PART) {
				return true;
			}
		}
		return false;
	}

	/** Точка (координаты мира) попадает в силуэт животного/юнита */
	private static isMoverPoint(m: Box, px: number, py: number): boolean {
		if (m instanceof Villager) {
			return m.containsPoint(px, py);
		}
		if (m instanceof AttackedObject) {
			return AttackedObject.prototype.containsPoint.call(m, px - m.x, py - m.y);
		}
		return true;
	}
}
