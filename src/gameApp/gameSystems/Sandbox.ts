import { Draw } from './Draw';
import { Camera } from './Camera';

import { Animal } from '../animals/Animal';
import { Animals } from '../animals/Animals';
import { AnimalsStorage } from '../animals/AnimalsStorage';
import { Deer } from '../animals/Deer';
import { Hare } from '../animals/Hare';
import { SmokeSpider } from '../animals/SmokeSpider';
import { Wolf } from '../animals/Wolf';
import { Villager } from '../units/Villager';
import { Hero } from '../units/heroes/Hero';
import { Heroes } from '../units/heroes/Heroes';
import { HeroType, HERO_DEFS, HERO_TYPES } from '../units/heroes/HeroTypes';
import { Units } from '../units/Units';
import { Buildings } from '../buildings/Buildings';
import { Labels } from '../labels/Labels';
import { Resources } from '../resources/Resources';
import { MapStorage } from '../resources/MapStorage';
import { Building, BuildingType } from '../buildings/Building';
import { Lighting } from './Lighting';
import { SandboxStorage } from './SandboxStorage';
import { DayPhase } from './DayNight';
import { Cursor } from '../gamer/Cursor';
import { Gamer } from '../gamer/Gamer';
import { CreatureInfo } from '../gamer/CreatureInfo';

import villagerIcon from '../../assets/img/units/villager/initial.png';

export type SandboxHeroPalette = `hero_${HeroType}`;
export type SandboxPalette = 'deer' | 'hare' | 'wolf' | 'smokespider' | 'villager' | SandboxHeroPalette;

/** Герой, которого ставит кнопка палитры (null — не герой) */
export function sandboxHeroType(palette: SandboxPalette): HeroType | null {
    return palette.startsWith('hero_') ? palette.slice(5) as HeroType : null;
}
export type SandboxTarget = Animal | Villager;
/** control — выделять существ и управлять ими; player — клики игрока как в игре (лук, меч, разделка, рубка) */
export type SandboxTool = 'control' | 'player';

/** Сведения о выделенном существе для панели */
export type SandboxInfo = {
    kind: SandboxPalette;
    health: number;
    healthMax: number;
    x: number;
    y: number;
    stage: string; //стадия своей логики (для отладки)
    isManual: boolean;
    isDowned: boolean;
    isTamed: boolean;
    poses: string[];
    pose: string | null;
};

/**
 * Песочница (страница /sandbox) для проверки анимаций и скриптов существ.
 * Карта — общая сохранённая; звери, жители, строения и время суток сохраняются отдельно от игры (SandboxStorage),
 * ресурсы игрока не меняются.
 * Единичный статичный класс.
 */
export class Sandbox {
    static isActive: boolean = false;
    static palette: SandboxPalette | null = null;
    static selected: SandboxTarget | null = null;
    static selectedBuilding: Building | null = null; //выделенное строение (не одновременно с существом)
    static tool: SandboxTool = 'control';
    static timeScale: number = 1;
    static isTimePaused: boolean = false;
    static isRun: boolean = false; //ходить бегом (Shift — наоборот)
    static isLiveNight: boolean = false; //«Живая ночь»: ночью приходят дымные пауки, как в игре
    static isUiHovered: boolean = false;

    static readonly ICONS: Record<SandboxPalette, string> = {
        deer: Deer.EDITOR_IMAGE_URL,
        hare: Hare.EDITOR_IMAGE_URL,
        wolf: Wolf.EDITOR_IMAGE_URL,
        smokespider: SmokeSpider.EDITOR_IMAGE_URL,
        villager: villagerIcon,
        ...Object.fromEntries(HERO_TYPES.map(t => [`hero_${t}`, HERO_DEFS[t].image])) as Record<SandboxHeroPalette, string>,
    };
    private static readonly STEP_MS: number = 1000 / 60; //шаг кадра на паузе

    private static _stepMs: number = 0;
    private static _keys: Set<string> = new Set<string>();
    private static _isShift: boolean = false;
    private static _mouseX: number = 0;
    private static _mouseY: number = 0;
    private static _ghosts: Partial<Record<SandboxPalette, HTMLImageElement>> = {};
    private static readonly _listeners: Set<() => void> = new Set();

    static subscribe(listener: () => void): () => void {
        Sandbox._listeners.add(listener);
        return () => Sandbox._listeners.delete(listener);
    }

    static notify(): void {
        Sandbox._listeners.forEach(l => l());
    }

    /** Войти в песочницу: текущая игра сохраняется, мир заменяется сохранённой картой */
    static enter(): void {
        if (Sandbox.isActive) {
            return;
        }
        Units.save();
        AnimalsStorage.save();

        Sandbox.isActive = true;
        Gamer.isFrozen = true;
        Sandbox.palette = null;
        Sandbox.selected = null;
        Sandbox.selectedBuilding = null;
        Sandbox.tool = 'control';
        Sandbox.timeScale = 1;
        Sandbox.isTimePaused = false;
        Sandbox.isLiveNight = false;
        Sandbox._keys.clear();

        CreatureInfo.close();
        Buildings.select(null);
        Buildings.init();
        Buildings.isSandbox = true;
        Lighting.startSandbox();
        Units.init(); //сохранение жителей выключено, пока не вызван Units.loadSaved
        AnimalsStorage.init(); //то же для зверей
        Animals.init();
        Labels.init();
        Deer.init();
        Hare.init();
        Wolf.init();
        SmokeSpider.init();
        Resources.clear();
        MapStorage.loadSavedToResources();
        SandboxStorage.load(); //своё сохранение песочницы (если есть) поверх карты

        Camera.ignoredKeys = new Set(['w', 'a', 's', 'd']);
        window.addEventListener('beforeunload', SandboxStorage.save);
        document.addEventListener('keydown', Sandbox.onKeyDown);
        document.addEventListener('keyup', Sandbox.onKeyUp);
        window.addEventListener('blur', Sandbox.onBlur);
        Sandbox.notify();
    }

    /** Выйти из песочницы. После этого игру нужно перечитать из сохранения (Game.reloadState) */
    static exit(): void {
        if (!Sandbox.isActive) {
            return;
        }
        SandboxStorage.close(); //пока Sandbox.isActive и Lighting.currentMs — песочничные
        window.removeEventListener('beforeunload', SandboxStorage.save);
        Sandbox.select(null);
        Sandbox.selectedBuilding = null;
        Buildings.cancelPlacing();
        Buildings.isSandbox = false;
        Sandbox.isActive = false;
        Lighting.endSandbox(); //дальше день и ночь снова идут по сохранённому циклу
        Gamer.isFrozen = false;
        Sandbox.palette = null;
        Sandbox.timeScale = 1;
        Sandbox.isTimePaused = false;
        Camera.ignoredKeys = new Set();
        document.removeEventListener('keydown', Sandbox.onKeyDown);
        document.removeEventListener('keyup', Sandbox.onKeyUp);
        window.removeEventListener('blur', Sandbox.onBlur);
        Sandbox._keys.clear();
    }

    /** Сбросить песочницу: стереть её сохранение, заново загрузить карту со зверями с неё, строения убрать, время — день */
    static resetSaved(): void {
        Buildings.cancelPlacing();
        Buildings.all = [];
        Sandbox.selectedBuilding = null;
        Lighting.startSandbox();
        Sandbox.reloadMap();
        SandboxStorage.clear();
        SandboxStorage.save();
    }

    /** Заново загрузить сохранённую карту (со зверями с неё), жители убираются */
    static reloadMap(): void {
        Sandbox.select(null);
        Units.init();
        Animals.init();
        Labels.init();
        Resources.clear();
        MapStorage.loadSavedToResources();
        Sandbox.notify();
    }

    /** Убрать всех зверей и жителей */
    static clearCreatures(): void {
        Sandbox.select(null);
        [...Animals.all].forEach(a => Animals.removeById(a.id));
        Units.init();
        Sandbox.notify();
    }

    /** Убрать все строения (в песочнице ничего не сохраняется) */
    static clearBuildings(): void {
        Buildings.cancelPlacing();
        Buildings.all = [];
        Sandbox.selectedBuilding = null;
        Sandbox.notify();
    }

    static setPalette(palette: SandboxPalette | null): void {
        Sandbox.palette = Sandbox.palette === palette ? null : palette;
        if (Sandbox.palette) {
            Buildings.cancelPlacing();
        }
        Sandbox.notify();
    }

    /** Ставить строение (повторный клик по той же кнопке — выключить) */
    static setBuilding(type: BuildingType): void {
        if (Buildings.placing === type) {
            Buildings.cancelPlacing();
        }
        else {
            Sandbox.palette = null;
            Buildings.startPlacing(type);
        }
        Sandbox.notify();
    }

    static setDayPhase(phase: DayPhase): void {
        Lighting.setPhase(phase);
        Sandbox.notify();
    }

    /** Ползунок времени суток: позиция в цикле, мс */
    static setDayTime(ms: number): void {
        Lighting.setSandboxMs(ms);
        Sandbox.notify();
    }

    static setDayTimeRunning(isRunning: boolean): void {
        Lighting.isSandboxTimeRunning = isRunning;
        Sandbox.notify();
    }

    /** Скорость хода дня при включённом «Время идёт», 1..Lighting.SANDBOX_MAX_SPEED */
    static setDayTimeSpeed(speed: number): void {
        Lighting.sandboxSpeed = Math.max(1, Math.min(Lighting.SANDBOX_MAX_SPEED, speed));
        Sandbox.notify();
    }

    static setTool(tool: SandboxTool): void {
        Sandbox.tool = tool;
        Sandbox.notify();
    }

    static setTimeScale(scale: number): void {
        Sandbox.timeScale = Math.max(0.05, Math.min(4, scale));
        Sandbox.notify();
    }

    static toggleTimePause(): void {
        Sandbox.isTimePaused = !Sandbox.isTimePaused;
        Sandbox.notify();
    }

    /** Один кадр вперёд (на паузе) */
    static stepFrame(): void {
        Sandbox._stepMs += Sandbox.STEP_MS;
    }

    static setLiveNight(isOn: boolean): void {
        Sandbox.isLiveNight = isOn;
        Sandbox.notify();
    }

    static setRun(isRun: boolean): void {
        Sandbox.isRun = isRun;
        Sandbox.notify();
    }

    /** Время кадра с учётом скорости и паузы (камера двигается по реальному времени) */
    static scaleTime(drawsDiffMs: number): number {
        if (Sandbox.isTimePaused) {
            const step = Sandbox._stepMs;
            Sandbox._stepMs = 0;
            return step;
        }
        return drawsDiffMs * Sandbox.timeScale;
    }

    static select(target: SandboxTarget | null): void {
        const prev = Sandbox.selected;
        if (prev instanceof Animal && prev.manual) {
            prev.manual.keyDX = prev.manual.keyDY = 0;
        }
        Sandbox.selected = target;
        Sandbox.selectedBuilding = null;
        Units.select(target instanceof Villager ? target : null); //житель слушается приказов мышью, как в игре
        Sandbox.notify();
    }

    static selectBuilding(building: Building | null): void {
        Sandbox.select(null);
        Sandbox.selectedBuilding = building;
        Sandbox.notify();
    }

    /** Убрать выделенное существо или строение с карты */
    static removeSelected(): void {
        const b = Sandbox.selectedBuilding;
        if (b) {
            Buildings.all = Buildings.all.filter(x => x !== b);
            Sandbox.selectBuilding(null);
            return;
        }
        const s = Sandbox.selected;
        if (!s) {
            return;
        }
        Sandbox.select(null);
        if (s instanceof Villager) {
            s.stop();
            if (s instanceof Hero) {
                s.isRemovedFromMap = true; //убран кнопкой — без монумента
            }
            s.isDead = true; //Units уберёт в своей логике
        }
        else {
            Animals.removeById(s.id);
        }
    }

    // ---------- действия над выделенным ----------

    private static get selectedAnimal(): Animal | null {
        return Sandbox.selected instanceof Animal && !Sandbox.selected.isRemoved ? Sandbox.selected : null;
    }

    static setManual(isOn: boolean): void {
        Sandbox.selectedAnimal?.setManual(isOn);
        Sandbox.notify();
    }

    static setPose(pose: string): void {
        if (Sandbox.selected instanceof Villager) {
            Sandbox.selected.setSandboxPose(pose);
        }
        Sandbox.selectedAnimal?.setPose(pose);
        Sandbox.notify();
    }

    static setFacing(dx: number, dy: number): void {
        Sandbox.selected?.setFacing(dx, dy);
    }

    /** Попадание стрелой (летит со стороны (fromDX, fromDY) от животного) */
    static hitArrow(): void {
        const a = Sandbox.selectedAnimal;
        if (!a) {
            return;
        }
        const p = a.randomBodyPoint() ?? { x: a.centerX, y: a.centerY };
        const angle = Math.random() * Math.PI * 2;
        const fromX = p.x - Math.cos(angle) * 300;
        const fromY = p.y - Math.sin(angle) * 300;
        a.onArrowHit(p.x, p.y, angle, fromX, fromY);
        Sandbox.notify();
    }

    static hitMelee(): void {
        const a = Sandbox.selectedAnimal;
        if (a) {
            a.onMeleeHit(1, a.centerX, a.centerY, null);
        }
        else if (Sandbox.selected instanceof Villager) {
            Sandbox.selected.debugDamage(1);
        }
        Sandbox.notify();
    }

    static kill(): void {
        const s = Sandbox.selected;
        if (s instanceof Villager) {
            s.debugDamage(s.health);
        }
        else if (s) {
            s.debugKill();
        }
        Sandbox.notify();
    }

    static heal(): void {
        Sandbox.selected?.debugHeal();
        Sandbox.notify();
    }

    static tame(): void {
        const a = Sandbox.selectedAnimal;
        if (a instanceof Wolf) {
            a.debugTame();
        }
        Sandbox.notify();
    }

    static stopVillager(): void {
        if (Sandbox.selected instanceof Villager) {
            Sandbox.selected.stop();
        }
    }

    static getInfo(): SandboxInfo | null {
        const s = Sandbox.selected;
        if (!s) {
            return null;
        }
        if (s instanceof Villager) {
            const isHero = s instanceof Hero;
            return {
                kind: s instanceof Hero ? `hero_${s.type}` as SandboxHeroPalette : 'villager', health: s.health, healthMax: s.maxHealth, x: s.footX, y: s.footY,
                stage: s.taskName, isManual: true, isDowned: s.isDead, isTamed: false,
                poses: isHero ? [] : Villager.SANDBOX_POSES, pose: isHero ? null : s.sandboxPose, //у героев пока одна картинка
            };
        }
        const debug = s as unknown as { _stage?: string; _isWalking?: boolean };
        return {
            kind: s instanceof Wolf ? 'wolf' : s instanceof Hare ? 'hare' : s instanceof SmokeSpider ? 'smokespider' : 'deer',
            health: s.health, healthMax: s.healthMax, x: s.centerX, y: s.centerY,
            stage: debug._stage ?? s.currentState?.name ?? '-',
            isManual: !!s.manual, isDowned: s.isDowned, isTamed: s.isTamed,
            poses: Object.keys(s.getPoses()), pose: s.manual?.pose ?? null,
        };
    }

    // ---------- ввод ----------

    private static isTyping(event: KeyboardEvent): boolean {
        const t = event.target as HTMLElement | null;
        return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');
    }

    private static onKeyDown(event: KeyboardEvent): void {
        Sandbox._isShift = event.shiftKey;
        if (Sandbox.isTyping(event)) {
            return;
        }
        Sandbox._keys.add(event.code);
        switch (event.code) {
            case 'Escape':
                if (Buildings.isPlacing) {
                    Buildings.cancelPlacing();
                    Sandbox.notify();
                }
                else if (Sandbox.palette) {
                    Sandbox.setPalette(null);
                }
                else if (Sandbox.selectedBuilding) {
                    Sandbox.selectBuilding(null);
                }
                else {
                    Sandbox.select(null);
                }
                break;
            case 'Delete':
                Sandbox.removeSelected();
                break;
            case 'Space':
                event.preventDefault();
                Sandbox.toggleTimePause();
                break;
            case 'Period':
                Sandbox.stepFrame();
                break;
            case 'KeyR':
                Buildings.rotatePlacing(); //частокол поперёк ↔ вдоль
                break;
        }
    }

    private static onKeyUp(event: KeyboardEvent): void {
        Sandbox._isShift = event.shiftKey;
        Sandbox._keys.delete(event.code);
    }

    private static onBlur(): void {
        Sandbox._keys.clear();
        Sandbox._isShift = false;
    }

    private static get isRunNow(): boolean {
        return Sandbox.isRun !== Sandbox._isShift;
    }

    /** Мышь в песочнице (вместо игровой логики мыши) */
    static handleMouse(worldX: number, worldY: number, isLeftClick: boolean, isRightClick: boolean): void {
        Sandbox._mouseX = worldX;
        Sandbox._mouseY = worldY;
        Cursor.setCursor(Cursor.default);

        if (Buildings.isPlacing) {
            const wasPlacing = Buildings.placing;
            const countBefore = Buildings.all.length;
            Buildings.handleMouse(worldX, worldY, isLeftClick, isRightClick);
            if (Buildings.all.length > countBefore) {
                Buildings.cancelPlacing(); //поставили — режим размещения выключаем и выделяем построенное
                Sandbox.selectBuilding(Buildings.all[Buildings.all.length - 1]);
            }
            else if (wasPlacing !== Buildings.placing) {
                Sandbox.notify();
            }
            return;
        }

        if (isRightClick) {
            if (Sandbox.palette) {
                Sandbox.setPalette(null);
            }
            else {
                Sandbox.select(null);
                Sandbox.selectBuilding(null);
            }
            return;
        }

        if (Sandbox.palette) {
            if (isLeftClick) {
                Sandbox.place(Sandbox.palette, worldX, worldY);
            }
            return;
        }

        if (Heroes.sandboxMouse(worldX, worldY, isLeftClick)) {
            return; //монумент погибшего героя: клик — воскрешение
        }

        if (Sandbox.tool === 'player') {
            // клики игрока как в игре: лук/меч по зверям, разделка туш, рубка и сбор
            if (!Animals.mouseLogic(worldX, worldY, isLeftClick, true)
                && !Buildings.playerRepairMouse(Buildings.getBuildingAt(worldX, worldY), worldX, worldY, isLeftClick)) {
                Resources.mouseLogic(worldX, worldY, isLeftClick, true);
            }
            return;
        }

        const s = Sandbox.selected;
        const unit = Units.getAt(worldX, worldY);
        const animal = Animals.getAt(worldX, worldY);
        // у выделенного жителя клик по зверю (кроме живого ручного волка) — приказ охотиться/разделывать/кормить, а не выделение
        const isOrderTarget = s instanceof Villager && !unit && !!animal && !(animal.isTamed && !animal.isDowned);
        const creature = isOrderTarget ? null : (unit ?? animal);
        if (creature) {
            Cursor.setPointer();
            if (isLeftClick) {
                Sandbox.select(creature === Sandbox.selected ? null : creature);
            }
            return;
        }

        if (!s) {
            const building = Buildings.getBuildingAt(worldX, worldY);
            if (building) {
                Cursor.setPointer();
                if (isLeftClick) {
                    Sandbox.selectBuilding(building === Sandbox.selectedBuilding ? null : building);
                }
                return;
            }
        }

        if (s instanceof Villager) {
            Units.handleMouse(worldX, worldY, isLeftClick); //приказы как в игре: рубить, собирать, охотиться, нести, идти
            if (!s.isDead && !Units.selected.includes(s)) {
                Units.select(s); //в игре после приказа выделение снимается, а в песочнице житель остаётся выделенным (видно стадию)
            }
            return;
        }
        if (s && !s.isDowned && isLeftClick) {
            s.manualGoTo(worldX, worldY - s.height * 0.38, Sandbox.isRunNow); //клик — куда встанут ноги (центр выше на 0.38 высоты)
            Sandbox.notify();
        }
    }

    /** Поставить существо (ноги/центр — в точке клика) и выделить его */
    private static place(palette: SandboxPalette, x: number, y: number): void {
        let creature: SandboxTarget;
        const heroType = sandboxHeroType(palette);
        if (heroType) {
            const hero = new Hero(heroType, x, y + Hero.HEIGHT / 2);
            Units.villagers.push(hero);
            Sandbox.palette = null;
            Sandbox.select(hero);
            return;
        }
        switch (palette) {
            case 'villager': {
                const v = new Villager(null, x, y + Villager.HEIGHT / 2);
                Units.villagers.push(v);
                creature = v;
                break;
            }
            case 'deer':
                creature = new Deer(x - Deer.DISPLAY_WIDTH_PX / 2, y - Deer.DISPLAY_WIDTH_PX / 2);
                break;
            case 'hare':
                creature = new Hare(x - Hare.DISPLAY_WIDTH_PX / 2, y - Hare.DISPLAY_WIDTH_PX / 2);
                break;
            case 'smokespider':
                creature = new SmokeSpider(x - SmokeSpider.DISPLAY_WIDTH_PX / 2, y - SmokeSpider.DISPLAY_WIDTH_PX / 2);
                break;
            default:
                creature = new Wolf(x - Wolf.DISPLAY_WIDTH_PX / 2, y - Wolf.DISPLAY_WIDTH_PX / 2);
        }
        if (creature instanceof Animal) {
            Animals.add(creature);
        }
        Sandbox.palette = null; //поставили — режим размещения выключен
        Sandbox.select(creature);
    }

    /** Каждый кадр после логики существ: управление с клавиатуры, сброс выделения пропавших */
    static logic(drawsDiffMs: number): void {
        SandboxStorage.tick();
        const s = Sandbox.selected;
        if (s && (s instanceof Villager ? s.isDead : s.isRemoved)) {
            Sandbox.select(null);
            return;
        }
        if (!s) {
            return;
        }
        const k = Sandbox._keys;
        const dx = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
        const dy = (k.has('KeyS') ? 1 : 0) - (k.has('KeyW') ? 1 : 0);
        if (dx || dy) { //управляем с клавиатуры — камера держит существо в центре
            Camera.followPoint(s.x + s.width / 2, s.y + s.height / 2, drawsDiffMs);
        }
        if (s instanceof Villager) {
            s.manualMove(dx, dy, drawsDiffMs, Sandbox.isRunNow);
            if (!dx && !dy) {
                s.walkInPlace(drawsDiffMs, Sandbox.isRunNow);
            }
            return;
        }
        if (s.isDowned) {
            return;
        }
        if (dx || dy) {
            s.setManual(true);
        }
        if (s.manual) {
            s.manual.keyDX = dx;
            s.manual.keyDY = dy;
            if (dx || dy) {
                s.manual.isRun = Sandbox.isRunNow;
            }
        }
    }

    // ---------- отрисовка (в координатах мира) ----------

    /** Под существами: кольцо выделения и точка, куда идёт */
    static drawGround(): void {
        const s = Sandbox.selected;
        const ctx = Draw.ctx;
        const b = Sandbox.selectedBuilding;
        if (b && !Buildings.isPlacing) {
            const f = b.footprint;
            ctx.save();
            ctx.fillStyle = 'rgba(120, 220, 255, 0.18)';
            ctx.fillRect(f.left, f.top, f.right - f.left, f.bottom - f.top);
            ctx.lineWidth = 3;
            ctx.strokeStyle = 'rgba(120, 220, 255, 0.95)';
            ctx.strokeRect(f.left, f.top, f.right - f.left, f.bottom - f.top);
            ctx.restore();
        }
        if (!s) {
            return;
        }
        const cx = s instanceof Villager ? s.footX : s.centerX;
        const cy = s instanceof Villager ? s.footY : s.y + s.height * 0.88;
        const rx = s.width * (s instanceof Villager ? 0.4 : 0.42);
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, rx * 0.35, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(120, 220, 255, 0.18)';
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(120, 220, 255, 0.95)';
        ctx.stroke();
        if (s instanceof Animal && s.manual && s.manual.targetX !== null && s.manual.targetY !== null) {
            const tx = s.manual.targetX;
            const ty = s.manual.targetY + s.height * 0.38;
            ctx.beginPath();
            ctx.ellipse(tx, ty, 18, 7, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([8, 8]);
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.lineTo(tx, ty);
            ctx.stroke();
        }
        ctx.restore();
    }

    /** Над существами: призрак ставящегося существа под курсором */
    static drawOverlay(): void {
        const palette = Sandbox.palette;
        if (!palette || Sandbox.isUiHovered) {
            return;
        }
        let img = Sandbox._ghosts[palette];
        if (!img) {
            img = new Image();
            img.src = Sandbox.ICONS[palette];
            Sandbox._ghosts[palette] = img;
        }
        if (!img.complete || !img.width) {
            return;
        }
        const width = palette === 'deer' ? Deer.DISPLAY_WIDTH_PX
            : palette === 'hare' ? Hare.DISPLAY_WIDTH_PX
            : palette === 'wolf' ? Wolf.DISPLAY_WIDTH_PX
            : palette === 'smokespider' ? SmokeSpider.DISPLAY_WIDTH_PX
            : (sandboxHeroType(palette) ? Hero.HEIGHT : Villager.HEIGHT) / img.height * img.width;
        const height = width / img.width * img.height;
        const ctx = Draw.ctx;
        ctx.save();
        ctx.globalAlpha = 0.6;
        ctx.drawImage(img, Sandbox._mouseX - width / 2, Sandbox._mouseY - height / 2, width, height);
        ctx.restore();
    }
}
