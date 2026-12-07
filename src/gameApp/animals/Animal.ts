import { AttackedObject } from '../../models/objects/AttackedObject';

import { ImageHandler } from '../ImageHandler';

import { ResourceCollected } from '../resources/collected/ResourceCollected';
import { ResourceMined } from '../resources/mined/ResourceMined';

import AnimationInfinite from '../../models/animations/AnimationInfinite';
import Animation from '../../models/animations/Animation';
import { IAnimalAnimations, IAnimalImages } from '../../models/CollectionImages';
import { State } from '../../models/State';
import { Buildings } from '../buildings/Buildings';
import type { Building } from '../buildings/Building';
import { Arrows } from '../units/Arrows';
import { Draw } from '../gameSystems/Draw';
import { GameLog } from '../gamer/GameLog';
import { GameClock } from '../gameSystems/GameClock';

/**
 * Стрела, застрявшая в животном: x, y — точка входа в тело (видимое древко кончается здесь, наконечник внутри),
 * в системе спрайта (от центра, до поворота и отражения).
 * snap* — точка входа, прижатая к непрозрачным пикселям текущего кадра (кадр меняется — пересчитываем).
 */
type StuckArrow = {
    x: number;
    y: number;
    angle: number;
    bornAt: number;
    snapCanvas: OffscreenCanvas | null;
    snapX: number; //от центра животного, в мире
    snapY: number;
};

/**
 * Анимация движения по 5 ракурсам (камера сверху 45°), спрайты смотрят влево.
 * Правая сторона — зеркало: вправо = left, вниз-вправо = frontLeft, вверх-вправо = backLeft.
 */
export type DirectionalAnimations = {
    left: AnimationInfinite;
    frontLeft: AnimationInfinite;
    front: AnimationInfinite;
    backLeft: AnimationInfinite;
    back: AnimationInfinite;
};

/** Ручное управление животным (страница-песочница /sandbox): своя логика животного не работает */
export type ManualControl = {
    pose: string; //поза/анимация, когда стоит на месте (ключ из getPoses())
    targetX: number | null; //куда идти (центр)
    targetY: number | null;
    isRun: boolean;
    keyDX: number; //направление с клавиатуры (-1..1)
    keyDY: number;
    isMoving: boolean;
};

/** Поза для песочницы: анимация или картинка */
export type AnimalPose = AnimationInfinite | Animation | HTMLImageElement;

/** Картинки (спрайт-листы) ракурсов — общие для всех экземпляров */
export type DirectionalImages = Record<keyof DirectionalAnimations, HTMLImageElement>;

/** Базовый класс для всех животных */
export class Animal extends AttackedObject {
    //поля свойства экземпляра
    speed: number; //скорость передвижения (пикселей в секунду)
    isDead: boolean = false; //мертв?
    isLeft: boolean = true; //последняя сторона взгляда/движения

    /** Ходьба/бег по ракурсам (если есть — вместо боковых animationWalking/animationRunning); idle — стоит на месте с анимацией */
    directional: { walking?: DirectionalAnimations; running?: DirectionalAnimations; idle?: DirectionalAnimations; attack?: DirectionalAnimations } = {};
    private _moveDirX: number = -1; //куда двигалось животное в последний раз (вектор)
    private _moveDirY: number = 0;
    private _prevCenterX: number | null = null;
    private _prevCenterY: number | null = null;

    imageCollection: IAnimalImages; //коллекция изображений животного для анимаций разного состояния
    animationsCollection: IAnimalAnimations; //коллекция анимаций для разных вариаций оленёнка
    currentState: State | null; //текущее состояние животного
    states: { [key: string]: State } = {}; //все состояния животного
    readonly spawnX: number; //точка появления (с карты) — для сохранения, чтобы «дом» не уползал
    readonly spawnY: number;

    // ---------- охота ----------
    static readonly HUNT_HITS: number = 5; //попаданий стрелой, чтобы животное упало
    static readonly BUTCHER_CLICKS: number = 5; //кликов игрока, чтобы разделать тушу
    private static readonly FALL_DURATION_MS: number = 350;
    static readonly STUCK_ARROW_LIFE_MS: number = 5000; //через сколько исчезает воткнутая стрела
    private static readonly STUCK_ARROW_FADE_MS: number = 500; //последние мс стрела плавно тает
    private static readonly STUCK_ARROW_VISIBLE: number = 0.8; //доля стрелы снаружи (остальное — в теле)
    private static readonly STUCK_ARROW_SNAP_RADIUS: number = 30; //как далеко искать пиксель тела, если кадр сменился
    static readonly FLEE_DISTANCE_MIN: number = 250; //дальность бегства после попадания (px)
    static readonly FLEE_DISTANCE_MAX: number = 550;
    static readonly FLEE_FORBIDDEN_SIDE_PART: number = 0.25; //доля круга по каждую сторону от направления «назад», куда не бежит (0.25 = 90°)

    meatAmount: number = 0; //сколько мяса (еды) даёт туша
    fleeSpeed: number = 300; //скорость бегства (px/с)
    isDowned: boolean = false; //подстрелено и лежит
    /** Подписчики на гибель животного от чьей-то руки (опыт героев) */
    static readonly killListeners: Set<(animal: Animal, killer: object | null) => void> = new Set();
    isRemoved: boolean = false; //убрано с карты
    carcassMs: number = 0; //сколько мс туша лежит без дела (никто не разделывает и не ест)
    isRespawnQueued: boolean = false; //гибель уже учтена — таймер респавна запущен (не ставить второй раз)
    butcherClicks: number = 0; //прогресс разделки игроком
    huntedBy: object | null = null; //житель, который охотится/разделывает
    isArrowHit: boolean = false; //в зверя уже попала стрела жителя — домашний волк помогает его добить

    // ---------- хищники ----------
    isPredator: boolean = false; //хищник (волк): игрок бьёт его мечом, а не стреляет из лука
    predator: Animal | null = null; //хищник, который сейчас гонится за этим животным
    static readonly PREDATOR_NOTICE_RADIUS: number = 300; //хищник ближе — зверь замечает погоню и убегает
    private _noticedPredator: Animal | null = null; //хищник, которого зверь уже заметил (дальше бежит от него, пока погоня не кончится)
    isTamed: boolean = false; //приручён (домашний волк): не охотится на жителей, игрок и жители его не трогают
    readonly walkSpeed: number; //обычная скорость передвижения (для окна информации)

    // ---------- восстановление здоровья ----------
    static readonly REGEN_DELAY_MS: number = 5000; //сколько мс без урона, прежде чем начнёт восстанавливаться
    static readonly REGEN_FULL_MS: number = 40000; //за сколько мс восстанавливается от 0 до максимума

    private _noDamageMs: number = 0; //сколько мс прошло с последнего урона

    /** Ручное управление (песочница). null — работает своя логика животного */
    manual: ManualControl | null = null;
    private _stuckArrows: StuckArrow[] = [];
    private _fleeX: number | null = null;
    private _fleeY: number | null = null;
    private _lastFleeAngle: number | null = null; //направление прошлого бегства (радианы)
    private _fallMs: number = 0;
    private _deadCanvas: { [key: string]: OffscreenCanvas } = {}; //туша: ключ — отражение|масштаб
    protected deadBodyShiftBack: number = 0; //сдвиг туши назад (против взгляда), доля ширины картинки туши
    protected deadBodyShiftDown: number = 0; //сдвиг туши вниз, доля высоты картинки туши
    protected deadBodyRotationCcw: number = 0; //поворот туши против часовой (градусы) для картинки мордой влево
    private _deadShiftX: number = 0; //текущий сдвиг туши в пикселях (для отрисовки и наведения)
    private _deadShiftY: number = 0;
    private _pivotShiftX: number = 0; //сдвиг кадра при падении: поворот вокруг центра видимой части картинки, а не рамки
    private _pivotShiftY: number = 0;
    protected fallEndScale: number | null = null; //масштаб тела в конце падения; null — по площади туши к телу
    private _fallScale: number = 1; //уменьшение тела во время падения (к размеру туши)
    private _fallPivotX: number = 0; //центр тела на экране, вокруг которого идёт уменьшение
    private _fallPivotY: number = 0;
    /** Центр и размер непрозрачной части картинки в долях её размера (ключ — src) */
    private static readonly _contentCenters: Map<string, { cx: number; cy: number; w: number; h: number }> = new Map();

    constructor(
        x: number,
        y: number,
        name: string,
        imageCollection: IAnimalImages,
        animationsCollection: IAnimalAnimations,
        healthMax: number,
        speed: number,
        imageHandler: ImageHandler) {
        super(x, y, healthMax, name, imageCollection.initialImage, imageHandler, 1, 0);
        this.spawnX = x;
        this.spawnY = y;

        this.speed = speed; //скорость (пикселей в секунду)
        this.walkSpeed = speed;
        this.imageCollection = imageCollection;
        this.animationsCollection = animationsCollection;
        this.currentState = null;
    }

    logic(drawsDiffMs: number, resourcesCollected: ResourceCollected[], resourcesMined: ResourceMined[]): void {
        if (!this.imageHandler.isImagesCompleted) {
            return;
        }

        //TODO: Логика передвижения животного, поиска травки, поедания травки, убегания от игрока/хищников, осматривание время от времени
    }

    onClicked(damage: number, x: number | null = null, y: number | null = null): void {
        this.applyDamage(damage, x, y, null, !this.isDead);

        if (this._health <= 0) {
            this.isDead = true;
        }
    }

    /** Восстановление из сохранения: здоровье без урона/надписей, лежащая туша — сразу на спине */
    restoreSaved(health: number, isDowned: boolean, butcherClicks: number): void {
        this._health = Math.min(this.healthMax, Math.max(0, health));
        if (isDowned || this._health <= 0) {
            this.fallDown();
            this._fallMs = 0;
            this.angle = this.imageCollection.deadImage ? 0 : 180 * (this.isLeft ? -1 : 1);
            this.butcherClicks = Math.min(Animal.BUTCHER_CLICKS - 1, Math.max(0, butcherClicks));
        }
    }

    /** Домашняя точка и радиус обитания (переопределяется у конкретных животных) */
    protected getHome(): { x: number; y: number; radius: number } {
        return { x: this.centerX, y: this.centerY, radius: 200 };
    }

    /** Вызывается, когда животное перестало убегать — вернуть свою логику в спокойное состояние */
    protected onFleeEnd(): void { }

    get isFleeing(): boolean {
        return this._fleeX !== null || this.isPredatorNoticed;
    }

    /** Хищник гонится и уже подбежал достаточно близко, чтобы зверь его заметил */
    private get isPredatorNoticed(): boolean {
        return this.predator !== null && this._noticedPredator === this.predator;
    }

    /** Хищник гонится/дерётся не с этим охотником, а с кем-то другим (переопределяется у хищников) */
    isChasingOther(hunter: object): boolean {
        return false;
    }

    /** Хищник сейчас дерётся с жителем (переопределяется у хищников): остальные жители не бросают его ради другой добычи */
    get isAttackingVillager(): boolean {
        return false;
    }

    /** Строение, которое монстр сейчас ломает (переопределяется у монстров; null — не ломает) */
    get attackedBuilding(): Building | null {
        return null;
    }

    /** Кого монстр сейчас атакует/преследует (житель, животное, строение; переопределяется у монстров) */
    get monsterTarget(): object | null {
        return null;
    }

    /** Ноги (для драки с волком): по умолчанию — низ туловища */
    get footX(): number {
        return this.centerX;
    }

    get footY(): number {
        return this.y + this.height * 0.85;
    }

    /** Ночной монстр (дымный паук): нападает и на домашних животных, домашний волк его атакует */
    get isMonster(): boolean {
        return this.isNocturnal && this.isPredator;
    }

    /** Урон в секунду в ближнем бою (для окна информации; у мирных — 0) */
    get attackPerSecond(): number {
        return 0;
    }

    /** Жители не выбирают его целью сами (домашнее/приручаемое животное) — только по приказу игрока */
    get isAutoHuntExcluded(): boolean {
        return this.isTamed && !this.isDowned;
    }

    /** Ночное существо (монстр): ночью не прячется */
    get isNocturnal(): boolean {
        return false;
    }

    /** Зверь спрятался на ночь (переопределяется там, где есть состояние, которое ночью сбрасывается) */
    onHiddenForNight(): void { }

    /** Житель выронил мясо от укуса этого хищника. true — хищник занялся мясом (житель не отбивается) */
    onMeatDropped(load: object, villager: object): boolean {
        return false;
    }

    /** Животное в бою/погоне (переопределяется у хищников) */
    get isInCombat(): boolean {
        return false;
    }

    applyDamage(damage: number, x: number | null = null, y: number | null = null, attackingObject: AttackedObject | null = null, isCreateLabel: boolean = true): number {
        this._noDamageMs = 0;
        return super.applyDamage(damage, x, y, attackingObject, isCreateLabel);
    }

    /** Постепенное восстановление здоровья, пока животное не дерётся и не убегает */
    protected regenLogic(drawsDiffMs: number): void {
        if (this.isDowned || this.isRemoved || this.isDead || this.isFleeing || this.isInCombat) {
            this._noDamageMs = 0;
            return;
        }
        this._noDamageMs += drawsDiffMs;
        if (this._health >= this.healthMax || this._noDamageMs < Animal.REGEN_DELAY_MS) {
            return;
        }
        this._health = Math.min(this.healthMax, this._health + this.healthMax * drawsDiffMs / Animal.REGEN_FULL_MS);
    }

    /** Ключ для журнала событий (локаль GameLog.Actors) */
    get logKey(): string {
        return this.name;
    }

    /** На нашей стороне (для журнала событий) */
    get isOurs(): boolean {
        return this.isTamed;
    }

    /** Погибло от рук killer (null — игрок): запись в журнал и падение тушей */
    protected die(killer: object | null): void {
        Animal.killListeners.forEach(l => l(this, killer));
        GameLog.logKill(GameLog.actorOf(killer), this);
        this.fallDown();
    }

    /** Попадание стрелой: стрела застревает, животное убегает за пределы своего круга или падает. shooter — стрелок (null — игрок) */
    onArrowHit(hitX: number, hitY: number, angle: number, fromX: number, fromY: number, shooter: object | null = null, damage: number = 1): void {
        if (this.isDowned || this.isRemoved || this.isTamed) { //на домашних не охотятся
            return;
        }
        // мир → система спрайта: снять поворот, затем отражение
        const invert = this.isLeft ? 1 : -1;
        const rad = this.angle * Math.PI / 180;
        const rx = hitX - this.centerX;
        const ry = hitY - this.centerY;
        const localAngle = angle - rad;
        this._stuckArrows.push({
            x: (rx * Math.cos(rad) + ry * Math.sin(rad)) * invert,
            y: -rx * Math.sin(rad) + ry * Math.cos(rad),
            angle: invert > 0 ? localAngle : Math.PI - localAngle,
            bornAt: GameClock.now,
            snapCanvas: null,
            snapX: 0,
            snapY: 0,
        });
        this.isArrowHit = true;
        this.applyDamage(damage, hitX, hitY, null, false);
        if (this._health <= 0) {
            this.die(shooter);
            return;
        }
        this.onHuntHit(fromX, fromY);
    }

    /** Реакция на попадание стрелой (по умолчанию — убежать). Хищники переопределяют */
    protected onHuntHit(fromX: number, fromY: number): void {
        this.startHuntFlee(fromX, fromY);
    }

    /** Животное падает замертво (туша, которую можно разделать) */
    protected fallDown(): void {
        this.isDowned = true;
        this._stuckArrows = []; //у туши стрел не рисуем
        this._fleeX = this._fleeY = null;
        this._fallMs = Animal.FALL_DURATION_MS;
        this.currentState = null;
        this.predator = null;
    }

    /** Укус хищника */
    onBitten(damage: number, x: number, y: number, biter: object | null = null): void {
        if (this.isDowned || this.isRemoved) {
            return;
        }
        if (this.isTamed && !(biter instanceof Animal && biter.isMonster)) {
            return; //домашних хищники не добывают (монстры нападают и на них)
        }
        this.applyDamage(damage, x, y, null, true);
        if (this._health <= 0) {
            this.die(biter);
        }
    }

    /** Удар в ближнем бою (меч игрока — attacker null, топор жителя — сам житель). Только у хищников */
    onMeleeHit(damage: number, x: number, y: number, attacker: object | null): void { }

    /**
     * Бегство после попадания: случайное направление и случайная дальность, радиус обитания не ограничивает.
     * Назад, туда откуда прибежало (при первом попадании — к стрелку), не бежит: этот сектор исключён.
     */
    protected startHuntFlee(fromX: number, fromY: number): void {
        const forbidden = this._lastFleeAngle !== null
            ? this._lastFleeAngle + Math.PI //откуда прибежало
            : Math.atan2(fromY - this.centerY, fromX - this.centerX); //к стрелку
        const halfSector = Math.PI * 2 * Animal.FLEE_FORBIDDEN_SIDE_PART;
        // случайный угол вне запрещённого сектора [forbidden - halfSector, forbidden + halfSector]
        const angle = forbidden + halfSector + Math.random() * (Math.PI * 2 - halfSector * 2);
        const dist = Animal.FLEE_DISTANCE_MIN + Math.random() * (Animal.FLEE_DISTANCE_MAX - Animal.FLEE_DISTANCE_MIN);
        this._lastFleeAngle = angle;
        this._fleeX = this.centerX + Math.cos(angle) * dist;
        this._fleeY = this.centerY + Math.sin(angle) * dist * 0.7; //по вертикали карта «сжата» видом сверху
        this.speed = this.fleeSpeed;
        if (Math.abs(this._fleeX - this.centerX) >= 1) {
            this.isLeft = this._fleeX < this.centerX;
        }
        this.animationsCollection.animationWalking.restart();
    }

    /**
     * Охотничья логика (бегство после попадания, лежащая туша).
     * true — состояние обработано, обычную логику животного выполнять не нужно.
     */
    protected huntLogic(drawsDiffMs: number): boolean {
        this.regenLogic(drawsDiffMs);
        if (this.isDowned) {
            this.currentState = null;
            if (this._fallMs > 0) {
                this._fallMs = Math.max(0, this._fallMs - drawsDiffMs);
            }
            const t = 1 - this._fallMs / Animal.FALL_DURATION_MS;
            if (this.imageCollection.deadImage) {
                //заваливается на бок, затем рисуется картинка туши (без поворота)
                this.angle = this._fallMs > 0 ? Math.round(t * 90 / 15) * 15 * (this.isLeft ? -1 : 1) : 0;
            }
            else {
                this.angle = Math.round(t * 180 / 15) * 15 * (this.isLeft ? -1 : 1); //заваливается на спину
            }
            return true;
        }
        if (this.predator) {
            if (this.predator.isDowned || this.predator.isRemoved) {
                const wasNoticed = this._noticedPredator === this.predator;
                this.predator = null;
                this._noticedPredator = null;
                if (wasNoticed || this._fleeX !== null) {
                    this._fleeX = this._fleeY = null;
                    this.onFleeEnd();
                }
                return false;
            }
            if (this._noticedPredator !== this.predator) {
                const d = Math.hypot(this.predator.centerX - this.centerX, this.predator.centerY - this.centerY);
                if (d > Animal.PREDATOR_NOTICE_RADIUS) {
                    //хищник ещё далеко — зверь его не видит и занимается своим (или убегает от стрелы)
                    if (this._fleeX === null) {
                        return false;
                    }
                }
                else {
                    this._noticedPredator = this.predator;
                }
            }
            if (this._noticedPredator === this.predator) {
                this._fleeX = this._fleeY = null;
                this.fleeFromPredator(this.predator, drawsDiffMs);
                return true;
            }
        }
        else if (this._noticedPredator) {
            this._noticedPredator = null; //погоня кончилась
        }
        if (this._fleeX === null || this._fleeY === null) {
            return false;
        }
        this.currentState = this.states['running'] ?? this.states['walking'] ?? null; //убегает бегом, если есть
        const step = this.speed * drawsDiffMs / 1000;
        const dx = this._fleeX - this.centerX;
        const dy = this._fleeY - this.centerY;
        const dist = Math.hypot(dx, dy);
        const nx = this.centerX + (dist > 0 ? dx / dist * Math.min(step, dist) : 0);
        const ny = this.centerY + (dist > 0 ? dy / dist * Math.min(step, dist) : 0);
        if (dist <= step || Buildings.isPointBlocked(nx, ny + this.height * 0.35)) {
            this._fleeX = this._fleeY = null;
            this.onFleeEnd();
            return false;
        }
        this.x = nx - this.width / 2;
        this.y = ny - this.height / 2;
        return true;
    }

    /** Бегство от хищника: прочь от него, огибая строения (деревья не мешают) */
    private fleeFromPredator(predator: Animal, drawsDiffMs: number): void {
        this.currentState = this.states['running'] ?? this.states['walking'] ?? null; //убегает бегом, если есть
        this.speed = this.fleeSpeed;
        let dx = this.centerX - predator.centerX;
        let dy = this.centerY - predator.centerY;
        const len = Math.hypot(dx, dy);
        if (len < 1) {
            dx = this.isLeft ? -1 : 1;
            dy = 0;
        }
        else {
            dx /= len;
            dy /= len;
        }
        const step = this.fleeSpeed * drawsDiffMs / 1000;
        const baseAngle = Math.atan2(dy, dx);
        for (const turn of [0, 35, -35, 70, -70, 110, -110]) {
            const a = baseAngle + turn * Math.PI / 180;
            const nx = this.centerX + Math.cos(a) * step;
            const ny = this.centerY + Math.sin(a) * step;
            if (Buildings.isPointBlocked(nx, ny + this.height * 0.35)) {
                continue;
            }
            if (Math.abs(nx - this.centerX) >= 0.5) {
                this.isLeft = nx < this.centerX;
            }
            this.x = nx - this.width / 2;
            this.y = ny - this.height / 2;
            return;
        }
        //зажат строениями — стоит на месте
    }

    /** Игрок кликает по туше: 5 кликов — мясо готово. true — туша разделана */
    butcherClick(): boolean {
        this.butcherClicks = Math.min(Animal.BUTCHER_CLICKS, this.butcherClicks + 1);
        return this.butcherClicks >= Animal.BUTCHER_CLICKS;
    }

    /** Точка мира на непрозрачном пикселе текущего кадра (куда целиться), null — не нашли */
    randomBodyPoint(): { x: number; y: number } | null {
        for (let i = 0; i < 40; i++) {
            const px = this.width * (0.15 + Math.random() * 0.7);
            const py = this.height * (0.2 + Math.random() * 0.7);
            if (this.containsPoint(px, py)) {
                return { x: this.x + px, y: this.y + py };
            }
        }
        return null;
    }

    /** Есть ли пиксель тела в точке (от центра животного, в мире) */
    private isBodyAt(rx: number, ry: number): boolean {
        return this.containsPoint(rx + this.width / 2, ry + this.height / 2);
    }

    /** Прижать точку входа стрелы к ближайшему пикселю тела в текущем кадре (анимация двигает тело) */
    private snapStuckArrow(a: StuckArrow, rx: number, ry: number): void {
        a.snapCanvas = this.currentCanvas;
        a.snapX = rx;
        a.snapY = ry;
        if (this.isBodyAt(rx, ry)) {
            return;
        }
        for (let r = 2; r <= Animal.STUCK_ARROW_SNAP_RADIUS; r += 2) {
            const steps = Math.max(8, Math.round(r * 1.5));
            for (let i = 0; i < steps; i++) {
                const t = i / steps * Math.PI * 2;
                const sx = rx + Math.cos(t) * r;
                const sy = ry + Math.sin(t) * r;
                if (this.isBodyAt(sx, sy)) {
                    a.snapX = sx;
                    a.snapY = sy;
                    return;
                }
            }
        }
    }

    /** Застрявшие стрелы (у упавшего животного — обломанные пополам): торчат из пикселей тела */
    protected drawStuckArrows(): void {
        const now = GameClock.now;
        this._stuckArrows = this._stuckArrows.filter(a => now - a.bornAt < Animal.STUCK_ARROW_LIFE_MS);
        if (!this._stuckArrows.length) {
            return;
        }
        const ctx = Draw.ctx;
        const rad = this.angle * Math.PI / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const flip = this.isLeft ? 1 : -1;
        const buried = Arrows.LENGTH * (1 - Animal.STUCK_ARROW_VISIBLE); //наконечник внутри тела
        ctx.save();
        this._stuckArrows.forEach(a => {
            if (a.snapCanvas !== this.currentCanvas) {
                // система спрайта → мир: отражение, затем поворот
                const lx = a.x * flip;
                this.snapStuckArrow(a, lx * cos - a.y * sin, lx * sin + a.y * cos);
            }
            const angle = (flip > 0 ? a.angle : Math.PI - a.angle) + rad;
            let entryX = this.centerX + this._pivotShiftX + a.snapX;
            let entryY = this.centerY + this._pivotShiftY + a.snapY;
            if (this._fallScale !== 1) { //тело уменьшается при падении — точка входа стрелы вместе с ним
                entryX = this._fallPivotX + (entryX - this._fallPivotX) * this._fallScale;
                entryY = this._fallPivotY + (entryY - this._fallPivotY) * this._fallScale;
            }
            const tipX = entryX + Math.cos(angle) * buried;
            const tipY = entryY + Math.sin(angle) * buried;
            ctx.globalAlpha = Math.min(1, (Animal.STUCK_ARROW_LIFE_MS - (now - a.bornAt)) / Animal.STUCK_ARROW_FADE_MS);
            Arrows.drawArrow(tipX, tipY, angle, this.isDowned ? 0.45 : 0, Animal.STUCK_ARROW_VISIBLE, ctx);
        });
        ctx.restore();
    }

    playSound(): void { }

    /**
     * Туша после падения — картинка убитого животного в собственном размере, по центру животного.
     * false — картинки нет или ещё идёт падение (рисовать обычным способом)
     */
    protected drawDeadBody(): boolean {
        if (!this.isDowned || this._fallMs > 0) {
            return false;
        }
        return this.renderDeadBody();
    }

    /** Центр и размер видимой туши (px мира) — куда житель подносит нож при разделке */
    get carcassRect(): { cx: number; cy: number; w: number; h: number } {
        const img = this.imageCollection.deadImage;
        if (!img || !img.width) {
            return { cx: this.centerX, cy: this.centerY, w: this.width, h: this.height };
        }
        const iw = img.width * this.scale;
        const ih = img.height * this.scale;
        const rad = this.deadBodyRotationCcw * Math.PI / 180;
        const w = Math.round(iw * Math.abs(Math.cos(rad)) + ih * Math.abs(Math.sin(rad)));
        const h = Math.round(iw * Math.abs(Math.sin(rad)) + ih * Math.abs(Math.cos(rad)));
        const shift = this.getDeadBodyShift(w, h);
        return { cx: this.x + this.width / 2 + shift.x, cy: this.y + this.height / 2 + shift.y, w, h };
    }

    /** Картинка туши в натуральном размере (× scale) со сдвигом — общая для убитого животного и позы «Туша» в песочнице */
    /**
     * Сдвиг центра туши от центра рамки (px): вниз и назад (против взгляда) в долях её размера
     * + смещение видимого тела в картинке «стоит» от центра рамки — туша ложится там, где упало тело.
     * Без размеров — по картинке туши (для плавного сдвига во время падения, до построения canvas)
     */
    private getDeadBodyShift(w: number | null = null, h: number | null = null): { x: number; y: number } {
        const img = this.imageCollection.deadImage;
        if (w === null || h === null) {
            if (!img || !img.width) {
                return { x: 0, y: 0 };
            }
            const iw = img.width * this.scale;
            const ih = img.height * this.scale;
            const rad = this.deadBodyRotationCcw * Math.PI / 180;
            w = Math.round(iw * Math.abs(Math.cos(rad)) + ih * Math.abs(Math.sin(rad)));
            h = Math.round(iw * Math.abs(Math.sin(rad)) + ih * Math.abs(Math.cos(rad)));
        }
        const initial = this.imageCollection.initialImage;
        const bodyShiftX = initial && initial.width ? (Animal.getContentCenter(initial).cx - 0.5) * this.width : 0;
        return {
            x: Math.round((w * this.deadBodyShiftBack + bodyShiftX) * (this.isLeft ? 1 : -1)),
            y: Math.round(h * this.deadBodyShiftDown),
        };
    }

    protected renderDeadBody(): boolean {
        const img = this.imageCollection.deadImage;
        if (!img || !img.width) {
            return false;
        }
        const isInverted = !this.isLeft; //картинки нарисованы мордой влево
        const key = (isInverted ? '1' : '0') + '|' + this.scale;
        let canvas = this._deadCanvas[key];
        if (!canvas) {
            const iw = Math.max(1, Math.round(img.width * this.scale));
            const ih = Math.max(1, Math.round(img.height * this.scale));
            const rad = -this.deadBodyRotationCcw * Math.PI / 180; //в canvas положительный угол — по часовой
            const cos = Math.abs(Math.cos(rad));
            const sin = Math.abs(Math.sin(rad));
            const w = Math.max(1, Math.round(iw * cos + ih * sin));
            const h = Math.max(1, Math.round(iw * sin + ih * cos));
            canvas = new OffscreenCanvas(w, h);
            // canvas нужен и для проверки наведения/кликов (getImageData)
            const ctx = canvas.getContext('2d', { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D | null;
            if (!ctx) {
                return false;
            }
            if (isInverted) {
                ctx.translate(w, 0);
                ctx.scale(-1, 1);
            }
            // поворот у картинки мордой влево; у отражённой туши он тоже отражается
            ctx.translate(w / 2, h / 2);
            ctx.rotate(rad);
            ctx.drawImage(img, -iw / 2, -ih / 2, iw, ih);
            this._deadCanvas[key] = canvas;
        }
        const shift = this.getDeadBodyShift(canvas.width, canvas.height);
        this._deadShiftX = shift.x;
        this._deadShiftY = shift.y;
        this._pivotShiftX = this._pivotShiftY = 0;
        this._fallScale = 1;
        this.drawObject(0, canvas, 1, this.x + this._deadShiftX, this.y + this._deadShiftY);
        return true;
    }

    containsPoint(x: number, y: number): boolean {
        if (this.isDowned && this.currentCanvas && this._deadCanvas && Object.values(this._deadCanvas).includes(this.currentCanvas)) {
            return super.containsPoint(x - this._deadShiftX, y - this._deadShiftY);
        }
        return super.containsPoint(x, y);
    }

    containsPointBounds(x: number, y: number): boolean {
        if (this.isDowned && this.currentCanvas && this._deadCanvas && Object.values(this._deadCanvas).includes(this.currentCanvas)) {
            return super.containsPointBounds(x - this._deadShiftX, y - this._deadShiftY);
        }
        return super.containsPointBounds(x - this._pivotShiftX, y - this._pivotShiftY);
    }

    draw(drawsDiffMs: number): void {
        if (!this.imageHandler.isImagesCompleted) {
            return;
        }

        if (this.drawManual(drawsDiffMs)) {
            return;
        }

        const invertSign = this.isLeft ? 1 : -1;

        switch (this.currentState?.name) {
            case 'eating':
                this.drawObject(drawsDiffMs, this.animationsCollection.animationEating, invertSign);
                break;
            case 'eatingStart':
                this.drawObject(drawsDiffMs, this.animationsCollection.animationEatingStart, invertSign);
                break;
            case 'eatingEnd':
                this.drawObject(drawsDiffMs, this.animationsCollection.animationEatingStart, invertSign, null, null, null, true);
                break;
            case 'looking':
                this.drawObject(drawsDiffMs, this.animationsCollection.animationLooking, invertSign);
                break;
            case 'hearing':
                this.drawObject(drawsDiffMs, this.animationsCollection.animationHearing, invertSign);
                break;
            case 'walking':
                this.drawMoving(drawsDiffMs, 'walking');
                break;
            case 'running':
                this.drawMoving(drawsDiffMs, 'running');
                break;
            default:
                if (!this.drawDeadBody()) {
                    this.drawObject(drawsDiffMs, this.imageCollection.initialImage, invertSign);
                }
        }

        this.drawStuckArrows();
        if (!this.isDowned) {
            this.drawHealth();
        }
    }

    drawObject(
        drawsDiffMs: number,
        imageOrAnimation: AnimationInfinite | Animation | HTMLImageElement | OffscreenCanvas,
        invertSign: number = 1,
        x: number | null = null,
        y: number | null = null,
        filter: string | null = null,
        isInvertAnimation: boolean = false,
    ) {
        this.trackMoveDirection();
        this._pivotShiftX = this._pivotShiftY = 0;
        this._fallScale = 1;
        if (this.angle && imageOrAnimation instanceof HTMLImageElement) {
            // AttackedObject вращает вокруг центра рамки; у картинок с пустыми полями (заяц) видимое тело
            // смещено от него — поворот вокруг центра тела = поворот вокруг рамки + сдвиг (d - R·d)
            const c = Animal.getContentCenter(imageOrAnimation);
            const dx = (c.cx - 0.5) * this.width * (invertSign < 0 ? -1 : 1);
            const dy = (c.cy - 0.5) * this.height;
            const rad = this.angle * Math.PI / 180;
            const cos = Math.cos(rad);
            const sin = Math.sin(rad);
            this._pivotShiftX = dx - (dx * cos - dy * sin);
            this._pivotShiftY = dy - (dx * sin + dy * cos);
            const deadImg = this.imageCollection.deadImage;
            if (this.isDowned && this._fallMs > 0 && deadImg && deadImg.width) {
                // во время падения центр тела плавно переезжает туда, где ляжет туша, а размер плавно уменьшается до неё
                const t = 1 - this._fallMs / Animal.FALL_DURATION_MS;
                const dead = this.getDeadBodyShift();
                this._pivotShiftX += (dead.x - dx) * t;
                this._pivotShiftY += (dead.y - dy) * t;
                // итоговый масштаб — по площади видимого тела: туша (обрезана по содержимому) / картинка «стоит»
                const bodyArea = c.w * this.width * c.h * this.height;
                const deadArea = deadImg.width * this.scale * deadImg.height * this.scale;
                const endScale = this.fallEndScale
                    ?? (bodyArea > 0 ? Math.min(1, Math.max(0.5, Math.sqrt(deadArea / bodyArea))) : 1);
                this._fallScale = 1 + (endScale - 1) * t;
                this._fallPivotX = (x ?? this.x) + this.width / 2 + dx + (dead.x - dx) * t;
                this._fallPivotY = (y ?? this.y) + this.height / 2 + dy + (dead.y - dy) * t;
            }
            x = (x ?? this.x) + this._pivotShiftX;
            y = (y ?? this.y) + this._pivotShiftY;
        }
        if (this._fallScale !== 1) {
            Draw.ctx.save();
            Draw.ctx.translate(this._fallPivotX, this._fallPivotY);
            Draw.ctx.scale(this._fallScale, this._fallScale);
            Draw.ctx.translate(-this._fallPivotX, -this._fallPivotY);
            super.drawObject(drawsDiffMs, imageOrAnimation, invertSign, x, y, filter, isInvertAnimation);
            Draw.ctx.restore();
            return;
        }
        super.drawObject(drawsDiffMs, imageOrAnimation, invertSign, x, y, filter, isInvertAnimation);
    }

    /** Центр непрозрачной части картинки (доли ширины/высоты), считается один раз на картинку */
    private static getContentCenter(img: HTMLImageElement): { cx: number; cy: number; w: number; h: number } {
        const cached = Animal._contentCenters.get(img.src);
        if (cached) {
            return cached;
        }
        let result = { cx: 0.5, cy: 0.5, w: 1, h: 1 };
        if (img.width && img.height) {
            const canvas = new OffscreenCanvas(img.width, img.height);
            const ctx = canvas.getContext('2d', { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D | null;
            if (ctx) {
                ctx.drawImage(img, 0, 0);
                const data = ctx.getImageData(0, 0, img.width, img.height).data;
                let minX = img.width, minY = img.height, maxX = -1, maxY = -1;
                for (let py = 0; py < img.height; py++) {
                    for (let px = 0; px < img.width; px++) {
                        if (data[(py * img.width + px) * 4 + 3] > 128) {
                            if (px < minX) minX = px;
                            if (px > maxX) maxX = px;
                            if (py < minY) minY = py;
                            if (py > maxY) maxY = py;
                        }
                    }
                }
                if (maxX >= 0) {
                    result = {
                        cx: (minX + maxX + 1) / 2 / img.width,
                        cy: (minY + maxY + 1) / 2 / img.height,
                        w: (maxX - minX + 1) / img.width,
                        h: (maxY - minY + 1) / img.height,
                    };
                }
            }
        }
        Animal._contentCenters.set(img.src, result);
        return result;
    }

    /**
     * Отдельные экземпляры анимаций (у анимаций своё время) по общим картинкам ракурсов.
     * overrides — своё число кадров и длительность кадра у отдельных ракурсов (например, лист из частей с 8 кадрами)
     */
    static makeDirectional(
        images: DirectionalImages,
        frames: number,
        frameMs: number,
        overrides: Partial<Record<keyof DirectionalAnimations, { frames: number; frameMs: number }>> = {},
    ): DirectionalAnimations {
        const make = (view: keyof DirectionalAnimations) => {
            const f = overrides[view]?.frames ?? frames;
            const ms = overrides[view]?.frameMs ?? frameMs;
            return new AnimationInfinite(f, f * ms, images[view]);
        };
        return {
            left: make('left'),
            frontLeft: make('frontLeft'),
            front: make('front'),
            backLeft: make('backLeft'),
            back: make('back'),
        };
    }

    /** Запоминает направление движения по смещению центра между кадрами */
    private trackMoveDirection(): void {
        const cx = this.centerX;
        const cy = this.centerY;
        if (this._prevCenterX !== null && this._prevCenterY !== null) {
            const dx = cx - this._prevCenterX;
            const dy = cy - this._prevCenterY;
            const len = Math.hypot(dx, dy);
            if (len > 0.2) {
                this._moveDirX = dx / len;
                this._moveDirY = dy / len;
            }
        }
        this._prevCenterX = cx;
        this._prevCenterY = cy;
    }

    /** Анимация ракурса по направлению движения; invertSign < 0 — зеркалить */
    private pickDirectional(set: DirectionalAnimations): { animation: AnimationInfinite; invertSign: number } {
        const sector = (Math.round(Math.atan2(this._moveDirY, this._moveDirX) / (Math.PI / 4)) + 8) % 8;
        switch (sector) {
            case 0: return { animation: set.left, invertSign: -1 }; //вправо
            case 1: return { animation: set.frontLeft, invertSign: -1 }; //вниз-вправо
            case 2: return { animation: set.front, invertSign: 1 }; //к нам
            case 3: return { animation: set.frontLeft, invertSign: 1 }; //вниз-влево
            case 4: return { animation: set.left, invertSign: 1 }; //влево
            case 5: return { animation: set.backLeft, invertSign: 1 }; //вверх-влево
            case 6: return { animation: set.back, invertSign: 1 }; //от нас
            default: return { animation: set.backLeft, invertSign: -1 }; //вверх-вправо
        }
    }

    /** Рисует ходьбу/бег: по ракурсам, если они есть, иначе боковую анимацию */
    protected drawMoving(drawsDiffMs: number, kind: 'walking' | 'running' | 'idle' | 'attack'): void {
        const set = this.directional[kind];
        if (set) {
            const { animation, invertSign } = this.pickDirectional(set);
            this.isLeft = invertSign > 0; //для отражения стрел и поз после остановки
            this.drawObject(drawsDiffMs, animation, invertSign);
            return;
        }
        if (kind === 'idle' || kind === 'attack') {
            this.drawObject(drawsDiffMs, this.imageCollection.initialImage, this.isLeft ? 1 : -1);
            return;
        }
        const animation = kind === 'walking' ? this.animationsCollection.animationWalking : this.animationsCollection.animationRunning;
        this.drawObject(drawsDiffMs, animation, this.isLeft ? 1 : -1);
    }

    // ---------- ручное управление (песочница) ----------

    /** Позы на месте для песочницы. walking/running — ходьба/бег на месте */
    getPoses(): { [key: string]: AnimalPose } {
        const poses: { [key: string]: AnimalPose } = { idle: this.imageCollection.initialImage };
        const a = this.animationsCollection;
        const i = this.imageCollection;
        if (i.imageEatingStart.frames > 0) {
            poses['eatingStart'] = a.animationEatingStart;
        }
        if (i.imageEating.frames > 0) {
            poses['eating'] = a.animationEating;
        }
        if (i.imageLooking.frames > 0) {
            poses['looking'] = a.animationLooking;
        }
        if (i.imageHearing.frames > 0) {
            poses['hearing'] = a.animationHearing;
        }
        poses['walking'] = a.animationWalking;
        if (this.directional.running || i.imageRunning.imageLeft.frames > 0) {
            poses['running'] = a.animationRunning;
        }
        if (i.deadImage) {
            poses['dead'] = i.deadImage;
        }
        return poses;
    }

    /** Включить/выключить ручное управление */
    setManual(isOn: boolean): void {
        if (!isOn) {
            this.manual = null;
            this.speed = this.walkSpeed;
            return;
        }
        if (!this.manual) {
            this.manual = { pose: 'idle', targetX: null, targetY: null, isRun: false, keyDX: 0, keyDY: 0, isMoving: false };
        }
    }

    setPose(pose: string): void {
        this.setManual(true);
        const m = this.manual!;
        m.pose = pose;
        m.targetX = m.targetY = null;
        const p = this.getPoses()[pose];
        if (p instanceof Animation || p instanceof AnimationInfinite) {
            p.restart();
        }
    }

    /** Повернуть (для поз на месте): вектор направления взгляда */
    setFacing(dx: number, dy: number): void {
        const len = Math.hypot(dx, dy);
        if (len < 0.001) {
            return;
        }
        this._moveDirX = dx / len;
        this._moveDirY = dy / len;
        if (Math.abs(dx) > 0.001) {
            this.isLeft = dx < 0;
        }
    }

    /** Идти/бежать в точку (центр животного) */
    manualGoTo(x: number, y: number, isRun: boolean): void {
        this.setManual(true);
        const m = this.manual!;
        m.targetX = x;
        m.targetY = y;
        m.isRun = isRun;
    }

    /** Упасть тушей (песочница) */
    debugKill(): void {
        if (this.isDowned || this.isRemoved) {
            return;
        }
        this._health = 0;
        this.fallDown();
    }

    /** Вылечить; туша — воскреснуть (песочница) */
    debugHeal(): void {
        if (this.isRemoved) {
            return;
        }
        this._health = this.healthMax;
        if (!this.isDowned) {
            return;
        }
        this.isDowned = false;
        this._fallMs = 0;
        this.carcassMs = 0;
        this.butcherClicks = 0;
        this.huntedBy = null;
        this.currentState = null;
        if (this.manual) {
            this.manual.pose = 'idle';
            this.manual.targetX = this.manual.targetY = null;
        }
    }

    /** Бежать при ручном управлении: флаг «Бег»/Shift или выбрана поза «Бег» */
    private get isManualRun(): boolean {
        return !!this.manual && (this.manual.isRun || this.manual.pose === 'running');
    }

    /** Логика при ручном управлении: движение по клавишам или к точке, без своей логики животного */
    manualLogic(drawsDiffMs: number): void {
        const m = this.manual;
        if (!m || !this.imageHandler.isImagesCompleted) {
            return;
        }
        this.logicBase(drawsDiffMs);
        this.regenLogic(drawsDiffMs);
        this.speed = this.isManualRun && this.getPoses()['running'] ? this.fleeSpeed : this.walkSpeed;
        const step = this.speed * drawsDiffMs / 1000;
        let dx = 0;
        let dy = 0;
        if (m.keyDX || m.keyDY) {
            m.targetX = m.targetY = null;
            const len = Math.hypot(m.keyDX, m.keyDY);
            dx = m.keyDX / len * step;
            dy = m.keyDY / len * step;
        }
        else if (m.targetX !== null && m.targetY !== null) {
            const tx = m.targetX - this.centerX;
            const ty = m.targetY - this.centerY;
            const dist = Math.hypot(tx, ty);
            if (dist <= step) {
                dx = tx;
                dy = ty;
                m.targetX = m.targetY = null;
            }
            else {
                dx = tx / dist * step;
                dy = ty / dist * step;
            }
        }
        m.isMoving = dx !== 0 || dy !== 0;
        if (m.isMoving) {
            if (Math.abs(dx) > 0.01) {
                this.isLeft = dx < 0;
            }
            this.x += dx;
            this.y += dy;
        }
    }

    /** Отрисовка при ручном управлении. false — рисовать обычным способом (туша) */
    protected drawManual(drawsDiffMs: number): boolean {
        const m = this.manual;
        if (!m || this.isDowned) {
            return false;
        }
        const poses = this.getPoses();
        if (m.isMoving) {
            this.drawMoving(drawsDiffMs, this.isManualRun && poses['running'] ? 'running' : 'walking');
        }
        else if (m.pose === 'walking' || m.pose === 'running') {
            this.drawMoving(drawsDiffMs, m.pose);
        }
        else if (m.pose === 'dead' && this.renderDeadBody()) {
            //туша — как у убитого: натуральный размер и сдвиг, без растягивания в рамку живого
        }
        else {
            const pose = poses[m.pose] ?? this.imageCollection.initialImage;
            if (pose instanceof Animation && pose.leftTimeMs <= 0) {
                pose.restart(); //разовую анимацию (укус) в песочнице повторяем
            }
            this.drawObject(drawsDiffMs, pose, this.isLeft ? 1 : -1);
        }
        this.drawStuckArrows();
        this.drawHealth();
        return true;
    }

    drawHealth() {
        if (!this.imageHandler.isImagesCompleted) {
            return;
        }

        super.drawHealthBase(this.x + 10, this.y - 2, this.width - 20);
    }
}