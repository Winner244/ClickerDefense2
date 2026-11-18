import { Draw } from '../gameSystems/Draw';
import { AudioSystem } from '../gameSystems/AudioSystem';
import { Helper } from '../helpers/Helper';
import { Gamer } from '../gamer/Gamer';
import { Cursor } from '../gamer/Cursor';
import { Labels } from '../labels/Labels';
import { Buildings } from '../buildings/Buildings';
import { Resources } from '../resources/Resources';
import { Tree } from '../resources/mined/Tree';
import { FruitTree } from '../resources/mined/FruitTree';
import { Bush } from '../resources/mined/Bush';
import { ResourceMined } from '../resources/mined/ResourceMined';
import { Wood } from '../resources/collected/Wood';
import { Animal } from '../animals/Animal';
import { Animals } from '../animals/Animals';
import { Arrows } from './Arrows';

import FrontLeftImage from '../../assets/img/units/villager/villager_front_left.png';
import BackImage from '../../assets/img/units/villager/villager_back.png';
import AxeImage from '../../assets/img/cursors/axe1.png';
import WoodImage from '../../assets/img/resources/wood/wood1.png';
import Axe1Sound from '../../assets/sounds/axe/axe1.mp3';
import takeSound from '../../assets/sounds/take.mp3';

type Carry = { kind: 'wood' | 'food'; amount: number; icon: HTMLImageElement; count: number };

type Task =
    | { kind: 'idle' }
    | { kind: 'walk'; x: number; y: number }
    | { kind: 'chop'; tree: Tree; phase: 'go' | 'chop' | 'waitLog' | 'toLog' | 'deliver'; hits: number; wood: Wood | null }
    | { kind: 'gather'; source: ResourceMined; phase: 'go' | 'gather' | 'deliver'; picks: number }
    | { kind: 'hunt'; animal: Animal; phase: 'chase' | 'aim' | 'melee' | 'toCarcass' | 'butcher' | 'deliver'; meat: number };

const images = {
    frontLeft: new Image(),
    back: new Image(),
    axe: new Image(),
    wood: new Image(),
};

/** Житель: ходит, рубит деревья, собирает урожай, охотится и относит добычу к точке сброса */
export class Villager {
    static readonly HEIGHT: number = 160; //высота жителя на карте (px мира)
    static readonly SPEED: number = 140; //скорость ходьбы (px/с)

    static readonly CHOP_HITS: number = 5; //ударов топором до выпадения бревна
    static readonly GATHER_PICKS: number = 5; //движений сбора до полной охапки
    static readonly GATHER_AMOUNT: number = 5; //сколько еды приносит со сбора
    static readonly WOOD_AMOUNT: number = 1; //сколько дерева в бревне
    static readonly SHOOT_RANGE: number = 380; //дистанция выстрела из лука
    static readonly BUTCHER_MS: number = 3000; //сколько возится с тушей
    static readonly DROP_REACH: number = 45; //с какого расстояния до основания строения можно сдать груз
    static readonly HEALTH_MAX: number = 10; //здоровье жителя
    static readonly HEALTH_REGEN_PER_SEC: number = 0.2; //восстановление здоровья вне боя
    static readonly MELEE_RANGE: number = 115; //хищник ближе (от центра до ног) — бьём топором

    private static readonly SWING_MS: number = 700; //удар топором
    private static readonly PICK_MS: number = 650; //одно движение сбора
    private static readonly AIM_MS: number = 650; //натяжение тетивы
    private static readonly SHOT_PAUSE_MS: number = 350; //пауза после выстрела

    readonly id: string = Helper.generateUid();
    readonly homeId: string; //строение, к которому привязан житель

    /** Точка опоры — центр низа (ноги), координаты мира */
    footX: number;
    footY: number;

    isSelected: boolean = false;

    private _task: Task = { kind: 'idle' };
    private _carry: Carry | null = null;
    private _faceX: number = -1; //куда смотрит (вектор)
    private _faceY: number = 1;
    private _isMoving: boolean = false;
    private _walkMs: number = 0; //для покачивания при ходьбе
    private _actionMs: number = 0; //таймер текущего действия (удар, сбор, прицеливание)
    private _isAiming: boolean = false;

    health: number = Villager.HEALTH_MAX;
    isDead: boolean = false;

    constructor(homeId: string, footX: number, footY: number) {
        this.homeId = homeId;
        this.footX = footX;
        this.footY = footY;
    }

    static init(): void {
        if (!images.frontLeft.src) {
            images.frontLeft.src = FrontLeftImage;
            images.back.src = BackImage;
            images.axe.src = AxeImage;
            images.wood.src = WoodImage;
            AudioSystem.load(Axe1Sound);
            AudioSystem.load(takeSound);
        }
    }

    // ---------- размеры (для общей Y-сортировки объектов мира) ----------

    get height(): number {
        return Villager.HEIGHT;
    }

    get width(): number {
        const img = images.frontLeft;
        return img.height > 0 ? this.height / img.height * img.width : this.height / 2;
    }

    get x(): number {
        return this.footX - this.width / 2;
    }

    get y(): number {
        return this.footY - this.height;
    }

    get isIdle(): boolean {
        return this._task.kind === 'idle';
    }

    /** Попадание курсора по жителю (по телу, без пустых краёв картинки) */
    containsPoint(px: number, py: number): boolean {
        return px > this.x + this.width * 0.2 && px < this.x + this.width * 0.8
            && py > this.y + this.height * 0.05 && py < this.footY;
    }

    // ---------- приказы ----------

    commandWalk(x: number, y: number): void {
        this.releaseAnimal();
        this._task = { kind: 'walk', x, y };
    }

    commandChop(tree: Tree): void {
        this.releaseAnimal();
        this._task = { kind: 'chop', tree, phase: 'go', hits: 0, wood: null };
    }

    commandGather(source: ResourceMined): void {
        this.releaseAnimal();
        this._task = { kind: 'gather', source, phase: 'go', picks: 0 };
    }

    commandHunt(animal: Animal): void {
        this.releaseAnimal();
        animal.huntedBy = this;
        this._task = { kind: 'hunt', animal, phase: animal.isDowned ? 'toCarcass' : 'chase', meat: 0 };
        this._actionMs = 0;
        this._isAiming = false;
    }

    stop(): void {
        this.releaseAnimal();
        this._task = { kind: 'idle' };
    }

    private releaseAnimal(): void {
        if (this._task.kind === 'hunt' && this._task.animal.huntedBy === this) {
            this._task.animal.huntedBy = null;
        }
        this._isAiming = false;
    }

    /** Укус хищника. Житель бросает дела и отбивается топором */
    onPredatorBite(damage: number, predator: Animal): void {
        if (this.isDead) {
            return;
        }
        this.health = Math.max(0, this.health - damage);
        Labels.createDamageLabel(this.footX, this.y + this.height * 0.3, '-' + damage.toFixed(1), 3000);
        if (this.health <= 0) {
            this.isDead = true;
            this.stop();
            return;
        }
        this.engageMelee(predator);
    }

    /** Перейти в ближний бой с хищником (если ещё не) */
    private engageMelee(predator: Animal): void {
        if (predator.isDowned || predator.isRemoved) {
            return;
        }
        const task = this._task;
        if (task.kind === 'hunt' && task.animal === predator) {
            if (task.phase !== 'melee') {
                task.phase = 'melee';
                this._actionMs = 0;
                this._isAiming = false;
            }
            return;
        }
        if (task.kind === 'hunt' && task.phase === 'deliver') {
            return; //несёт мясо — не отвлекается
        }
        this.releaseAnimal();
        predator.huntedBy = this;
        this._task = { kind: 'hunt', animal: predator, phase: 'melee', meat: 0 };
        this._actionMs = 0;
    }

    /** Расстояние от ног жителя до центра животного */
    private distanceTo(animal: Animal): number {
        return Math.hypot(animal.centerX - this.footX, animal.centerY - (this.footY - this.height * 0.3));
    }

    // ---------- движение ----------

    private face(tx: number, ty: number): void {
        const dx = tx - this.footX;
        const dy = ty - this.footY;
        if (Math.hypot(dx, dy) > 1) {
            this._faceX = dx;
            this._faceY = dy;
        }
    }

    private isBlocked(px: number, py: number): boolean {
        return Buildings.isPointBlocked(px, py);
    }

    /** Шаг к точке. true — дошёл */
    private moveTo(tx: number, ty: number, drawsDiffMs: number, stopDistance: number = 4): boolean {
        const dx = tx - this.footX;
        const dy = ty - this.footY;
        const dist = Math.hypot(dx, dy);
        if (dist <= stopDistance) {
            this._isMoving = false;
            return true;
        }
        const step = Math.min(dist, Villager.SPEED * drawsDiffMs / 1000);
        const sx = dx / dist * step;
        const sy = dy / dist * step;
        this.face(tx, ty);
        this._isMoving = true;
        this._walkMs += drawsDiffMs;

        // строения обходим: скольжение вдоль стены
        const tries: [number, number][] = [[sx, sy], [sx === 0 ? step : Math.sign(sx) * step, 0], [0, sy === 0 ? step : Math.sign(sy) * step]];
        for (const [mx, my] of tries) {
            if (!this.isBlocked(this.footX + mx, this.footY + my)) {
                this.footX += mx;
                this.footY += my;
                return false;
            }
        }
        // упёрлись — обходим вбок
        const side = this.footX < tx ? -step : step;
        if (!this.isBlocked(this.footX + side, this.footY)) {
            this.footX += side;
            return false;
        }
        this._isMoving = false;
        return true;
    }

    /** Расстояние от ног до основания строения (0 — внутри) */
    private distanceToFootprint(f: { left: number; top: number; right: number; bottom: number }): number {
        const dx = Math.max(f.left - this.footX, 0, this.footX - f.right);
        const dy = Math.max(f.top - this.footY, 0, this.footY - f.bottom);
        return Math.hypot(dx, dy);
    }

    /**
     * Точка сброса ресурсов: ближайшее строение (потом будет склад).
     * Идём к ближайшей точке вокруг его основания — с любой стороны, без обхода к входу.
     */
    private getDropTarget(): { x: number; y: number; distance: number } | null {
        let best: { x: number; y: number; distance: number } | null = null;
        Buildings.all.forEach(b => {
            if (b.isMoving) {
                return;
            }
            const f = b.footprint;
            const distance = this.distanceToFootprint(f);
            if (best && distance >= best.distance) {
                return;
            }
            const m = Villager.DROP_REACH * 0.6; //отступ от стены, чтобы точка была проходимой
            const x = Math.min(Math.max(this.footX, f.left - m), f.right + m);
            const y = Math.min(Math.max(this.footY, f.top - m), f.bottom + m);
            best = { x, y, distance };
        });
        return best;
    }

    /** Донести груз: true — сдан */
    private deliver(drawsDiffMs: number): boolean {
        const target = this.getDropTarget();
        if (target && target.distance > Villager.DROP_REACH) {
            this.moveTo(target.x, target.y, drawsDiffMs, 2);
            return false;
        }
        const carry = this._carry;
        if (carry) {
            if (carry.kind === 'wood') {
                Gamer.addWood(carry.amount);
            }
            else {
                Gamer.addFood(carry.amount);
            }
            AudioSystem.play(this.footX, takeSound, 100, 1, true);
            Labels.createResourceLabel(this.footX, this.y + this.height * 0.2, 200, 50, 0, 50, 0, 0, `+ ${carry.amount}`, carry.icon);
        }
        this._carry = null;
        return true;
    }

    // ---------- логика ----------

    logic(drawsDiffMs: number): void {
        this._isMoving = false;
        const task = this._task;
        if (this.health < Villager.HEALTH_MAX && !(task.kind === 'hunt' && task.phase === 'melee')) {
            this.health = Math.min(Villager.HEALTH_MAX, this.health + Villager.HEALTH_REGEN_PER_SEC * drawsDiffMs / 1000);
        }
        switch (task.kind) {
            case 'walk':
                if (this.moveTo(task.x, task.y, drawsDiffMs)) {
                    this._task = { kind: 'idle' };
                }
                break;
            case 'chop':
                this.chopLogic(task, drawsDiffMs);
                break;
            case 'gather':
                this.gatherLogic(task, drawsDiffMs);
                break;
            case 'hunt':
                this.huntLogic(task, drawsDiffMs);
                break;
        }
    }

    private isOnMap(resource: ResourceMined): boolean {
        return Resources.allMined.includes(resource);
    }

    private chopLogic(task: Extract<Task, { kind: 'chop' }>, drawsDiffMs: number): void {
        const tree = task.tree;
        if (!this.isOnMap(tree) && task.phase !== 'deliver') {
            this._task = { kind: 'idle' };
            return;
        }
        // встаём сбоку от ствола, с той стороны, где стоим
        const side = this.footX < tree.trunkBaseX ? -1 : 1;
        // встаём перед деревом (ниже его нижней границы), чтобы в отрисовке быть перед ним
        const standX = tree.trunkBaseX + side * (tree.width * 0.08 + this.width * 0.35);
        const standY = tree.y + tree.height + 8;

        switch (task.phase) {
            case 'go':
                if (this.moveTo(standX, standY, drawsDiffMs)) {
                    task.phase = 'chop';
                    this._actionMs = 0;
                }
                break;
            case 'chop':
                this.face(tree.trunkBaseX, standY);
                this._actionMs += drawsDiffMs;
                if (this._actionMs >= Villager.SWING_MS) {
                    this._actionMs = 0;
                    task.hits++;
                    AudioSystem.play(this.footX, Axe1Sound, 100, 1, true);
                    if (task.hits >= Villager.CHOP_HITS) {
                        task.hits = 0;
                        const wood = tree.spawnWood(tree.trunkBaseX, tree.y + tree.height * 0.6);
                        wood.lifeTime = null; //бревно ждёт жителя
                        task.wood = wood;
                        task.phase = 'waitLog';
                    }
                }
                break;
            case 'waitLog': {
                const wood = task.wood;
                if (!wood || !Resources.allCollected.includes(wood)) {
                    task.phase = 'go'; //бревно забрал игрок — рубим дальше
                    break;
                }
                if (wood.y + wood.height >= wood.bottomY && wood.impulseX === 0) {
                    task.phase = 'toLog';
                }
                break;
            }
            case 'toLog': {
                const wood = task.wood;
                if (!wood || !Resources.allCollected.includes(wood)) {
                    task.phase = 'go';
                    break;
                }
                if (this.moveTo(wood.centerX, wood.y + wood.height, drawsDiffMs, 20)) {
                    Resources.DestroyResource(wood.id);
                    task.wood = null;
                    this._carry = { kind: 'wood', amount: Villager.WOOD_AMOUNT, icon: wood.image, count: 1 };
                    task.phase = 'deliver';
                }
                break;
            }
            case 'deliver':
                if (this.deliver(drawsDiffMs)) {
                    task.phase = 'go'; //и снова к дереву
                }
                break;
        }
    }

    private gatherLogic(task: Extract<Task, { kind: 'gather' }>, drawsDiffMs: number): void {
        const source = task.source;
        if (!this.isOnMap(source) && task.phase !== 'deliver') {
            this._task = { kind: 'idle' };
            return;
        }
        const isTree = source instanceof Tree;
        const baseX = isTree ? (source as Tree).trunkBaseX : source.x + source.width / 2;
        const baseY = isTree ? (source as Tree).trunkBaseY : source.y + source.height * 0.95;
        const side = this.footX < baseX ? -1 : 1;
        const standX = baseX + side * (isTree ? source.width * 0.2 : source.width * 0.3);
        const standY = Math.max(baseY, source.y + source.height) + 8; //перед источником, а не за ним

        switch (task.phase) {
            case 'go':
                if (this.moveTo(standX, standY, drawsDiffMs)) {
                    task.phase = 'gather';
                    task.picks = 0;
                    this._actionMs = 0;
                }
                break;
            case 'gather':
                this.face(baseX, standY);
                this._actionMs += drawsDiffMs;
                if (this._actionMs >= Villager.PICK_MS) {
                    this._actionMs = 0;
                    task.picks++;
                    if (task.picks >= Villager.GATHER_PICKS) {
                        const icon = source instanceof FruitTree ? FruitTree.fruitIcon : Bush.foodIconImage;
                        this._carry = { kind: 'food', amount: Villager.GATHER_AMOUNT, icon, count: 3 };
                        task.phase = 'deliver';
                    }
                }
                break;
            case 'deliver':
                if (this.deliver(drawsDiffMs)) {
                    task.phase = 'go';
                }
                break;
        }
    }

    private huntLogic(task: Extract<Task, { kind: 'hunt' }>, drawsDiffMs: number): void {
        const animal = task.animal;
        if (animal.isRemoved && task.phase !== 'deliver') {
            this.stop();
            return;
        }
        switch (task.phase) {
            case 'chase': {
                if (animal.isDowned) {
                    task.phase = 'toCarcass';
                    break;
                }
                if (animal.isPredator && this.distanceTo(animal) <= Villager.MELEE_RANGE) {
                    this.engageMelee(animal);
                    break;
                }
                const dist = Math.hypot(animal.centerX - this.footX, animal.centerY - (this.footY - this.height * 0.55));
                if (dist > Villager.SHOOT_RANGE) {
                    this.moveTo(animal.centerX, animal.y + animal.height, drawsDiffMs, Villager.SHOOT_RANGE * 0.8);
                }
                else {
                    task.phase = 'aim';
                    this._actionMs = 0;
                    this._isAiming = true;
                }
                break;
            }
            case 'aim': {
                this.face(animal.centerX, animal.centerY + this.height * 0.5);
                if (animal.isDowned) {
                    this._isAiming = false;
                    task.phase = 'toCarcass';
                    break;
                }
                if (animal.isPredator && this.distanceTo(animal) <= Villager.MELEE_RANGE) {
                    this.engageMelee(animal); //хищник добежал — за топор
                    break;
                }
                this._actionMs += drawsDiffMs;
                if (this._isAiming && this._actionMs >= Villager.AIM_MS) {
                    const from = this.bowPoint;
                    Arrows.shoot(from.x, from.y, animal, hit => animal.onArrowHit(hit.x, hit.y, hit.angle, from.x, from.y));
                    this._isAiming = false;
                    this._actionMs = 0;
                }
                else if (!this._isAiming && this._actionMs >= Villager.SHOT_PAUSE_MS) {
                    task.phase = 'chase'; //цель могла убежать — проверим дистанцию
                }
                break;
            }
            case 'melee': {
                if (animal.isDowned) {
                    task.phase = 'toCarcass';
                    break;
                }
                const dist = this.distanceTo(animal);
                if (dist > Villager.MELEE_RANGE * 1.6) {
                    task.phase = 'chase'; //хищник отбежал — снова лук
                    break;
                }
                // встаём сбоку от хищника
                const side = this.footX < animal.centerX ? -1 : 1;
                const standX = animal.centerX + side * animal.width * 0.45;
                const standY = animal.y + animal.height * 0.85;
                if (Math.hypot(standX - this.footX, standY - this.footY) > 40) {
                    this.moveTo(standX, standY, drawsDiffMs, 30);
                }
                this.face(animal.centerX, this.footY);
                this._actionMs += drawsDiffMs;
                if (this._actionMs >= Villager.SWING_MS) {
                    this._actionMs = 0;
                    AudioSystem.play(this.footX, Axe1Sound, 100, 1, true);
                    animal.onMeleeHit(1, animal.centerX, animal.centerY, this);
                }
                break;
            }
            case 'toCarcass': {
                // встаём перед тушей (ниже неё) — спиной к камере
                const tx = animal.centerX;
                const ty = animal.y + animal.height + 12;
                if (this.moveTo(tx, ty, drawsDiffMs, 6)) {
                    task.phase = 'butcher';
                    this._actionMs = 0;
                }
                break;
            }
            case 'butcher':
                this._faceX = 0;
                this._faceY = -1; //спиной к нам
                this._actionMs += drawsDiffMs;
                if (this._actionMs >= Villager.BUTCHER_MS) {
                    task.meat = animal.meatAmount;
                    Animals.removeById(animal.id);
                    this._carry = { kind: 'food', amount: task.meat, icon: Cursor.meat, count: 1 };
                    task.phase = 'deliver';
                }
                break;
            case 'deliver':
                if (this.deliver(drawsDiffMs)) {
                    this._task = { kind: 'idle' };
                }
                break;
        }
    }

    // ---------- отрисовка ----------

    private static readonly GLOW_PAD: number = 16; //запас по краям под свечение (px исходной картинки)
    private static readonly _glowCache: Map<HTMLImageElement, HTMLCanvasElement> = new Map();

    /** Картинка выделенного жителя: светлее и с жёлтым контуром. Фильтр дорогой, поэтому рисуем один раз. */
    private static getGlowImage(img: HTMLImageElement): HTMLCanvasElement {
        let canvas = Villager._glowCache.get(img);
        if (!canvas) {
            const pad = Villager.GLOW_PAD;
            canvas = document.createElement('canvas');
            canvas.width = img.width + pad * 2;
            canvas.height = img.height + pad * 2;
            const c = canvas.getContext('2d');
            if (c) {
                c.filter = 'brightness(1.25) drop-shadow(0 0 4px rgba(255, 235, 120, 1)) drop-shadow(0 0 4px rgba(255, 235, 120, 0.8))';
                c.drawImage(img, pad, pad);
            }
            Villager._glowCache.set(img, canvas);
        }
        return canvas;
    }

    private get isBackView(): boolean {
        return this._faceY < -Math.abs(this._faceX) * 0.5;
    }

    private get isFacingRight(): boolean {
        return this._faceX > 0;
    }

    /** Откуда вылетает стрела */
    private get bowPoint(): { x: number; y: number } {
        const dir = this.isFacingRight ? 1 : -1;
        return { x: this.footX + dir * this.width * 0.35, y: this.footY - this.height * 0.6 };
    }

    draw(drawsDiffMs: number): void {
        const img = this.isBackView ? images.back : images.frontLeft;
        if (!img.complete || img.width <= 0) {
            return;
        }
        const ctx = Draw.ctx;
        const w = this.width;
        const h = this.height;
        const task = this._task;
        const isButchering = task.kind === 'hunt' && task.phase === 'butcher';
        const isChopping = (task.kind === 'chop' && task.phase === 'chop') || (task.kind === 'hunt' && task.phase === 'melee');
        const isGathering = task.kind === 'gather' && task.phase === 'gather';

        // покачивание при ходьбе / приседание / наклон при работе
        let bob = 0;
        let scaleY = 1;
        let tilt = 0;
        if (this._isMoving) {
            bob = -Math.abs(Math.sin(this._walkMs / 220 * Math.PI)) * h * 0.025;
            tilt = Math.sin(this._walkMs / 220 * Math.PI) * 0.03;
        }
        if (isButchering) {
            scaleY = 0.72 + Math.abs(Math.sin(this._actionMs / 300 * Math.PI)) * 0.04;
        }
        if (isGathering && task.kind === 'gather') {
            const t = this._actionMs / Villager.PICK_MS;
            scaleY = 1 + Math.sin(t * Math.PI) * 0.05; //тянется к плодам
        }
        if (isChopping) {
            const t = this._actionMs / Villager.SWING_MS;
            tilt = (t < 0.7 ? -t / 0.7 * 0.06 : (t - 0.7) / 0.3 * 0.1 - 0.06) * (this.isFacingRight ? 1 : -1);
        }

        const flip = this.isFacingRight ? -1 : 1; //картинка смотрит влево
        const carryBehind = this.isBackView;

        if (this._carry && carryBehind) {
            this.drawCarry(bob);
        }

        ctx.save();
        ctx.translate(this.footX, this.footY + bob);
        ctx.rotate(tilt);
        ctx.scale(flip, scaleY);
        if (this.isSelected) {
            // выделенный житель светлее и обведён светящимся контуром (картинка готовится один раз)
            const glow = Villager.getGlowImage(img);
            const pad = Villager.GLOW_PAD / img.height * h;
            ctx.drawImage(glow, -w / 2 - pad, -h - pad, w + pad * 2, h + pad * 2);
        }
        else {
            ctx.drawImage(img, -w / 2, -h, w, h);
        }
        ctx.restore();

        if (this._carry && !carryBehind) {
            this.drawCarry(bob);
        }
        if (isChopping) {
            this.drawAxe();
        }
        if (isGathering && task.kind === 'gather') {
            this.drawGatherFruit(task.source);
        }
        if (task.kind === 'hunt' && (task.phase === 'aim' || task.phase === 'chase')) {
            this.drawBow(task.phase === 'aim');
        }
        this.drawHealth();
    }

    private drawHealth(): void {
        if (this.health >= Villager.HEALTH_MAX || this.health <= 0) {
            return;
        }
        const w = this.width * 0.6;
        Draw.drawHealth(this.footX - w / 2, this.y - 4, w, Villager.HEALTH_MAX, this.health, 'red', 'orange', 'black');
    }

    /** Груз в руках */
    private drawCarry(bob: number): void {
        const carry = this._carry;
        if (!carry || !carry.icon.complete || carry.icon.width <= 0) {
            return;
        }
        const ctx = Draw.ctx;
        const cx = this.footX;
        const cy = this.footY - this.height * 0.45 + bob;
        const size = carry.kind === 'wood' ? this.width * 0.95 : this.width * (carry.icon === Cursor.meat ? 0.6 : 0.3);
        const ih = size / carry.icon.width * carry.icon.height;
        for (let i = 0; i < carry.count; i++) {
            const ox = (i - (carry.count - 1) / 2) * size * 0.7;
            const oy = i === 1 ? -ih * 0.5 : 0;
            ctx.drawImage(carry.icon, cx + ox - size / 2, cy + oy - ih / 2, size, ih);
        }
    }

    /** Топор: замах назад, затем удар по стволу */
    private drawAxe(): void {
        const img = images.axe;
        if (!img.complete || img.width <= 0) {
            return;
        }
        const ctx = Draw.ctx;
        const dir = this.isFacingRight ? 1 : -1;
        const t = this._actionMs / Villager.SWING_MS;
        // угол рукояти: от поднятого за голову (-110°) до удара вперёд (+10°)
        const angle = t < 0.7 ? -20 - t / 0.7 * 90 : -110 + (t - 0.7) / 0.3 * 120;
        const size = this.height * 0.42;
        ctx.save();
        ctx.translate(this.footX + dir * this.width * 0.18, this.footY - this.height * 0.5);
        ctx.scale(dir, 1);
        ctx.rotate(angle * Math.PI / 180);
        ctx.drawImage(img, -size * 0.15, -size * 0.85, size, size / img.width * img.height);
        ctx.restore();
    }

    /** Лук в руках; при прицеливании на тетиве лежит стрела */
    private drawBow(isAiming: boolean): void {
        const img = Cursor.bow;
        if (!img.complete || img.width <= 0) {
            return;
        }
        const ctx = Draw.ctx;
        const p = this.bowPoint;
        const dir = this.isFacingRight ? 1 : -1;
        const size = this.height * 0.4;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.scale(-dir, 1); //у картинки лука стрела смотрит влево
        ctx.drawImage(img, -size / 2, -size / 2, size, size);
        ctx.restore();
        if (isAiming && this._isAiming) {
            const pull = Math.min(1, this._actionMs / Villager.AIM_MS);
            const angle = dir > 0 ? 0 : Math.PI;
            Arrows.drawArrow(p.x + dir * (Arrows.LENGTH * 0.6 - pull * 15), p.y, angle);
        }
    }

    /** При сборе над рукой мелькает плод */
    private drawGatherFruit(source: ResourceMined): void {
        const icon = source instanceof FruitTree ? FruitTree.fruitIcon : Bush.foodIconImage;
        if (!icon.complete || icon.width <= 0) {
            return;
        }
        const t = this._actionMs / Villager.PICK_MS;
        if (t < 0.5) {
            return;
        }
        const dir = this.isFacingRight ? 1 : -1;
        const size = this.width * 0.22;
        const x = this.footX + dir * this.width * 0.3;
        const y = this.footY - this.height * (0.85 - (t - 0.5) * 0.6);
        Draw.ctx.drawImage(icon, x - size / 2, y - size / 2, size, size / icon.width * icon.height);
    }
}
