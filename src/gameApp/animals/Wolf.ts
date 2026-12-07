import { ImageHandler } from "../ImageHandler";
import { Animal, DirectionalImages } from "./Animal";
import { Animals } from "./Animals";
import { Helper } from "../helpers/Helper";
import { ResourceCollected } from "../resources/collected/ResourceCollected";
import { ResourceMined } from "../resources/mined/ResourceMined";
import { Bush } from "../resources/mined/Bush"; //кусты проходимы
import { Buildings } from "../buildings/Buildings";
import { Building } from "../buildings/Building";
import { Units } from "../units/Units";
import { Villager } from "../units/Villager";
import { Cursor } from "../gamer/Cursor";
import { AnimalsNight } from "./AnimalsNight";
import { Resources } from "../resources/Resources";
import { DroppedLoad } from "../resources/collected/DroppedLoad";
import { Draw } from "../gameSystems/Draw";
import { GameLog } from "../gamer/GameLog";
import { AttackedObject } from "../../models/objects/AttackedObject";

import ImageInitial from '../../assets/img/animals/wolf/initial.png';
import ImageWalking from '../../assets/img/animals/wolf/walking.png';
import ImageRunning from '../../assets/img/animals/wolf/running.png';
import ImageSnarl from '../../assets/img/animals/wolf/snarl.png';
import ImageBite from '../../assets/img/animals/wolf/bite.png';
import ImageEating from '../../assets/img/animals/wolf/eating.png';
import ImageSleeping from '../../assets/img/animals/wolf/sleeping.png';
import ImageWalkLeft from '../../assets/img/animals/wolf/walk_left.png';
import ImageWalkFrontLeft from '../../assets/img/animals/wolf/walk_front_left.png';
import ImageWalkFront from '../../assets/img/animals/wolf/walk_front.png';
import ImageWalkBackLeft from '../../assets/img/animals/wolf/walk_back_left.png';
import ImageWalkBack from '../../assets/img/animals/wolf/walk_back.png';
import ImageRunLeft from '../../assets/img/animals/wolf/run_left.png';
import ImageRunFrontLeft from '../../assets/img/animals/wolf/run_front_left.png';
import ImageRunFront from '../../assets/img/animals/wolf/run_front.png';
import ImageRunBackLeft from '../../assets/img/animals/wolf/run_back_left.png';
import ImageRunBack from '../../assets/img/animals/wolf/run_back.png';
import ImageDead from '../../assets/img/animals/wolf/dead.png';

import AnimationInfinite from '../../models/animations/AnimationInfinite';
import Animation from '../../models/animations/Animation';
import { IAnimalImages, IAnimalAnimations, AnimalAnimationsHelper } from "../../models/CollectionImages";
import { State } from "../../models/State";
import { AnimalPose } from "./Animal";

type WolfStage = 'idle' | 'walking' | 'snarling' | 'chasing' | 'biting' | 'eating' | 'relocating' | 'sleeping' | 'fighting'
    | 'guardMeat' | 'eatMeat';

/** С кем дерётся волк: житель, другой волк (домашний против дикого) или монстр (дымный паук) */
type WolfEnemy = Villager | Animal;

/** Всплывающее сердечко (приручение) — координаты мира */
type Heart = { x: number; y: number; ms: number; drift: number; isPlus?: boolean }; //isPlus — зелёный плюсик (лечение)

export type PetMode = 'follow' | 'stay';

/** Задание домашнего волка до приказа игрока (для отмены приказа) */
/** Приказ домашнего волка в сохранении игры (охраняемый житель — по id) */
export type SavedPetOrder = { mode: PetMode; stayX: number; stayY: number; guardedId?: string };
export type PetOrder = { petMode: PetMode; stayX: number; stayY: number; guarded: Villager | null; followed: Villager | null; petTarget: Animal | null; isPetEat: boolean };

/**
 * Хищник: Волк.
 * Бродит в небольшом радиусе. Заметив зайца/оленя — скалится и бесконечно преследует (бегает быстрее жертвы),
 * кусает до смерти, съедает тушу (она пропадает), уходит на новое место и спит, свернувшись клубком.
 * Житель, подошедший близко (или выстреливший в волка), атакуется; житель отбивается топором.
 * Игрок рубит волка мечом: 5 ударов — волк падает, затем его можно разделать на мясо.
 * Приручение: волк кусает жителя с мясом — тот роняет мясо; волк скалится над ним 5 с. Если за это время увести жителей,
 * волк съедает мясо (+1 к приручению). После 5 кормлений волк домашний: следует за жителями, охраняет их и слушается приказов.
 * Домашний волк сам помогает жителям охотиться: зверя, в которого житель попал стрелой, загоняет и кусает, но тушу не ест — её разделывает житель.
 */

export class Wolf extends Animal {
    static readonly imageHandler: ImageHandler = new ImageHandler();
    /** Ходьба и бег по ракурсам: листы ходьбы [шаг, стоит, шаг, стоит], бега [фаза, фаза]; правая сторона зеркалится */
    private static readonly DIRECTIONAL_URLS = {
        walking: { left: ImageWalkLeft, frontLeft: ImageWalkFrontLeft, front: ImageWalkFront, backLeft: ImageWalkBackLeft, back: ImageWalkBack },
        running: { left: ImageRunLeft, frontLeft: ImageRunFrontLeft, front: ImageRunFront, backLeft: ImageRunBackLeft, back: ImageRunBack },
    };
    private static readonly directionalImages: { walking: DirectionalImages; running: DirectionalImages } = {
        walking: { left: new Image(), frontLeft: new Image(), front: new Image(), backLeft: new Image(), back: new Image() },
        running: { left: new Image(), frontLeft: new Image(), front: new Image(), backLeft: new Image(), back: new Image() },
    };
    private static readonly RUN_FRAMES: number = 2;
    private static readonly RUN_FRAME_MS: number = 130;
    private static readonly WALK_FRAMES: number = 4;
    private static readonly WALK_FRAME_MS: number = 160;
    static readonly EDITOR_IMAGE_URL: string = ImageInitial;
    protected deadBodyShiftDown: number = 0.215; //туша (126x70): низ на уровне лап стоящего волка (лапы у нижнего края рамки 100)

    static readonly DEFAULT_RADIUS: number = 160;
    static readonly DISPLAY_WIDTH_PX: number = 150;

    static readonly WALK_SPEED: number = 55;
    static readonly RUN_SPEED: number = 400; //быстрее зайца (320) и оленя (260)
    static readonly DETECT_RADIUS: number = 380; //на каком расстоянии замечает добычу
    static readonly PLAYER_HITS: number = 5; //ударов мечом, чтобы убить
    static readonly TAMED_HEALTH_MULT: number = 3; //во сколько раз больше хп у прирученного волка
    static readonly PACK_HELP_RADIUS: number = 800; //волки ближе — бегут на помощь, когда на волка напали
    static readonly BITE_DAMAGE: number = 2;
    static readonly VILLAGER_DETECT_RADIUS: number = 260; //житель ближе — атакует (меньше дальности лука жителя)
    static readonly VILLAGER_BITE_DAMAGE: number = 2;
    static readonly VILLAGER_BITE_PAUSE_MS: number = 490; //пауза между укусами жителя (укус 4×130 + пауза ≈ 1 с, как раньше)
    static readonly SNARL_MS: number = 700; //скалится на жителя перед нападением (житель с мясом, приручение 0)
    static readonly SNARL_PER_LEVEL_MS: number = 1500; //+ к этому за каждый уровень приручения (житель с мясом или без)
    static readonly EAT_MS: number = 6000;
    static readonly EAT_HEAL_FULL_MS: number = 6000; //пока ест добычу/мясо — от 0 до полного здоровья за столько мс

    // ---------- приручение ----------
    static readonly TAME_FEEDINGS: number = 5; //сколько раз накормить мясом, чтобы приручить
    static readonly MEAT_GUARD_MS: number = 5000; //сколько скалится над выроненным мясом, прежде чем напасть (дикий волк)
    static readonly MEAT_GUARD_PER_LEVEL_MS: number = 4000; //+ к ожиданию за каждый уровень приручения
    static readonly MEAT_SAFE_RADIUS: number = 300; //жители ближе — волк не ест мясо, а скалится
    static readonly MEAT_EAT_MS: number = 3500;
    private static readonly HEART_LIFE_MS: number = 1400;
    private static readonly HEART_SPAWN_MS: number = 280;

    // ---------- домашний волк ----------
    static readonly PET_FOLLOW_START: number = 170; //дальше от жителя — идёт за ним
    static readonly PET_FOLLOW_STOP: number = 70;
    static readonly PET_RUN_DISTANCE: number = 450; //дальше — бежит
    static readonly PET_WALK_SPEED: number = 160; //чуть быстрее жителя
    static readonly PET_GUARD_RADIUS: number = 900; //на каком расстоянии замечает дикого волка, напавшего на своих
    static readonly PET_MONSTER_ALERT_RADIUS: number = 320; //монстр ближе — домашний волк нападает сам
    static readonly PET_MONSTER_DEFEND_RADIUS: number = 650; //монстр нападает на жителя/домашнее животное/строение ближе — бежит защищать
    static readonly PET_HELP_HUNT_RADIUS: number = 900; //житель-охотник ближе — волк помогает ему загнать добычу

    // кадры спрайт-листов
    private static readonly FRAMES = { walking: 4, running: 4, snarl: 4, bite: 4, eating: 3, sleeping: 2 };
    private static readonly BITE_FRAME_MS: number = 130; //при 90 рывок мелькал и между укусами был виден в основном оскал

    radius: number;

    private _homeX: number = 0;
    private _homeY: number = 0;
    private _isHomeSet: boolean = false; //дом фиксируется в первом кадре логики (в редакторе волка двигают)

    private _stage: WolfStage = 'idle';
    private _stageMs: number = 0;
    private _targetX: number | null = null;
    private _targetY: number | null = null;
    /** Сторона обхода строения: 1/-1 — выбрана и держится до конца обхода, 0 — не обходим */
    private _detourSign: number = 0;
    private _detourFreeMs: number = 0; //сколько мс идём к цели напрямую, не упираясь (долго — обход закончен)
    private _detourStuckMs: number = 0; //с выбранной стороны пройти не удаётся — тогда пробуем другую
    private static readonly DETOUR_RESET_MS: number = 700;
    private static readonly DETOUR_FLIP_MS: number = 1200;
    private _prey: Animal | null = null;
    private _isBiteApplied: boolean = false;
    private _enemy: WolfEnemy | null = null; //житель (или волк), с которым дерётся
    private _fightBiteMs: number = 0; //>0 — идёт укус жителя
    private _fightPauseMs: number = 0;
    private _isFightMoving: boolean = false;

    tameProgress: number = 0; //сколько раз накормлен мясом
    private _meat: DroppedLoad | null = null; //выроненное жителем мясо, над которым стоит волк
    private _hearts: Heart[] = [];
    private _heartSpawnMs: number = 0;

    isSelected: boolean = false; //домашний волк выделен игроком
    private _petMode: PetMode = 'follow';
    private _stayX: number = 0;
    private _stayY: number = 0;
    private _feeder: Villager | null = null; //житель, оставивший мясо (его запись в журнале, когда волка приручат)
    private _petTarget: Animal | null = null; //кого атаковать по приказу
    private _isPetEat: boolean = false; //_petTarget — туша, которую волк идёт есть по приказу (лечится)
    private _followed: Villager | null = null;
    private _guardedId: string | null = null; //охраняемый из сохранения: найдём жителя по id, когда жители загрузятся
    private _guarded: Villager | null = null; //житель, которого волк охраняет по приказу (следует только за ним)
    private _followScanMs: number = 0;

    private readonly _animSnarl: AnimationInfinite;
    private readonly _animBite: Animation;
    private readonly _animSleeping: AnimationInfinite;

    private static readonly imageCollection: IAnimalImages[] = [];
    private static readonly extraImages = {
        snarl: new Image(),
        bite: new Image(),
        sleeping: new Image(),
    };

    get width(): number {
        return Wolf.DISPLAY_WIDTH_PX * this.scale;
    }

    get height(): number {
        const img = this.image;
        const imgW = img?.width || 0;
        const imgH = img?.height || 0;
        if (imgW <= 0 || imgH <= 0) {
            return Wolf.DISPLAY_WIDTH_PX * this.scale;
        }
        return Wolf.DISPLAY_WIDTH_PX * this.scale / imgW * imgH;
    }

    private static pickCollections(): [IAnimalImages, IAnimalAnimations] {
        const images = Wolf.imageCollection[0];
        // eating 260мс/кадр (вгрызается → рвёт → жуёт), walking 160мс/кадр, running 85мс/кадр
        const animations = AnimalAnimationsHelper.toAnimals(images, 260, 100, 100, 100, 160, 85);
        return [images, animations];
    }

    constructor(x: number, y: number, radius: number = Wolf.DEFAULT_RADIUS) {
        super(x, y, Wolf.name, ...Wolf.pickCollections(), Wolf.PLAYER_HITS, Wolf.WALK_SPEED, Wolf.imageHandler);
        this.isPredator = true;
        this.meatAmount = 10;
        this.fleeSpeed = Wolf.RUN_SPEED;

        this.radius = radius;
        this.isLeft = Helper.getRandom(0, 1) === 0;
        this._stageMs = Helper.getRandom(500, 2500);

        const f = Wolf.FRAMES;
        this._animSnarl = new AnimationInfinite(f.snarl, f.snarl * 200, Wolf.extraImages.snarl); //оскал с закрытой пастью слабее → сильнее: [слабый, сильный, сильный, слабый]
        this._animBite = new Animation(f.bite, f.bite * Wolf.BITE_FRAME_MS, Wolf.extraImages.bite); //[замах, рывок с открытой пастью, пасть захлопнута, возврат]
        this._animSleeping = new AnimationInfinite(f.sleeping, f.sleeping * 1300, Wolf.extraImages.sleeping);

        this.states['walking'] = new State('walking', this.animationsCollection.animationWalking);
        this.states['running'] = new State('running', this.animationsCollection.animationRunning);
        this.directional.walking = Animal.makeDirectional(Wolf.directionalImages.walking, Wolf.WALK_FRAMES, Wolf.WALK_FRAME_MS, {
            left: { frames: 8, frameMs: Wolf.WALK_FRAME_MS / 2 }, // из частей: scripts/rigs/wolf_left.json
            frontLeft: { frames: 8, frameMs: Wolf.WALK_FRAME_MS / 2 }, // из частей: scripts/rigs/wolf_frontleft.json
            backLeft: { frames: 8, frameMs: Wolf.WALK_FRAME_MS / 2 }, // из частей: scripts/rigs/wolf_backleft.json
        });
        this.directional.running = Animal.makeDirectional(Wolf.directionalImages.running, Wolf.RUN_FRAMES, Wolf.RUN_FRAME_MS, {
            left: { frames: Wolf.RUN_FRAMES, frameMs: 155 }, // вбок большой размах ног: 130 мс мельтешит, 190 мс медленно
        });
        this.states['eating'] = new State('eating', this.animationsCollection.animationEating);
    }

    static init(): void {
        if (Wolf.imageHandler.isEmpty && !Wolf.imageCollection.length) {
            const f = Wolf.FRAMES;
            const empty = () => ({ image: new Image(), frames: 0 });
            const sides = (frames: number) => {
                const image = new Image(); //все направления — одна и та же картинка (вбок)
                const x = () => ({ image, frames });
                return { imageTop: x(), imageBottom: x(), imageLeft: x(), imageLeftTop: x(), imageLeftBottom: x() };
            };
            Wolf.imageCollection.push({
                initialImage: new Image(),
                imageEatingStart: empty(),
                imageEating: { image: new Image(), frames: f.eating },
                imageLooking: empty(),
                imageHearing: empty(),
                imageWalking: sides(f.walking),
                imageRunning: sides(f.running),
                deadImage: new Image(),
            });

            Wolf.imageCollection.forEach(images => {
                Wolf.imageHandler.new(images.initialImage).src = ImageInitial;
                Wolf.imageHandler.new(images.deadImage!).src = ImageDead;
                Wolf.imageHandler.new(images.imageEating.image).src = ImageEating;
                Wolf.imageHandler.new(images.imageWalking.imageLeft.image).src = ImageWalking;
                Wolf.imageHandler.new(images.imageRunning.imageLeft.image).src = ImageRunning;
            });
            Wolf.imageHandler.new(Wolf.extraImages.snarl).src = ImageSnarl;
            Wolf.imageHandler.new(Wolf.extraImages.bite).src = ImageBite;
            Wolf.imageHandler.new(Wolf.extraImages.sleeping).src = ImageSleeping;
            Object.entries(Wolf.DIRECTIONAL_URLS).forEach(([gait, urls]) => {
                const images = Wolf.directionalImages[gait as keyof typeof Wolf.directionalImages];
                (Object.keys(urls) as (keyof DirectionalImages)[]).forEach(side => {
                    Wolf.imageHandler.new(images[side]).src = urls[side];
                });
            });
        }
    }

    protected getHome(): { x: number; y: number; radius: number } {
        return { x: this._homeX, y: this._homeY, radius: this.radius };
    }

    get isInCombat(): boolean {
        return this._stage === 'fighting' || this._stage === 'chasing' || this._stage === 'biting';
    }

    get attackPerSecond(): number {
        return Wolf.VILLAGER_BITE_DAMAGE / ((Wolf.FRAMES.bite * Wolf.BITE_FRAME_MS + Wolf.VILLAGER_BITE_PAUSE_MS) / 1000);
    }

    get petMode(): PetMode {
        return this._petMode;
    }

    /** Приручение начато (кормили или стоит над мясом) — жители сами на такого волка не охотятся */
    get isAutoHuntExcluded(): boolean {
        return !this.isDowned && (this.isTamed || this.tameProgress > 0 || this._stage === 'guardMeat' || this._stage === 'eatMeat');
    }

    get logKey(): string {
        return this.isTamed ? 'TamedWolf' : 'Wolf';
    }

    /** Ноги (для драки волк против волка) */
    get footX(): number {
        return this.centerX;
    }

    get footY(): number {
        return this.y + this.height * 0.85;
    }

    private static isEnemyGone(e: WolfEnemy): boolean {
        return e instanceof Villager ? (e.isDead || e.isOnTower) : (e.isDowned || e.isRemoved);
    }

    /** Восстановление из сохранения */
    restoreTame(progress: number, isTamed: boolean): void {
        this.tameProgress = Math.max(0, Math.min(Wolf.TAME_FEEDINGS, Math.floor(progress) || 0));
        this.isTamed = isTamed || this.tameProgress >= Wolf.TAME_FEEDINGS;
        if (this.isTamed) {
            this.tameProgress = Wolf.TAME_FEEDINGS;
            this.applyTamedHealth();
        }
    }

    /** Ручной волк крепче дикого: максимум хп ×TAMED_HEALTH_MULT, текущее хп — в той же доле */
    private applyTamedHealth(): void {
        const tamedMax = Wolf.PLAYER_HITS * Wolf.TAMED_HEALTH_MULT;
        if (this.healthMax === tamedMax) {
            return;
        }
        this._health = this._health * tamedMax / this.healthMax;
        this.healthMax = tamedMax;
    }

    /** Ушёл на ночь — дикий волк забывает, что его кормили, и мясо над которым стоял */
    onHiddenForNight(): void {
        if (this.isTamed) {
            return;
        }
        this.tameProgress = 0;
        this._meat = null;
        this._enemy = null;
        this.releasePrey();
        this.toIdle(500, 1500);
    }

    get isAttackingVillager(): boolean {
        return this._stage === 'fighting' && this._enemy instanceof Villager && !this._enemy.isDead;
    }

    /** Гонится за добычей или дерётся с другим жителем (не с hunter) */
    isChasingOther(hunter: object): boolean {
        if (this._stage === 'chasing' || this._stage === 'biting') {
            return this._prey !== null;
        }
        if (this._stage === 'fighting') {
            return this._enemy !== null && this._enemy !== hunter;
        }
        return false;
    }

    /** Волк от стрел не убегает — бросается на стрелка-жителя */
    protected onHuntHit(fromX: number, fromY: number): void {
        if (this.isTamed) {
            return;
        }
        if (this.huntedBy instanceof Villager && !this.huntedBy.isDead) {
            this.engage(this.huntedBy);
            this.callPack(this.huntedBy);
            return;
        }
        this.wakeAndSnarl(fromX);
    }

    /** Удар мечом игрока или топором жителя */
    onMeleeHit(damage: number, x: number, y: number, attacker: object | null): void {
        if (this.isDowned || this.isRemoved) {
            return;
        }
        if (this.isTamed && !(attacker instanceof Wolf)) {
            return; //домашнего волка не бьют ни игрок, ни жители (драться с ним могут только дикие волки)
        }
        this.applyDamage(damage, x, y, null, true);
        if (this._health <= 0) {
            this.releasePrey();
            this._enemy = null;
            this._meat = null;
            this._petTarget = null;
            this.isSelected = false;
            this.die(attacker);
            return;
        }
        if ((attacker instanceof Villager && !attacker.isDead) || (attacker instanceof Wolf && attacker !== this && !Wolf.isEnemyGone(attacker))) {
            this._meat = null;
            this.engage(attacker);
            this.callPack(attacker);
            return;
        }
        if (this.isTamed) {
            return; //домашнего волка игрок не рубит
        }
        if (this._stage === 'fighting' && this._enemy && !Wolf.isEnemyGone(this._enemy)) {
            return; //уже напал на жителя/волка — от ударов игрока не убегает, продолжает драку
        }
        this._meat = null;
        //удар мечом игрока — волк бросает всё и убегает, как олень
        this.releasePrey();
        this._enemy = null;
        this._fightBiteMs = 0;
        this._targetX = this._targetY = null;
        this._stage = 'idle';
        this.startHuntFlee(x, y);
        this.animationsCollection.animationRunning.restart();
    }

    /** Укус монстра (дымного паука): домашнего волка он тоже ранит — волк отвечает */
    onBitten(damage: number, x: number, y: number, biter: object | null = null): void {
        if (this.isDowned || this.isRemoved) {
            return;
        }
        const isMonster = biter instanceof Animal && biter.isMonster;
        if (isMonster && this._health - damage <= 0) {
            this.releasePrey();
            this._enemy = null;
            this._meat = null;
            this._petTarget = null;
            this._isPetEat = false;
            this.isSelected = false;
        }
        super.onBitten(damage, x, y, biter);
        if (!isMonster || this.isDowned || Wolf.isEnemyGone(biter as Animal) || AnimalsNight.isLeaving(this)) {
            return;
        }
        if (this._stage === 'fighting' && this._enemy && !Wolf.isEnemyGone(this._enemy)) {
            return; //уже дерётся
        }
        this._meat = null;
        this.engage(biter as Animal);
    }

    /** Убежал от игрока — обживается на новом месте */
    protected onFleeEnd(): void {
        this._homeX = this.centerX;
        this._homeY = this.centerY;
        this.toIdle(1500, 3000);
    }

    /** Напасть на жителя (бросив добычу) */
    private engage(enemy: WolfEnemy): void {
        if (this._enemy === enemy && this._stage === 'fighting') {
            return;
        }
        this.releasePrey();
        this._enemy = enemy;
        this._stage = 'fighting';
        this._fightBiteMs = 0;
        this._fightPauseMs = 0;
        this.speed = Wolf.RUN_SPEED;
        this.animationsCollection.animationRunning.restart();
    }

    /** Соседние волки того же лагеря (дикие/домашние) в радиусе PACK_HELP_RADIUS бегут на помощь против напавшего */
    private callPack(attacker: WolfEnemy): void {
        if (Wolf.isEnemyGone(attacker)) {
            return;
        }
        for (const a of Animals.all) {
            if (!(a instanceof Wolf) || a === this || a === attacker || a.isTamed !== this.isTamed || a.isDowned || a.isRemoved) {
                continue;
            }
            if (a._stage === 'fighting' || a._isPetEat || AnimalsNight.isLeaving(a)) {
                continue;
            }
            if (!a.isTamed && (a.tameProgress > 0 || a._stage === 'guardMeat' || a._stage === 'eatMeat')) {
                continue; //приручаемого волка от мяса не отвлекаем
            }
            if (Math.hypot(a.centerX - this.centerX, a.centerY - this.centerY) > Wolf.PACK_HELP_RADIUS) {
                continue;
            }
            a._meat = null;
            a.engage(attacker);
        }
    }

    /** Ближайший живой житель в радиусе нападения */
    private findEnemy(): Villager | null {
        if (AnimalsNight.isLeaving(this)) {
            return null; //уходит на ночь — на жителей не бросается
        }
        let best: Villager | null = null;
        let bestDist = Wolf.VILLAGER_DETECT_RADIUS;
        for (const v of Units.villagers) {
            if (v.isDead || v.isOnTower) {
                continue;
            }
            const d = Math.hypot(v.footX - this.centerX, (v.footY - v.height * 0.3) - this.centerY);
            if (d < bestDist) {
                bestDist = d;
                best = v;
            }
        }
        return best;
    }

    private wakeAndSnarl(fromX: number): void {
        if (this._stage === 'sleeping' || this._stage === 'idle' || this._stage === 'walking') {
            this.isLeft = fromX < this.centerX;
            this._targetX = this._targetY = null;
            const enemy = this.findEnemy();
            if (enemy) {
                this.engage(enemy);
            }
            else {
                this.toIdle(0, 300);
            }
        }
    }

    private releasePrey(): void {
        if (this._prey && this._prey.predator === this) {
            this._prey.predator = null;
        }
        this._prey = null;
    }

    private isBlocked(px: number, py: number, resourcesMined: ResourceMined[] | null): boolean {
        if (Buildings.isPointBlocked(px, py + this.height * 0.35)) {
            return true;
        }
        if (!resourcesMined) {
            return false;
        }
        return resourcesMined.filter(r => !(r instanceof Bush)).some(r => {
            const b = r.obstacleRect;
            return px >= b.left && px <= b.right && py >= b.top && py <= b.bottom;
        });
    }

    private setTarget(tx: number, ty: number): void {
        this._targetX = tx;
        this._targetY = ty;
        // во время обхода строения смотрим по ходу движения вдоль стены (см. sidestepTo), не на цель
        if (this._detourSign === 0 && Math.abs(tx - this.centerX) >= 1) {
            this.isLeft = tx < this.centerX;
        }
    }

    /** Шаг к цели. true — ещё в пути */
    private move(drawsDiffMs: number, resourcesMined: ResourceMined[] | null): boolean {
        if (this._targetX === null || this._targetY === null) {
            return false;
        }
        const step = this.speed * drawsDiffMs / 1000;
        const dx = this._targetX - this.centerX;
        const dy = this._targetY - this.centerY;
        const dist = Math.hypot(dx, dy);
        if (dist <= step) {
            this.x = this._targetX - this.width / 2;
            this.y = this._targetY - this.height / 2;
            this._targetX = this._targetY = null;
            return false;
        }
        const nx = this.centerX + dx / dist * step;
        const ny = this.centerY + dy / dist * step;
        if (this.isBlocked(nx, ny, resourcesMined)) {
            this._targetX = this._targetY = null;
            return false;
        }
        this.x = nx - this.width / 2;
        this.y = ny - this.height / 2;
        if (this._detourSign !== 0) {
            this._detourFreeMs += drawsDiffMs;
            if (this._detourFreeMs >= Wolf.DETOUR_RESET_MS) {
                this._detourSign = 0;
            }
        }
        return true;
    }

    /** Ближайшая живая добыча (заяц/олень) в радиусе обнаружения */
    private findPrey(): Animal | null {
        let best: Animal | null = null;
        let bestDist = Wolf.DETECT_RADIUS;
        for (const a of Animals.all) {
            if (a === this || a.isPredator || a.isDowned || a.isRemoved || a.isTamed) {
                continue;
            }
            const d = Math.hypot(a.centerX - this.centerX, a.centerY - this.centerY);
            if (d < bestDist) {
                bestDist = d;
                best = a;
            }
        }
        return best;
    }

    private toIdle(minMs: number, maxMs: number): void {
        this._stage = 'idle';
        this._stageMs = Helper.getRandom(minMs, maxMs);
        this.speed = Wolf.WALK_SPEED;
        this._targetX = this._targetY = null;
    }

    private startWander(resourcesMined: ResourceMined[]): boolean {
        for (let attempt = 0; attempt < 10; attempt++) {
            const angle = Math.random() * Math.PI * 2;
            const dist = Math.random() * this.radius;
            const tx = this._homeX + Math.cos(angle) * dist;
            const ty = this._homeY + Math.sin(angle) * dist * 0.6;
            if (Math.hypot(tx - this.centerX, ty - this.centerY) < 30) {
                continue;
            }
            if (!this.isBlocked(tx, ty, resourcesMined)) {
                this.setTarget(tx, ty);
                this.speed = Wolf.WALK_SPEED;
                this._stage = 'walking';
                this.animationsCollection.animationWalking.restart();
                return true;
            }
        }
        return false;
    }

    /** После еды — уходим на новое место (логово) */
    private startRelocate(resourcesMined: ResourceMined[]): void {
        this.releasePrey();
        for (let attempt = 0; attempt < 16; attempt++) {
            const angle = Math.random() * Math.PI * 2;
            const dist = Helper.getRandom(300, 650);
            const tx = this.centerX + Math.cos(angle) * dist;
            const ty = this.centerY + Math.sin(angle) * dist * 0.6;
            if (!this.isBlocked(tx, ty, resourcesMined)) {
                this.setTarget(tx, ty);
                this.speed = Wolf.WALK_SPEED * 1.4;
                this._stage = 'relocating';
                this.animationsCollection.animationWalking.restart();
                return;
            }
        }
        this.startSleeping();
    }

    private startSleeping(): void {
        this._homeX = this.centerX;
        this._homeY = this.centerY;
        this._targetX = this._targetY = null;
        this._stage = 'sleeping';
        this._stageMs = Helper.getRandom(12000, 22000);
        this._animSleeping.restart();
    }

    /** Волк сейчас ест эту тушу */
    isEating(animal: Animal): boolean {
        return this._stage === 'eating' && this._prey === animal && !this.isDowned && !this.isRemoved;
    }

    private startChase(prey: Animal): void {
        this._prey = prey;
        prey.predator = this;
        this._stage = 'chasing';
        this.speed = Wolf.RUN_SPEED;
        this.animationsCollection.animationRunning.restart();
    }

    /** Точка у туловища добычи, куда бежит волк (с той стороны, где он сейчас) */
    private biteDistance(prey: Animal): number {
        return (this.width + prey.width) * 0.28;
    }

    logic(drawsDiffMs: number, resourcesCollected: ResourceCollected[], resourcesMined: ResourceMined[]): void {
        if (!this.imageHandler.isImagesCompleted) {
            return;
        }

        super.logicBase(drawsDiffMs);
        this.eatHealLogic(drawsDiffMs);
        if (!this._isHomeSet) {
            this._isHomeSet = true;
            this._homeX = this.centerX;
            this._homeY = this.centerY;
        }
        if (this.huntLogic(drawsDiffMs)) {
            return;
        }
        if (this.isTamed) {
            this.petLogic(drawsDiffMs);
            return;
        }

        const prey = this._prey;
        if (prey && prey.isRemoved && (this._stage === 'chasing' || this._stage === 'biting' || this._stage === 'eating' || this._stage === 'snarling')) {
            //добычу забрали (разделал житель/игрок) или она пропала
            const wasEating = this._stage === 'eating';
            this.releasePrey();
            if (wasEating) {
                this.startRelocate(resourcesMined);
            }
            else {
                this.toIdle(800, 2000);
            }
            return;
        }

        switch (this._stage) {
            case 'idle':
            case 'walking': {
                const enemy = this.findEnemy();
                if (enemy) {
                    this._targetX = this._targetY = null;
                    if (enemy.isCarryingMeat || this.tameProgress > 0) {
                        //житель с мясом или волк уже немного приручен — сперва скалится (дольше при большем приручении)
                        this._enemy = enemy;
                        this.isLeft = enemy.footX < this.centerX;
                        this._stage = 'snarling';
                        this._stageMs = this.snarlBeforeAttackMs;
                        this._animSnarl.restart();
                    }
                    else {
                        this.engage(enemy);
                    }
                    break;
                }
                const found = this.findPrey();
                if (found) {
                    this._targetX = this._targetY = null;
                    this.startChase(found);
                    break;
                }
                if (this._stage === 'idle') {
                    this._stageMs -= drawsDiffMs;
                    if (this._stageMs <= 0 && !this.startWander(resourcesMined)) {
                        this.toIdle(800, 2000);
                    }
                }
                else if (!this.move(drawsDiffMs, resourcesMined)) {
                    this.toIdle(1500, 4500);
                }
                break;
            }

            case 'snarling':
                this._stageMs -= drawsDiffMs;
                if (prey && !prey.isDowned) {
                    this.isLeft = prey.centerX < this.centerX;
                }
                if (this._enemy) {
                    this.isLeft = this._enemy.footX < this.centerX;
                    const e = this._enemy;
                    if (Wolf.isEnemyGone(e) || Math.hypot(e.footX - this.centerX, (e.footY - e.height * 0.3) - this.centerY) > Wolf.VILLAGER_DETECT_RADIUS * 1.3) {
                        //житель ушёл, пока волк скалился, — успокаивается
                        this._enemy = null;
                        this.toIdle(500, 1500);
                        break;
                    }
                }
                if (this._stageMs <= 0) {
                    if (this._enemy && !this._enemy.isDead && !AnimalsNight.isLeaving(this)) {
                        this.engage(this._enemy);
                    }
                    else if (prey && !prey.isDowned && !prey.isRemoved) {
                        this.startChase(prey);
                    }
                    else {
                        this._prey = null;
                        this.toIdle(500, 1500);
                    }
                }
                break;

            case 'chasing': {
                if (!prey) {
                    this.toIdle(800, 2000);
                    break;
                }
                const dist = Math.hypot(prey.centerX - this.centerX, prey.centerY - this.centerY);
                if (prey.isDowned) {
                    //добычу подстрелили — добегаем до туши и едим
                    if (dist <= this.biteDistance(prey)) {
                        this.isLeft = prey.centerX < this.centerX;
                        this._stage = 'eating';
                        this._stageMs = Wolf.EAT_MS;
                        this.animationsCollection.animationEating.restart();
                        break;
                    }
                }
                else if (dist <= this.biteDistance(prey)) {
                    this.isLeft = prey.centerX < this.centerX;
                    this._stage = 'biting';
                    this._isBiteApplied = false;
                    this._animBite.restart();
                    this._stageMs = this._animBite.durationMs;
                    break;
                }
                // волк несётся сквозь деревья, строения обегает (в простом варианте — упирается и ищет обход)
                this.speed = Wolf.RUN_SPEED;
                this.setTarget(prey.centerX, prey.centerY);
                if (!this.move(drawsDiffMs, null)) {
                    this.sidestep(drawsDiffMs, prey);
                }
                break;
            }

            case 'biting':
                this._stageMs -= drawsDiffMs;
                if (prey && !prey.isDowned) {
                    //бросок: во время укуса волк продолжает нестись за добычей, иначе она успевает убежать
                    const d = Math.hypot(prey.centerX - this.centerX, prey.centerY - this.centerY);
                    if (d > this.biteDistance(prey) * 0.5) {
                        this.speed = Wolf.RUN_SPEED;
                        this.setTarget(prey.centerX, prey.centerY);
                        if (!this.move(drawsDiffMs, null)) {
                            this.sidestep(drawsDiffMs, prey);
                        }
                    }
                    this.isLeft = prey.centerX < this.centerX;
                }
                if (!this._isBiteApplied && this._stageMs <= this._animBite.durationMs / 2 && prey) {
                    this._isBiteApplied = true;
                    const dist = Math.hypot(prey.centerX - this.centerX, prey.centerY - this.centerY);
                    if (dist <= this.biteDistance(prey) * 1.6) {
                        prey.onBitten(Wolf.BITE_DAMAGE, prey.centerX, prey.y + prey.height * 0.3, this);
                    }
                }
                if (this._stageMs <= 0) {
                    if (prey && prey.isDowned) {
                        this.isLeft = prey.centerX < this.centerX;
                        this._stage = 'eating';
                        this._stageMs = Wolf.EAT_MS;
                        this.animationsCollection.animationEating.restart();
                    }
                    else if (prey) {
                        this.startChase(prey);
                    }
                    else {
                        this.toIdle(800, 2000);
                    }
                }
                break;

            case 'eating': {
                const enemy = this.findEnemy();
                if (enemy) {
                    this.engage(enemy); //защищает добычу
                    break;
                }
                this._stageMs -= drawsDiffMs;
                if (this._stageMs <= 0) {
                    if (prey && !prey.isRemoved) {
                        Animals.kill(prey); //съел без остатка
                    }
                    this.startRelocate(resourcesMined);
                }
                break;
            }

            case 'fighting':
                this.fightLogic(drawsDiffMs);
                break;

            case 'relocating':
                if (!this.move(drawsDiffMs, resourcesMined)) {
                    this.startSleeping();
                }
                break;

            case 'sleeping':
                this._stageMs -= drawsDiffMs;
                if (this._stageMs <= 0) {
                    this.toIdle(500, 1500);
                }
                break;

            case 'guardMeat':
                this.guardMeatLogic(drawsDiffMs);
                break;

            case 'eatMeat':
                this.eatMeatLogic(drawsDiffMs);
                break;
        }
    }

    /** Пока волк ест (добычу или мясо) — быстро восстанавливает здоровье */
    private eatHealLogic(drawsDiffMs: number): void {
        const isChewing = this._stage === 'eating' || (this._stage === 'eatMeat' && this._targetX === null);
        if (!isChewing || this.isDowned || this.isRemoved || this._health >= this.healthMax) {
            return;
        }
        this._health = Math.min(this.healthMax, this._health + this.healthMax * drawsDiffMs / Wolf.EAT_HEAL_FULL_MS);
    }

    // ---------- приручение ----------

    /** Житель выронил мясо от укуса: волк перестаёт нападать и скалится над мясом */
    onMeatDropped(load: object, villager: object): boolean {
        if (this.isTamed || this.isDowned || this.isRemoved || !(load instanceof DroppedLoad) || !(villager instanceof Villager)) {
            return false;
        }
        this.releasePrey();
        this._enemy = null;
        this._fightBiteMs = 0;
        this._meat = load;
        this._feeder = villager;
        this._targetX = this._targetY = null;
        this._stage = 'guardMeat';
        this._stageMs = this.meatGuardMs;
        this.speed = Wolf.WALK_SPEED;
        this.isLeft = villager.footX < this.centerX;
        this._animSnarl.restart();
        return true;
    }

    /** Сколько волк ждёт над мясом, прежде чем напасть: чем выше приручение, тем дольше */
    get meatGuardMs(): number {
        return Wolf.MEAT_GUARD_MS + this.tameProgress * Wolf.MEAT_GUARD_PER_LEVEL_MS;
    }

    /** Сколько волк скалится на жителя, прежде чем напасть: чем выше приручение, тем дольше */
    get snarlBeforeAttackMs(): number {
        return Wolf.SNARL_MS + this.tameProgress * Wolf.SNARL_PER_LEVEL_MS;
    }

    /** Можно покормить мясом (житель с мясом подходит и оставляет кусок) */
    get canBeFed(): boolean {
        return !this.isTamed && !this.isDowned && !this.isRemoved;
    }

    /** Любой удар (игрок, стрела, топор, укус) по приручаемому волку — минус уровень приручения */
    applyDamage(damage: number, x: number | null = null, y: number | null = null, attackingObject: AttackedObject | null = null, isCreateLabel: boolean = true): number {
        if (damage > 0 && !this.isTamed && this.tameProgress > 0) {
            this.tameProgress--;
        }
        return super.applyDamage(damage, x, y, attackingObject, isCreateLabel);
    }

    /** Ближайший живой житель ближе radius */
    private nearestVillager(radius: number): Villager | null {
        let best: Villager | null = null;
        let bestDist = radius;
        for (const v of Units.villagers) {
            if (v.isDead || v.isOnTower) {
                continue;
            }
            const d = Math.hypot(v.footX - this.centerX, (v.footY - v.height * 0.3) - this.centerY);
            if (d < bestDist) {
                bestDist = d;
                best = v;
            }
        }
        return best;
    }

    private get isMeatOnMap(): boolean {
        return !!this._meat && Resources.allCollected.includes(this._meat);
    }

    /** Мясо пропало (игрок забрал) — нападаем на жителя рядом или успокаиваемся */
    private onMeatLost(): void {
        this._meat = null;
        const enemy = this.findEnemy();
        if (enemy) {
            this.engage(enemy);
        }
        else {
            this.toIdle(800, 2000);
        }
    }

    private guardMeatLogic(drawsDiffMs: number): void {
        const meat = this._meat;
        if (!meat || !this.isMeatOnMap) {
            this.onMeatLost();
            return;
        }
        const near = this.nearestVillager(Wolf.MEAT_SAFE_RADIUS);
        if (!near) {
            //жителей увели — идём есть мясо
            const meatX = meat.x + meat.width / 2;
            const side = this.centerX < meatX ? -1 : 1;
            this.setTarget(meatX + side * this.width * 0.3, meat.y + meat.height - this.height * 0.35);
            this.speed = Wolf.WALK_SPEED;
            this._stage = 'eatMeat';
            this._stageMs = Wolf.MEAT_EAT_MS;
            this.animationsCollection.animationWalking.restart();
            return;
        }
        this.isLeft = near.footX < this.centerX;
        this._stageMs -= drawsDiffMs;
        if (this._stageMs <= 0 && !AnimalsNight.isLeaving(this)) {
            this._meat = null; //мясо остаётся лежать
            this.engage(near);
        }
    }

    private eatMeatLogic(drawsDiffMs: number): void {
        const meat = this._meat;
        if (!meat || !this.isMeatOnMap) {
            this.onMeatLost();
            return;
        }
        if (this.nearestVillager(Wolf.MEAT_SAFE_RADIUS)) {
            //житель вернулся — снова скалится, отсчёт заново
            this._targetX = this._targetY = null;
            this._stage = 'guardMeat';
            this._stageMs = this.meatGuardMs;
            this._animSnarl.restart();
            return;
        }
        if (this._targetX !== null) {
            if (this.move(drawsDiffMs, null)) {
                return;
            }
            this._targetX = this._targetY = null; //упёрся или дошёл — ест на месте
            this.isLeft = meat.x + meat.width / 2 < this.centerX;
            this.animationsCollection.animationEating.restart();
        }
        this._stageMs -= drawsDiffMs;
        this._heartSpawnMs -= drawsDiffMs;
        if (this._heartSpawnMs <= 0) {
            this._heartSpawnMs = Wolf.HEART_SPAWN_MS;
            this.spawnHearts(1);
        }
        if (this._stageMs > 0) {
            return;
        }
        Resources.DestroyResource(meat.id);
        this._meat = null;
        this.tameProgress = Math.min(Wolf.TAME_FEEDINGS, this.tameProgress + 1);
        this.spawnHearts(6);
        if (this.tameProgress >= Wolf.TAME_FEEDINGS) {
            this.becomeTame(this._feeder);
            return;
        }
        this._homeX = this.centerX;
        this._homeY = this.centerY;
        this.toIdle(1500, 3000);
    }

    getPoses(): { [key: string]: AnimalPose } {
        return { ...super.getPoses(), snarl: this._animSnarl, bite: this._animBite, sleeping: this._animSleeping };
    }

    /** Приручить сразу (песочница) */
    debugTame(): void {
        if (!this.isDowned && !this.isTamed) {
            this.spawnHearts(6);
            this.becomeTame(null);
        }
    }

    private becomeTame(tamer: Villager | null): void {
        GameLog.logTame(tamer, this); //пока волк ещё дикий: в журнале «Волк»
        this._feeder = null;
        this.isTamed = true;
        this.tameProgress = Wolf.TAME_FEEDINGS;
        this.applyTamedHealth();
        this.releasePrey();
        this._enemy = null;
        this._petMode = 'follow';
        this._petTarget = null;
        this.toIdle(500, 500);
    }

    private spawnHearts(count: number, isPlus: boolean = false): void {
        for (let i = 0; i < count; i++) {
            this._hearts.push({
                isPlus,
                x: this.centerX + (Math.random() - 0.5) * this.width * 0.5,
                y: this.y + this.height * 0.2,
                ms: -i * 90, //пачка сердечек вылетает не разом
                drift: (Math.random() - 0.5) * 30,
            });
        }
    }

    // ---------- домашний волк ----------

    /** Приказ для сохранения игры (null — по умолчанию: следовать за ближайшим) */
    toSavedPetOrder(): SavedPetOrder | null {
        const guardedId = this._guarded && !this._guarded.isDead ? this._guarded.id : this._guardedId;
        if (!this.isTamed || (this._petMode === 'follow' && !guardedId)) {
            return null;
        }
        return { mode: this._petMode, stayX: Math.round(this._stayX), stayY: Math.round(this._stayY), ...(guardedId ? { guardedId } : {}) };
    }

    /** Восстановить приказ из сохранения (жители ещё не загружены — охраняемого ищем позже по id) */
    restoreSavedPetOrder(o: SavedPetOrder | undefined): void {
        if (!o || !this.isTamed) {
            return;
        }
        if (o.mode === 'stay' && Number.isFinite(o.stayX) && Number.isFinite(o.stayY)) {
            this._petMode = 'stay';
            this._stayX = o.stayX;
            this._stayY = o.stayY;
        }
        this._guardedId = typeof o.guardedId === 'string' ? o.guardedId : null;
    }

    /** Охраняемый из сохранения — найти жителя по id (один раз, после загрузки жителей) */
    private resolveSavedGuarded(): void {
        if (this._guardedId === null) {
            return;
        }
        const id = this._guardedId;
        this._guardedId = null;
        const v = Units.villagers.find(u => u.id === id && !u.isDead);
        if (v && this._petMode === 'follow') {
            this._guarded = v;
            this._followed = v;
        }
    }

    /** Текущее задание — запомнить перед приказом игрока */
    getPetOrder(): PetOrder {
        return { petMode: this._petMode, stayX: this._stayX, stayY: this._stayY, guarded: this._guarded, followed: this._followed, petTarget: this._petTarget, isPetEat: this._isPetEat };
    }

    /** Отмена приказа игрока: вернуться к прежнему заданию (цель ещё жива — снова к ней) */
    restorePetOrder(prev: PetOrder): void {
        if (!this.isTamed || this.isDowned) {
            return;
        }
        this.stopPetFight();
        this._petMode = prev.petMode;
        this._stayX = prev.stayX;
        this._stayY = prev.stayY;
        this._guarded = prev.guarded && !prev.guarded.isDead ? prev.guarded : null;
        this._followed = prev.followed && !prev.followed.isDead ? prev.followed : null;
        this.toIdle(0, 0);
        const target = prev.petTarget;
        if (target && !target.isRemoved) {
            if (prev.isPetEat) {
                this.commandEat(target);
            }
            else if (!target.isDowned) {
                this.commandAttack(target);
            }
        }
    }

    /** Приказ идти в точку (ноги) — волк остаётся там и охраняет место */
    commandWalk(x: number, y: number): void {
        if (!this.isTamed || this.isDowned) {
            return;
        }
        this.stopPetFight();
        this._guarded = null;
        this._petMode = 'stay';
        this._stayX = x;
        this._stayY = y - this.height * 0.35;
        this.toIdle(0, 0);
    }

    /** Приказ атаковать животное */
    commandAttack(animal: Animal): void {
        if (animal.isDowned) {
            this.commandEat(animal);
            return;
        }
        if (!this.isTamed || this.isDowned || animal === this || animal.isRemoved || animal.isTamed) {
            return;
        }
        if (this._petTarget === animal) {
            return; //то же задание — не сбрасываем погоню/бой
        }
        this.stopPetFight();
        this._petTarget = animal;
        if (animal instanceof Wolf) {
            this.engage(animal);
            return;
        }
        this.startChase(animal);
    }

    /** Приказ съесть тушу: волк идёт к ней и ест, восстанавливая здоровье */
    commandEat(carcass: Animal): void {
        if (!this.isTamed || this.isDowned || carcass === this || !carcass.isDowned || carcass.isRemoved) {
            return;
        }
        if (this._isPetEat && this._petTarget === carcass) {
            return; //то же задание
        }
        this.stopPetFight();
        this._petTarget = carcass;
        this._prey = carcass; //isEating(): туша не исчезает, пока волк её ест
        this._isPetEat = true;
        this.toIdle(0, 0);
    }

    /** Снова следовать за жителями */
    commandFollow(): void {
        if (!this.isTamed) {
            return;
        }
        this._petMode = 'follow';
        this._guarded = null;
        this._followScanMs = 0;
    }

    /** Приказ охранять жителя: следовать за ним и защищать */
    commandGuard(villager: Villager): void {
        if (!this.isTamed || this.isDowned || villager.isDead) {
            return;
        }
        if (this._isPetEat) {
            this.stopPetFight(); //бросает тушу и идёт к жителю
            this.toIdle(0, 0);
        }
        this._petMode = 'follow';
        this._guarded = villager;
        this._followed = villager;
    }

    private stopPetFight(): void {
        this.releasePrey();
        this._enemy = null;
        this._petTarget = null;
        this._isPetEat = false;
        this._fightBiteMs = 0;
    }

    /**
     * Монстр поблизости: подошёл к волку ближе PET_MONSTER_ALERT_RADIUS
     * или нападает на жителя, домашнее животное или строение ближе PET_MONSTER_DEFEND_RADIUS
     */
    private findMonster(): Animal | null {
        let best: Animal | null = null;
        let bestDist = Infinity;
        for (const a of Animals.all) {
            if (a === this || !a.isMonster || a.isTamed || a.isDowned || a.isRemoved) {
                continue;
            }
            const d = Math.hypot(a.centerX - this.centerX, a.centerY - this.centerY);
            const t = a.monsterTarget;
            const isDefend = !!t && (t instanceof Villager || t instanceof Building || (t instanceof Animal && t.isTamed));
            if ((d <= Wolf.PET_MONSTER_ALERT_RADIUS || (isDefend && d <= Wolf.PET_MONSTER_DEFEND_RADIUS)) && d < bestDist) {
                bestDist = d;
                best = a;
            }
        }
        return best;
    }

    /** Монстр рядом или дикий волк, напавший на жителя или домашнего волка поблизости */
    private findThreat(): Animal | null {
        const monster = this.findMonster();
        if (monster) {
            return monster;
        }
        let best: Wolf | null = null;
        let bestDist = Wolf.PET_GUARD_RADIUS;
        for (const a of Animals.all) {
            if (!(a instanceof Wolf) || a === this || a.isTamed || a.isDowned || a.isRemoved) {
                continue;
            }
            const e = a._enemy;
            const isHostile = (a._stage === 'fighting' || a._stage === 'snarling') && !!e && (e instanceof Villager || e.isTamed);
            if (!isHostile) {
                continue;
            }
            const d = Math.hypot(a.centerX - this.centerX, a.centerY - this.centerY);
            if (d < bestDist) {
                bestDist = d;
                best = a;
            }
        }
        return best;
    }

    /** Живая добыча, в которую уже попал стрелой житель поблизости (ближайший к волку охотник). Пока не стрельнули — волк зверя не спугивает */
    private findHuntToHelp(): Animal | null {
        let best: Animal | null = null;
        let bestDist = Wolf.PET_HELP_HUNT_RADIUS;
        for (const a of Animals.all) {
            const hunter = a.huntedBy;
            if (a === this || a.isDowned || a.isRemoved || a.isTamed || a.isAutoHuntExcluded || !a.isArrowHit || !(hunter instanceof Villager) || hunter.isDead) {
                continue;
            }
            if (this._guarded && hunter !== this._guarded) {
                continue; //охраняет жителя — помогает охотиться только ему, от охраны не отходит
            }
            const d = Math.hypot(hunter.footX - this.centerX, hunter.footY - this.centerY);
            if (d < bestDist) {
                bestDist = d;
                best = a;
            }
        }
        return best;
    }

    private petLogic(drawsDiffMs: number): void {
        this.resolveSavedGuarded();
        if (this._stage === 'fighting') {
            this.fightLogic(drawsDiffMs);
            return;
        }
        const target = this._petTarget;
        if (target && this._isPetEat) {
            this.petEatLogic(drawsDiffMs, target);
            return;
        }
        if (target && (target.isDowned || target.isRemoved)) {
            this.stopPetFight();
            this.toIdle(0, 0);
        }
        if (this._petTarget && this._prey) {
            const monster = this._petTarget.isMonster ? null : this.findMonster();
            if (monster) {
                this.stopPetFight();
                this.engage(monster); //защита важнее охоты
                return;
            }
            this.petHuntLogic(drawsDiffMs, this._prey);
            return;
        }
        this._petTarget = null;
        const threat = this.findThreat();
        if (threat) {
            this.engage(threat);
            return;
        }
        if (this._petMode === 'follow') {
            const help = this.findHuntToHelp();
            if (help) {
                //помогает жителю охотиться: догоняет и кусает добычу, тушу оставляет жителю
                this._petTarget = help;
                if (help instanceof Wolf) {
                    this.engage(help);
                }
                else {
                    this.startChase(help);
                }
                return;
            }
        }

        // куда идти: в режиме «следовать» — к ближайшему жителю, иначе — в точку приказа
        let ax: number;
        let ay: number;
        if (this._petMode === 'stay') {
            ax = this._stayX;
            ay = this._stayY;
        }
        else {
            if (this._guarded?.isDead) {
                this._guarded = null; //охраняемый погиб — снова за ближайшим
            }
            this._followScanMs -= drawsDiffMs;
            if (this._guarded) {
                this._followed = this._guarded;
            }
            else if (!this._followed || this._followed.isDead || this._followScanMs <= 0) {
                this._followScanMs = 1000;
                this._followed = this.nearestVillager(Infinity);
            }
            const v = this._followed;
            if (!v) {
                if (this._stage !== 'idle') {
                    this.toIdle(0, 0);
                }
                return;
            }
            const side = this.centerX < v.footX ? -1 : 1;
            ax = v.footX + side * (v.width * 0.5 + this.width * 0.35);
            ay = v.footY - this.height * 0.4;
        }
        const dist = Math.hypot(ax - this.centerX, ay - this.centerY);
        const isMoving = this._stage === 'walking' || this._stage === 'chasing';
        const startDist = this._petMode === 'stay' ? 12 : Wolf.PET_FOLLOW_START;
        const stopDist = this._petMode === 'stay' ? 6 : Wolf.PET_FOLLOW_STOP;
        if ((!isMoving && dist <= startDist) || (isMoving && dist <= stopDist)) {
            if (this._stage !== 'idle') {
                this.toIdle(0, 0);
            }
            return;
        }
        const isRun = dist > Wolf.PET_RUN_DISTANCE;
        const stage: WolfStage = isRun ? 'chasing' : 'walking';
        if (this._stage !== stage) {
            this._stage = stage;
            (isRun ? this.animationsCollection.animationRunning : this.animationsCollection.animationWalking).restart();
        }
        this.speed = isRun ? Wolf.RUN_SPEED : Wolf.PET_WALK_SPEED;
        this.setTarget(ax, ay);
        if (!this.move(drawsDiffMs, null)) {
            this.sidestepTo(drawsDiffMs, ax, ay);
        }
    }

    /** Еда туши по приказу: дойти, съесть без остатка (пока ест — лечится, над ним зелёные плюсики) */
    private petEatLogic(drawsDiffMs: number, carcass: Animal): void {
        if (carcass.isRemoved) {
            //тушу разделали или она пропала
            this.stopPetFight();
            this.toIdle(0, 0);
            return;
        }
        if (this._stage === 'eating') {
            this._stageMs -= drawsDiffMs;
            this._heartSpawnMs -= drawsDiffMs;
            if (this._heartSpawnMs <= 0) {
                this._heartSpawnMs = Wolf.HEART_SPAWN_MS;
                this.spawnHearts(1, true);
            }
            if (this._stageMs <= 0) {
                Animals.kill(carcass); //съел без остатка
                this.stopPetFight();
                this.toIdle(0, 0);
            }
            return;
        }
        const dist = Math.hypot(carcass.centerX - this.centerX, carcass.centerY - this.centerY);
        if (dist <= this.biteDistance(carcass)) {
            this.isLeft = carcass.centerX < this.centerX;
            this._targetX = this._targetY = null;
            this._stage = 'eating';
            this._stageMs = Wolf.EAT_MS;
            this._heartSpawnMs = 0;
            this.animationsCollection.animationEating.restart();
            return;
        }
        const isRun = dist > Wolf.PET_RUN_DISTANCE;
        const stage: WolfStage = isRun ? 'chasing' : 'walking';
        if (this._stage !== stage) {
            this._stage = stage;
            (isRun ? this.animationsCollection.animationRunning : this.animationsCollection.animationWalking).restart();
        }
        this.speed = isRun ? Wolf.RUN_SPEED : Wolf.PET_WALK_SPEED;
        this.setTarget(carcass.centerX, carcass.centerY);
        if (!this.move(drawsDiffMs, null)) {
            this.sidestepTo(drawsDiffMs, carcass.centerX, carcass.centerY);
        }
    }

    /** Охота по приказу на зайца/оленя: догнать и кусать, пока не упадёт (тушу не ест) */
    private petHuntLogic(drawsDiffMs: number, prey: Animal): void {
        const dist = Math.hypot(prey.centerX - this.centerX, prey.centerY - this.centerY);
        if (this._stage === 'biting') {
            this._stageMs -= drawsDiffMs;
            this.isLeft = prey.centerX < this.centerX;
            if (dist > this.biteDistance(prey) * 0.5) {
                this.speed = Wolf.RUN_SPEED;
                this.setTarget(prey.centerX, prey.centerY);
                if (!this.move(drawsDiffMs, null)) {
                    this.sidestep(drawsDiffMs, prey);
                }
            }
            if (!this._isBiteApplied && this._stageMs <= this._animBite.durationMs / 2) {
                this._isBiteApplied = true;
                if (dist <= this.biteDistance(prey) * 1.6) {
                    prey.onBitten(Wolf.BITE_DAMAGE, prey.centerX, prey.y + prey.height * 0.3, this);
                }
            }
            if (this._stageMs <= 0) {
                if (prey.isDowned) {
                    this.stopPetFight();
                    this.toIdle(0, 0);
                }
                else {
                    this.startChase(prey);
                }
            }
            return;
        }
        if (dist <= this.biteDistance(prey)) {
            this.isLeft = prey.centerX < this.centerX;
            this._stage = 'biting';
            this._isBiteApplied = false;
            this._animBite.restart();
            this._stageMs = this._animBite.durationMs;
            return;
        }
        this._stage = 'chasing';
        this.speed = Wolf.RUN_SPEED;
        this.setTarget(prey.centerX, prey.centerY);
        if (!this.move(drawsDiffMs, null)) {
            this.sidestep(drawsDiffMs, prey);
        }
    }

    /** Драка с жителем: подбежать вплотную и кусать, пока один из них не падёт */
    private fightLogic(drawsDiffMs: number): void {
        const v = this._enemy;
        this._isFightMoving = false;
        if (!v || Wolf.isEnemyGone(v)) {
            this._enemy = null;
            this.toIdle(1000, 2500);
            return;
        }
        const ex = v.footX;
        const side = this.centerX < ex ? -1 : 1;
        const tx = ex + side * this.width * (v instanceof Animal ? 0.55 : 0.4);
        const ty = v instanceof Animal ? v.centerY : v.footY - this.height * 0.45;
        const dist = Math.hypot(tx - this.centerX, ty - this.centerY);

        if (this._fightBiteMs > 0) {
            this._fightBiteMs -= drawsDiffMs;
            if (!this._isBiteApplied && this._fightBiteMs <= this._animBite.durationMs / 2) {
                this._isBiteApplied = true;
                if (dist < 70) {
                    if (v instanceof Villager) {
                        v.onPredatorBite(Wolf.VILLAGER_BITE_DAMAGE, this);
                    }
                    else {
                        v.onMeleeHit(Wolf.VILLAGER_BITE_DAMAGE, v.centerX, v.y + v.height * 0.4, this);
                    }
                }
            }
            if (this._fightBiteMs <= 0) {
                this._fightPauseMs = Wolf.VILLAGER_BITE_PAUSE_MS;
            }
            return;
        }

        if (dist > 20) {
            this.speed = Wolf.RUN_SPEED;
            this._isFightMoving = true;
            this.setTarget(tx, ty);
            if (!this.move(drawsDiffMs, null)) {
                this.sidestepTo(drawsDiffMs, tx, ty);
            }
            return;
        }

        this.isLeft = ex < this.centerX;
        this._fightPauseMs -= drawsDiffMs;
        if (this._fightPauseMs <= 0) {
            this._fightBiteMs = this._animBite.durationMs;
            this._isBiteApplied = false;
            this._animBite.restart();
        }
    }

    /** Строение на пути погони — пробуем обежать боком */
    private sidestep(drawsDiffMs: number, prey: Animal): void {
        this.sidestepTo(drawsDiffMs, prey.centerX, prey.centerY);
    }

    /**
     * Обход строения: сторона (влево/вправо от направления на цель) выбирается один раз и держится,
     * пока волк не пройдёт препятствие, — иначе у симметричного препятствия он дёргается туда-сюда.
     */
    private sidestepTo(drawsDiffMs: number, tx: number, ty: number): void {
        const step = this.speed * drawsDiffMs / 1000;
        const base = Math.atan2(ty - this.centerY, tx - this.centerX);
        const turns = [30, 55, 80, 105, 130, 155];
        const firstFree = (sign: number): { nx: number; ny: number; i: number } | null => {
            for (let i = 0; i < turns.length; i++) {
                const a = base + sign * turns[i] * Math.PI / 180;
                const nx = this.centerX + Math.cos(a) * step;
                const ny = this.centerY + Math.sin(a) * step;
                if (!this.isBlocked(nx, ny, null)) {
                    return { nx, ny, i };
                }
            }
            return null;
        };
        if (this._detourSign === 0) {
            // выбираем сторону, где отклоняться от цели нужно меньше
            const l = firstFree(1);
            const r = firstFree(-1);
            this._detourSign = !r || (l && l.i <= r.i) ? 1 : -1;
            this._detourStuckMs = 0;
        }
        this._detourFreeMs = 0;
        let free = firstFree(this._detourSign);
        if (!free) {
            this._detourStuckMs += drawsDiffMs;
            if (this._detourStuckMs >= Wolf.DETOUR_FLIP_MS) {
                this._detourSign = -this._detourSign;
                this._detourStuckMs = 0;
                free = firstFree(this._detourSign);
            }
        }
        if (!free) {
            return;
        }
        this._detourStuckMs = 0;
        const mx = free.nx - this.centerX;
        if (Math.abs(mx) > step * 0.4) {
            this.isLeft = mx < 0; //смотрим туда, куда идём вдоль стены
        }
        this.x = free.nx - this.width / 2;
        this.y = free.ny - this.height / 2;
    }

    draw(drawsDiffMs: number): void {
        if (!this.imageHandler.isImagesCompleted) {
            return;
        }

        const invertSign = this.isLeft ? 1 : -1; //спрайты нарисованы мордой влево
        if (this.isSelected && this.isTamed && !this.isDowned) {
            this.drawSelectionRing();
        }
        if (this.drawManual(drawsDiffMs)) {
            this.drawTameBar();
            this.drawHearts(drawsDiffMs);
            return;
        }
        if (this.isDowned) {
            if (!this.drawDeadBody()) {
                this.drawObject(drawsDiffMs, this.imageCollection.initialImage, invertSign);
            }
            this.drawStuckArrows();
            return;
        }

        if (this.isFleeing) {
            this.drawMoving(drawsDiffMs, 'running');
            this.drawStuckArrows();
            this.drawHealth();
            return;
        }

        switch (this._stage) {
            case 'walking':
            case 'relocating':
                this.drawMoving(drawsDiffMs, 'walking');
                break;
            case 'chasing':
                this.drawMoving(drawsDiffMs, 'running');
                break;
            case 'snarling':
            case 'guardMeat':
                this.drawObject(drawsDiffMs, this._animSnarl, invertSign);
                break;
            case 'eatMeat':
                if (this._targetX !== null) {
                    this.drawMoving(drawsDiffMs, 'walking');
                }
                else {
                    this.drawObject(drawsDiffMs, this.animationsCollection.animationEating, invertSign);
                }
                break;
            case 'biting':
                this.drawObject(drawsDiffMs, this._animBite, invertSign);
                break;
            case 'eating':
                this.drawObject(drawsDiffMs, this.animationsCollection.animationEating, invertSign);
                break;
            case 'sleeping':
                this.drawObject(drawsDiffMs, this._animSleeping, invertSign);
                break;
            case 'fighting':
                if (this._fightBiteMs > 0) {
                    this.drawObject(drawsDiffMs, this._animBite, invertSign);
                }
                else if (this._isFightMoving) {
                    this.drawMoving(drawsDiffMs, 'running');
                }
                else {
                    this.drawObject(drawsDiffMs, this._animSnarl, invertSign);
                }
                break;
            default:
                this.drawObject(drawsDiffMs, this.imageCollection.initialImage, invertSign);
        }

        this.drawStuckArrows();
        this.drawHealth();
        this.drawTameBar();
        this.drawHearts(drawsDiffMs);
        if (this.isTamed) {
            Wolf.drawHeart(this.centerX, this.y - 8, 14, 1); //метка домашнего волка
        }
    }

    /** Розовая шкала приручения под полоской здоровья */
    private drawTameBar(): void {
        if (this.isTamed || this.tameProgress <= 0) {
            return;
        }
        const ctx = Draw.ctx;
        const w = this.width - 20;
        const x = this.x + 10;
        const y = this.y + 3;
        const h = 5;
        ctx.save();
        ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
        ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
        ctx.fillStyle = '#ff6fae';
        ctx.fillRect(x, y, w * this.tameProgress / Wolf.TAME_FEEDINGS, h);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
        for (let i = 1; i < Wolf.TAME_FEEDINGS; i++) {
            ctx.fillRect(x + w * i / Wolf.TAME_FEEDINGS - 0.5, y, 1, h); //деления по числу кормлений
        }
        ctx.restore();
    }

    private drawHearts(drawsDiffMs: number): void {
        if (!this._hearts.length) {
            return;
        }
        this._hearts = this._hearts.filter(h => (h.ms += drawsDiffMs) < Wolf.HEART_LIFE_MS);
        this._hearts.forEach(h => {
            if (h.ms < 0) {
                return;
            }
            const t = h.ms / Wolf.HEART_LIFE_MS;
            const x = h.x + Math.sin(t * Math.PI * 2) * 6 + h.drift * t;
            const y = h.y - t * 70;
            const alpha = Math.min(1, (1 - t) * 2);
            if (h.isPlus) {
                Wolf.drawPlus(x, y, 14 + t * 6, alpha);
            }
            else {
                Wolf.drawHeart(x, y, 14 + t * 6, alpha);
            }
        });
    }

    private static drawHeart(x: number, y: number, size: number, alpha: number): void {
        const ctx = Draw.ctx;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(x, y);
        ctx.scale(size / 20, size / 20);
        ctx.beginPath();
        ctx.moveTo(0, 7);
        ctx.bezierCurveTo(-12, -1, -8, -12, 0, -5);
        ctx.bezierCurveTo(8, -12, 12, -1, 0, 7);
        ctx.closePath();
        ctx.fillStyle = '#ff4f93';
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = '#7a1040';
        ctx.stroke();
        ctx.restore();
    }

    /** Зелёный плюсик (лечение) */
    private static drawPlus(x: number, y: number, size: number, alpha: number): void {
        const ctx = Draw.ctx;
        const a = size / 2;
        const b = size / 6;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(x, y);
        ctx.beginPath();
        ctx.moveTo(-b, -a);
        ctx.lineTo(b, -a);
        ctx.lineTo(b, -b);
        ctx.lineTo(a, -b);
        ctx.lineTo(a, b);
        ctx.lineTo(b, b);
        ctx.lineTo(b, a);
        ctx.lineTo(-b, a);
        ctx.lineTo(-b, b);
        ctx.lineTo(-a, b);
        ctx.lineTo(-a, -b);
        ctx.lineTo(-b, -b);
        ctx.closePath();
        ctx.fillStyle = '#5fd35a';
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = '#1d5a1a';
        ctx.stroke();
        ctx.restore();
    }

    /** Точка приказа «идти» (ноги), пока выделенный домашний волк к ней не дошёл; иначе null */
    private get walkTarget(): { x: number; y: number } | null {
        if (!this.isSelected || !this.isTamed || this.isDowned || this._petMode !== 'stay' || this._petTarget) {
            return null;
        }
        const x = this._stayX;
        const y = this._stayY + this.height * 0.35;
        return Math.hypot(x - this.footX, y - this.footY) > 12 ? { x, y } : null;
    }

    /** Пунктир пути и кругляш точки приказа (рисуется под объектами, как у жителей) */
    drawWalkGround(timeMs: number): void {
        const target = this.walkTarget;
        if (!target) {
            return;
        }
        Villager.drawDashedRoute(timeMs, [{ x: this.footX, y: this.footY }, target]);
        Villager.drawTargetMarker(timeMs, target);
    }

    /** Подпрыгивающая стрелка над точкой приказа (рисуется поверх объектов, как у жителей) */
    drawWalkArrow(timeMs: number): void {
        const target = this.walkTarget;
        if (target) {
            Villager.drawTargetArrow(timeMs, target);
        }
    }

    /** Кольцо под выделенным домашним волком (как у жителей) */
    private drawSelectionRing(): void {
        Villager.drawSelectionRing(this.centerX, this.y + this.height * 0.88, this.width * 0.42);
    }

    /** Чем занят — для портрета в панели выделенных: щит при приказе «охранять жителя» */
    get activity(): { icons: { src: string; tall?: boolean }[]; target: null } {
        return { icons: this._guarded ? [{ src: Cursor.shield.src }] : [], target: null };
    }

}
Object.defineProperty(Wolf, "name", { value: 'Wolf', writable: false }); //fix production minification class names
