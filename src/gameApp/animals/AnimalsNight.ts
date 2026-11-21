import type { Animal } from './Animal';
import { DayNight } from '../gameSystems/DayNight';
import { Camera } from '../gameSystems/Camera';
import { Draw } from '../gameSystems/Draw';

type Point = { x: number; y: number };

type Entry = {
    animal: Animal;
    stage: 'waiting' | 'leaving' | 'fadingOut' | 'hidden' | 'fadingIn' | 'returning';
    delayMs: number; //задержка перед началом (чтобы звери уходили/появлялись не все разом)
    stageMs: number; //сколько длится текущая стадия
    hide: Point; //где исчезает (центр животного)
    back: Point; //куда вернуться утром (где был вечером)
};

/** Что-то, за чем можно спрятаться (дерево, куст) — рамка картинки */
type Cover = { x: number; y: number; width: number; height: number };

/**
 * Звери на ночь прячутся: когда темнеет, каждый пешком уходит за своё ближайшее дерево/куст (или за край экрана, если укрытий рядом нет)
 * и там плавно исчезает; на рассвете плавно появляется на том же месте и возвращается, где был.
 * Спрятанные убираются из Animals.all (isRemoved = true — жители и волки их не видят), но сохраняются.
 * Туши, домашние звери и звери под ручным управлением песочницы не прячутся; раненый/убегающий — позже.
 * Единичный статичный класс.
 */
export class AnimalsNight {
    private static readonly FADE_MS: number = 1500;
    private static readonly START_SPREAD_MS: number = 6000; //разброс начала ухода/появления
    private static readonly LEAVE_TIMEOUT_MS: number = 20000; //не дошёл за это время — просто плавно исчезает где стоит
    private static readonly RETURN_TIMEOUT_MS: number = 30000;
    private static readonly COVER_DISTANCE: number = 700; //ближайшее укрытие дальше — уходит за край экрана
    private static readonly COVER_BEHIND_PX: number = 6; //на сколько низ зверя выше низа укрытия
    private static readonly SCREEN_MARGIN: number = 200; //насколько за край экрана уходить

    private static _entries: Map<Animal, Entry> = new Map();

    /** Спрятанные на ночь звери (не в Animals.all) */
    static get hiddenAnimals(): Animal[] {
        return [...AnimalsNight._entries.values()].filter(e => e.stage === 'hidden').map(e => e.animal);
    }

    static isHidden(animal: Animal): boolean {
        return AnimalsNight._entries.get(animal)?.stage === 'hidden';
    }

    static reset(): void {
        AnimalsNight._entries.forEach(e => DayNight.fadeAlpha.delete(e.animal));
        AnimalsNight._entries = new Map();
    }

    /** Сразу спрятать (загрузка сохранения или появление зверя ночью) */
    static addHidden(animal: Animal): void {
        const p = { x: animal.centerX, y: animal.centerY };
        animal.isRemoved = true;
        AnimalsNight._entries.set(animal, { animal, stage: 'hidden', delayMs: 0, stageMs: 0, hide: p, back: { ...p } });
    }

    /**
     * @param all — Animals.all (меняется: спрятанные убираются, появившиеся добавляются)
     * @param covers — деревья и кусты
     */
    static logic(drawsDiffMs: number, all: Animal[], covers: Cover[]): void {
        const isNight = DayNight.isNight;
        if (isNight) {
            all.forEach(a => {
                if (!AnimalsNight._entries.has(a) && AnimalsNight.canHide(a)) {
                    AnimalsNight._entries.set(a, {
                        animal: a, stage: 'waiting', delayMs: Math.random() * AnimalsNight.START_SPREAD_MS, stageMs: 0,
                        hide: { x: a.centerX, y: a.centerY }, back: { x: a.centerX, y: a.centerY },
                    });
                }
            });
        }

        AnimalsNight._entries.forEach(e => {
            const a = e.animal;
            e.stageMs += drawsDiffMs;
            switch (e.stage) {
                case 'waiting':
                    if (!isNight || AnimalsNight.isDisturbed(a)) {
                        AnimalsNight.release(e);
                        return;
                    }
                    e.delayMs -= drawsDiffMs;
                    if (e.delayMs <= 0) {
                        AnimalsNight.startLeaving(e, covers);
                    }
                    return;
                case 'leaving':
                    if (AnimalsNight.isDisturbed(a)) {
                        AnimalsNight.release(e); //подстрелили/погнались — своя логика (бегство), спрячется позже
                        return;
                    }
                    if (!isNight) {
                        AnimalsNight.release(e);
                        return;
                    }
                    if (!a.manual || a.manual.targetX === null || e.stageMs > AnimalsNight.LEAVE_TIMEOUT_MS) {
                        AnimalsNight.setStage(e, 'fadingOut');
                    }
                    return;
                case 'fadingOut': {
                    if (AnimalsNight.isDisturbed(a)) {
                        DayNight.fadeAlpha.delete(a);
                        AnimalsNight.release(e);
                        return;
                    }
                    const k = 1 - e.stageMs / AnimalsNight.FADE_MS;
                    if (k > 0) {
                        DayNight.fadeAlpha.set(a, k);
                        return;
                    }
                    e.hide = { x: a.centerX, y: a.centerY };
                    const i = all.indexOf(a);
                    if (i !== -1) {
                        all.splice(i, 1);
                    }
                    a.isRemoved = true;
                    a.huntedBy = null;
                    a.predator = null;
                    a.setManual(false);
                    a.onHiddenForNight();
                    DayNight.fadeAlpha.delete(a);
                    AnimalsNight.setStage(e, 'hidden');
                    e.delayMs = Math.random() * AnimalsNight.START_SPREAD_MS;
                    return;
                }
                case 'hidden':
                    if (isNight) {
                        return;
                    }
                    e.delayMs -= drawsDiffMs;
                    if (e.delayMs > 0) {
                        return;
                    }
                    // появляется там, где исчез
                    a.x = e.hide.x - a.width / 2;
                    a.y = e.hide.y - a.height / 2;
                    a.isRemoved = false;
                    a.setManual(true);
                    DayNight.fadeAlpha.set(a, 0);
                    all.push(a);
                    AnimalsNight.setStage(e, 'fadingIn');
                    return;
                case 'fadingIn': {
                    const k = e.stageMs / AnimalsNight.FADE_MS;
                    if (k < 1) {
                        DayNight.fadeAlpha.set(a, k);
                        return;
                    }
                    DayNight.fadeAlpha.delete(a);
                    a.manualGoTo(e.back.x, e.back.y, false);
                    AnimalsNight.setStage(e, 'returning');
                    return;
                }
                case 'returning':
                    if (AnimalsNight.isDisturbed(a) || !a.manual || a.manual.targetX === null || e.stageMs > AnimalsNight.RETURN_TIMEOUT_MS) {
                        AnimalsNight.release(e);
                    }
                    return;
            }
        });
    }

    private static setStage(e: Entry, stage: Entry['stage']): void {
        e.stage = stage;
        e.stageMs = 0;
    }

    /** Отпустить зверя на свою логику */
    private static release(e: Entry): void {
        if (e.animal.manual) {
            e.animal.setManual(false);
        }
        DayNight.fadeAlpha.delete(e.animal);
        AnimalsNight._entries.delete(e.animal);
    }

    private static canHide(a: Animal): boolean {
        return !a.isDowned && !a.isDead && !a.isRemoved && !a.isTamed && !a.isNocturnal && !a.manual && !AnimalsNight.isDisturbed(a);
    }

    /** Приручённый волк остаётся с жителями, даже если приручили уже после начала ухода */
    private static isDisturbed(a: Animal): boolean {
        return a.isDowned || a.isDead || a.isFleeing || a.isInCombat || a.isTamed;
    }

    /** Видимая область мира */
    private static get view(): { left: number; top: number; right: number; bottom: number } {
        const z = Camera.zoom || 1;
        const w = (Draw.canvas?.width ?? 0) / z;
        const h = (Draw.canvas?.height ?? 0) / z;
        return { left: Camera.x, top: Camera.y, right: Camera.x + w, bottom: Camera.y + h };
    }

    private static startLeaving(e: Entry, covers: Cover[]): void {
        const a = e.animal;
        e.back = { x: a.centerX, y: a.centerY };
        const v = AnimalsNight.view;
        const isOnScreen = a.x + a.width > v.left && a.x < v.right && a.y + a.height > v.top && a.y < v.bottom;
        if (!isOnScreen) {
            AnimalsNight.setStage(e, 'fadingOut'); //игрок не видит — исчезает на месте
            return;
        }
        const edge = AnimalsNight.offScreenPoint(a, v);
        const cover = AnimalsNight.pickCover(a, covers);
        // к укрытию, только если до него идти не дольше, чем до края экрана
        const target = cover && Math.hypot(cover.x - a.centerX, cover.y - a.centerY) <= Math.hypot(edge.x - a.centerX, edge.y - a.centerY) ? cover : edge;
        a.manualGoTo(target.x, target.y, false);
        AnimalsNight.setStage(e, 'leaving');
    }

    /** Точка позади ближайшего к зверю дерева/куста: центр зверя, чтобы его низ был чуть выше основания укрытия (рисуется за ним) */
    private static pickCover(a: Animal, covers: Cover[]): Point | null {
        let best: Cover | null = null;
        let bestDist = AnimalsNight.COVER_DISTANCE;
        for (const c of covers) {
            const d = Math.hypot(c.x + c.width / 2 - a.centerX, c.y + c.height - a.centerY);
            if (d < bestDist) {
                best = c;
                bestDist = d;
            }
        }
        if (!best) {
            return null;
        }
        return {
            x: best.x + best.width / 2 + (Math.random() - 0.5) * best.width * 0.15, //небольшой разброс, чтобы несколько зверей не слипались
            y: best.y + best.height - AnimalsNight.COVER_BEHIND_PX - a.height / 2,
        };
    }

    /** Зверь готовится уйти/уходит на ночь (ждёт очереди, идёт, тает): ни на кого не нападает */
    static isLeaving(animal: Animal): boolean {
        const stage = AnimalsNight._entries.get(animal)?.stage;
        return stage === 'waiting' || stage === 'leaving' || stage === 'fadingOut';
    }

    /** Зверь уходит прятаться (идёт к укрытию или тает за ним): укрытие его не просвечивает */
    static isHiding(obj: object): boolean {
        const stage = AnimalsNight._entries.get(obj as Animal)?.stage;
        return stage === 'leaving' || stage === 'fadingOut';
    }

    /** Точка за краем экрана в направлении от центра экрана к зверю */
    private static offScreenPoint(a: Animal, v: { left: number; top: number; right: number; bottom: number }): Point {
        const cx = (v.left + v.right) / 2;
        const cy = (v.top + v.bottom) / 2;
        let dx = a.centerX - cx;
        let dy = a.centerY - cy;
        if (Math.hypot(dx, dy) < 1) {
            const angle = Math.random() * Math.PI * 2;
            dx = Math.cos(angle);
            dy = Math.sin(angle);
        }
        const m = AnimalsNight.SCREEN_MARGIN + Math.max(a.width, a.height);
        // сколько шагов вдоль направления до выхода за край (с запасом)
        const tx = dx > 0 ? (v.right + m - a.centerX) / dx : dx < 0 ? (v.left - m - a.centerX) / dx : Infinity;
        const ty = dy > 0 ? (v.bottom + m - a.centerY) / dy : dy < 0 ? (v.top - m - a.centerY) / dy : Infinity;
        const t = Math.min(tx, ty);
        return { x: a.centerX + dx * t, y: a.centerY + dy * t };
    }
}
