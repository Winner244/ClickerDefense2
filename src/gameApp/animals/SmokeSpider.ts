import { ImageHandler } from "../ImageHandler";
import { Animal, DirectionalImages } from "./Animal";
import { Helper } from "../helpers/Helper";
import { Draw } from "../gameSystems/Draw";
import { ResourceCollected } from "../resources/collected/ResourceCollected";
import { ResourceMined } from "../resources/mined/ResourceMined";
import { Bush } from "../resources/mined/Bush"; //кусты проходимы
import { Buildings } from "../buildings/Buildings";
import { Building } from "../buildings/Building";
import { Units } from "../units/Units";
import { Villager } from "../units/Villager";
import { Animals } from "./Animals";
import { AnimalsNight } from "./AnimalsNight";
import { DayNight } from "../gameSystems/DayNight";
import { DayNightSettings } from "../gameSystems/DayNightSettings";
import { SmokeSpiderSettings as S } from "./SmokeSpiderSettings";
import { AudioSystem } from "../gameSystems/AudioSystem";
import explosionSound from '../../assets/sounds/explosion.mp3';
import ExplosionImage from '../../assets/img/monsters/explosionOfEnergy.png';
import { AnimationsSystem } from "../gameSystems/AnimationsSystem";
import { AnimatedObject } from "../../models/objects/AnimatedObject";
import Animation from "../../models/animations/Animation";

import ImageInitial from '../../assets/img/monsters/smokespider/initial.png';
import ImageWalkLeft from '../../assets/img/monsters/smokespider/walk_left.png';
import ImageWalkFrontLeft from '../../assets/img/monsters/smokespider/walk_frontleft.png';
import ImageWalkFront from '../../assets/img/monsters/smokespider/walk_front.png';
import ImageWalkBackLeft from '../../assets/img/monsters/smokespider/walk_backleft.png';
import ImageWalkBack from '../../assets/img/monsters/smokespider/walk_back.png';
import ImageIdleLeft from '../../assets/img/monsters/smokespider/idle_left.png';
import ImageIdleFrontLeft from '../../assets/img/monsters/smokespider/idle_frontleft.png';
import ImageIdleFront from '../../assets/img/monsters/smokespider/idle_front.png';
import ImageIdleBackLeft from '../../assets/img/monsters/smokespider/idle_backleft.png';
import ImageIdleBack from '../../assets/img/monsters/smokespider/idle_back.png';
import ImageAttackLeft from '../../assets/img/monsters/smokespider/attack_left.png';
import ImageAttackFrontLeft from '../../assets/img/monsters/smokespider/attack_frontleft.png';
import ImageAttackFront from '../../assets/img/monsters/smokespider/attack_front.png';
import ImageAttackBackLeft from '../../assets/img/monsters/smokespider/attack_backleft.png';
import ImageAttackBack from '../../assets/img/monsters/smokespider/attack_back.png';

import { IAnimalImages, IAnimalAnimations, AnimalAnimationsHelper } from "../../models/CollectionImages";

type SmokeSpiderStage = 'wander' | 'chase' | 'attack';
type SpiderTarget = Villager | Animal | Building;

/** Клуб дыма над пауком (координаты мира) */
type SmokePuff = {
    x: number;
    y: number;
    vx: number;
    vy: number;
    ageMs: number;
    lifeMs: number;
    r0: number;
    r1: number;
};

/**
 * Монстр: паук из чёрного дыма с красными глазами. Появляется ночью (SmokeSpiders), на рассвете постепенно гибнет от солнца.
 * Бродит хаотично без остановки. Видит жителей и животных — нападает на них; живых рядом нет, а строение видно —
 * ломает строение. Настройки — SmokeSpiderSettings.
 * Дым «кипит» по всему телу в кадрах (scripts/spider_warp.py — ходьба, стойка, атака по 5 ракурсам),
 * сверху от тела поднимаются клубы дыма (рисуются в коде). Убитый не оставляет туши — рассеивается.
 */
export class SmokeSpider extends Animal {
    static readonly imageHandler: ImageHandler = new ImageHandler();
    static readonly EDITOR_IMAGE_URL: string = ImageInitial;

    static readonly DEFAULT_RADIUS: number = 320;
    /** Ширина ячейки листов (scripts/spider_sheet.py): кадры рисуются 1:1 */
    static readonly DISPLAY_WIDTH_PX: number = 184;
    static readonly FRAMES: number = 8;
    static readonly WALK_FRAME_MS: number = 70;
    static readonly RUN_FRAME_MS: number = 50;
    static readonly IDLE_FRAME_MS: number = 110; //дым «кипит» медленнее, чем при ходьбе
    static readonly ATTACK_FRAME_MS: number = 65;
    /** Момент удара в анимации атаки (доля длительности): передние ноги опускаются вперёд */
    private static readonly STRIKE_AT: number = 0.55;
    private static readonly DISSIPATE_MS: number = 900; //убитый рассеивается
    /** Взрыв энергии при гибели (explosionOfEnergy.png: 27 кадров 240x180, рисуется 1:1) */
    private static readonly EXPLOSION_FRAMES: number = 27;
    private static readonly EXPLOSION_MS: number = 1100;
    private static readonly EXPLOSION_WIDTH: number = 240;
    private static readonly EXPLOSION_HEIGHT: number = 180;
    private static explosionImage: HTMLImageElement | null = null;
    private static readonly PUFFS_PER_SECOND: number = 9;
    private static readonly RETARGET_MS: number = 400;

    private static readonly DIRECTIONAL_URLS = {
        walking: { left: ImageWalkLeft, frontLeft: ImageWalkFrontLeft, front: ImageWalkFront, backLeft: ImageWalkBackLeft, back: ImageWalkBack },
        idle: { left: ImageIdleLeft, frontLeft: ImageIdleFrontLeft, front: ImageIdleFront, backLeft: ImageIdleBackLeft, back: ImageIdleBack },
        attack: { left: ImageAttackLeft, frontLeft: ImageAttackFrontLeft, front: ImageAttackFront, backLeft: ImageAttackBackLeft, back: ImageAttackBack },
    };
    private static readonly directionalImages: { walking: DirectionalImages; idle: DirectionalImages; attack: DirectionalImages } = {
        walking: { left: new Image(), frontLeft: new Image(), front: new Image(), backLeft: new Image(), back: new Image() },
        idle: { left: new Image(), frontLeft: new Image(), front: new Image(), backLeft: new Image(), back: new Image() },
        attack: { left: new Image(), frontLeft: new Image(), front: new Image(), backLeft: new Image(), back: new Image() },
    };
    private static readonly imageCollection: IAnimalImages[] = [];

    radius: number;
    /** Появился ночью сам (SmokeSpiders): утром рассеивается, в сохранение не попадает */
    isNightSpawn: boolean = false;

    private _stage: SmokeSpiderStage = 'wander';
    private _targetX: number | null = null;
    private _targetY: number | null = null;
    private _prey: SpiderTarget | null = null;
    private _retargetMs: number = 0;
    /** Направление последнего движения, рад (новая точка блуждания — не дальше ±WANDER_MAX_TURN от него) */
    private _heading: number = Math.random() * Math.PI * 2;
    private _attackMs: number = 0; //сколько осталось до конца удара (< 0 — пауза после удара)
    private _isStrikeApplied: boolean = false;
    private _dissipateMs: number = 0;
    private _isRestoring: boolean = false; //восстановление из сохранения — без звука гибели
    private _puffs: SmokePuff[] = [];
    private _puffAccMs: number = 0;
    private _burnPerMs: number = 0; //урон от рассвета в мс (считается в начале рассвета)

    get width(): number {
        return SmokeSpider.DISPLAY_WIDTH_PX * this.scale;
    }

    get height(): number {
        const img = this.image;
        if (!img?.width || !img?.height) {
            return SmokeSpider.DISPLAY_WIDTH_PX * this.scale;
        }
        return SmokeSpider.DISPLAY_WIDTH_PX * this.scale / img.width * img.height;
    }

    private static pickCollections(): [IAnimalImages, IAnimalAnimations] {
        const images = SmokeSpider.imageCollection[0];
        return [images, AnimalAnimationsHelper.toAnimals(images)];
    }

    constructor(x: number, y: number, radius: number = SmokeSpider.DEFAULT_RADIUS) {
        super(x, y, SmokeSpider.name, ...SmokeSpider.pickCollections(), S.HEALTH, S.WANDER_SPEED, SmokeSpider.imageHandler);
        this.fleeSpeed = S.CHASE_SPEED;
        this.isPredator = true; //жители отбиваются топором, игрок бьёт мечом
        this.radius = radius;
        this.isLeft = Helper.getRandom(0, 1) === 0;

        const f = SmokeSpider.FRAMES;
        this.directional.walking = Animal.makeDirectional(SmokeSpider.directionalImages.walking, f, SmokeSpider.WALK_FRAME_MS);
        this.directional.running = Animal.makeDirectional(SmokeSpider.directionalImages.walking, f, SmokeSpider.RUN_FRAME_MS);
        this.directional.idle = Animal.makeDirectional(SmokeSpider.directionalImages.idle, f, SmokeSpider.IDLE_FRAME_MS);
        this.directional.attack = Animal.makeDirectional(SmokeSpider.directionalImages.attack, f, SmokeSpider.ATTACK_FRAME_MS);
    }

    static init(): void {
        AudioSystem.load(explosionSound);
        if (!SmokeSpider.explosionImage) {
            SmokeSpider.explosionImage = new Image();
            SmokeSpider.explosionImage.src = ExplosionImage;
        }
        if (SmokeSpider.imageHandler.isEmpty && !SmokeSpider.imageCollection.length) {
            const empty = () => ({ image: new Image(), frames: 0 });
            const sides = () => ({ imageTop: empty(), imageBottom: empty(), imageLeft: empty(), imageLeftTop: empty(), imageLeftBottom: empty() });
            SmokeSpider.imageCollection.push({
                initialImage: new Image(),
                imageEatingStart: empty(),
                imageEating: empty(),
                imageLooking: empty(),
                imageHearing: empty(),
                imageWalking: sides(),
                imageRunning: sides(),
            });
            SmokeSpider.imageHandler.new(SmokeSpider.imageCollection[0].initialImage).src = ImageInitial;
            (['walking', 'idle', 'attack'] as const).forEach(kind => {
                const images = SmokeSpider.directionalImages[kind];
                const urls = SmokeSpider.DIRECTIONAL_URLS[kind];
                (Object.keys(images) as (keyof DirectionalImages)[]).forEach(view => {
                    SmokeSpider.imageHandler.new(images[view]).src = urls[view];
                });
            });
        }
    }

    /** Монстр ночью не прячется — он ночью и выходит */
    get isNocturnal(): boolean {
        return true;
    }

    get isInCombat(): boolean {
        return this._prey !== null && !this.isDowned;
    }

    get isAttackingVillager(): boolean {
        return this._prey instanceof Villager && this._stage === 'attack';
    }

    get attackedBuilding(): Building | null {
        return this._prey instanceof Building && this._stage === 'attack' && !this.isDowned ? this._prey : null;
    }

    get monsterTarget(): object | null {
        return this.isDowned ? null : this._prey;
    }

    get attackPerSecond(): number {
        return S.CREATURE_DAMAGE / ((SmokeSpider.FRAMES * SmokeSpider.ATTACK_FRAME_MS + S.ATTACK_PAUSE_MS) / 1000);
    }

    restoreSaved(health: number, isDowned: boolean, butcherClicks: number): void {
        this._isRestoring = true;
        super.restoreSaved(health, isDowned, butcherClicks);
        this._isRestoring = false;
    }

    /** Стрела не пугает: продолжает нападать */
    protected onHuntHit(fromX: number, fromY: number): void { }

    /** Удар топором жителя или мечом игрока */
    onMeleeHit(damage: number, x: number, y: number, attacker: object | null): void {
        if (this.isDowned || this.isRemoved) {
            return;
        }
        this.applyDamage(damage, x, y, null, true);
        if (this._health <= 0) {
            this.die(attacker);
            return;
        }
        if (attacker instanceof Villager && !attacker.isDead && !attacker.isOnTower && !(this._prey instanceof Villager)) {
            this.setPrey(attacker); //напал житель — переключаемся на него
        }
        else if (attacker instanceof Animal && attacker !== this && !SmokeSpider.isTargetGone(attacker)
            && (!this._prey || this._prey instanceof Building)) {
            this.setPrey(attacker); //кусает домашний волк — отвечаем ему
        }
    }

    /**
     * Погиб — не падает тушей, а рассеивается. Сразу «убран с карты»: туши нет —
     * игрок не разделывает, жители и волки не идут к ней за мясом. Рассеяние доигрывается, потом isDead.
     */
    protected fallDown(): void {
        super.fallDown();
        if (this._health <= 0 && !this._isRestoring) {
            AudioSystem.playAt(this.centerX, this.centerY, explosionSound, 100, 1, true); //побеждён (оружие или рассвет), не при загрузке и не при мгновенном рассеянии днём
            this.spawnExplosion();
        }
        this.isRemoved = true;
        this.angle = 0;
        this._prey = null;
        this._dissipateMs = SmokeSpider.DISSIPATE_MS;
        for (let i = 0; i < 18; i++) {
            this.spawnPuff(true);
        }
    }

    /** Анимация взрыва энергии по центру паука */
    private spawnExplosion(): void {
        if (!SmokeSpider.explosionImage) {
            return;
        }
        const w = SmokeSpider.EXPLOSION_WIDTH;
        const h = SmokeSpider.EXPLOSION_HEIGHT;
        const animation = new Animation(SmokeSpider.EXPLOSION_FRAMES, SmokeSpider.EXPLOSION_MS, SmokeSpider.explosionImage);
        AnimationsSystem.add(new AnimatedObject(this.centerX - w / 2, this.centerY - h / 2, w, h, animation));
    }

    // ---------- цели ----------

    /** Точка цели, к которой подходит паук: у жителя — тело, у строения — ближайшая точка основания */
    private static targetPoint(t: SpiderTarget, fromX: number, fromY: number): { x: number; y: number } {
        if (t instanceof Villager) {
            return { x: t.footX, y: t.footY - t.height * 0.3 };
        }
        if (t instanceof Building) {
            const f = t.footprint;
            return { x: Math.max(f.left, Math.min(f.right, fromX)), y: Math.max(f.top, Math.min(f.bottom, fromY)) };
        }
        return { x: t.centerX, y: t.centerY };
    }

    private static isTargetGone(t: SpiderTarget): boolean {
        if (t instanceof Villager) {
            return t.isDead || t.isOnTower; //на вышку паук не достаёт — ломает саму вышку
        }
        if (t instanceof Building) {
            return t.health <= 0 || !Buildings.all.includes(t);
        }
        return t.isDowned || t.isRemoved || t.isDead || AnimalsNight.isHidden(t);
    }

    private distanceTo(t: SpiderTarget): number {
        const p = SmokeSpider.targetPoint(t, this.centerX, this.centerY);
        return Math.hypot(p.x - this.centerX, p.y - this.centerY);
    }

    /** Ближайшее живое существо в поле зрения, иначе ближайшее строение */
    private findPrey(): SpiderTarget | null {
        let best: SpiderTarget | null = null;
        let bestDist = S.VISION_RADIUS;
        const consider = (t: SpiderTarget) => {
            const d = this.distanceTo(t);
            if (d < bestDist) {
                bestDist = d;
                best = t;
            }
        };
        Units.villagers.forEach(v => {
            if (!v.isDead && !v.isOnTower) {
                consider(v);
            }
        });
        Animals.all.forEach(a => {
            if (a !== this && !(a instanceof SmokeSpider) && !SmokeSpider.isTargetGone(a)) {
                consider(a);
            }
        });
        if (best) {
            return best;
        }
        Buildings.all.forEach(b => {
            if (!b.isMoving) {
                consider(b);
            }
        });
        return best;
    }

    private setPrey(t: SpiderTarget | null): void {
        this._prey = t;
        if (this._stage === 'attack') {
            return; //удар доиграет, потом решим
        }
        this._stage = t ? 'chase' : 'wander';
        if (!t) {
            this._targetX = this._targetY = null;
        }
    }

    // ---------- движение ----------

    /** Ноги — нижняя часть тела: по ним проверяем строения */
    private isBlocked(px: number, py: number, resourcesMined: ResourceMined[]): boolean {
        if (Buildings.isPointBlocked(px, py + this.height * 0.25)) {
            return true;
        }
        return resourcesMined.filter(r => !(r instanceof Bush)).some(r => {
            const b = r.obstacleRect;
            return px >= b.left && px <= b.right && py >= b.top && py <= b.bottom;
        });
    }

    /** Ближайшее строение или юнит игрока (житель, домашнее животное) в радиусе притяжения */
    private findAttractor(): { x: number; y: number; dist: number } | null {
        let best: { x: number; y: number; dist: number } | null = null;
        const consider = (t: SpiderTarget) => {
            const p = SmokeSpider.targetPoint(t, this.centerX, this.centerY);
            const dist = Math.hypot(p.x - this.centerX, p.y - this.centerY);
            if (dist < S.ATTRACT_RADIUS && (!best || dist < best.dist)) {
                best = { x: p.x, y: p.y, dist };
            }
        };
        Units.villagers.forEach(v => !v.isDead && !v.isOnTower && consider(v));
        Animals.all.forEach(a => a.isTamed && !SmokeSpider.isTargetGone(a) && consider(a));
        Buildings.all.forEach(b => !b.isMoving && consider(b));
        return best;
    }

    /** Разница углов в диапазоне (-π, π] */
    private static angleDiff(a: number, b: number): number {
        let d = (a - b) % (Math.PI * 2);
        if (d > Math.PI) d -= Math.PI * 2;
        if (d <= -Math.PI) d += Math.PI * 2;
        return d;
    }

    /**
     * Новая точка блуждания: в сторону прошлого движения (поворот не больше ±S.WANDER_MAX_TURN_DEG, назад не разворачивается).
     * Чем ближе строения/юниты игрока, тем вероятнее поворот к ближайшему из них (если оно сзади — поворот на край сектора).
     */
    private pickWanderTarget(resourcesMined: ResourceMined[]): void {
        const maxTurn = S.WANDER_MAX_TURN_DEG * Math.PI / 180;
        const attractor = this.findAttractor();
        const attractChance = attractor ? S.ATTRACT_MAX_CHANCE * (1 - attractor.dist / S.ATTRACT_RADIUS) : 0;
        const toAttractor = attractor && Math.random() < attractChance
            ? Math.atan2(attractor.y - this.centerY, attractor.x - this.centerX) : null;
        // первые попытки — в секторе впереди; упёрся со всех сторон — разрешаем любую сторону
        for (let attempt = 0; attempt < 16; attempt++) {
            let angle: number;
            if (attempt >= 10) {
                angle = Math.random() * Math.PI * 2;
            }
            else if (toAttractor !== null && attempt < 3) {
                const turn = SmokeSpider.angleDiff(toAttractor, this._heading) + (Math.random() - 0.5) * 0.35;
                angle = this._heading + Math.max(-maxTurn, Math.min(maxTurn, turn));
            }
            else {
                angle = this._heading + (Math.random() * 2 - 1) * maxTurn;
            }
            // вид сверху: по вертикали шаг короче (эллипс 1 × 0.7)
            const dist = Helper.getRandom(70, 220) / Math.hypot(1, Math.sin(angle) * (1 / 0.7 - 1));
            const tx = this.centerX + Math.cos(angle) * dist;
            const ty = this.centerY + Math.sin(angle) * dist;
            if (!this.isBlocked(tx, ty, resourcesMined)) {
                this._targetX = tx;
                this._targetY = ty;
                this._heading = angle;
                return;
            }
        }
        this._targetX = this._targetY = null;
    }

    /** Шаг к точке, препятствия обходит по сторонам. false — дошёл или упёрся */
    private stepTo(tx: number, ty: number, speed: number, drawsDiffMs: number, resourcesMined: ResourceMined[], stopAt: number = 0): boolean {
        const dx = tx - this.centerX;
        const dy = ty - this.centerY;
        const dist = Math.hypot(dx, dy);
        if (dist <= stopAt + 0.5) {
            return false;
        }
        const len = Math.min(speed * drawsDiffMs / 1000, dist - stopAt);
        const base = Math.atan2(dy, dx);
        for (const turn of [0, 30, -30, 60, -60, 90, -90]) {
            const a = base + turn * Math.PI / 180;
            const nx = this.centerX + Math.cos(a) * len;
            const ny = this.centerY + Math.sin(a) * len;
            if (this.isBlocked(nx, ny, resourcesMined)) {
                continue;
            }
            this.x = nx - this.width / 2;
            this.y = ny - this.height / 2;
            this._heading = a;
            return true;
        }
        return false;
    }

    // ---------- атака ----------

    private startAttack(t: SpiderTarget): void {
        const p = SmokeSpider.targetPoint(t, this.centerX, this.centerY);
        this.setFacing(p.x - this.centerX, p.y - this.centerY);
        this._stage = 'attack';
        this._attackMs = SmokeSpider.FRAMES * SmokeSpider.ATTACK_FRAME_MS;
        this._isStrikeApplied = false;
        const set = this.directional.attack!;
        [set.left, set.frontLeft, set.front, set.backLeft, set.back].forEach(a => a.restart());
    }

    private strike(t: SpiderTarget): void {
        if (SmokeSpider.isTargetGone(t) || this.distanceTo(t) > S.ATTACK_RANGE * 1.6) {
            return; //цель отскочила — промах
        }
        if (t instanceof Villager) {
            t.onPredatorBite(S.CREATURE_DAMAGE, this);
        }
        else if (t instanceof Building) {
            Buildings.damage(t, S.BUILDING_DAMAGE);
            if (t.type.thornsDamage) {
                this.onMeleeHit(t.type.thornsDamage, this.centerX, this.centerY, null); //шипы баррикады ранят монстра
            }
        }
        else {
            t.onBitten(S.CREATURE_DAMAGE, t.centerX, t.y + t.height * 0.3, this);
        }
    }

    logic(drawsDiffMs: number, resourcesCollected: ResourceCollected[], resourcesMined: ResourceMined[]): void {
        if (!this.imageHandler.isImagesCompleted) {
            return;
        }
        this.puffsLogic(drawsDiffMs);
        if (this.isDowned) {
            this._dissipateMs -= drawsDiffMs;
            if (this._dissipateMs <= 0 && !this._puffs.length) {
                this.isDead = true; //рассеялся — убрать с карты
            }
            return;
        }
        if (this.isNightSpawn && this.sunLogic(drawsDiffMs)) {
            return;
        }
        super.logicBase(drawsDiffMs);
        this.regenLogic(drawsDiffMs);

        if (this._prey && SmokeSpider.isTargetGone(this._prey)) {
            this.setPrey(null);
        }
        // живые важнее строений: пока ломает строение (или бродит), оглядывается
        this._retargetMs -= drawsDiffMs;
        if (this._retargetMs <= 0 && (!this._prey || this._prey instanceof Building)) {
            this._retargetMs = SmokeSpider.RETARGET_MS;
            const found = this.findPrey();
            if (found && found !== this._prey && (!this._prey || !(found instanceof Building))) {
                this.setPrey(found);
            }
        }

        switch (this._stage) {
            case 'attack': {
                this._attackMs -= drawsDiffMs;
                const total = SmokeSpider.FRAMES * SmokeSpider.ATTACK_FRAME_MS;
                if (!this._isStrikeApplied && this._attackMs <= total * (1 - SmokeSpider.STRIKE_AT)) {
                    this._isStrikeApplied = true;
                    if (this._prey) {
                        this.strike(this._prey);
                    }
                }
                if (this._attackMs <= -S.ATTACK_PAUSE_MS) {
                    this.setPrey(this._prey && !SmokeSpider.isTargetGone(this._prey) ? this._prey : null);
                    this._stage = this._prey ? 'chase' : 'wander';
                }
                break;
            }
            case 'chase': {
                const prey = this._prey;
                if (!prey) {
                    this._stage = 'wander';
                    break;
                }
                const dist = this.distanceTo(prey);
                if (dist > S.VISION_RADIUS * 1.5) {
                    this.setPrey(null); //убежала далеко — бросаем
                    break;
                }
                if (dist <= S.ATTACK_RANGE) {
                    this.startAttack(prey);
                    break;
                }
                this.speed = S.CHASE_SPEED;
                const p = SmokeSpider.targetPoint(prey, this.centerX, this.centerY);
                this.stepTo(p.x, p.y, S.CHASE_SPEED, drawsDiffMs, resourcesMined, S.ATTACK_RANGE * 0.8);
                break;
            }
            default: {
                this.speed = S.WANDER_SPEED;
                if (this._targetX === null || this._targetY === null) {
                    this.pickWanderTarget(resourcesMined);
                }
                if (this._targetX !== null && this._targetY !== null
                    && !this.stepTo(this._targetX, this._targetY, S.WANDER_SPEED, drawsDiffMs, resourcesMined)) {
                    this.pickWanderTarget(resourcesMined); //дошёл или упёрся — сразу дальше, без остановки
                }
            }
        }
    }

    /**
     * Рассвет: ночной паук получает постоянный урон и постепенно гибнет — к доле S.DAWN_DEATH_SHARE рассвета.
     * Наступил день, а он ещё жив (например, загрузка) — рассеивается сразу. true — погиб.
     */
    private sunLogic(drawsDiffMs: number): boolean {
        if (DayNight.phase === 'day') {
            this.fallDown(); //солнце — не убийство: в журнал не пишется
            return true;
        }
        if (DayNight.phase !== 'dawn') {
            this._burnPerMs = 0;
            return false;
        }
        if (this._burnPerMs <= 0) {
            this._burnPerMs = this._health / Math.max(1, DayNightSettings.DAWN_MS * S.DAWN_DEATH_SHARE);
        }
        if (drawsDiffMs > 0) {
            this.applyDamage(this._burnPerMs * drawsDiffMs, null, null, null, false); //без надписей: урон идёт каждый кадр
        }
        if (this._health <= 0) {
            this.fallDown();
            return true;
        }
        return false;
    }

    /** На рассвете дымит сильнее — горит */
    private get isBurning(): boolean {
        return this._burnPerMs > 0 && !this.isDowned;
    }

    manualLogic(drawsDiffMs: number): void {
        super.manualLogic(drawsDiffMs);
        this.puffsLogic(drawsDiffMs);
    }

    // ---------- клубы дыма ----------

    private spawnPuff(isBurst: boolean = false): void {
        // из тела: эллипс вокруг центра туловища (вид сверху сжат по вертикали)
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random());
        const s = this.scale;
        this._puffs.push({
            x: this.centerX + Math.cos(a) * r * this.width * (isBurst ? 0.35 : 0.22),
            y: this.centerY + Math.sin(a) * r * this.height * (isBurst ? 0.3 : 0.18) - this.height * 0.08,
            vx: (Math.random() - 0.5) * (isBurst ? 50 : 14) * s,
            vy: -(isBurst ? 20 + Math.random() * 30 : 14 + Math.random() * 16) * s,
            ageMs: 0,
            lifeMs: isBurst ? 700 + Math.random() * 600 : 1100 + Math.random() * 900,
            r0: (isBurst ? 9 : 5 + Math.random() * 4) * s,
            r1: (isBurst ? 26 : 13 + Math.random() * 8) * s,
        });
    }

    private puffsLogic(drawsDiffMs: number): void {
        const dt = drawsDiffMs / 1000;
        this._puffs.forEach(p => {
            p.ageMs += drawsDiffMs;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.vx *= 0.98;
        });
        this._puffs = this._puffs.filter(p => p.ageMs < p.lifeMs);
        if (this.isDowned || this.isRemoved) {
            return;
        }
        this._puffAccMs += drawsDiffMs;
        const every = 1000 / (SmokeSpider.PUFFS_PER_SECOND * (this.isBurning ? 3 : 1));
        while (this._puffAccMs >= every) {
            this._puffAccMs -= every;
            this.spawnPuff();
        }
    }

    private drawPuffs(): void {
        if (!this._puffs.length) {
            return;
        }
        const ctx = Draw.ctx;
        ctx.save();
        this._puffs.forEach(p => {
            const t = p.ageMs / p.lifeMs;
            const r = p.r0 + (p.r1 - p.r0) * t;
            const alpha = 0.42 * Math.sin(Math.PI * Math.min(1, t * 1.6 + 0.05)) * (1 - t); //проявляется и тает
            if (alpha <= 0.01) {
                return;
            }
            const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
            g.addColorStop(0, `rgba(18, 16, 20, ${alpha})`);
            g.addColorStop(0.6, `rgba(22, 20, 24, ${alpha * 0.55})`);
            g.addColorStop(1, 'rgba(25, 22, 28, 0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
            ctx.fill();
        });
        ctx.restore();
    }

    // ---------- отрисовка ----------

    draw(drawsDiffMs: number): void {
        if (!this.imageHandler.isImagesCompleted) {
            return;
        }
        if (this.isDowned) {
            const k = Math.max(0, this._dissipateMs / SmokeSpider.DISSIPATE_MS);
            if (k > 0) {
                Draw.ctx.save();
                Draw.ctx.globalAlpha *= k;
                this.drawMoving(drawsDiffMs, 'idle');
                Draw.ctx.restore();
            }
            this.drawPuffs();
            return;
        }
        const m = this.manual;
        if (m && !m.isMoving && m.pose === 'idle') {
            this.drawMoving(drawsDiffMs, 'idle'); //стоит в песочнице — дым всё равно шевелится
            this.drawStuckArrows();
            this.drawHealth();
        }
        else if (!this.drawManual(drawsDiffMs)) {
            const kind = this._stage === 'attack' ? (this._attackMs > 0 ? 'attack' : 'idle')
                : this._stage === 'chase' ? 'running' : 'walking';
            this.drawMoving(drawsDiffMs, kind);
            this.drawStuckArrows();
            this.drawHealth();
        }
        this.drawPuffs();
    }
}
Object.defineProperty(SmokeSpider, "name", { value: 'SmokeSpider', writable: false }); //fix production minification class names
