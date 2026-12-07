import { Villager } from '../Villager';
import { Arrows } from '../Arrows';
import { Units } from '../Units';
import { Draw } from '../../gameSystems/Draw';
import { AudioSystem } from '../../gameSystems/AudioSystem';
import { GameClock } from '../../gameSystems/GameClock';
import { Animal } from '../../animals/Animal';
import { Animals } from '../../animals/Animals';
import type { Tree } from '../../resources/mined/Tree';
import type { ResourceMined } from '../../resources/mined/ResourceMined';
import type { ResourceCollected } from '../../resources/collected/ResourceCollected';
import type { Building } from '../../buildings/Building';
import { HeroEffects } from './HeroEffects';
import { HeroType, HeroDef, HeroLevels, HeroStat, HERO_DEFS, HERO_LEVEL_BONUS, emptyLevels } from './HeroTypes';

import swordAttackSound from '../../../assets/sounds/sword_attack.mp3';

type BuffKind = 'attack' | 'defense' | 'speed';

/**
 * Герой — особый житель игрока: не работает, не ест и не уходит ночью домой, сам нападает на монстров рядом.
 * Получает опыт за монстров, убитых в радиусе XP_RADIUS, опыт тратится на прокачку характеристик и умений.
 */
export class Hero extends Villager {
    static readonly HEIGHT: number = 182; //высота героя на карте (px мира): чуть крупнее жителя (160)
    static readonly XP_RADIUS: number = 1000; //монстры, убитые ближе, дают опыт
    static readonly ALERT_RADIUS: number = 550; //сам нападает на монстров ближе

    // целитель
    static readonly HEAL_MS: number = 1500; //лечение одного раненого
    static readonly HEAL_AMOUNT: number = 3;
    static readonly HEAL_RADIUS: number = 450;
    static readonly HEAL_SEEK_RADIUS: number = 1500; //раненых дальше HEAL_RADIUS, но ближе этого — целитель идёт к ним сам
    private static readonly HEAL_SEEK_MS: number = 400; //как часто пересматривает, к кому идти
    static readonly MASS_HEAL_MS: number = 14000;
    static readonly MASS_HEAL_AMOUNT: number = 4;
    static readonly MASS_HEAL_RADIUS: number = 500;
    static readonly BUFF_MS: number = 16000; //благословение (по кругу: атака, защита, скорость)
    static readonly BUFF_VALUE: number = 0.25;
    static readonly BUFF_DURATION_MS: number = 12000;
    static readonly BUFF_RADIUS: number = 500;
    // волшебник
    static readonly LIGHTNING_MS: number = 5000;
    static readonly LIGHTNING_DAMAGE: number = 4;
    static readonly METEOR_MS: number = 16000;
    static readonly METEOR_DAMAGE: number = 9;
    // тёмный эльф
    static readonly TELEPORT_MS: number = 9000;
    static readonly TELEPORT_RANGE: number = 900;
    static readonly BACKSTAB_MULTIPLIER: number = 2;

    private static readonly images: Map<HeroType, HTMLImageElement> = new Map();
    /** Выделенный герой: светлее и со светящимся контуром — готовится один раз (ctx.filter каждый кадр очень медленный) */
    private static readonly glowImages: Map<HTMLImageElement, HTMLCanvasElement> = new Map();
    private static readonly HERO_GLOW_PAD: number = 10; //запас по краям под свечение (px картинки)

    private static glowImage(img: HTMLImageElement): HTMLCanvasElement {
        let canvas = Hero.glowImages.get(img);
        if (!canvas) {
            const pad = Hero.HERO_GLOW_PAD;
            canvas = document.createElement('canvas');
            canvas.width = img.width + pad * 2;
            canvas.height = img.height + pad * 2;
            const ctx = canvas.getContext('2d')!;
            ctx.filter = 'brightness(1.15) drop-shadow(0 0 4px rgba(255, 240, 160, 0.95))';
            ctx.drawImage(img, pad, pad);
            Hero.glowImages.set(img, canvas);
        }
        return canvas;
    }

    readonly logKey: string = 'Hero';
    readonly def: HeroDef;
    levels: HeroLevels = emptyLevels();
    /** Неистраченный опыт */
    xp: number = 0;

    private _healMs: number = 0;
    /** Задание «идти к раненому», выданное самим целителем (приказ игрока его заменяет) */
    private _seekTask: object | null = null;
    private _seekMs: number = 0;
    private _massHealMs: number = Hero.MASS_HEAL_MS; //умения готовы сразу
    private _buffMs: number = Hero.BUFF_MS;
    private _buffIndex: number = 0;
    private _lightningMs: number = Hero.LIGHTNING_MS;
    private _meteorMs: number = Hero.METEOR_MS;
    private _teleportMs: number = Hero.TELEPORT_MS;
    private _strikeMs: number = 0; //рывок при ударе (для отрисовки)
    private _strikeDir: number = 1;
    private _castMs: number = 0; //свечение навершия посоха при заклинании

    constructor(type: HeroType, footX: number, footY: number) {
        super(null, footX, footY);
        this.def = HERO_DEFS[type];
        this.health = this.maxHealth;
        Hero.image(type);
    }

    get type(): HeroType {
        return this.def.type;
    }

    static image(type: HeroType): HTMLImageElement {
        let img = Hero.images.get(type);
        if (!img) {
            img = new Image();
            img.src = HERO_DEFS[type].image;
            Hero.images.set(type, img);
        }
        return img;
    }

    /** Множитель характеристики от уровня */
    levelMul(stat: HeroStat): number {
        return 1 + this.levels[stat] * HERO_LEVEL_BONUS[stat];
    }

    // ---------- характеристики ----------

    get maxHealth(): number {
        return this.def.health * this.levelMul('health');
    }

    get moveSpeed(): number {
        return this.def.speed * this.levelMul('speed') * (1 + this.buffSpeed);
    }

    get meleeDamage(): number {
        return this.def.meleeDamage * this.levelMul('attack') * (1 + this.buffAttack);
    }

    get rangedDamage(): number {
        const level = this.type === 'wizard' ? this.levelMul('skill1') : this.levelMul('attack');
        return this.def.rangedDamage * level * (1 + this.buffAttack);
    }

    get swingMs(): number {
        return this.def.swingMs;
    }

    get aimMs(): number {
        return this.def.aimMs;
    }

    get shootRange(): number {
        return this.def.shootRange;
    }

    get alertRadius(): number {
        return Hero.ALERT_RADIUS;
    }

    get canMelee(): boolean {
        return this.def.meleeDamage > 0;
    }

    get canShoot(): boolean {
        return this.def.rangedDamage > 0;
    }

    get isFighter(): boolean {
        return this.canMelee || this.canShoot;
    }

    get isEater(): boolean {
        return false;
    }

    get isWorker(): boolean {
        return false;
    }

    /** Урон в секунду (для окна героя) */
    get attackPerSecond(): number {
        const melee = this.canMelee ? this.meleeDamage / (this.swingMs / 1000) : 0;
        const ranged = this.canShoot ? this.rangedDamage / ((this.aimMs + 350) / 1000) : 0;
        return Math.max(melee, ranged);
    }

    get defense(): number {
        return this.def.defense;
    }

    protected takenDamage(damage: number): number {
        return damage * (1 - this.def.defense) * (1 - this.buffDefense);
    }

    // ---------- размеры ----------

    get height(): number {
        return Hero.HEIGHT;
    }

    get width(): number {
        const img = Hero.image(this.type);
        return img.height > 0 ? this.height / img.height * img.width : this.height * 0.6;
    }

    /** Откуда вылетает выстрел (лук, ружьё) */
    protected get bowPoint(): { x: number; y: number } {
        return this.staffPoint;
    }

    /** Навершие посоха (целитель, волшебник) или оружие — точка из описания героя */
    private get staffPoint(): { x: number; y: number } {
        const [fx, fy] = this.def.tip;
        return { x: this.footX + this.width * (fx - 0.5), y: this.footY - this.height * (1 - fy) };
    }

    // ---------- приказы: герой не работает — идёт к указанному месту ----------

    private walkNear(x: number, y: number): void {
        this.commandWalk(x, y);
    }

    commandChop(tree: Tree): void {
        this.walkNear(tree.x + tree.width / 2, tree.y + tree.height + 20);
    }

    commandGather(source: ResourceMined): void {
        this.walkNear(source.x + source.width / 2, source.y + source.height + 20);
    }

    commandPickup(load: ResourceCollected): void {
        this.walkNear(load.x + load.width / 2, load.y + load.height);
    }

    commandDeliver(building: Building): void {
        const f = building.footprint;
        this.walkNear((f.left + f.right) / 2, f.bottom + 30);
    }

    commandRepair(building: Building): void {
        this.commandDeliver(building);
    }

    commandFeed(animal: Animal): void {
        this.walkNear(animal.centerX, animal.y + animal.height);
    }

    orderHunt(animal: Animal): void {
        if (this.isFighter && animal.isPredator && !animal.isDowned && !animal.isTamed) {
            super.orderHunt(animal);
            return;
        }
        this.walkNear(animal.centerX, animal.y + animal.height); //мирных зверей герой не трогает
    }

    protected monsterAlertLogic(drawsDiffMs: number): boolean {
        return this.isFighter ? super.monsterAlertLogic(drawsDiffMs) : false;
    }

    // ---------- атаки ----------

    protected shootAt(animal: Animal): void {
        const from = this.def.shot === 'fireball' ? this.staffPoint : this.bowPoint;
        switch (this.def.shot) {
            case 'arrow':
                Arrows.shoot(from.x, from.y, animal, this, this.rangedDamage);
                break;
            case 'bullet':
                HeroEffects.bullet(from.x, from.y, animal, this.rangedDamage, this);
                break;
            case 'fireball':
                this._castMs = 400;
                HeroEffects.fireball(from.x, from.y, animal, this.rangedDamage, this);
                break;
        }
    }

    protected meleeStrike(animal: Animal): void {
        AudioSystem.playAt(this.footX, this.footY, swordAttackSound, 100, this.type === 'berserker' ? 0.8 : 1, true);
        this._strikeMs = 220;
        this._strikeDir = animal.centerX >= this.footX ? 1 : -1;
        animal.onMeleeHit(this.meleeDamage, animal.centerX, animal.centerY, this);
    }

    /** Цель текущего боя (null — не дерётся) */
    private get fightTarget(): Animal | null {
        const t = this._task;
        if (t.kind !== 'hunt') {
            return null;
        }
        const a = t.animal;
        return a.isDowned || a.isRemoved || a.isTamed ? null : a;
    }

    private static isMonster(a: Animal): boolean {
        return a.isPredator && !a.isTamed && !a.isDowned && !a.isRemoved;
    }

    // ---------- логика ----------

    logic(drawsDiffMs: number): void {
        super.logic(drawsDiffMs);
        this._strikeMs = Math.max(0, this._strikeMs - drawsDiffMs);
        this._castMs = Math.max(0, this._castMs - drawsDiffMs);
        if (this.isDead) {
            return;
        }
        switch (this.type) {
            case 'healer':
                this.healerLogic(drawsDiffMs);
                break;
            case 'wizard':
                this.wizardLogic(drawsDiffMs);
                break;
            case 'darkElf':
                this.darkElfLogic(drawsDiffMs);
                break;
        }
    }

    /** Свои: жители и герой в радиусе */
    private alliesNear(radius: number): Villager[] {
        return Units.villagers.filter(v => !v.isDead && Math.hypot(v.footX - this.footX, v.footY - this.footY) <= radius);
    }

    private isMonsterNear(radius: number): boolean {
        return Animals.all.some(a => Hero.isMonster(a) && Math.hypot(a.centerX - this.footX, a.centerY - this.footY) <= radius);
    }

    /**
     * Целитель сам идёт к раненым: если рядом (в HEAL_RADIUS) лечить некого, а дальше (до HEAL_SEEK_RADIUS) есть раненый —
     * подходит к нему на расстояние лечения. Только когда стоит без дела или уже идёт к раненому сам: приказ игрока не перебивает.
     */
    private seekWoundedLogic(drawsDiffMs: number): void {
        this._seekMs += drawsDiffMs;
        if (this._seekMs < Hero.HEAL_SEEK_MS) {
            return;
        }
        this._seekMs = 0;
        const isSeeking = this._seekTask !== null && this._task === this._seekTask;
        if (!isSeeking) {
            this._seekTask = null;
            if (this._task.kind !== 'idle') {
                return; //занят приказом игрока
            }
        }
        const wounded = Units.villagers
            .filter(v => v !== this && !v.isDead && v.health < v.maxHealth - 0.05)
            .map(v => ({ v, dist: Math.hypot(v.footX - this.footX, v.footY - this.footY) }))
            .filter(o => o.dist <= Hero.HEAL_SEEK_RADIUS)
            .sort((a, b) => (a.v.health / a.v.maxHealth) - (b.v.health / b.v.maxHealth) || a.dist - b.dist);
        const target = wounded[0];
        if (!target || target.dist <= Hero.HEAL_RADIUS * 0.6) {
            if (isSeeking) {
                this.stop(); //дошёл или лечить некого — стоит и лечит
                this._seekTask = null;
            }
            return;
        }
        // подходим со своей стороны на расстояние уверенного лечения
        const k = Hero.HEAL_RADIUS * 0.45 / target.dist;
        this.commandWalk(target.v.footX + (this.footX - target.v.footX) * k, target.v.footY + (this.footY - target.v.footY) * k);
        this._seekTask = this._task;
    }

    private healerLogic(drawsDiffMs: number): void {
        this.seekWoundedLogic(drawsDiffMs);
        // лечение одного: самый раненый рядом
        this._healMs = Math.min(Hero.HEAL_MS, this._healMs + drawsDiffMs);
        if (this._healMs >= Hero.HEAL_MS) {
            const target = this.alliesNear(Hero.HEAL_RADIUS)
                .filter(v => v.health < v.maxHealth - 0.05)
                .sort((a, b) => a.health / a.maxHealth - b.health / b.maxHealth)[0];
            if (target) {
                this._healMs = 0;
                this._castMs = 400;
                const from = this.staffPoint;
                HeroEffects.healBeam(from.x, from.y, target.footX, target.footY - target.height * 0.5);
                target.heal(Hero.HEAL_AMOUNT * this.levelMul('skill1'));
            }
        }
        // массовое лечение: ранены двое и больше или кто-то тяжело
        this._massHealMs = Math.min(Hero.MASS_HEAL_MS, this._massHealMs + drawsDiffMs);
        if (this._massHealMs >= Hero.MASS_HEAL_MS) {
            const allies = this.alliesNear(Hero.MASS_HEAL_RADIUS);
            const hurt = allies.filter(v => v.health < v.maxHealth - 0.05);
            if (hurt.length >= 2 || hurt.some(v => v.health < v.maxHealth * 0.5)) {
                this._massHealMs = 0;
                this._castMs = 700;
                HeroEffects.ring(this.footX, this.footY, Hero.MASS_HEAL_RADIUS, '255, 230, 110');
                hurt.forEach(v => {
                    v.heal(Hero.MASS_HEAL_AMOUNT * this.levelMul('skill2'));
                    HeroEffects.burst(v.footX, v.footY - v.height * 0.5, 50, '255, 240, 150', 600);
                });
            }
        }
        // благословение: только когда рядом монстры
        this._buffMs = Math.min(Hero.BUFF_MS, this._buffMs + drawsDiffMs);
        if (this._buffMs >= Hero.BUFF_MS && this.isMonsterNear(Hero.ALERT_RADIUS + 200)) {
            this._buffMs = 0;
            this._castMs = 700;
            const kinds: BuffKind[] = ['attack', 'defense', 'speed'];
            const kind = kinds[this._buffIndex % kinds.length];
            this._buffIndex++;
            const value = Hero.BUFF_VALUE * this.levelMul('skill3');
            HeroEffects.ring(this.footX, this.footY, Hero.BUFF_RADIUS, Hero.buffColor(kind));
            this.alliesNear(Hero.BUFF_RADIUS).forEach(v => v.applyBuff(kind, Math.min(0.8, value), Hero.BUFF_DURATION_MS));
        }
    }

    static buffColor(kind: BuffKind): string {
        switch (kind) {
            case 'attack': return '255, 90, 60';
            case 'defense': return '120, 170, 255';
            default: return '120, 255, 140';
        }
    }

    private wizardLogic(drawsDiffMs: number): void {
        this._lightningMs = Math.min(Hero.LIGHTNING_MS, this._lightningMs + drawsDiffMs);
        this._meteorMs = Math.min(Hero.METEOR_MS, this._meteorMs + drawsDiffMs);
        const target = this.fightTarget;
        if (!target || this.distanceTo(target) > this.shootRange * 1.1) {
            return;
        }
        if (this._meteorMs >= Hero.METEOR_MS) {
            this._meteorMs = 0;
            this._castMs = 800;
            this.face(target.centerX, target.centerY);
            const staff = this.staffPoint;
            HeroEffects.meteor(staff.x, staff.y, target, Hero.METEOR_DAMAGE * this.levelMul('skill3') * (1 + this.buffAttack), this);
            return;
        }
        if (this._lightningMs >= Hero.LIGHTNING_MS) {
            this._lightningMs = 0;
            this._castMs = 400;
            this.face(target.centerX, target.centerY);
            const from = this.staffPoint;
            HeroEffects.lightning(from.x, from.y, target, Hero.LIGHTNING_DAMAGE * this.levelMul('skill2') * (1 + this.buffAttack), this);
        }
    }

    /** Телепорт за спину цели в тёмном облаке и удар в спину с двойным уроном */
    private darkElfLogic(drawsDiffMs: number): void {
        const cooldown = Hero.TELEPORT_MS / this.levelMul('skill1');
        this._teleportMs = Math.min(cooldown, this._teleportMs + drawsDiffMs);
        const target = this.fightTarget;
        if (!target || this._teleportMs < cooldown || this.distanceTo(target) > Hero.TELEPORT_RANGE) {
            return;
        }
        this._teleportMs = 0;
        HeroEffects.darkCloud(this.footX, this.footY);
        // спина — с противоположной стороны от того, куда смотрит цель
        const behind = target.isLeft ? 1 : -1;
        this.footX = target.centerX + behind * target.width * 0.45;
        this.footY = target.y + target.height * 0.85;
        this.face(target.centerX, this.footY);
        HeroEffects.darkCloud(this.footX, this.footY);
        this._actionMs = 0;
        this._strikeMs = 260;
        this._strikeDir = target.centerX >= this.footX ? 1 : -1;
        AudioSystem.playAt(this.footX, this.footY, swordAttackSound, 100, 0.7, true);
        target.onMeleeHit(this.meleeDamage * Hero.BACKSTAB_MULTIPLIER, target.centerX, target.centerY, this);
    }

    /** Полное здоровье (воскрешение) */
    restoreFull(): void {
        this.health = this.maxHealth;
        this.isDead = false;
    }

    // ---------- отрисовка ----------

    draw(drawsDiffMs: number): void {
        const img = Hero.image(this.type);
        if (!img.complete || img.width <= 0) {
            return;
        }
        const ctx = Draw.ctx;
        const h = this.height;
        const w = h * img.width / img.height;
        let bob = 0;
        let lean = 0;
        if (this._isMoving) {
            const stepMs = 60000 / this.moveSpeed * 1.4;
            bob = -Math.abs(Math.sin(this._walkMs / stepMs * Math.PI)) * h * 0.03;
        }
        if (this._strikeMs > 0) {
            lean = Math.sin(this._strikeMs / 220 * Math.PI) * 14 * this._strikeDir; //рывок к цели при ударе
        }
        if (this.isSelected && !this.isDead) {
            Villager.drawSelectionRing(this.footX, this.footY, this.width * 0.42);
        }
        if (this.hasBuff) {
            const color = this.buffAttack > 0 ? Hero.buffColor('attack') : this.buffDefense > 0 ? Hero.buffColor('defense') : Hero.buffColor('speed');
            const pulse = 0.5 + 0.2 * Math.sin(GameClock.now / 250);
            ctx.save();
            ctx.beginPath();
            ctx.ellipse(this.footX, this.footY, this.width * 0.5, this.width * 0.2, 0, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(${color}, ${pulse})`;
            ctx.lineWidth = 3;
            ctx.stroke();
            ctx.restore();
        }
        ctx.save();
        ctx.translate(this.footX + lean, this.footY + bob);
        if (this.isSelected) {
            const pad = Hero.HERO_GLOW_PAD * h / img.height;
            ctx.drawImage(Hero.glowImage(img), -w / 2 - pad, -h - pad, w + pad * 2, h + pad * 2);
        }
        else {
            ctx.drawImage(img, -w / 2, -h, w, h);
        }
        ctx.restore();
        this.updateHitRect(img, img.width, 0, w, h, 1, 1, bob);
        this.drawHealth();
    }

    /** Свечение навершия посоха (рисуется поверх мира без затемнения) */
    drawGlow(): void {
        if (this.isDead || (this.type !== 'healer' && this.type !== 'wizard')) {
            return;
        }
        const p = this.staffPoint;
        const rgb = this.type === 'healer' ? '255, 225, 110' : '110, 170, 255';
        const pulse = 0.35 + 0.1 * Math.sin(GameClock.now / 400);
        HeroEffects.drawGlow(Draw.ctx, p.x, p.y, 22 + this._castMs / 20, rgb, Math.min(1, pulse + this._castMs / 600));
    }
}
