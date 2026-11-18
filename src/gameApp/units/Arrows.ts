import { Draw } from '../gameSystems/Draw';
import { Animal } from '../animals/Animal';

import ArrowImage from '../../assets/img/units/arrow.png';

type FlyingArrow = {
    x: number;
    y: number;
    target: Animal;
    offsetX: number; //точка попадания относительно центра цели
    offsetY: number;
    angle: number; //радианы
    lifeMs: number;
    onHit: (arrow: { x: number; y: number; angle: number }) => void;
};

/** Летящие стрелы (игрок и жители-охотники) - единичный статичный класс */
export class Arrows {
    static readonly image: HTMLImageElement = new Image();
    static readonly SPEED: number = 1100; //px мира в секунду
    static readonly LENGTH: number = 70; //длина стрелы на карте

    private static _all: FlyingArrow[] = [];

    static init(): void {
        Arrows._all = [];
        if (!Arrows.image.src) {
            Arrows.image.src = ArrowImage;
        }
    }

    /** Выпустить стрелу в животное; onHit вызывается при попадании (если цель ещё на карте) */
    static shoot(fromX: number, fromY: number, target: Animal, onHit: FlyingArrow['onHit']): void {
        const offsetX = (Math.random() - 0.5) * target.width * 0.3;
        const offsetY = (Math.random() - 0.5) * target.height * 0.2;
        const angle = Math.atan2(target.centerY + offsetY - fromY, target.centerX + offsetX - fromX);
        Arrows._all.push({ x: fromX, y: fromY, target, offsetX, offsetY, angle, lifeMs: 3000, onHit });
    }

    static logic(drawsDiffMs: number): void {
        const step = Arrows.SPEED * drawsDiffMs / 1000;
        Arrows._all = Arrows._all.filter(a => {
            a.lifeMs -= drawsDiffMs;
            if (a.lifeMs <= 0 || a.target.isRemoved) {
                return false;
            }
            const tx = a.target.centerX + a.offsetX;
            const ty = a.target.centerY + a.offsetY;
            const dist = Math.hypot(tx - a.x, ty - a.y);
            a.angle = Math.atan2(ty - a.y, tx - a.x);
            if (dist <= step) {
                a.onHit({ x: tx, y: ty, angle: a.angle });
                return false;
            }
            a.x += (tx - a.x) / dist * step;
            a.y += (ty - a.y) / dist * step;
            return true;
        });
    }

    static draw(): void {
        Arrows._all.forEach(a => Arrows.drawArrow(a.x, a.y, a.angle));
    }

    /**
     * Рисует часть стрелы, остриё — в точке (x, y).
     * from/to — доли длины стрелы от оперения (0) до острия (1): 0..1 — целая, 0..0.75 — торчит из тела
     */
    static drawArrow(x: number, y: number, angle: number, from: number = 0, to: number = 1, ctx: CanvasRenderingContext2D = Draw.ctx): void {
        const img = Arrows.image;
        if (!img.complete || img.width <= 0 || to <= from) {
            return;
        }
        const len = Arrows.LENGTH;
        const h = len / img.width * img.height;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle);
        ctx.drawImage(img, img.width * from, 0, img.width * (to - from), img.height, -len + len * from, -h / 2, len * (to - from), h);
        ctx.restore();
    }
}
