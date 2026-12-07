import { Draw } from '../gameSystems/Draw';
import type { Animal } from '../animals/Animal';

import ArrowImage from '../../assets/img/units/arrow.png';
import arrowStrikeSound from '../../assets/sounds/arrow_strike.mp3';
import { AudioSystem } from '../gameSystems/AudioSystem';

type FlyingArrow = {
    target: Animal; //в кого выстрелили: стрела всегда попадает в него
    x: number;
    y: number;
    aimX: number; //точка на теле цели в момент выстрела: стрела летит туда по прямой (без самонаводки)
    aimY: number;
    fromX: number; //откуда выстрелили (животное убегает прочь от стрелка)
    fromY: number;
    angle: number; //радианы
    fadePx: number; //последние столько px полёта стрела растворяется
    shooter: object | null; //кто стрелял (житель); null — игрок
    damage: number; //урон при попадании (с вышки — больше)
    speed: number; //px мира в секунду
};

/**
 * Стрелы (игрок и жители): летят по прямой в точку, где была цель при выстреле, преград не встречают и не промахиваются —
 * в конце полёта быстро растворяются и сразу появляются воткнутыми в цель (где бы она ни была) - единичный статичный класс
 */
export class Arrows {
    static readonly image: HTMLImageElement = new Image();
    static readonly SPEED: number = 1100; //px мира в секунду
    static readonly LENGTH: number = 70; //длина стрелы на карте
    private static readonly FADE_PX: number = 110; //на скольких последних px полёта стрела растворяется
    private static readonly FADE_SHARE: number = 0.35; //но не больше этой доли пути (короткий выстрел)

    private static _all: FlyingArrow[] = [];

    static init(): void {
        Arrows._all = [];
        if (!Arrows.image.src) {
            Arrows.image.src = ArrowImage;
        }
        AudioSystem.load(arrowStrikeSound);
    }

    /** Звук выстрела из лука */
    static playShotSound(x: number, y: number): void {
        AudioSystem.playAt(x, y, arrowStrikeSound, 100, 1, true);
    }

    /** Выпустить стрелу в животное: летит в точку на его теле (непрозрачный пиксель текущего кадра), где оно сейчас */
    static shoot(fromX: number, fromY: number, target: Animal, shooter: object | null = null, damage: number = 1, speed: number = Arrows.SPEED): void {
        const aim = target.randomBodyPoint() ?? { x: target.centerX, y: target.centerY };
        const angle = Math.atan2(aim.y - fromY, aim.x - fromX);
        const dist = Math.hypot(aim.x - fromX, aim.y - fromY);
        Arrows.playShotSound(fromX, fromY); //выстрел: клик луком или житель
        Arrows._all.push({
            target, x: fromX, y: fromY, aimX: aim.x, aimY: aim.y, fromX, fromY, angle,
            fadePx: Math.min(Arrows.FADE_PX, dist * Arrows.FADE_SHARE), shooter, damage, speed,
        });
    }

    static logic(drawsDiffMs: number): void {
        Arrows._all = Arrows._all.filter(a => {
            const step = a.speed * drawsDiffMs / 1000;
            const dist = Math.hypot(a.aimX - a.x, a.aimY - a.y);
            if (step < dist) {
                a.x += (a.aimX - a.x) / dist * step;
                a.y += (a.aimY - a.y) / dist * step;
                return true;
            }
            Arrows.hit(a);
            return false;
        });
    }

    /** Долетела: стрела появляется воткнутой в цель — в точке на теле там, где цель сейчас (если цель ещё жива) */
    private static hit(a: FlyingArrow): void {
        const t = a.target;
        if (t.isDowned || t.isRemoved || t.isTamed) {
            return; //цель уже убита другой стрелой или приручена — стрела просто растворилась
        }
        const p = t.randomBodyPoint() ?? { x: t.centerX, y: t.centerY };
        t.onArrowHit(p.x, p.y, a.angle, a.fromX, a.fromY, a.shooter, a.damage);
    }

    /** Летящие стрелы (поверх объектов); в конце полёта растворяются */
    static draw(): void {
        const ctx = Draw.ctx;
        Arrows._all.forEach(a => {
            const left = Math.hypot(a.aimX - a.x, a.aimY - a.y);
            const alpha = a.fadePx > 0 ? Math.min(1, left / a.fadePx) : 1;
            if (alpha <= 0) {
                return;
            }
            ctx.save();
            ctx.globalAlpha *= alpha;
            Arrows.drawArrow(a.x, a.y, a.angle, 0, 1, ctx);
            ctx.restore();
        });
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
