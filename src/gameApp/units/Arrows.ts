import { Draw } from '../gameSystems/Draw';
import type { Animal } from '../animals/Animal';

import ArrowImage from '../../assets/img/units/arrow.png';
import { GameClock } from '../gameSystems/GameClock';

type FlyingArrow = {
    x: number;
    y: number;
    aimX: number; //точка, куда выстрелили: стрела летит туда по прямой (без самонаводки)
    aimY: number;
    fromX: number; //откуда выстрелили (животное убегает прочь от стрелка)
    fromY: number;
    angle: number; //радианы
    shooter: object | null; //кто стрелял (житель); null — игрок
};

type GroundArrow = {
    x: number; //куда воткнулась (остриё)
    y: number;
    angle: number;
    bornAt: number;
};

/** Стрелы (игрок и жители-охотники): летят по прямой, попадают в животное или втыкаются в землю - единичный статичный класс */
export class Arrows {
    static readonly image: HTMLImageElement = new Image();
    static readonly SPEED: number = 1100; //px мира в секунду
    static readonly LENGTH: number = 70; //длина стрелы на карте
    static readonly GROUND_LIFE_MS: number = 5000; //сколько торчит в земле стрела-промах
    static readonly GROUND_FADE_MS: number = 500; //исчезает плавно в конце
    private static readonly GROUND_PITCH: number = 55 * Math.PI / 180; //наклон воткнувшейся стрелы к земле
    private static readonly HIT_STEP: number = 6; //шаг проверки попадания вдоль полёта (px) — быстрая стрела не пролетает сквозь животное

    /** Животное в точке (задаёт Animals.init — без импорта Animals, чтобы не было циклического импорта) */
    static findAnimalAt: ((x: number, y: number) => Animal | null) | null = null;

    private static _all: FlyingArrow[] = [];
    private static _ground: GroundArrow[] = [];

    static init(): void {
        Arrows._all = [];
        Arrows._ground = [];
        if (!Arrows.image.src) {
            Arrows.image.src = ArrowImage;
        }
    }

    /**
     * Выпустить стрелу в животное: летит в точку на его теле (непрозрачный пиксель текущего кадра, а не пустое место рамки),
     * где оно сейчас, и не доворачивает за ним
     */
    static shoot(fromX: number, fromY: number, target: Animal, shooter: object | null = null): void {
        const aim = target.randomBodyPoint() ?? { x: target.centerX, y: target.centerY };
        const aimX = aim.x;
        const aimY = aim.y;
        const angle = Math.atan2(aimY - fromY, aimX - fromX);
        Arrows._all.push({ x: fromX, y: fromY, aimX, aimY, fromX, fromY, angle, shooter });
    }

    static logic(drawsDiffMs: number): void {
        const step = Arrows.SPEED * drawsDiffMs / 1000;
        Arrows._all = Arrows._all.filter(a => {
            const dist = Math.hypot(a.aimX - a.x, a.aimY - a.y);
            const move = Math.min(step, dist);
            const dirX = dist > 0 ? (a.aimX - a.x) / dist : 0;
            const dirY = dist > 0 ? (a.aimY - a.y) / dist : 0;
            // проверяем путь за кадр небольшими шагами
            for (let d = Math.min(Arrows.HIT_STEP, move); ; d = Math.min(d + Arrows.HIT_STEP, move)) {
                const px = a.x + dirX * d;
                const py = a.y + dirY * d;
                const animal = Arrows.getHitAnimal(px, py);
                if (animal) {
                    animal.onArrowHit(px, py, a.angle, a.fromX, a.fromY, a.shooter);
                    return false;
                }
                if (d >= move) {
                    break;
                }
            }
            a.x += dirX * move;
            a.y += dirY * move;
            if (move >= dist) {
                Arrows.stickInGround(a);
                return false;
            }
            return true;
        });
    }

    /** Живое (не упавшее) животное, в непрозрачные пиксели которого попала точка */
    private static getHitAnimal(x: number, y: number): Animal | null {
        const animal = Arrows.findAnimalAt?.(x, y) ?? null;
        return animal && !animal.isDowned && !animal.isTamed ? animal : null;
    }

    /** Промах: стрела втыкается в землю в точке прицеливания, остриём по направлению полёта */
    private static stickInGround(a: FlyingArrow): void {
        const dirX = Math.cos(a.angle) >= 0 ? 1 : -1;
        Arrows._ground.push({
            x: a.aimX,
            y: a.aimY,
            angle: Math.atan2(Math.sin(Arrows.GROUND_PITCH), Math.cos(Arrows.GROUND_PITCH) * dirX),
            bornAt: GameClock.now,
        });
    }

    /** Стрелы, воткнувшиеся в землю (рисуются под объектами) */
    static drawGround(): void {
        const now = GameClock.now;
        Arrows._ground = Arrows._ground.filter(a => now - a.bornAt < Arrows.GROUND_LIFE_MS);
        if (!Arrows._ground.length) {
            return;
        }
        const ctx = Draw.ctx;
        ctx.save();
        Arrows._ground.forEach(a => {
            ctx.globalAlpha = Math.min(1, (Arrows.GROUND_LIFE_MS - (now - a.bornAt)) / Arrows.GROUND_FADE_MS);
            // остриё (последняя четверть) в земле: видимая часть заканчивается в точке попадания
            const buried = Arrows.LENGTH * 0.25;
            Arrows.drawArrow(a.x + Math.cos(a.angle) * buried, a.y + Math.sin(a.angle) * buried, a.angle, 0, 0.75, ctx);
        });
        ctx.restore();
    }

    /** Летящие стрелы (поверх объектов) */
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
