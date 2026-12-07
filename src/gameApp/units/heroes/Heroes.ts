import { Hero } from './Hero';
import { HeroEffects } from './HeroEffects';
import { HeroType, HeroStat, HeroLevels, HERO_MAX_LEVEL, emptyLevels, heroLevelCost, heroStats } from './HeroTypes';
import { Units } from '../Units';
import { Villager } from '../Villager';
import { Animal } from '../../animals/Animal';
import { Draw } from '../../gameSystems/Draw';
import { Camera } from '../../gameSystems/Camera';
import { DayNight } from '../../gameSystems/DayNight';
import { GameClock } from '../../gameSystems/GameClock';
import { TabSync } from '../../gameSystems/TabSync';
import { Gamer } from '../../gamer/Gamer';
import { Cursor } from '../../gamer/Cursor';
import { CreatureInfo } from '../../gamer/CreatureInfo';
import { ObservableSavedValue } from '../../../models/common/ObservableSavedValue';
import { ContentBounds } from '../../helpers/ContentBounds';
import { TestMode } from '../../gameSystems/TestMode';

import StatueImage from '../../../assets/img/units/heroes/statue.png';

type SavedHero = {
    type: HeroType;
    xp: number;
    levels: HeroLevels;
    footX: number;
    footY: number;
    health: number;
    /** Герой погиб: на месте гибели стоит статуя */
    isStatue: boolean;
};

/** Статуя-монумент на месте гибели героя: днём светится, клик — окно воскрешения */
export class HeroStatue {
    static readonly HEIGHT: number = 230;
    static readonly image: HTMLImageElement = new Image();

    constructor(readonly type: HeroType, readonly footX: number, readonly footY: number) { }

    get height(): number {
        return HeroStatue.HEIGHT;
    }

    get width(): number {
        const img = HeroStatue.image;
        return img.height > 0 ? this.height / img.height * img.width : this.height * 0.5;
    }

    get x(): number {
        return this.footX - this.width / 2;
    }

    get y(): number {
        return this.footY - this.height;
    }

    containsPoint(px: number, py: number): boolean {
        const img = HeroStatue.image;
        const r = img.complete && img.width > 0 ? ContentBounds.get(img, 0, 0, img.width, img.height) : null;
        if (!r) {
            return px > this.x && px < this.x + this.width && py > this.y && py < this.footY;
        }
        const k = this.height / img.height;
        return px >= this.x + r.x * k && px <= this.x + (r.x + r.w) * k && py >= this.y + r.y * k && py <= this.y + (r.y + r.h) * k;
    }

    draw(): void {
        const img = HeroStatue.image;
        if (!img.complete || img.width <= 0) {
            return;
        }
        Draw.ctx.drawImage(img, this.x, this.y, this.width, this.height);
    }

    /** Насколько сильно светится: днём ярко, ночью нет */
    static get glowLevel(): number {
        return Math.max(0, 1 - DayNight.nightness * 1.6);
    }

    /** Сияние вокруг статуи (поверх мира, без затемнения) */
    drawGlow(): void {
        const level = HeroStatue.glowLevel;
        if (level <= 0) {
            return;
        }
        const ctx = Draw.ctx;
        const cx = this.footX;
        const cy = this.y + this.height * 0.45;
        const pulse = 0.85 + 0.15 * Math.sin(GameClock.now / 600);
        // лучи
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.translate(cx, cy);
        ctx.rotate(GameClock.now / 9000);
        for (let i = 0; i < 10; i++) {
            ctx.rotate(Math.PI * 2 / 10);
            const g = ctx.createLinearGradient(0, 0, 0, -this.height * 0.95);
            g.addColorStop(0, `rgba(255, 235, 150, ${0.28 * level * pulse})`);
            g.addColorStop(1, 'rgba(255, 235, 150, 0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.moveTo(-8, 0);
            ctx.lineTo(-26, -this.height * 0.95);
            ctx.lineTo(26, -this.height * 0.95);
            ctx.lineTo(8, 0);
            ctx.closePath();
            ctx.fill();
        }
        ctx.restore();
        HeroEffects.drawGlow(ctx, cx, cy, this.height * 0.75, '255, 225, 130', 0.55 * level * pulse);
        HeroEffects.drawGlow(ctx, cx, cy, this.height * 0.3, '255, 250, 220', 0.4 * level * pulse);
    }
}

/** Вспышка воскрешения: свет плавно нарастает и закрывает статую, на пике статуя сменяется героем, свет гаснет */
type Revival = { statue: HeroStatue; ms: number; isSwapped: boolean; isMain: boolean };

/** Герой игрока: выбор в начале игры, сохранение, опыт, прокачка, статуя после гибели и воскрешение - единичный статичный класс */
export class Heroes {
    static readonly REVIVE_COST = { food: 100, wood: 20 };
    static readonly REVIVAL_MS: number = 2000; //вся вспышка
    static readonly REVIVAL_SWAP: number = 0.45; //доля вспышки, на которой статуя сменяется героем (свет на пике)
    /** Опыт за убитого монстра = его здоровье × XP_PER_HEALTH */
    static readonly XP_PER_HEALTH: number = 2;

    static hero: Hero | null = null;
    /** Статуя погибшего героя игрока (окно воскрешения за ресурсы) */
    static statue: HeroStatue | null = null;
    /** Статуи других героев (песочница): воскрешаются кликом бесплатно */
    static extraStatues: HeroStatue[] = [];
    /** Открыто окно статуи */
    static isStatueDialogOpen: boolean = false;
    private static revivals: Revival[] = [];

    private static readonly _type = new ObservableSavedValue<HeroType | null>('hero_type', null);
    private static readonly _saved = new ObservableSavedValue<SavedHero | null>('hero_state', null);
    private static xp: number = 0;
    private static levels: HeroLevels = emptyLevels();
    private static isLoaded: boolean = false;
    private static isListening: boolean = false;

    private static readonly _listeners: Set<() => void> = new Set();

    static subscribe(listener: () => void): () => void {
        Heroes._listeners.add(listener);
        return () => Heroes._listeners.delete(listener);
    }

    private static notify(): void {
        Heroes._listeners.forEach(l => l());
    }

    static get chosenType(): HeroType | null {
        return Heroes._type.value ?? null;
    }

    /** Нужно показать выбор героя */
    static get needsChoice(): boolean {
        return Heroes.isLoaded && !Heroes.chosenType && !TestMode.isActive; //загружается только в обычной игре (не в редакторе и песочнице); в тестах героя нет
    }

    static init(): void {
        Heroes.hero = null;
        Heroes.statue = null;
        Heroes.extraStatues = [];
        Heroes.revivals = [];
        Heroes.isStatueDialogOpen = false;
        Heroes.isLoaded = false;
        HeroEffects.init();
        if (!HeroStatue.image.src) {
            HeroStatue.image.src = StatueImage;
        }
        if (!Heroes.isListening) {
            Heroes.isListening = true;
            Animal.killListeners.add(Heroes.onAnimalKilled);
        }
        Heroes.notify();
    }

    /** Восстановить героя или его статую (после Units.loadSaved) */
    static loadSaved(): void {
        Heroes.hero = null;
        Heroes.statue = null;
        Heroes.revivals = [];
        const type = Heroes.chosenType;
        const s = Heroes._saved.value;
        Heroes.xp = 0;
        Heroes.levels = emptyLevels();
        if (type && s && s.type === type && Number.isFinite(s.footX) && Number.isFinite(s.footY)) {
            Heroes.xp = Math.max(0, s.xp || 0);
            Heroes.levels = { ...emptyLevels(), ...(s.levels ?? {}) };
            if (s.isStatue) {
                Heroes.statue = new HeroStatue(type, s.footX, s.footY);
            }
            else {
                Heroes.spawn(type, s.footX, s.footY, s.health);
            }
        }
        else if (type) {
            const p = Heroes.screenCenter();
            Heroes.spawn(type, p.x, p.y, null);
        }
        Heroes.isLoaded = true;
        Heroes.notify();
    }

    /** Не сохранять (редактор карты, песочница) до следующего loadSaved */
    static stopSaving(): void {
        Heroes.isLoaded = false;
    }

    static save(): void {
        if (!Heroes.isLoaded || !TabSync.isActive) {
            return;
        }
        const type = Heroes.chosenType;
        if (!type) {
            return;
        }
        const h = Heroes.hero;
        const st = Heroes.statue;
        if (h) {
            Heroes.xp = h.xp;
            Heroes.levels = { ...h.levels };
        }
        const pos = h ? { footX: h.footX, footY: h.footY } : st ? { footX: st.footX, footY: st.footY } : null;
        if (!pos) {
            return;
        }
        Heroes._saved.value = {
            type, xp: Heroes.xp, levels: Heroes.levels, ...pos,
            health: h ? h.health : 0,
            isStatue: !h,
        };
    }

    private static screenCenter(): { x: number; y: number } {
        const canvas = Draw.canvas;
        return { x: Camera.screenToWorldX(canvas.width / 2), y: Camera.screenToWorldY(canvas.height / 2) };
    }

    private static spawn(type: HeroType, footX: number, footY: number, health: number | null): Hero {
        const hero = new Hero(type, footX, footY);
        hero.xp = Heroes.xp;
        hero.levels = { ...Heroes.levels };
        hero.health = health !== null && Number.isFinite(health) && health > 0 ? Math.min(health, hero.maxHealth) : hero.maxHealth;
        Heroes.hero = hero;
        Units.villagers.push(hero);
        return hero;
    }

    /** Игрок выбрал героя в начале игры: появляется в центре экрана */
    static choose(type: HeroType): void {
        if (Heroes.chosenType) {
            return;
        }
        Heroes._type.value = type;
        Heroes.xp = 0;
        Heroes.levels = emptyLevels();
        const p = Heroes.screenCenter();
        Heroes.spawn(type, p.x, p.y, null);
        Heroes.save();
        Heroes.notify();
    }

    /** Опыт: монстр убит в радиусе XP_RADIUS от живого героя */
    private static onAnimalKilled(animal: Animal): void {
        const h = Heroes.hero;
        if (!h || h.isDead || !animal.isPredator || animal.isTamed) {
            return;
        }
        if (Math.hypot(animal.centerX - h.footX, animal.centerY - h.footY) > Hero.XP_RADIUS) {
            return;
        }
        const xp = Math.max(1, Math.round(animal.healthMax * Heroes.XP_PER_HEALTH));
        h.xp += xp;
        HeroEffects.burst(h.footX, h.footY - h.height * 0.5, 40, '255, 230, 120', 500);
        Heroes.notify();
    }

    static canUpgrade(stat: HeroStat): boolean {
        const h = Heroes.hero;
        return !!h && !h.isDead && heroStats(h.def).includes(stat) && h.levels[stat] < HERO_MAX_LEVEL && h.xp >= heroLevelCost(h.levels[stat]);
    }

    static upgrade(stat: HeroStat): void {
        const h = Heroes.hero;
        if (!h || !Heroes.canUpgrade(stat)) {
            return;
        }
        const ratio = h.health / h.maxHealth;
        h.xp -= heroLevelCost(h.levels[stat]);
        h.levels[stat]++;
        if (stat === 'health') {
            h.health = Math.min(h.maxHealth, ratio * h.maxHealth + h.def.health * 0.15); //прибавка здоровья сразу
        }
        Heroes.save();
        Heroes.notify();
    }

    /** Units: герой погиб — на месте гибели встаёт статуя */
    static onHeroDied(hero: Hero): void {
        if (hero.isRemovedFromMap) {
            return;
        }
        if (hero !== Heroes.hero) {
            //герой песочницы: на месте гибели тоже монумент
            Heroes.extraStatues.push(new HeroStatue(hero.type, hero.footX, hero.footY));
            HeroEffects.burst(hero.footX, hero.footY - HeroStatue.HEIGHT * 0.5, HeroStatue.HEIGHT, '255, 240, 200', 900);
            return;
        }
        Heroes.xp = hero.xp;
        Heroes.levels = { ...hero.levels };
        Heroes.hero = null;
        Heroes.statue = new HeroStatue(hero.type, hero.footX, hero.footY);
        HeroEffects.burst(hero.footX, hero.footY - HeroStatue.HEIGHT * 0.5, HeroStatue.HEIGHT, '255, 240, 200', 900);
        Heroes.save();
        Heroes.notify();
    }

    static get isDay(): boolean {
        return !DayNight.isNight;
    }

    static get canRevive(): boolean {
        return !!Heroes.statue && !Heroes.revivals.some(r => r.isMain) && Heroes.isDay && Gamer.canAfford(Heroes.REVIVE_COST);
    }

    /** Воскресить героя: плата, затем вспышка, на пике которой статуя сменяется героем с полным здоровьем */
    static revive(): void {
        const st = Heroes.statue;
        if (!st || !Heroes.canRevive || !Gamer.spend(Heroes.REVIVE_COST)) {
            return;
        }
        Heroes.revivals.push({ statue: st, ms: 0, isSwapped: false, isMain: true });
        Heroes.closeStatueDialog();
    }

    private static isReviving(st: HeroStatue): boolean {
        return Heroes.revivals.some(r => r.statue === st);
    }

    /** Песочница: наведение на монумент героя — рука, клик — бесплатное воскрешение. true — обработано */
    static sandboxMouse(worldX: number, worldY: number, isClick: boolean): boolean {
        const st = Heroes.extraStatues.find(s => !Heroes.isReviving(s) && s.containsPoint(worldX, worldY));
        if (!st) {
            return false;
        }
        Cursor.setPointer();
        if (isClick) {
            Heroes.revivals.push({ statue: st, ms: 0, isSwapped: false, isMain: false });
        }
        return true;
    }

    static openStatueDialog(): void {
        Heroes.isStatueDialogOpen = true;
        Heroes.notify();
    }

    static closeStatueDialog(): void {
        Heroes.isStatueDialogOpen = false;
        Heroes.notify();
    }

    /** Units.logic: погибший герой убирается отсюда (без тела) */
    static isHero(v: Villager): v is Hero {
        return v instanceof Hero;
    }

    static logic(drawsDiffMs: number): void {
        HeroEffects.logic(drawsDiffMs);
        Heroes.revivals.forEach(r => {
            r.ms += drawsDiffMs;
            if (r.isSwapped || r.ms < Heroes.REVIVAL_MS * Heroes.REVIVAL_SWAP) {
                return;
            }
            r.isSwapped = true;
            const st = r.statue;
            if (r.isMain) {
                Heroes.statue = null;
                Heroes.spawn(st.type, st.footX, st.footY, null);
                Heroes.save();
                Heroes.notify();
            }
            else {
                Heroes.extraStatues = Heroes.extraStatues.filter(s => s !== st);
                Units.villagers.push(new Hero(st.type, st.footX, st.footY));
            }
        });
        Heroes.revivals = Heroes.revivals.filter(r => r.ms < Heroes.REVIVAL_MS);
        if (Heroes.isStatueDialogOpen && !Heroes.statue) {
            Heroes.closeStatueDialog();
        }
        if (CreatureInfo.target instanceof Hero && CreatureInfo.target !== Heroes.hero) {
            CreatureInfo.close();
        }
    }

    /** Объекты для общей сортировки мира */
    static get worldObjects(): HeroStatue[] {
        return Heroes.statue ? [Heroes.statue, ...Heroes.extraStatues] : Heroes.extraStatues;
    }

    /** Мышь: наведение на статую — рука, клик — окно воскрешения. true — обработано */
    static handleMouse(worldX: number, worldY: number, isClick: boolean): boolean {
        const st = Heroes.statue;
        if (!st || Heroes.isReviving(st) || !st.containsPoint(worldX, worldY)) {
            return false;
        }
        Cursor.setPointer();
        if (isClick) {
            Heroes.openStatueDialog();
        }
        return true;
    }

    /** Свечение статуи, посоха, эффекты умений и вспышка воскрешения — поверх мира, без ночного затемнения */
    static drawOverlay(): void {
        Heroes.worldObjects.forEach(st => st.drawGlow());
        Units.villagers.forEach(v => v instanceof Hero && v.drawGlow()); //и герои, поставленные в песочнице
        HeroEffects.draw();
        Heroes.revivals.forEach(r => Heroes.drawRevival(r));
    }

    private static drawRevival(r: Revival): void {
        const t = r.ms / Heroes.REVIVAL_MS;
        const swap = Heroes.REVIVAL_SWAP;
        // плавно нарастает до пика (раньше подмены), держится полным светом вокруг подмены и плавно гаснет
        const smooth = (x: number) => x * x * (3 - 2 * x);
        const riseEnd = swap - 0.12;
        const holdEnd = swap + 0.15;
        const level = t < riseEnd
            ? smooth(Math.min(1, t / riseEnd))
            : t < holdEnd ? 1 : smooth(Math.max(0, 1 - (t - holdEnd) / (1 - holdEnd)));
        const st = r.statue;
        const ctx = Draw.ctx;
        const cx = st.footX;
        const cy = st.footY - st.height * 0.5;
        const radius = st.height * (0.8 + 0.5 * level);
        HeroEffects.drawGlow(ctx, cx, cy, radius * 1.6, '255, 220, 120', 0.7 * level);
        // плотное ядро света полностью закрывает фигуру на пике
        ctx.save();
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
        g.addColorStop(0, `rgba(255, 255, 245, ${level})`);
        g.addColorStop(0.7, `rgba(255, 250, 225, ${level})`);
        g.addColorStop(1, 'rgba(255, 240, 190, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(cx, cy, radius * 0.75, radius, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }
}
