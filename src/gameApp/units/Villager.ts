import { Draw } from '../gameSystems/Draw';
import { Camera } from '../gameSystems/Camera';
import { AudioSystem } from '../gameSystems/AudioSystem';
import { Helper } from '../helpers/Helper';
import { Gamer } from '../gamer/Gamer';
import { GameLog } from '../gamer/GameLog';
import { Cursor } from '../gamer/Cursor';
import { Labels } from '../labels/Labels';
import { Buildings } from '../buildings/Buildings';
import type { Building } from '../buildings/Building';
import { BuildingSettings } from '../buildings/BuildingSettings';
import { WATCHTOWER_DAMAGE_MULT, WATCHTOWER_RANGE_MULT } from '../buildings/Watchtower';
import { DayNight } from '../gameSystems/DayNight';
import { Resources } from '../resources/Resources';
import { Tree } from '../resources/mined/Tree';
import { Rock } from '../resources/mined/Rock';
import { Stone } from '../resources/collected/Stone';
import { FruitTree } from '../resources/mined/FruitTree';
import { Bush } from '../resources/mined/Bush';
import { ResourceMined } from '../resources/mined/ResourceMined';
import { Wood } from '../resources/collected/Wood';
import { DroppedLoad } from '../resources/collected/DroppedLoad';
import type { ResourceCollected } from '../resources/collected/ResourceCollected';
import { Animal } from '../animals/Animal';
import { Animals } from '../animals/Animals';
import { Arrows } from './Arrows';
import { Pathfinder, BlockedFn, Point } from './Pathfinder';
import { ContentBounds } from '../helpers/ContentBounds';

import FrontLeftImage from '../../assets/img/units/villager/villager_front_left.png';
import BackImage from '../../assets/img/units/villager/villager_back.png';
import BackLeftImage from '../../assets/img/units/villager/villager_back_left.png';
import FrontImage from '../../assets/img/units/villager/villager_front.png';
import LeftImage from '../../assets/img/units/villager/villager_left.png';
// действия (вид слева; справа — зеркало): рубка [замах, удар]; починка [замах, середина, удар]; сбор [тянется, достал, несёт, взял]
import ActChopImage from '../../assets/img/units/villager/act_chop.png';
import ActMineImage from '../../assets/img/units/villager/act_mine.png';
import ActBushImage from '../../assets/img/units/villager/act_bush.png';
import ActAppleImage from '../../assets/img/units/villager/act_apple.png';
import ActRepairImage from '../../assets/img/units/villager/act_repair.png';
import ActDeathImage from '../../assets/img/units/villager/act_death.png'; //[шатается, падает, лежит]
import ActButcherImage from '../../assets/img/units/villager/act_butcher.png'; //разделка туши: [нож вперёд, середина, нож на себя]
// стрельба из лука — 2 ракурса, оба целятся вправо (влево — зеркало): кадры [натянул, выстрелил]
import ActBowDownImage from '../../assets/img/units/villager/act_bow_down.png'; //вниз-вправо
import ActBowUpImage from '../../assets/img/units/villager/act_bow_up.png'; //вверх-вправо
import ActBowFrontImage from '../../assets/img/units/villager/act_bow_front.png'; //вниз (к нам), из 3D-модели лучника
import ActBowRightImage from '../../assets/img/units/villager/act_bow_right.png'; //вправо, из 3D-модели лучника
import ActBowBackImage from '../../assets/img/units/villager/act_bow_back.png'; //вверх (от нас), из 3D-модели лучника
// бой мечом — 5 ракурсов, выпад из 3 кадров [стойка, полувыпад, рука вытянута и меч поднят] (scripts/sword_lunge_pieces.py)
import ActSwordLeftImage from '../../assets/img/units/villager/act_sword_left_v2.png';
import ActSwordDownRightImage from '../../assets/img/units/villager/act_sword_down_right.png'; //наискось вниз: выпад, нарисован лицом вниз-вправо
import ActSwordFrontImage from '../../assets/img/units/villager/act_sword_front_v2.png';
import ActSwordBackLeftImage from '../../assets/img/units/villager/act_sword_back_left_v2.png';
import ActSwordBackImage from '../../assets/img/units/villager/act_sword_back_v2.png';
import AxeImage from '../../assets/img/cursors/axe1.png';
import WoodImage from '../../assets/img/resources/wood/wood1.png';
import Axe1Sound from '../../assets/sounds/axe/axe1.mp3';
import takeSound from '../../assets/sounds/take.mp3';
import swordAttackSound from '../../assets/sounds/sword_attack.mp3';
import { GameClock } from '../gameSystems/GameClock';

type Carry = { kind: 'wood' | 'food' | 'stone'; amount: number; icon: HTMLImageElement; count: number };

type Task =
    | { kind: 'idle' }
    | { kind: 'deliver'; thenHunt?: boolean; building?: Building } //thenHunt — после сдачи мяса продолжить охоту; building — куда нести (приказ игрока)
    | { kind: 'walk'; x: number; y: number; thenHunt?: boolean; isStand?: boolean } //thenHunt — дойдя, начать охоту (отошёл от покормленного волка); isStand — вернуться на место, где стоял без дела (перед боем)
    | { kind: 'chop'; tree: Tree | Rock; phase: 'go' | 'chop' | 'waitLog' | 'toLog' | 'deliver'; hits: number; wood: Wood | null }
    | { kind: 'gather'; source: ResourceMined; phase: 'go' | 'gather' | 'deliver'; picks: number }
    // auto — охота по приказу: после сдачи мяса житель сам ищет следующую добычу
    | { kind: 'hunt'; animal: Animal; phase: 'chase' | 'aim' | 'melee' | 'toCarcass' | 'butcher' | 'deliver'; meat: number; auto: boolean; isOrdered?: boolean; isFight?: boolean } //isOrdered — цель указал игрок: на другую не переключаемся; isFight — отбиваемся от хищника/монстра (лук, вплотную — меч)
    | { kind: 'huntWait'; scanMs: number } //охотник ждёт появления добычи
    | { kind: 'feed'; animal: Animal } //несёт мясо хищнику (приручение): подходит, оставляет кусок и отходит
    | { kind: 'pickup'; load: ResourceCollected; then?: Task } //идёт подобрать лежащий на земле ресурс (брошенную ношу, бревно) и отнести в шалаш; then — дело, к которому вернуться с ношей (бросил её в бою)
    | { kind: 'repair'; building: Building; phase: 'go' | 'fix'; then: Task | null } //чинит повреждённое строение молотком; then — дело, к которому вернуться
    | { kind: 'tower'; building: Building; phase: 'go' | 'up'; target: Animal | null; scanMs: number; manual?: boolean; entrance?: { x: number; y: number } }; //ночью: идёт к смотровой вышке, на ней стреляет по монстрам; manual — приказ игрока: стоит там и днём

type CarryIcon = 'wood' | 'stone' | 'fruit' | 'berry' | 'meat';

/** Задание жителя до приказа игрока (для отмены приказа) */
export type VillagerOrder = { task: Task; carry: Carry | null; droppedLoad: DroppedLoad | null };

/** Сохранённое состояние жителя (цели — по координатам/индексу, т.к. id объектов меняются после перезагрузки) */
export type SavedVillager = {
    id?: string; //чтобы домашний волк после перезагрузки охранял того же жителя
    homeCol: number | null; //null — бездомный (жилище снесено)
    homeRow: number | null;
    footX: number;
    footY: number;
    health: number;
    hungerMs?: number;
    faceX: number;
    faceY: number;
    carry: { kind: 'wood' | 'food' | 'stone'; amount: number; icon: CarryIcon; count: number } | null;
    tame?: { animalIndex: number; animalType: string }; //приручаемый хищник (по индексу в Animals.all)
    task: SavedTask;
    dayTask?: SavedTask; //дело, брошенное на закате (ночью) — к нему вернуться утром
    repairThen?: SavedTask; //дело, к которому вернуться после починки
};

type SavedTask =
    | { kind: 'idle' }
    | { kind: 'deliver'; thenHunt?: boolean }
    | { kind: 'walk'; x: number; y: number; thenHunt?: boolean }
    | { kind: 'feed'; animalIndex: number; animalType: string }
    | { kind: 'chop'; treeX: number; treeY: number; phase: string; hits: number }
    | { kind: 'gather'; sourceX: number; sourceY: number; phase: string; picks: number }
    | { kind: 'hunt'; animalIndex: number; animalType: string; phase: string; meat: number; auto?: boolean }
    | { kind: 'huntWait' }
    | { kind: 'repair'; col: number; row: number } //чинит строение
    | { kind: 'tower'; col: number; row: number }; //приказ игрока стоять на вышке

const images = {
    frontLeft: new Image(),
    back: new Image(),
    backLeft: new Image(),
    front: new Image(),
    left: new Image(),
    axe: new Image(),
    wood: new Image(),
    actChop: new Image(),
    actMine: new Image(),
    actBush: new Image(),
    actApple: new Image(),
    actRepair: new Image(),
    actDeath: new Image(),
    actButcher: new Image(),
    actBowDown: new Image(),
    actBowUp: new Image(),
    actBowFront: new Image(),
    actBowRight: new Image(),
    actBowBack: new Image(),
};

/** Листы действия по 5 ракурсам (правая сторона — зеркало) */
type DirectionalSheets = { left: HTMLImageElement; frontLeft: HTMLImageElement; front: HTMLImageElement; backLeft: HTMLImageElement; back: HTMLImageElement };
const makeDirectionalSheets = (): DirectionalSheets => ({ left: new Image(), frontLeft: new Image(), front: new Image(), backLeft: new Image(), back: new Image() });
const swordImages = makeDirectionalSheets();

/** Спрайт-лист и кадр для отрисовки; flip = -1 — отразить по горизонтали */
type SheetSprite = { img: HTMLImageElement; frame: number; flip: number };

/** Житель: ходит, рубит деревья, собирает урожай, охотится и относит добычу к точке сброса */
export class Villager {
    static readonly HEIGHT: number = 160; //высота жителя на карте (px мира)
    /** Позы жителя в песочнице: стоит, ходьба на месте и все действия (крутятся по кругу) */
    static readonly SANDBOX_POSES: string[] = ['idle', 'walking', 'chop', 'mine', 'gatherBush', 'gatherApple', 'repair', 'butcher', 'bow', 'sword', 'death'];
    static readonly SPEED: number = 140; //скорость ходьбы (px/с)

    static readonly CHOP_HITS: number = 1; //ударов топором до выпадения бревна
    static readonly GATHER_PICKS: number = 5; //движений сбора до полной охапки
    static readonly GATHER_AMOUNT: number = 1; //сколько еды приносит со сбора
    static readonly WOOD_AMOUNT: number = 1; //сколько дерева в бревне
    static readonly MINE_HITS: number = 2; //ударов по камню до выпадения куска
    static readonly STONE_AMOUNT: number = 1; //сколько камня в куске
    private static readonly CARRY_HEIGHT: number = 0.45; //высота ноши в руках (доля роста от ног)
    private static readonly CARRY_BACK_HEIGHT: number = 0.8; //высота ноши при ходьбе вверх/вверх наискось — почти у головы
    static readonly SHOOT_RANGE: number = 380; //дистанция выстрела из лука
    static readonly TOWER_SHOOT_RANGE: number = Villager.SHOOT_RANGE * WATCHTOWER_RANGE_MULT; //с вышки — дальше
    static readonly TOWER_ARROW_DAMAGE: number = WATCHTOWER_DAMAGE_MULT; //урон стрелы с вышки (с земли — 1)
    private static readonly TOWER_SCAN_MS: number = 250; //как часто стрелок на вышке ищет цель
    static readonly BUTCHER_MS: number = 3000; //сколько возится с тушей
    static readonly DROP_REACH: number = 20; //с какого расстояния до видимой части строения можно сдать груз
    static readonly HEALTH_MAX: number = 10; //здоровье жителя
    static readonly ZZZ_LETTERS: number = 4; //сколько букв Z одновременно плывёт над простаивающим жителем
    static readonly ZZZ_PERIOD_MS: number = 2200; //сколько живёт одна буква
    static readonly HEALTH_REGEN_PER_SEC: number = 0.2; //восстановление здоровья вне боя
    static readonly HEALTH_REGEN_DELAY_MS: number = 5000; //сколько мс без урона, прежде чем начнёт восстанавливаться
    static readonly EAT_INTERVAL_MS: number = 5000; //раз в сколько мс житель съедает 1 еды
    static readonly EAT_AMOUNT: number = 1; //сколько еды съедает за раз
    static readonly STARVE_DAMAGE_PER_SEC: number = 0.05; //потеря здоровья без еды (с 10 до 0 за ~3 минуты)
    static readonly MELEE_RANGE: number = 115; //хищник сам подошёл ближе (от центра до ног) — бьём мечом, иначе стреляем из лука
    static readonly MONSTER_ALERT_RADIUS: number = 200; //ночной монстр (паук) ближе — стреляем первыми
    static readonly MONSTER_BUILDING_ALERT_RADIUS: number = 500; //монстр ломает строение ближе — идём его обстреливать
    static readonly MONSTER_GIVE_UP_RADIUS: number = 700; //хищник/монстр убежал дальше — бросаем бой
    private static readonly MONSTER_SCAN_MS: number = 250; //как часто житель высматривает монстров
    static readonly HELP_RADIUS: number = 1000; //жители ближе — бегут на помощь, когда на жителя напал хищник
    static readonly FEED_RANGE: number = 130; //с такого расстояния (от центра хищника до ног) житель оставляет мясо
    static readonly FEED_RETREAT: number = 420; //куда отходит после кормления (дальше Wolf.MEAT_SAFE_RADIUS)
    static readonly HUNT_SEARCH_RADIUS: number = 10000; //в каком радиусе охотник ищет следующую добычу
    private static readonly HUNT_SCAN_MS: number = 1000; //как часто ожидающий охотник ищет добычу

    private static readonly SWING_MS: number = 700; //удар топором (и молотком при ремонте)
    private static readonly SWING_WINDUP: number = 0.7; //доля удара на замах (кадр «замах»), остальное — удар
    static readonly REPAIR_PER_HIT: number = 1; //прочности за удар молотком
    private static readonly REPAIR_SCAN_MS: number = 1000; //как часто свободный житель днём ищет, что починить
    private static readonly REPAIR_SKIP_MS: number = 30000; //строение, к которому не подойти, столько не пытаемся чинить
    static readonly MELEE_DAMAGE: number = 1; //урон топором по хищнику

    /** Урон в секунду в ближнем бою (для окна информации) */
    static get attackPerSecond(): number {
        return Villager.MELEE_DAMAGE / (Villager.SWING_MS / 1000);
    }
    private static readonly PICK_MS: number = 650; //одно движение сбора (4 кадра)
    private static readonly AIM_MS: number = 650; //натяжение тетивы
    private static readonly SHOT_PAUSE_MS: number = 350; //пауза после выстрела

    id: string = Helper.generateUid(); //восстанавливается из сохранения (applySaved)
    homeId: string | null; //строение, к которому привязан житель (null — жилище снесено)

    /** Точка опоры — центр низа (ноги), координаты мира */
    footX: number;
    footY: number;

    isSelected: boolean = false;
    lastDroppedLoad: DroppedLoad | null = null; //последняя брошенная ноша (вернуть в руки при отмене приказа)

    protected _task: Task = { kind: 'idle' };
    private _carry: Carry | null = null;
    protected _faceX: number = -1; //куда смотрит (вектор)
    protected _faceY: number = 1;
    protected _isMoving: boolean = false;
    protected _walkMs: number = 0; //для покачивания при ходьбе
    protected _actionMs: number = 0; //таймер текущего действия (удар, сбор, прицеливание)
    protected _isAiming: boolean = false;
    protected _isMeleeReady: boolean = false; //в ближнем бою: дошёл до хищника, топор поднят
    /** Приручаемый хищник: житель охотится (его не трогает) и каждый добытый кусок мяса несёт ему, пока не приручится */
    private _tameTarget: Animal | null = null;

    private static readonly REPATH_MS: number = 1000; //как часто перепроверять путь (старый маршрут сохраняется, если ещё проходим)
    private static readonly REPATH_GOAL_SHIFT: number = 24; //цель сдвинулась дальше — путь заново
    private static readonly STUCK_MS: number = 400; //стоим на месте столько мс — путь заново
    private _path: Point[] = []; //промежуточные точки обхода препятствий
    private _pathGoalX: number = Infinity;
    private _pathGoalY: number = Infinity;
    private _repathMs: number = 0;
    private _stuckMs: number = 0;

    private static readonly GIVEUP_MS: number = 1500; //столько мс топчемся на месте (не уходим дальше GIVEUP_RADIUS) — дальше не идём
    private static readonly GIVEUP_RADIUS: number = 24;
    private static readonly MARKER_RX: number = 34; //радиус кругляша точки приказа «идти» (px мира)
    private static readonly WORK_REACH: number = 60; //не дошли до места работы, но стоим ближе — всё равно работаем
    private static readonly UNREACHABLE_MS: number = 8000; //столько мс не можем подойти к месту работы (путь заслонили) — бросаем дело
    private _unreachableMs: number = 0;
    private static readonly BODY_WIDTH: number = 0.8; //непроходимое тело жителя: доля ширины, по центру ног
    private static readonly BODY_HEIGHT: number = 0.2; //доля высоты, от ног вверх
    private static readonly SEPARATE_SPEED: number = 70; //скорость, с которой стоящие жители расходятся, если оказались друг в друге
    /** Все жители (обновляет Units каждый кадр) — чтобы не стоять друг в друге */
    static crowd: Villager[] = [];
    private _pathEndX: number = 0; //куда реально ведёт путь (если цель недостижима — ближайшая свободная точка)
    private _pathEndY: number = 0;
    private _moveTask: Task | null = null; //задача, для которой считаем «топтание на месте»
    private _anchorX: number = 0;
    private _anchorY: number = 0;
    private _anchorMs: number = 0;
    private _gaveUp: boolean = false; //не смогли дойти — стоим
    private _isHeading: boolean = false;
    private static readonly RETARGET_MS: number = 300; //как часто охотник проверяет, не сменить ли цель (хищник ↔ обычное)
    private _retargetMs: number = 0; //в этом кадре житель идёт к цели (moveTo) — у выделенного рисуем путь

    health: number = Villager.HEALTH_MAX;
    isDead: boolean = false;

    readonly logKey: string = 'Villager';
    readonly isOurs: boolean = true;

    // ---------- характеристики (герои переопределяют) ----------

    /** Бафы целителя: прибавка к атаке/скорости и снижение получаемого урона (доли), оставшееся время (мс) */
    buffAttack: number = 0;
    buffDefense: number = 0;
    buffSpeed: number = 0;
    buffAttackMs: number = 0;
    buffDefenseMs: number = 0;
    buffSpeedMs: number = 0;

    /** Наложить баф на время ms (сильнее/дольше заменяет слабее) */
    applyBuff(kind: 'attack' | 'defense' | 'speed', value: number, ms: number): void {
        switch (kind) {
            case 'attack': this.buffAttack = Math.max(this.buffAttack, value); this.buffAttackMs = Math.max(this.buffAttackMs, ms); break;
            case 'defense': this.buffDefense = Math.max(this.buffDefense, value); this.buffDefenseMs = Math.max(this.buffDefenseMs, ms); break;
            case 'speed': this.buffSpeed = Math.max(this.buffSpeed, value); this.buffSpeedMs = Math.max(this.buffSpeedMs, ms); break;
        }
    }

    private buffLogic(drawsDiffMs: number): void {
        this.buffAttackMs = Math.max(0, this.buffAttackMs - drawsDiffMs);
        this.buffDefenseMs = Math.max(0, this.buffDefenseMs - drawsDiffMs);
        this.buffSpeedMs = Math.max(0, this.buffSpeedMs - drawsDiffMs);
        if (this.buffAttackMs <= 0) {
            this.buffAttack = 0;
        }
        if (this.buffDefenseMs <= 0) {
            this.buffDefense = 0;
        }
        if (this.buffSpeedMs <= 0) {
            this.buffSpeed = 0;
        }
    }

    get hasBuff(): boolean {
        return this.buffAttack > 0 || this.buffDefense > 0 || this.buffSpeed > 0;
    }

    /** Лечение (целитель): прибавить здоровье, не выше максимума. Возвращает, сколько вылечено */
    heal(amount: number): number {
        if (this.isDead || amount <= 0) {
            return 0;
        }
        const before = this.health;
        this.health = Math.min(this.maxHealth, this.health + amount);
        const healed = this.health - before;
        if (healed > 0.05) {
            Labels.createHealLabel(this.footX, this.y + this.height * 0.3, '+' + healed.toFixed(1), 2000);
        }
        return healed;
    }

    get maxHealth(): number {
        return Villager.HEALTH_MAX;
    }

    get moveSpeed(): number {
        return Villager.SPEED * (1 + this.buffSpeed);
    }

    get meleeDamage(): number {
        return Villager.MELEE_DAMAGE * (1 + this.buffAttack);
    }

    get rangedDamage(): number {
        return 1 + this.buffAttack;
    }

    get swingMs(): number {
        return Villager.SWING_MS;
    }

    get aimMs(): number {
        return Villager.AIM_MS;
    }

    /** Пауза после выстрела */
    get shotPauseMs(): number {
        return Villager.SHOT_PAUSE_MS;
    }

    get meleeRange(): number {
        return Villager.MELEE_RANGE;
    }

    get shootRange(): number {
        return Villager.SHOOT_RANGE;
    }

    /** С какого расстояния сам нападает на ночного монстра */
    get alertRadius(): number {
        return Villager.MONSTER_ALERT_RADIUS;
    }

    get canMelee(): boolean {
        return true;
    }

    get canShoot(): boolean {
        return true;
    }

    /** Вступает в бой (целитель — нет) */
    get isFighter(): boolean {
        return true;
    }

    /** Ест из хранилища */
    get isEater(): boolean {
        return true;
    }

    /** Житель-работник: на ночь уходит домой, днём сам чинит строения, разделывает добычу (герой — нет) */
    get isWorker(): boolean {
        return true;
    }

    /** Урон с учётом защиты (баф целителя) */
    protected takenDamage(damage: number): number {
        return damage * (1 - this.buffDefense);
    }

    /** Выстрел по цели (по умолчанию — стрела из лука) */
    protected shootAt(animal: Animal): void {
        const from = this.bowPoint;
        Arrows.shoot(from.x, from.y, animal, this, this.rangedDamage, this.arrowSpeed);
    }

    /** Скорость полёта стрел (px/с) */
    get arrowSpeed(): number {
        return Arrows.SPEED;
    }

    /** Выстрел с земли по цели упирается в частокол (с вышки стреляют поверх) */
    protected isShotBlockedTo(animal: Animal): boolean {
        return Buildings.isShotBlocked(this.footX, this.footY, animal.centerX, animal.y + animal.height);
    }

    /** Удар в ближнем бою */
    protected meleeStrike(animal: Animal): void {
        AudioSystem.playAt(this.footX, this.footY, swordAttackSound, 100, 1, true);
        animal.onMeleeHit(this.meleeDamage, animal.centerX, animal.centerY, this);
    }
    protected _noDamageMs: number = 0; //сколько мс прошло с последнего урона
    private _monsterScanMs: number = 0;
    private _hungerMs: number = 0; //сколько мс прошло с последней еды
    private _isStarving: boolean = false; //пора есть, а еды в хранилище нет — здоровье падает
    private _repairScanMs: number = 0;
    private _repairSkip: Map<Building, number> = new Map(); //строения, к которым не подойти: сколько мс ещё не пытаться чинить
    private _isNightMode: boolean = false; //закат уже обработан: житель идёт к шалашу / стоит у него
    private _dayTask: Task | null = null; //дело, брошенное на закате (продолжим утром)
    private _nightTask: Task | null = null; //задание «идти к шалашу», выданное на закате
    private _restoredDayTask: Task | null = null; //дневное дело из сохранения, сделанного ночью (подхватит nightRoutine)
    private _towerBase: { x: number; y: number } | null = null; //стоит на вышке: где был внизу (туда спустится)
    private _fightBack: { fight: Task; back: Task } | null = null; //дело, от которого оторвал бой с хищником (fight — задание боя): вернёмся к нему после боя

    constructor(homeId: string | null, footX: number, footY: number) {
        this.homeId = homeId;
        this.footX = footX;
        this.footY = footY;
    }

    static init(): void {
        if (!images.frontLeft.src) {
            images.frontLeft.src = FrontLeftImage;
            images.back.src = BackImage;
            images.backLeft.src = BackLeftImage;
            images.front.src = FrontImage;
            images.left.src = LeftImage;
            images.axe.src = AxeImage;
            images.wood.src = WoodImage;
            images.actChop.src = ActChopImage;
            images.actMine.src = ActMineImage;
            images.actBush.src = ActBushImage;
            images.actApple.src = ActAppleImage;
            images.actRepair.src = ActRepairImage;
            images.actDeath.src = ActDeathImage;
            images.actButcher.src = ActButcherImage;
            images.actBowDown.src = ActBowDownImage;
            images.actBowUp.src = ActBowUpImage;
            images.actBowFront.src = ActBowFrontImage;
            images.actBowRight.src = ActBowRightImage;
            images.actBowBack.src = ActBowBackImage;
            swordImages.left.src = ActSwordLeftImage;
            swordImages.frontLeft.src = ActSwordDownRightImage;
            swordImages.front.src = ActSwordFrontImage;
            swordImages.backLeft.src = ActSwordBackLeftImage;
            swordImages.back.src = ActSwordBackImage;
            [images.actChop, images.actMine, images.actBowDown, images.actBowUp, images.actBowFront, images.actBowRight, images.actBowBack, ...Object.values(swordImages)].forEach(img => Villager.FRAMES.set(img, Villager.ACTION_FRAMES));
            Villager.FRAMES.set(images.actRepair, Villager.REPAIR_FRAMES);
            Object.values(swordImages).forEach(img => Villager.FRAMES.set(img, Villager.SWORD_LUNGE_FRAMES));
            //клинок в стойке ниже ног: низ кадра не на ногах (отступ печатает scripts/sword_lunge_pieces.py)
            Villager.FOOT_PAD.set(swordImages.left, 13);
            Villager.FOOT_PAD.set(swordImages.frontLeft, 6);
            Villager.FOOT_PAD.set(swordImages.front, 33);
            Villager.FOOT_PAD.set(swordImages.backLeft, 32);
            Villager.FOOT_PAD.set(swordImages.back, 65);
            Villager.FRAMES.set(images.actButcher, Villager.BUTCHER_FRAMES);
            Villager.FRAMES.set(images.actBush, Villager.GATHER_FRAMES);
            Villager.FRAMES.set(images.actApple, Villager.GATHER_FRAMES);
            Villager.FRAMES.set(images.actDeath, Villager.DEATH_FRAMES);
            // ходьба к нам, вниз и вверх наискось, от нас — из 3D (движение) с цветом 2D: [стоит, 8 кадров шага]
            [images.front, images.frontLeft, images.backLeft, images.back].forEach(img => Villager.FRAMES.set(img, Villager.SHEET3D_FRAMES));
            Villager.FOOT_PAD.set(images.front, 18);
            Villager.FOOT_PAD.set(images.frontLeft, 10);
            Villager.FOOT_PAD.set(images.backLeft, 11);
            Villager.FOOT_PAD.set(images.back, 19);
            AudioSystem.load(Axe1Sound);
            AudioSystem.load(takeSound);
            AudioSystem.load(swordAttackSound);
        }
    }

    // ---------- сохранение ----------

    private static carryIconKey(icon: HTMLImageElement, kind: 'wood' | 'food' | 'stone'): CarryIcon {
        if (kind === 'wood' || kind === 'stone') {
            return kind;
        }
        if (icon === Cursor.meat) {
            return 'meat';
        }
        return icon === FruitTree.fruitIcon ? 'fruit' : 'berry';
    }

    private static carryIconImage(key: CarryIcon): HTMLImageElement {
        switch (key) {
            case 'wood': return images.wood;
            case 'stone': return Stone.image;
            case 'meat': return Cursor.meat;
            case 'fruit': return FruitTree.fruitIcon;
            default: return Bush.foodIconImage;
        }
    }

    /** Дело, к которому житель вернётся (утром / после починки), — для сохранения */
    private static encodeResume(t: Task | null | undefined): SavedTask | undefined {
        if (!t || t.kind === 'idle' || t.kind === 'feed') {
            return undefined;
        }
        if (t.kind === 'pickup') {
            return Villager.encodeResume(t.then); //ношу на земле не сохраняем — вернётся сразу к делу
        }
        if (t.kind === 'repair') {
            return { kind: 'repair', col: t.building.col, row: t.building.row };
        }
        if (t.kind === 'tower' && !t.manual) {
            return undefined;
        }
        return Villager.encodeTask(t);
    }

    /** Сохранённое дело — обратно в задание для resumeDayTask (цели проверит он сам) */
    private static decodeResume(t: SavedTask | undefined): Task | null {
        if (!t) {
            return null;
        }
        const findMined = (x: number, y: number) =>
            Resources.allMined.find(r => Math.abs(r.x - x) < 1 && Math.abs(r.y - y) < 1) ?? null;
        switch (t.kind) {
            case 'walk':
                return { kind: 'walk', x: t.x, y: t.y, thenHunt: t.thenHunt };
            case 'deliver':
                return { kind: 'deliver', thenHunt: t.thenHunt };
            case 'chop': {
                const tree = findMined(t.treeX, t.treeY);
                return tree instanceof Tree || tree instanceof Rock ? { kind: 'chop', tree, phase: 'go', hits: 0, wood: null } : null;
            }
            case 'gather': {
                const source = findMined(t.sourceX, t.sourceY);
                return source ? { kind: 'gather', source, phase: 'go', picks: 0 } : null;
            }
            case 'hunt': {
                const a = Animals.all[t.animalIndex];
                const auto = t.auto ?? true;
                if (a && a.constructor.name === t.animalType && !a.isRemoved) {
                    return { kind: 'hunt', animal: a, phase: 'chase', meat: 0, auto };
                }
                return auto ? { kind: 'huntWait', scanMs: 0 } : null;
            }
            case 'huntWait':
                return { kind: 'huntWait', scanMs: 0 };
            case 'repair': {
                const b = Buildings.all.find(o => o.col === t.col && o.row === t.row);
                return b ? { kind: 'repair', building: b, phase: 'go', then: null } : null;
            }
            case 'tower': {
                const b = Buildings.all.find(o => o.col === t.col && o.row === t.row && !!o.type.watchtower);
                return b ? { kind: 'tower', building: b, phase: 'go', target: null, scanMs: 0, manual: true } : null;
            }
        }
        return null;
    }

    toSaved(home: { col: number; row: number } | null): SavedVillager {
        const c = this._carry;
        const t = this._task;
        const task = Villager.encodeTask(t);
        const dayTask = this._isNightMode ? Villager.encodeResume(this._dayTask) : undefined;
        const repairThen = t.kind === 'repair' ? Villager.encodeResume(t.then) : undefined;
        const tame = this.activeTameTarget;
        const tameIndex = tame ? Animals.all.indexOf(tame) : -1;
        return {
            id: this.id,
            ...(tame && tameIndex >= 0 ? { tame: { animalIndex: tameIndex, animalType: tame.constructor.name } } : {}),
            homeCol: home?.col ?? null,
            homeRow: home?.row ?? null,
            footX: this._towerBase?.x ?? this.footX,
            footY: this._towerBase?.y ?? this.footY,
            health: this.health,
            hungerMs: this._hungerMs,
            faceX: this._faceX,
            faceY: this._faceY,
            carry: c ? { kind: c.kind, amount: c.amount, icon: Villager.carryIconKey(c.icon, c.kind), count: c.count } : null,
            task,
            ...(dayTask ? { dayTask } : {}),
            ...(repairThen ? { repairThen } : {}),
        };
    }

    private static encodeTask(t: Task): SavedTask {
        let task: SavedTask;
        switch (t.kind) {
            case 'walk':
                task = { kind: 'walk', x: t.x, y: t.y, thenHunt: t.thenHunt };
                break;
            case 'chop':
                task = { kind: 'chop', treeX: t.tree.x, treeY: t.tree.y, phase: t.phase, hits: t.hits };
                break;
            case 'gather':
                task = { kind: 'gather', sourceX: t.source.x, sourceY: t.source.y, phase: t.phase, picks: t.picks };
                break;
            case 'hunt':
                task = { kind: 'hunt', animalIndex: Animals.all.indexOf(t.animal), animalType: t.animal.constructor.name, phase: t.phase, meat: t.meat, auto: t.auto };
                break;
            case 'huntWait':
                task = { kind: 'huntWait' };
                break;
            case 'deliver':
                task = { kind: 'deliver', thenHunt: t.thenHunt };
                break;
            case 'feed':
                task = { kind: 'feed', animalIndex: Animals.all.indexOf(t.animal), animalType: t.animal.constructor.name };
                break;
            case 'pickup':
                task = { kind: 'idle' }; //ресурсы на земле после перезагрузки не сохраняются
                break;
            case 'tower':
                task = t.manual ? { kind: 'tower', col: t.building.col, row: t.building.row } : { kind: 'idle' }; //ночную вышку житель найдёт сам
                break;
            case 'repair':
                task = { kind: 'repair', col: t.building.col, row: t.building.row };
                break;
            default:
                task = { kind: t.kind };
        }
        return task;
    }

    /** Восстановить состояние. Цель, которой больше нет на карте, — житель просто стоит (или доносит груз) */
    private applySavedTask(s: SavedVillager): void {
        if (typeof s.id === 'string' && s.id) {
            this.id = s.id;
        }
        this.health = Math.max(0.1, Math.min(this.maxHealth, s.health));
        this._hungerMs = Number.isFinite(s.hungerMs) ? Math.max(0, s.hungerMs!) : 0;
        this._faceX = s.faceX;
        this._faceY = s.faceY;
        this._carry = s.carry
            ? { kind: s.carry.kind, amount: s.carry.amount, icon: Villager.carryIconImage(s.carry.icon), count: s.carry.count }
            : null;

        const findMined = (x: number, y: number) =>
            Resources.allMined.find(r => Math.abs(r.x - x) < 1 && Math.abs(r.y - y) < 1) ?? null;
        const findAnimal = (index: number, type: string) => {
            const a = Animals.all[index];
            return a && a.constructor.name === type && !a.isRemoved && !a.isDowned && !a.isTamed ? a : null;
        };
        this._tameTarget = s.tame ? findAnimal(s.tame.animalIndex, s.tame.animalType) : null;
        const t = s.task;
        switch (t.kind) {
            case 'walk':
                this._task = { kind: 'walk', x: t.x, y: t.y, thenHunt: t.thenHunt && !!this._tameTarget };
                return;
            case 'feed': {
                const animal = findAnimal(t.animalIndex, t.animalType);
                if (animal && this.isCarryingMeat) {
                    this._tameTarget = animal;
                    this._task = { kind: 'feed', animal };
                    return;
                }
                break;
            }
            case 'deliver':
                if (t.thenHunt) {
                    if (this._carry) {
                        this._task = { kind: 'deliver', thenHunt: true };
                    }
                    else {
                        this.huntNext();
                    }
                    return;
                }
                break;
            case 'chop': {
                const tree = findMined(t.treeX, t.treeY);
                if (tree instanceof Tree || tree instanceof Rock) {
                    // бревно не сохраняется — если ждали/шли к нему, рубим заново
                    const phase = t.phase === 'chop' || t.phase === 'deliver' ? t.phase : 'go';
                    this._task = { kind: 'chop', tree, phase: phase === 'deliver' && !this._carry ? 'go' : phase, hits: t.hits, wood: null };
                    return;
                }
                break;
            }
            case 'gather': {
                const source = findMined(t.sourceX, t.sourceY);
                if (source) {
                    const phase = t.phase === 'deliver' && !this._carry ? 'go' : t.phase as 'go' | 'gather' | 'deliver';
                    this._task = { kind: 'gather', source, phase, picks: t.picks };
                    return;
                }
                break;
            }
            case 'hunt': {
                const auto = t.auto ?? true;
                if (t.phase === 'deliver') {
                    //туши уже нет — донесёт мясо и (если охотился по приказу) пойдёт за следующей добычей
                    if (this._carry && auto) {
                        this._task = { kind: 'deliver', thenHunt: true };
                        return;
                    }
                    break;
                }
                const animal = Animals.all[t.animalIndex];
                if (animal && animal.constructor.name === t.animalType && !animal.isRemoved) {
                    this.commandHunt(animal); //животные после перезагрузки на исходных местах — начинаем охоту заново
                    if (this._task.kind === 'hunt') {
                        this._task.auto = auto;
                    }
                    return;
                }
                if (auto && !this._carry) {
                    this.huntNext();
                    return;
                }
                break;
            }
            case 'huntWait':
                if (!this._carry) {
                    this.huntNext();
                    return;
                }
                break;
            case 'tower': {
                const b = Buildings.all.find(o => o.col === t.col && o.row === t.row && !!o.type.watchtower);
                if (b && !Villager.isTowerFull(b, this)) {
                    this._task = { kind: 'tower', building: b, phase: 'go', target: null, scanMs: 0, manual: true };
                    return;
                }
                break;
            }
            case 'repair': {
                const b = Buildings.all.find(o => o.col === t.col && o.row === t.row);
                const then = Villager.decodeResume(s.repairThen);
                if (b && Buildings.canRepair(b)) {
                    this._task = { kind: 'repair', building: b, phase: 'go', then };
                    return;
                }
                if (then && !this._carry) {
                    this._task = { kind: 'idle' };
                    this.resumeDayTask(then);
                    return;
                }
                break;
            }
        }
        this._task = this._carry ? { kind: 'deliver' } : { kind: 'idle' };
    }

    /** Восстановить состояние (в т.ч. дело, брошенное на закате: к нему житель вернётся утром) */
    applySaved(s: SavedVillager): void {
        this.applySavedTask(s);
        this._restoredDayTask = Villager.decodeResume(s.dayTask);
    }

    // ---------- размеры (для общей Y-сортировки объектов мира) ----------

    get height(): number {
        return Villager.HEIGHT;
    }

    get width(): number {
        const img = images.frontLeft;
        return img.height > 0 ? this.height / img.height * img.width / Villager.sheetFrames(img) : this.height / 2;
    }

    get x(): number {
        return this.footX - this.width / 2;
    }

    get y(): number {
        return this.footY - this.height;
    }

    /** Стоит на смотровой вышке (монстры и волки до него не достают) */
    get isOnTower(): boolean {
        return this._towerBase !== null;
    }

    /** Глубина отрисовки: на вышке — сразу перед вышкой (ноги на площадке выше её основания) */
    get sortY(): number {
        const t = this._task;
        return this._towerBase && t.kind === 'tower' ? t.building.sortY + 0.5 : this.footY;
    }

    /** Кто занял вышку (идёт к ней или уже на ней), в порядке очереди жителей */
    static towerOccupants(building: Building): Villager[] {
        return Villager.crowd.filter(v => !v.isDead && v._task.kind === 'tower' && v._task.building === building);
    }

    /** Нет места на вышке для жителя who (сам он не считается) — вместимость в настройке вышки (WatchtowerSpot.capacity) */
    static isTowerFull(building: Building, who: Villager | null = null): boolean {
        const capacity = building.type.watchtower?.capacity ?? 1;
        return Villager.towerOccupants(building).filter(v => v !== who).length >= capacity;
    }

    get isIdle(): boolean {
        return this._task.kind === 'idle';
    }

    /** Попадание курсора по жителю (по телу, без пустых краёв картинки) */
    /** Рамка нарисованного кадра без пустых краёв (мир) — по ней наведение и клик; null — кадр ещё не рисовался */
    protected _hitRect: { x1: number; y1: number; x2: number; y2: number } | null = null;

    containsPoint(px: number, py: number): boolean {
        const r = this._hitRect;
        if (!r) {
            return px > this.x + this.width * 0.2 && px < this.x + this.width * 0.8
                && py > this.y + this.height * 0.05 && py < this.footY;
        }
        return px >= r.x1 && px <= r.x2 && py >= r.y1 && py <= r.y2;
    }

    protected updateHitRect(img: HTMLImageElement, fw: number, frame: number, w: number, h: number, flip: number, scaleY: number, bob: number): void {
        const rect = ContentBounds.get(img, fw * frame, 0, fw, img.height);
        if (!rect) {
            this._hitRect = null;
            return;
        }
        const k = h / img.height;
        let x1 = -w / 2 + rect.x * k;
        let x2 = x1 + rect.w * k;
        if (flip < 0) {
            [x1, x2] = [-x2, -x1];
        }
        const y1 = (-h + rect.y * k) * scaleY + bob;
        const y2 = (-h + (rect.y + rect.h) * k) * scaleY + bob;
        this._hitRect = { x1: this.footX + x1, x2: this.footX + x2, y1: this.footY + y1, y2: this.footY + y2 };
    }

    // ---------- приказы ----------

    commandWalk(x: number, y: number): void {
        this._tameTarget = null;
        this.releaseAnimal(); //ношу не бросает — идёт с ней
        this._task = { kind: 'walk', x, y };
    }

    commandChop(tree: Tree | Rock): void {
        if (this._task.kind === 'chop' && this._task.tree === tree) {
            return; //то же задание — продолжаем (ношу не бросаем)
        }
        this._tameTarget = null;
        this.dropCarry();
        this.releaseAnimal();
        this._task = { kind: 'chop', tree, phase: 'go', hits: 0, wood: null };
    }

    commandGather(source: ResourceMined): void {
        if (this._task.kind === 'gather' && this._task.source === source) {
            return; //то же задание — продолжаем (ношу не бросаем)
        }
        this._tameTarget = null;
        this.dropCarry();
        this.releaseAnimal();
        this._task = { kind: 'gather', source, phase: 'go', picks: 0 };
    }

    /** Текущее задание — запомнить перед приказом игрока */
    getOrder(): VillagerOrder {
        return { task: { ...this._task }, carry: this._carry, droppedLoad: null };
    }

    /** Отмена приказа игрока: вернуть брошенную из-за него ношу (если ещё лежит) и продолжить прежнее дело с того места, где стоит */
    restoreOrder(prev: VillagerOrder): void {
        this.releaseAnimal();
        this._task = { kind: 'idle' };
        this._tameTarget = null;
        const load = prev.droppedLoad;
        if (load && !this._carry && Resources.allCollected.includes(load)) {
            Resources.DestroyResource(load.id);
            this._carry = prev.carry;
        }
        const t = prev.task;
        if (t.kind === 'feed') {
            if (this.isCarryingMeat && !t.animal.isRemoved && !t.animal.isTamed && !t.animal.isDowned) {
                this.commandFeed(t.animal);
            }
        }
        else if (t.kind === 'deliver' && t.building && this._carry && Buildings.all.includes(t.building)) {
            this._task = { kind: 'deliver', building: t.building };
        }
        else {
            this.resumeDayTask(t);
        }
        this._actionMs = 0;
        this._isAiming = false;
        this._isMeleeReady = false;
        this._path = [];
        this._pathGoalX = this._pathGoalY = Infinity;
        this._moveTask = null;
        this._gaveUp = false;
    }

    /** Несёт ли житель какую-нибудь ношу */
    get isCarrying(): boolean {
        return !!this._carry;
    }

    /** Приказ игрока отнести ношу в указанное строение */
    commandDeliver(building: Building): void {
        if (!this._carry) {
            return;
        }
        if (this._task.kind === 'deliver' && this._task.building === building) {
            return; //то же задание
        }
        this._tameTarget = null;
        this.releaseAnimal();
        this._task = { kind: 'deliver', building };
    }

    /** Приказ игрока подобрать ресурс, лежащий на земле: подходит, берёт в руки и несёт в шалаш */
    commandPickup(load: ResourceCollected): void {
        if (this._task.kind === 'pickup' && this._task.load === load) {
            return; //то же задание
        }
        this._tameTarget = null;
        this.dropCarry();
        this.releaseAnimal();
        this._task = { kind: 'pickup', load };
    }

    /** Может ли житель подобрать этот лежащий на земле ресурс */
    static canPickup(load: ResourceCollected): boolean {
        return Villager.carryFromLoad(load) !== null;
    }

    /** Что получится в руках из лежащего на земле ресурса (null — подобрать нельзя) */
    private static carryFromLoad(load: ResourceCollected): Carry | null {
        if (load instanceof DroppedLoad) {
            return { kind: load.kind, amount: load.amount, icon: load.image, count: load.count };
        }
        if (load instanceof Stone) {
            return { kind: 'stone', amount: Villager.STONE_AMOUNT, icon: load.image, count: 1 };
        }
        if (load instanceof Wood) {
            return { kind: 'wood', amount: Villager.WOOD_AMOUNT, icon: load.image, count: 1 };
        }
        return null;
    }

    /** Несёт ли житель мясо */
    get isCarryingMeat(): boolean {
        return this._carry?.icon === Cursor.meat;
    }

    /** Приказ игрока покормить хищника мясом из рук (приручение) */
    commandFeed(animal: Animal): void {
        if (!this.isCarryingMeat) {
            return;
        }
        this.releaseAnimal();
        this._tameTarget = animal;
        this._task = { kind: 'feed', animal };
    }

    /** Приручаемый хищник ещё ждёт мяса */
    private get activeTameTarget(): Animal | null {
        const t = this._tameTarget;
        if (t && (t.isTamed || t.isDowned || t.isRemoved)) {
            this._tameTarget = null; //приручён или погиб — задание выполнено
        }
        return this._tameTarget;
    }

    /** Приказ игрока охотиться: на то же животное — игнорируем (не сбрасываем прицеливание и таймеры) */
    orderHunt(animal: Animal): void {
        if (this._task.kind === 'hunt' && this._task.animal === animal) {
            this._task.auto = true;
            this._task.isOrdered = true;
            return;
        }
        this._tameTarget = null;
        this.commandHunt(animal);
        if (this._task.kind === 'hunt' && this._task.animal === animal) {
            this._task.isOrdered = true; //указанную цель сперва добиваем, потом — ближайшие
        }
    }

    commandHunt(animal: Animal): void {
        if (animal.isTamed && !animal.isDowned) {
            return; //домашнего зверя не трогаем
        }
        if (!(this._task.kind === 'hunt' && this._task.animal === animal)) {
            this.dropCarry();
        }
        this.releaseAnimal();
        animal.huntedBy = this;
        this._task = { kind: 'hunt', animal, phase: animal.isDowned ? 'toCarcass' : 'chase', meat: 0, auto: true };
        this._actionMs = 0;
        this._isAiming = false;
    }

    /**
     * Ближайшая добыча в радиусе поиска: не убранная, не занятая другим жителем.
     * Раненый житель (здоровье не полное) не трогает хищников.
     * В первую очередь — уже погибшие (лежащие) животные, которые никто не разделывает;
     * живых ищем, только если таких туш поблизости нет.
     */
    private findNearestPrey(): Animal | null {
        const canFightPredators = this.health >= this.maxHealth;
        let bestCarcass: Animal | null = null;
        let bestCarcassDist = Villager.HUNT_SEARCH_RADIUS;
        let bestAlive: Animal | null = null;
        let bestAliveDist = Villager.HUNT_SEARCH_RADIUS;
        for (const a of Animals.all) {
            if (a.isRemoved || a.isAutoHuntExcluded || a === this._tameTarget || (a.isPredator && !a.isDowned && !canFightPredators) || this.isTakenByOther(a)) {
                continue;
            }
            const dist = this.distanceTo(a);
            if (a.isDowned) {
                if (dist <= bestCarcassDist) {
                    bestCarcass = a;
                    bestCarcassDist = dist;
                }
            }
            else if (dist <= bestAliveDist) {
                bestAlive = a;
                bestAliveDist = dist;
            }
        }
        return bestCarcass ?? bestAlive;
    }

    /** Животное уже охотит/разделывает другой живой житель */
    private isTakenByOther(a: Animal): boolean {
        const hunter = a.huntedBy;
        return !!hunter && hunter !== this && !(hunter instanceof Villager && hunter.isDead);
    }

    /** Ближайшее живое (не упавшее) свободное животное нужного вида, строго ближе maxDist */
    private findNearestAlive(isPredator: boolean, maxDist: number): Animal | null {
        let best: Animal | null = null;
        let bestDist = Math.min(maxDist, Villager.HUNT_SEARCH_RADIUS);
        for (const a of Animals.all) {
            if (a.isRemoved || a.isDowned || a.isAutoHuntExcluded || a === this._tameTarget || a.isPredator !== isPredator || this.isTakenByOther(a)) {
                continue;
            }
            const dist = this.distanceTo(a);
            if (dist < bestDist) {
                best = a;
                bestDist = dist;
            }
        }
        return best;
    }

    /**
     * Переключение цели во время погони/прицеливания — только между видами, чтобы не бегать по кругу:
     * гонимся за обычным, а хищник ближе — на хищника (если житель здоров);
     * гонимся за хищником, а он сам за кем-то бежит и обычное животное ближе него — на обычное.
     * Обычное на другое обычное не меняем. true — цель сменилась.
     */
    private switchPreyKind(current: Animal): boolean {
        const dist = this.distanceTo(current);
        let next: Animal | null = null;
        if (!current.isPredator) {
            if (this.health >= this.maxHealth) {
                next = this.findNearestAlive(true, dist);
            }
        }
        else if (current.isChasingOther(this) && !current.isAttackingVillager) {
            next = this.findNearestAlive(false, dist);
        }
        if (!next) {
            return false;
        }
        this.commandHunt(next);
        return true;
    }

    /** Охота по приказу: идти на ближайшую добычу, а если её нет — стоять и ждать */
    private huntNext(): void {
        if (DayNight.isNight) {
            this.goHomeForNight(); //темнеет — охоту не продолжаем
            return;
        }
        const prey = this.findNearestPrey();
        if (prey) {
            this.commandHunt(prey);
        }
        else {
            this.releaseAnimal();
            this._task = { kind: 'huntWait', scanMs: 0 };
        }
    }

    /**
     * Смена суток: с закатом все жители бросают дела и идут к ближайшему шалашу (дело запоминается),
     * с рассветом — возвращаются к тому, чем занимались. Бой с хищником не прерывается.
     */
    private nightRoutine(): void {
        if (!this.isWorker) {
            return; //герой ночью не уходит домой
        }
        const isTowerOrder = this._task.kind === 'tower' && !!this._task.manual;
        const restored = this._restoredDayTask;
        if (restored) {
            // загрузили сохранение, сделанное ночью: текущее задание — ночное, дневное дело — из сохранения
            this._restoredDayTask = null;
            if (!this._isNightMode && !isTowerOrder) {
                this._isNightMode = true;
                this._dayTask = restored;
                this._nightTask = this._task;
                if (DayNight.isNight && this._task.kind === 'idle') {
                    this.goHomeForNight();
                }
            }
        }
        if (DayNight.isNight) {
            if (this._isNightMode) {
                return;
            }
            this._isNightMode = true;
            if (isTowerOrder) {
                this._dayTask = null; //стоит на вышке по приказу — ночью остаётся там же
                this._nightTask = this._task;
                return;
            }
            const fb = this._fightBack;
            this._dayTask = fb && fb.fight === this._task ? fb.back : this._task; //застал закат бой — утром вернёмся к делу до боя
            if (this._dayTask.kind === 'idle') {
                this._dayTask = { kind: 'walk', x: this.footX, y: this.footY }; //стоял без дела — утром вернётся на то же место
            }
            if (this._task.kind === 'hunt' && (this._task.phase === 'melee' || this._task.isFight)) {
                this._nightTask = this._task; //бой с хищником не бросаем
            }
            else {
                this.goHomeForNight();
            }
            return;
        }
        if (!this._isNightMode) {
            return;
        }
        this._isNightMode = false;
        if (isTowerOrder) {
            this._dayTask = null; //стоит на вышке по приказу — и днём остаётся там
            this._nightTask = null;
            return;
        }
        const dayTask = this._dayTask;
        const nightTask = this._nightTask;
        // приказ, отданный ночью и ещё не выполненный, не перебиваем
        const isFree = this._task === nightTask || this._task.kind === 'idle';
        this._dayTask = null;
        this._nightTask = null;
        const fb = this._fightBack;
        if (dayTask && !isFree && fb && fb.fight === this._task) {
            // рассвет застал бой, начатый ночью: после боя — не к шалашу, а к дневному делу
            const back = fb.back.kind === 'pickup' ? fb.back.then : fb.back;
            if (!back || back === nightTask || (back.kind === 'walk' && back.isStand)) {
                fb.back = fb.back.kind === 'pickup' ? { ...fb.back, then: dayTask } : dayTask;
            }
            return;
        }
        if (dayTask && isFree) {
            const damaged = this.findDamagedBuilding();
            if (damaged) {
                this._task = { kind: 'repair', building: damaged, phase: 'go', then: dayTask }; //после ночи — сперва чинить
            }
            else {
                this.resumeDayTask(dayTask);
            }
        }
    }

    /** Приказ игрока: подняться на смотровую вышку и стоять там (днём и ночью), пока не дадут другой приказ */
    commandTower(building: Building): void {
        // места нет — уступает тот, кто занял вышку раньше всех
        const evicted = Villager.isTowerFull(building, this) ? Villager.towerOccupants(building).find(v => v !== this) ?? null : null;
        this.dropCarry();
        this.releaseAnimal();
        this._tameTarget = null;
        this._fightBack = null;
        this._task = { kind: 'tower', building, phase: 'go', target: null, scanMs: 0, manual: true };
        this._actionMs = 0;
        this._isAiming = false;
        if (this._isNightMode) {
            this._nightTask = this._task;
        }
        //место уже за нами: уступивший (ночью он ищет свободную вышку) на эту не вернётся
        evicted?.vacateTower();
    }

    /** Уступить вышку другому жителю: спуститься, ночью — к шалашу */
    private vacateTower(): void {
        this._task = { kind: 'idle' };
        this.leaveTower();
        if (this._isNightMode) {
            this.goHomeForNight();
        }
    }

    /** Приказ игрока: чинить это строение (потом — другие повреждённые) */
    commandRepair(building: Building): void {
        this.dropCarry();
        this.releaseAnimal();
        this._tameTarget = null;
        this._task = { kind: 'repair', building, phase: 'go', then: null };
        this._actionMs = 0;
    }

    /** Ближайшее повреждённое строение, которое можно чинить (null — нет или не хватает древесины) */
    private findDamagedBuilding(): Building | null {
        let best: Building | null = null;
        let bestDist = Infinity;
        for (const b of Buildings.all) {
            if (!Buildings.canRepair(b) || this._repairSkip.has(b)) {
                continue;
            }
            const f = b.footprint;
            const d = Math.hypot((f.left + f.right) / 2 - this.footX, f.bottom - this.footY);
            if (d < bestDist) {
                bestDist = d;
                best = b;
            }
        }
        return best;
    }

    /** Починка закончена (строение целое, разрушено или нет древесины): следующее повреждённое, иначе прежнее дело */
    private finishRepair(then: Task | null): void {
        const next = this.findDamagedBuilding();
        if (next) {
            this._task = { kind: 'repair', building: next, phase: 'go', then };
            return;
        }
        this._task = { kind: 'idle' };
        if (then) {
            this.resumeDayTask(then);
        }
    }

    private repairLogic(task: Extract<Task, { kind: 'repair' }>, drawsDiffMs: number): void {
        const b = task.building;
        if (!Buildings.canRepair(b)) {
            this.finishRepair(task.then);
            return;
        }
        const f = b.footprint;
        // встаём перед строением (ниже основания), напротив себя
        const stand = this.reachablePoint(Math.max(f.left + 12, Math.min(f.right - 12, this.footX)), f.bottom + 14);
        switch (task.phase) {
            case 'go':
                if (this.moveTo(stand.x, stand.y, drawsDiffMs)) {
                    if (this.isStuckFar(stand.x, stand.y, Villager.WORK_REACH)) {
                        if (this.isUnreachable(drawsDiffMs)) {
                            this._repairSkip.set(b, Villager.REPAIR_SKIP_MS); //к строению не подойти — пока его не трогаем
                            this.finishRepair(task.then); //и возвращаемся к прежнему делу, а не стоим без дела
                        }
                        break;
                    }
                    task.phase = 'fix';
                    this._actionMs = 0;
                }
                break;
            case 'fix':
                this.face((f.left + f.right) / 2, f.top);
                this._actionMs += drawsDiffMs;
                if (this._actionMs >= Villager.SWING_MS) {
                    this._actionMs = 0;
                    AudioSystem.playAt(this.footX, this.footY, Buildings.repairSound, 100, 1, true);
                    if (!Buildings.repair(b, Villager.REPAIR_PER_HIT)) {
                        this.finishRepair(task.then); //кончилась древесина
                    }
                }
                break;
        }
    }

    /** Охотник (ищет добычу, гонится или целится) бросает охоту, когда темнеет */
    private get isHuntingAtNight(): boolean {
        const t = this._task;
        return t.kind === 'huntWait'
            || (t.kind === 'hunt' && (t.phase === 'chase' || t.phase === 'aim') && !t.isFight && !(t.animal.isNocturnal && !t.animal.isDowned)); //на ночного монстра и в бою — и ночью
    }

    /** Вернуться к делу, брошенному на закате (если цели ещё есть) */
    private resumeDayTask(t: Task): void {
        const carryTask = this._carry !== null;
        switch (t.kind) {
            case 'tower':
                if (t.manual && Buildings.all.includes(t.building)) {
                    this.commandTower(t.building); //бой по пути к вышке кончился — снова на вышку
                }
                break;
            case 'repair':
                if (Buildings.canRepair(t.building)) {
                    this._task = { kind: 'repair', building: t.building, phase: 'go', then: t.then };
                }
                else {
                    this.finishRepair(t.then);
                }
                break;
            case 'chop':
                if (this.isOnMap(t.tree)) {
                    const hasLog = !!t.wood && Resources.allCollected.includes(t.wood);
                    this._task = { kind: 'chop', tree: t.tree, phase: carryTask ? 'deliver' : hasLog ? 'toLog' : 'go', hits: 0, wood: hasLog ? t.wood : null };
                }
                break;
            case 'gather':
                if (this.isOnMap(t.source)) {
                    this._task = { kind: 'gather', source: t.source, phase: carryTask ? 'deliver' : 'go', picks: 0 };
                }
                break;
            case 'hunt': {
                const a = t.animal;
                const isValid = !a.isRemoved && !(a.isTamed && !a.isDowned);
                if (carryTask) {
                    this._task = { kind: 'deliver', thenHunt: t.auto };
                }
                else if (isValid) {
                    this.commandHunt(a);
                    if (this._task.kind === 'hunt') {
                        this._task.auto = t.auto;
                    }
                }
                else if (t.auto) {
                    this.huntNext();
                }
                break;
            }
            case 'huntWait':
                if (carryTask) {
                    this._task = { kind: 'deliver', thenHunt: true };
                }
                else {
                    this.huntNext();
                }
                break;
            case 'deliver':
                if (t.thenHunt && !carryTask) {
                    this.huntNext();
                }
                else if (carryTask) {
                    this._task = { kind: 'deliver', thenHunt: t.thenHunt };
                }
                break;
            case 'walk':
                if (t.thenHunt) {
                    this.huntNext();
                }
                else {
                    this._task = { kind: 'walk', x: t.x, y: t.y };
                }
                break;
            case 'pickup':
                if (!carryTask && Resources.allCollected.includes(t.load)) {
                    this._task = { kind: 'pickup', load: t.load, then: t.then };
                }
                else if (t.then) {
                    this.resumeDayTask(t.then);
                }
                break;
        }
    }

    /** Идёт к ближайшему шалашу; с ношей — сдаёт её в шалаш; шалашей нет — просто встаёт */
    private goHomeForNight(): void {
        this._tameTarget = null;
        this.releaseAnimal();
        if (!this._carry) {
            const tower = this.findFreeTower();
            if (tower) {
                this._task = { kind: 'tower', building: tower, phase: 'go', target: null, scanMs: 0 };
                this._nightTask = this._task;
                return;
            }
        }
        let best: { x: number; y: number; building: Building } | null = null;
        let bestDist = Infinity;
        Buildings.all.forEach(b => {
            if (b.isMoving || !(BuildingSettings.get(b.type).gives.population ?? 0)) {
                return;
            }
            const f = b.footprint;
            const m = 8; //отступ от основания, чтобы точка была проходимой
            const cx = (f.left + f.right) / 2;
            const cy = (f.top + f.bottom) / 2;
            for (const s of [{ x: f.left - m, y: cy }, { x: f.right + m, y: cy }, { x: cx, y: f.bottom + m }]) {
                const d = Math.hypot(s.x - this.footX, s.y - this.footY);
                if (d < bestDist) {
                    bestDist = d;
                    best = { ...s, building: b };
                }
            }
        });
        const home = best as { x: number; y: number; building: Building } | null;
        if (!home) {
            this._task = { kind: 'idle' };
        }
        else if (this._carry && home.building.type.acceptsResources !== false) {
            this._task = { kind: 'deliver', building: home.building }; //с ношей: дошёл и положил в шалаш
        }
        else {
            this._task = { kind: 'walk', x: home.x, y: home.y };
        }
        this._nightTask = this._task;
    }

    stop(): void {
        this._tameTarget = null;
        this.dropCarry();
        this.releaseAnimal();
        this._task = { kind: 'idle' };
        this.leaveTower();
    }

    // ---------- смотровая вышка ----------

    /** Ближайшая вышка, которую никто не занял */
    private findFreeTower(): Building | null {
        let best: Building | null = null;
        let bestDist = Infinity;
        for (const b of Buildings.all) {
            if (!b.type.watchtower || b.isMoving) {
                continue;
            }
            if (Villager.isTowerFull(b, this)) {
                continue; //на вышке нет места
            }
            const f = b.footprint;
            const d = Math.hypot((f.left + f.right) / 2 - this.footX, f.bottom - this.footY);
            if (d < bestDist) {
                bestDist = d;
                best = b;
            }
        }
        return best;
    }

    /** Спуститься с вышки (дело уже не «на вышке»): встаёт внизу, где поднимался */
    private leaveTower(): void {
        const base = this._towerBase;
        if (!base || (this._task.kind === 'tower' && this._task.phase === 'up')) {
            return;
        }
        this._towerBase = null;
        this.footX = base.x;
        this.footY = base.y;
        this._isAiming = false;
        this._path = [];
    }

    /** Монстр, по которому можно стрелять с вышки (ночной хищник ближе TOWER_SHOOT_RANGE) */
    private isTowerTarget(a: Animal): boolean {
        if (!a.isNocturnal || !a.isPredator || a.isDowned || a.isRemoved || a.isTamed) {
            return false;
        }
        //от ног стрелка на площадке — тот же центр, что у круга радиуса (drawTowerRange)
        return Math.hypot(a.centerX - this.footX, a.centerY - this.footY) <= Villager.TOWER_SHOOT_RANGE;
    }

    /**
     * Где подниматься на вышку: у середины одной из сторон основания (снизу, слева, справа, сверху),
     * к которой есть самый короткий путь. Сторону может перекрывать частокол — тогда заходим с другой.
     */
    private towerEntrance(b: Building): { x: number; y: number } {
        const f = b.footprint;
        const m = 14; //отступ от основания
        const cx = (f.left + f.right) / 2;
        const cy = (f.top + f.bottom) / 2;
        const sides = [
            { x: cx, y: f.bottom + m },
            { x: f.left - m, y: cy },
            { x: f.right + m, y: cy },
            { x: cx, y: f.top - m },
        ].map(p => this.reachablePoint(p.x, p.y));
        const pad = 520;
        const blocker = this.makeRegionBlocker(
            Math.min(this.footX, f.left) - pad, Math.min(this.footY, f.top) - pad,
            Math.max(this.footX, f.right) + pad, Math.max(this.footY, f.bottom) + pad, false);
        let best = sides[0];
        let bestLen = Infinity;
        for (const p of sides) {
            if (blocker(p.x, p.y)) {
                continue;
            }
            let len: number;
            if (Pathfinder.isLineClear(this.footX, this.footY, p.x, p.y, blocker)) {
                len = Math.hypot(p.x - this.footX, p.y - this.footY);
            }
            else {
                const path = Pathfinder.findPath(this.footX, this.footY, p.x, p.y, blocker);
                if (!path) {
                    continue;
                }
                const end = path.length > 0 ? path[path.length - 1] : { x: this.footX, y: this.footY };
                if (Math.hypot(end.x - p.x, end.y - p.y) > Villager.WORK_REACH) {
                    continue; //путь ведёт не к этой стороне
                }
                len = 0;
                let px = this.footX;
                let py = this.footY;
                for (const q of path) {
                    len += Math.hypot(q.x - px, q.y - py);
                    px = q.x;
                    py = q.y;
                }
            }
            if (len < bestLen) {
                bestLen = len;
                best = p;
            }
        }
        return best;
    }

    private towerLogic(task: Extract<Task, { kind: 'tower' }>, drawsDiffMs: number): void {
        const b = task.building;
        const stand = b.towerStand;
        if (!stand || b.isMoving || !Buildings.all.includes(b)) {
            // вышку разрушили или переносят — спускаемся и идём к другой вышке или к шалашу
            this._task = { kind: 'idle' };
            this.leaveTower();
            if (this._isNightMode) {
                this.goHomeForNight();
            }
            return;
        }
        if (task.phase === 'go') {
            // страховка: на вышку назначено больше, чем помещается — лишние (последние в очереди) не поднимаются
            const occupants = Villager.towerOccupants(b);
            const myIndex = occupants.indexOf(this);
            const ahead = occupants.filter((v, i) => v !== this && (v.isOnTower || i < myIndex)).length; //уже наверху или раньше в очереди
            if (ahead >= (b.type.watchtower?.capacity ?? 1)) {
                this._task = { kind: 'idle' };
                if (this._isNightMode) {
                    this.goHomeForNight();
                }
                return;
            }
            if (!task.entrance) {
                task.entrance = this.towerEntrance(b);
            }
            const entrance = task.entrance;
            if (!this.moveTo(entrance.x, entrance.y, drawsDiffMs)) {
                return;
            }
            if (this.isStuckFar(entrance.x, entrance.y, Villager.WORK_REACH)) {
                if (this.isUnreachable(drawsDiffMs)) {
                    this._task = { kind: 'idle' }; //к вышке не подойти
                }
                return;
            }
            // поднялся на площадку
            this._towerBase = { x: this.footX, y: this.footY };
            task.phase = 'up';
            this.footX = stand.x;
            this.footY = stand.y;
            this._path = [];
            this._faceX = 0;
            this._faceY = 1;
            this._actionMs = 0;
            this._isAiming = false;
            return;
        }
        // на площадке: выбираем ближайшего монстра в радиусе и стреляем (стрелы летят поверх строений)
        if (task.target && !this.isTowerTarget(task.target)) {
            task.target = null;
            this._isAiming = false;
        }
        task.scanMs += drawsDiffMs;
        if (!task.target && task.scanMs >= Villager.TOWER_SCAN_MS) {
            task.scanMs = 0;
            let bestDist = Infinity;
            for (const a of Animals.all) {
                const d = Math.hypot(a.centerX - this.footX, a.centerY - this.footY);
                if (d < bestDist && this.isTowerTarget(a)) {
                    bestDist = d;
                    task.target = a;
                }
            }
            if (task.target) {
                this._actionMs = 0;
                this._isAiming = true;
            }
        }
        const target = task.target;
        if (!target) {
            return;
        }
        this.face(target.centerX, target.centerY + this.height * 0.5);
        this._actionMs += drawsDiffMs;
        if (this._isAiming && this._actionMs >= Villager.AIM_MS) {
            const from = this.bowPoint;
            Arrows.shoot(from.x, from.y, target, this, Villager.TOWER_ARROW_DAMAGE);
            this._isAiming = false;
            this._actionMs = 0;
        }
        else if (!this._isAiming && this._actionMs >= Villager.SHOT_PAUSE_MS) {
            this._isAiming = true;
            this._actionMs = 0;
        }
    }

    /** Радиус стрельбы с вышки (выбрана ПКМ или размещается): круг вокруг ног стрелка на площадке */
    static drawTowerRange(b: Building): void {
        const stand = b.towerStand;
        if (!stand) {
            return;
        }
        const r = Villager.TOWER_SHOOT_RANGE;
        const cx = stand.x;
        const cy = stand.y; //ноги стрелка на площадке (от них считается дальность — isTowerTarget)
        const ctx = Draw.ctx;
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 220, 120, 0.10)';
        ctx.fill();
        ctx.lineWidth = 3 / Camera.zoom;
        ctx.strokeStyle = 'rgba(255, 220, 120, 0.85)';
        ctx.setLineDash([16 / Camera.zoom, 10 / Camera.zoom]);
        ctx.stroke();
        ctx.restore();
    }

    // ---------- песочница (/sandbox) ----------

    /** Шаг под ручным управлением (клавиши): задание сбрасывается, препятствия не учитываются. Вызывать после logic() */
    manualMove(dirX: number, dirY: number, drawsDiffMs: number, isRun: boolean, isSolid: boolean = false): void {
        const len = Math.hypot(dirX, dirY);
        if (len < 0.001 || this.isDead) {
            return;
        }
        if (this._task.kind !== 'idle') {
            this.releaseAnimal();
            this._task = { kind: 'idle' };
        }
        const step = this.moveSpeed * (isRun ? 2 : 1) * drawsDiffMs / 1000;
        const sx = dirX / len * step;
        const sy = dirY / len * step;
        if (isSolid && !this.isStaticBlocked(this.footX, this.footY)) {
            // в игре строения, основания деревьев и других жителей не проходим — скользим вдоль
            const tries: [number, number][] = [[sx, sy], [sx, 0], [0, sy]];
            const free = tries.find(([mx, my]) => (mx || my) && !this.isBlocked(this.footX + mx, this.footY + my));
            this._faceX = dirX;
            this._faceY = dirY;
            if (!free) {
                this._isMoving = false;
                return;
            }
            this.footX += free[0];
            this.footY += free[1];
        }
        else {
            this.footX += sx;
            this.footY += sy;
        }
        this._faceX = dirX;
        this._faceY = dirY;
        this._isMoving = true;
        this._walkMs += drawsDiffMs * (isRun ? 2 : 1);
    }

    /** Песочница: шагать на месте (поза «Ходьба»), направление — стрелками */
    isWalkInPlace: boolean = false;
    /** Песочница: проигрываемое действие (одна из SANDBOX_POSES, кроме idle/walking) или null */
    sandboxAction: string | null = null;
    private _sandboxMs: number = 0;

    /** Песочница: выбрать позу (ходьба на месте или действие по кругу) */
    setSandboxPose(pose: string): void {
        this.isWalkInPlace = pose === 'walking';
        this.sandboxAction = pose === 'idle' || pose === 'walking' ? null : pose;
        this._sandboxMs = 0;
    }

    get sandboxPose(): string {
        return this.sandboxAction ?? (this.isWalkInPlace ? 'walking' : 'idle');
    }

    /** Шаг на месте / действие по кругу для просмотра анимаций. Вызывать после logic(); любое задание (приказ) выключает режим */
    walkInPlace(drawsDiffMs: number, isRun: boolean): void {
        if (this.isDead || (!this.isWalkInPlace && !this.sandboxAction)) {
            return;
        }
        if (this._task.kind !== 'idle') {
            this.setSandboxPose('idle');
            return;
        }
        if (this.sandboxAction) {
            this._sandboxMs += drawsDiffMs;
            return;
        }
        this._isMoving = true;
        this._walkMs += drawsDiffMs * (isRun ? 2 : 1);
    }

    /** Кадр позы песочницы по таймеру (действие крутится по кругу) */
    private get sandboxSprite(): SheetSprite | null {
        const ms = this._sandboxMs;
        const swing = (ms % Villager.SWING_MS) / Villager.SWING_MS < Villager.SWING_WINDUP ? 0 : 1;
        const pick = Villager.pickFrame((ms % Villager.PICK_MS) / Villager.PICK_MS);
        switch (this.sandboxAction) {
            case 'chop': return this.sideSprite(images.actChop, swing);
            case 'mine': return this.sideSprite(images.actMine, swing);
            case 'repair': return this.sideSprite(images.actRepair, Villager.repairFrame((ms % Villager.SWING_MS) / Villager.SWING_MS));
            case 'gatherBush': return this.sideSprite(images.actBush, pick);
            case 'gatherApple': return this.sideSprite(images.actApple, pick);
            case 'sword': return this.swordSprite((ms % Villager.SWING_MS) / Villager.SWING_MS);
            case 'butcher': return this.sideSprite(images.actButcher, Villager.butcherFrame(ms));
            case 'bow': return this.bowSprite(ms % (Villager.AIM_MS + Villager.SHOT_PAUSE_MS) < Villager.AIM_MS);
            case 'death': {
                // шатается, падает, лежит 1.5 с — и снова
                const t = ms % (VillagerCorpse.STAGGER_MS + VillagerCorpse.FALL_MS + 1500);
                const frame = t < VillagerCorpse.STAGGER_MS ? 0 : t < VillagerCorpse.STAGGER_MS + VillagerCorpse.FALL_MS ? 1 : 2;
                return this.sideSprite(images.actDeath, frame);
            }
            default: return null;
        }
    }

    /** Повернуть лицом по вектору */
    setFacing(dx: number, dy: number): void {
        if (Math.hypot(dx, dy) > 0.001) {
            this._faceX = dx;
            this._faceY = dy;
        }
    }

    /** Чем занят: иконки (инструмент/ноша) и животное, на которое направлено дело — для портрета в панели */
    get activity(): { icons: { src: string; tall?: boolean }[]; target: Animal | null } {
        const t = this._task;
        const tame = this.activeTameTarget;
        const icon = (src: string, tall?: boolean) => ({ src, tall }); //tall — вытянутая иконка (лук)
        if (t.kind === 'feed') {
            return { icons: [icon(Cursor.meat.src)], target: t.animal };
        }
        if (tame && (t.kind === 'hunt' || t.kind === 'huntWait') && !(t.kind === 'hunt' && t.phase === 'melee')) {
            return { icons: [icon(Cursor.meat.src)], target: tame }; //охотится ради мяса для приручения
        }
        switch (t.kind) {
            case 'chop':
                return { icons: [icon(t.tree instanceof Rock ? Rock.cursorPickaxe.src : AxeImage)], target: null };
            case 'gather':
                return { icons: [icon((t.source instanceof FruitTree ? FruitTree.fruitIcon : Bush.foodIconImage).src)], target: null };
            case 'hunt':
                if (t.phase === 'melee') {
                    return { icons: [icon(Cursor.sword.src)], target: null };
                }
                return t.phase === 'toCarcass' || t.phase === 'butcher' || t.phase === 'deliver'
                    ? { icons: [icon(Cursor.meat.src)], target: null }
                    : { icons: [icon(Cursor.bow.src, true)], target: null };
            case 'huntWait':
                return { icons: [icon(Cursor.bow.src, true)], target: null };
            case 'deliver':
                return { icons: this._carry ? [icon(this._carry.icon.src)] : [], target: null };
            case 'pickup': {
                const carry = Villager.carryFromLoad(t.load);
                return { icons: carry ? [icon(carry.icon.src)] : [], target: null };
            }
        }
        return { icons: [], target: null };
    }

    /** Текущее задание (для отладочной панели) */
    get taskName(): string {
        const t = this._task;
        return 'phase' in t ? t.kind + ':' + t.phase : t.kind;
    }

    debugDamage(damage: number): void {
        if (this.isDead) {
            return;
        }
        this.health = Math.max(0, this.health - damage);
        this._noDamageMs = 0;
        Labels.createDamageLabel(this.footX, this.y + this.height * 0.3, '-' + damage.toFixed(1), 3000);
        if (this.health <= 0) {
            this.isDead = true;
            this.stop();
        }
    }

    debugHeal(): void {
        if (!this.isDead) {
            this.health = this.maxHealth;
        }
    }

    /** Бросить ношу на землю (задание сменилось) — игрок может забрать её кликом */
    private dropCarry(): DroppedLoad | null {
        const carry = this._carry;
        if (!carry) {
            return null;
        }
        this._carry = null;
        const load = new DroppedLoad(carry.kind, carry.amount, carry.icon, carry.count, this.carrySize(carry),
            this.footX, this.footY - this.height * 0.5, this.footY);
        Resources.AddResource(load);
        this.lastDroppedLoad = load;
        return load;
    }

    private releaseAnimal(): void {
        if (this._task.kind === 'hunt' && this._task.animal.huntedBy === this) {
            this._task.animal.huntedBy = null;
        }
        this._isAiming = false;
    }

    /**
     * Укус хищника. Житель роняет ношу и отбивается топором.
     * Выронил мясо — волк занимается мясом, а житель не дерётся (его можно увести — так приручают волка).
     */
    onPredatorBite(damage: number, predator: Animal): void {
        if (this.isDead) {
            return;
        }
        damage = this.takenDamage(damage);
        this.health = Math.max(0, this.health - damage);
        this._noDamageMs = 0;
        Labels.createDamageLabel(this.footX, this.y + this.height * 0.3, '-' + damage.toFixed(1), 3000);
        if (this.health <= 0) {
            this.isDead = true;
            GameLog.logKill(predator, this);
            this.stop();
            return;
        }
        const isMeat = this._carry?.icon === Cursor.meat;
        const load = this.dropCarry();
        if (isMeat && load && predator.onMeatDropped(load, this)) {
            this.releaseAnimal();
            if (this._task.kind === 'hunt' && this._task.animal === predator) {
                predator.huntedBy = null;
            }
            this._task = { kind: 'idle' };
            this._actionMs = 0;
            if (this.activeTameTarget) {
                this.huntNext(); //мясо досталось волку — охотимся дальше
            }
            return;
        }
        this.engageMelee(predator);
        this.callForHelp(predator);
    }

    /** Остальные жители в радиусе HELP_RADIUS от этого обстреливают напавшего хищника из лука (меч — только если он сам подойдёт вплотную) */
    private callForHelp(predator: Animal): void {
        if (predator.isDowned || predator.isRemoved || predator.isTamed || predator.isAutoHuntExcluded) {
            return;
        }
        for (const v of Villager.crowd) {
            if (v === this || v.isDead || Math.hypot(v.footX - this.footX, v.footY - this.footY) > Villager.HELP_RADIUS) {
                continue;
            }
            const task = v._task;
            if (task.kind === 'hunt' && (task.phase === 'melee' || task.isFight) && task.animal !== predator) {
                continue; //уже дерётся с другим хищником
            }
            v.engageFight(predator, false);
        }
    }

    /**
     * Ночной монстр (дымный паук) рядом — стреляем первыми, не дожидаясь укуса:
     * подошёл ближе MONSTER_ALERT_RADIUS или ломает строение ближе MONSTER_BUILDING_ALERT_RADIUS.
     * После боя житель вернётся к прерванному делу. true — вступил в бой.
     */
    protected monsterAlertLogic(drawsDiffMs: number): boolean {
        this._monsterScanMs += drawsDiffMs;
        if (this._monsterScanMs < Villager.MONSTER_SCAN_MS) {
            return false;
        }
        this._monsterScanMs = 0;
        const t = this._task;
        if (t.kind === 'tower' && t.phase === 'up') {
            return false; //на вышке стреляет сам
        }
        if (t.kind === 'hunt' && (t.phase === 'melee' || t.isFight || (t.animal.isNocturnal && t.animal.isPredator && !t.animal.isDowned))) {
            return false; //уже дерётся или гонится за монстром
        }
        let best: Animal | null = null;
        let bestDist = Infinity;
        for (const a of Animals.all) {
            if (!a.isNocturnal || !a.isPredator || a.isDowned || a.isRemoved || a.isTamed) {
                continue;
            }
            const dist = this.distanceTo(a);
            let isAlert = dist <= this.alertRadius;
            if (!isAlert) {
                const b = a.attackedBuilding;
                if (b) {
                    const f = b.footprint;
                    const dx = Math.max(f.left - this.footX, 0, this.footX - f.right);
                    const dy = Math.max(f.top - this.footY, 0, this.footY - f.bottom);
                    isAlert = Math.hypot(dx, dy) <= Villager.MONSTER_BUILDING_ALERT_RADIUS;
                }
            }
            if (isAlert && dist < bestDist) {
                bestDist = dist;
                best = a;
            }
        }
        if (!best) {
            return false;
        }
        this.engageFight(best, false);
        return true;
    }

    /** Хищник/монстр ушёл от боя: дальше MONSTER_GIVE_UP_RADIUS и никого из жителей не кусает */
    private isFightLost(animal: Animal): boolean {
        return this.distanceTo(animal) > Villager.MONSTER_GIVE_UP_RADIUS && !animal.isAttackingVillager;
    }

    /** Перейти в ближний бой с хищником (он сам подошёл вплотную или укусил) */
    private engageMelee(predator: Animal): void {
        this.engageFight(predator, true);
    }

    /**
     * Вступить в бой с хищником/монстром: isMelee — сразу мечом (подошёл вплотную), иначе из лука
     * (меч достанем, только если он сам подойдёт ближе MELEE_RANGE)
     */
    protected engageFight(predator: Animal, isMelee: boolean): void {
        if (this.isOnTower) {
            return; //на вышке не отвлекается: стреляет сам
        }
        if (predator.isDowned || predator.isRemoved || predator.isTamed || !this.isFighter) {
            return;
        }
        isMelee = this.canMelee && (isMelee || !this.canShoot);
        const task = this._task;
        if (task.kind === 'hunt' && task.animal === predator) {
            task.isFight = true;
            if (isMelee && task.phase !== 'melee') {
                task.phase = 'melee';
                this._actionMs = 0;
                this._isAiming = false;
                this._isMeleeReady = false;
            }
            return;
        }
        // охотник (в т.ч. ждущий добычу) после боя продолжит охоту; остальные — просто отбиваются
        const auto = (task.kind === 'hunt' && task.auto) || task.kind === 'huntWait';
        const fb = this._fightBack;
        const isResumable = task.kind !== 'idle' && task.kind !== 'feed' && !(task.kind === 'hunt' && (task.phase === 'melee' || task.isFight));
        const standBack: Task = { kind: 'walk', x: this.footX, y: this.footY, isStand: true }; //стоял без дела — после боя вернётся на то же место
        const back = fb && fb.fight === task ? fb.back : isResumable ? task : task.kind === 'idle' ? standBack : null; //бой с другим хищником — помним дело до первого боя
        const load = this.dropCarry(); //отбиваться с ношей в руках нельзя
        this.releaseAnimal();
        predator.huntedBy = this;
        this._task = { kind: 'hunt', animal: predator, phase: isMelee ? 'melee' : 'chase', meat: 0, auto, isFight: true };
        this._actionMs = 0;
        this._isAiming = false;
        this._isMeleeReady = false;
        // с ношей: после боя подобрать её и вернуться к делу (с ношей дело продолжится сдачей в шалаш)
        this._fightBack = back ? { fight: this._task, back: load ? { kind: 'pickup', load, then: back.kind === 'pickup' ? back.then : back } : back } : null;
    }

    /** Бой кончился (хищник убит, убежал или приручён) — вернуться к делу, от которого оторвал бой */
    private resumeAfterFight(back: Task): void {
        this._fightBack = null;
        this.releaseAnimal();
        this._task = { kind: 'idle' };
        this._actionMs = 0;
        if (this._isNightMode && !(back.kind === 'tower' && back.manual)) {
            this.goHomeForNight(); //дело продолжится утром (оно уже запомнено на закате)
            return;
        }
        this.resumeDayTask(back);
    }

    /** Расстояние от ног жителя до центра животного */
    protected distanceTo(animal: Animal): number {
        return Math.hypot(animal.centerX - this.footX, animal.centerY - (this.footY - this.height * 0.3));
    }

    // ---------- движение ----------

    protected face(tx: number, ty: number): void {
        const dx = tx - this.footX;
        const dy = ty - this.footY;
        if (Math.hypot(dx, dy) > 1) {
            this._faceX = dx;
            this._faceY = dy;
        }
    }

    /** Основание дерева (ствол) — как у животных: нижняя пятая часть, половина ширины по центру. Кусты проходимы */
    private static resourceBase(r: ResourceMined): { left: number; top: number; right: number; bottom: number } {
        return r.obstacleRect;
    }

    /** Точка, до которой можно дойти: если цель внутри основания дерева — встаём перед ним (ниже основания) */
    private reachablePoint(x: number, y: number): { x: number; y: number } {
        for (const r of Resources.allMined) {
            if (r instanceof Bush) {
                continue;
            }
            const b = Villager.resourceBase(r);
            if (x >= b.left && x <= b.right && y >= b.top && y <= b.bottom) {
                return { x, y: b.bottom + 8 };
            }
        }
        return { x, y };
    }

    /** Непроходимы строения и основания деревьев (кусты проходимы) */
    private isStaticBlocked(px: number, py: number): boolean {
        if (Buildings.isPointBlocked(px, py)) {
            return true;
        }
        return Resources.allMined.some(r => {
            if (r instanceof Bush) {
                return false;
            }
            const b = Villager.resourceBase(r);
            return px >= b.left && px <= b.right && py >= b.top && py <= b.bottom;
        });
    }

    private get bodyHalfWidth(): number {
        return this.width * Villager.BODY_WIDTH / 2;
    }

    private get bodyHeight(): number {
        return this.height * Villager.BODY_HEIGHT;
    }

    /** Тело этого жителя с ногами в (px, py) пересекается с телом другого */
    private overlapsAt(px: number, py: number, o: Villager): boolean {
        return Math.abs(px - o.footX) < this.bodyHalfWidth + o.bodyHalfWidth
            && py > o.footY - o.bodyHeight && o.footY > py - this.bodyHeight;
    }

    /** Другие жители, с которыми можно столкнуться */
    private get others(): Villager[] {
        return Villager.crowd.filter(o => o !== this && !o.isDead && !o.isOnTower);
    }

    /** Шаг в (px, py) упирается в другого жителя. Если уже стоим в нём — можно только отходить */
    private isBlockedByUnit(px: number, py: number): boolean {
        return this.others.some(o => {
            if (!this.overlapsAt(px, py, o)) {
                return false;
            }
            if (!this.overlapsAt(this.footX, this.footY, o)) {
                return true;
            }
            return Math.hypot(px - o.footX, py - o.footY) < Math.hypot(this.footX - o.footX, this.footY - o.footY);
        });
    }

    private isBlocked(px: number, py: number): boolean {
        return this.isStaticBlocked(px, py) || this.isBlockedByUnit(px, py);
    }

    /** Проверка проходимости только по препятствиям в прямоугольнике (быстрее для поиска пути) */
    private makeRegionBlocker(left: number, top: number, right: number, bottom: number, withUnits: boolean = true): BlockedFn {
        const bases = Resources.allMined
            .filter(r => !(r instanceof Bush))
            .map(r => Villager.resourceBase(r))
            .filter(b => b.right >= left && b.left <= right && b.bottom >= top && b.top <= bottom);
        // жители рядом с маршрутом (кроме тех, в ком уже стоим — из них выходим свободно)
        const units = !withUnits ? [] : this.others.filter(o => o.footX >= left && o.footX <= right && o.footY >= top && o.footY <= bottom
            && !this.overlapsAt(this.footX, this.footY, o));
        return (px, py) => Buildings.isPointBlocked(px, py)
            || bases.some(b => px >= b.left && px <= b.right && py >= b.top && py <= b.bottom)
            || units.some(o => this.overlapsAt(px, py, o));
    }

    /** Проложить путь к цели (или сбросить, если идти можно напрямую) */
    private updatePath(tx: number, ty: number, force: boolean = false): void {
        this._pathGoalX = tx;
        this._pathGoalY = ty;
        this._repathMs = 0;
        this._pathEndX = tx;
        this._pathEndY = ty;
        const m = 520;
        const blocker = this.makeRegionBlocker(
            Math.min(this.footX, tx) - m, Math.min(this.footY, ty) - m,
            Math.max(this.footX, tx) + m, Math.max(this.footY, ty) + m);
        if (Pathfinder.isLineClear(this.footX, this.footY, tx, ty, blocker)) {
            this._path = [];
            return;
        }
        // уже обходим препятствие с одной стороны — продолжаем с той же, пока маршрут проходим
        // (иначе у симметричного препятствия путь перескакивает влево-вправо и житель дёргается)
        if (!force && this.keepPathSide(tx, ty, blocker)) {
            return;
        }
        const path = Pathfinder.findPath(this.footX, this.footY, tx, ty, blocker);
        this._path = path ?? [];
        if (path) {
            // цель внутри препятствия — путь ведёт к ближайшей свободной точке; пустой путь — мы уже на ней
            const end = path.length > 0 ? path[path.length - 1] : { x: this.footX, y: this.footY };
            this._pathEndX = end.x;
            this._pathEndY = end.y;
        }
    }

    /** Старый маршрут (без прежней конечной точки) + новая цель ещё проходимы — оставляем его. true — оставили */
    private keepPathSide(tx: number, ty: number, blocker: BlockedFn): boolean {
        const via = this._path.slice(0, -1);
        if (via.length === 0) {
            return false;
        }
        let fromX = this.footX;
        let fromY = this.footY;
        for (const p of [...via, { x: tx, y: ty }]) {
            if (!Pathfinder.isLineClear(fromX, fromY, p.x, p.y, blocker)) {
                return false;
            }
            fromX = p.x;
            fromY = p.y;
        }
        this._path = [...via, { x: tx, y: ty }];
        return true;
    }

    /** Сброс слежения за «топтанием на месте» (новая задача или новая цель) */
    private resetGiveUp(): void {
        this._moveTask = this._task;
        this._anchorX = this.footX;
        this._anchorY = this.footY;
        this._anchorMs = 0;
        this._gaveUp = false;
    }

    /**
     * Шаг к точке (с обходом препятствий по пути). true — дошёл или дойти нельзя (тогда _gaveUp = true).
     * Если цель недостижима, житель доходит до ближайшей свободной точки и стоит, а не дёргается на месте.
     */
    protected moveTo(tx: number, ty: number, drawsDiffMs: number, stopDistance: number = 4): boolean {
        if (this._moveTask !== this._task || Math.hypot(tx - this._pathGoalX, ty - this._pathGoalY) > Villager.REPATH_GOAL_SHIFT) {
            this.resetGiveUp();
            this._unreachableMs = 0;
        }
        if (Math.hypot(tx - this.footX, ty - this.footY) <= stopDistance) {
            this._unreachableMs = 0;
            this._path = [];
            this._isMoving = false;
            this._gaveUp = false;
            return true;
        }
        // цель сдвинулась, путь устарел или житель застрял — прокладываем заново
        this._repathMs += drawsDiffMs;
        if (Math.hypot(tx - this._pathGoalX, ty - this._pathGoalY) > Villager.REPATH_GOAL_SHIFT
            || this._repathMs >= Villager.REPATH_MS
            || this._stuckMs >= Villager.STUCK_MS) {
            if (this._gaveUp) {
                this.resetGiveUp(); //раз в REPATH_MS пробуем снова (путь мог освободиться)
            }
            const isStuck = this._stuckMs >= Villager.STUCK_MS;
            this._stuckMs = 0;
            this.updatePath(tx, ty, isStuck);
        }
        if (this._gaveUp) {
            this._isMoving = false;
            return true;
        }
        // цель недостижима, а до ближайшей свободной точки дошли — стоим
        const endIsGoal = Math.hypot(this._pathEndX - tx, this._pathEndY - ty) < 1;
        if (!endIsGoal && Math.hypot(this._pathEndX - this.footX, this._pathEndY - this.footY) <= 6) {
            this.giveUp();
            return true;
        }
        // следующая точка пути (дошли до промежуточной — берём следующую)
        while (this._path.length > 1 && Math.hypot(this._path[0].x - this.footX, this._path[0].y - this.footY) <= 6) {
            this._path.shift();
        }
        const wp = this._path.length > 0 ? this._path[0] : { x: this._pathEndX, y: this._pathEndY };
        this._isHeading = true;
        const beforeX = this.footX;
        const beforeY = this.footY;
        this.stepTowards(wp.x, wp.y, tx, drawsDiffMs);
        const moved = Math.hypot(this.footX - beforeX, this.footY - beforeY);
        const expected = this.moveSpeed * drawsDiffMs / 1000;
        this._stuckMs = moved < expected * 0.3 ? this._stuckMs + drawsDiffMs : 0;
        // топчемся на месте (упёрлись, скользим туда-сюда) — дальше не идём
        if (Math.hypot(this.footX - this._anchorX, this.footY - this._anchorY) > Villager.GIVEUP_RADIUS) {
            this._anchorX = this.footX;
            this._anchorY = this.footY;
            this._anchorMs = 0;
        }
        else {
            this._anchorMs += drawsDiffMs;
        }
        if (this._anchorMs >= Villager.GIVEUP_MS) {
            this.giveUp();
            return true;
        }
        return false;
    }

    private giveUp(): void {
        this._path = [];
        this._isMoving = false;
        this._gaveUp = true;
    }

    /** moveTo вернул true, но дойти не смогли и стоим дальше maxDistance от цели */
    private isStuckFar(tx: number, ty: number, maxDistance: number): boolean {
        return this._gaveUp && Math.hypot(tx - this.footX, ty - this.footY) > maxDistance;
    }

    /**
     * Не можем подойти к месту работы (isStuckFar). Путь часто заслоняет другой житель, поэтому дело не бросаем сразу:
     * стоим, moveTo раз в REPATH_MS пробует снова. true — не подошли дольше UNREACHABLE_MS, пора бросить.
     */
    private isUnreachable(drawsDiffMs: number): boolean {
        this._unreachableMs += drawsDiffMs;
        this._isMoving = false;
        return this._unreachableMs >= Villager.UNREACHABLE_MS;
    }

    /** Стоящие жители, оказавшиеся друг в друге (появились в одной точке и т.п.), понемногу расходятся */
    private separate(drawsDiffMs: number): void {
        const o = this.others.find(v => this.overlapsAt(this.footX, this.footY, v));
        if (!o) {
            return;
        }
        const step = Villager.SEPARATE_SPEED * drawsDiffMs / 1000;
        const dirX = this.footX !== o.footX ? Math.sign(this.footX - o.footX) : (Villager.crowd.indexOf(this) < Villager.crowd.indexOf(o) ? -1 : 1);
        const dirY = this.footY !== o.footY ? Math.sign(this.footY - o.footY) : 1;
        const tries: [number, number][] = [[dirX * step, 0], [0, dirY * step], [-dirX * step, 0]];
        for (const [mx, my] of tries) {
            if (!this.isStaticBlocked(this.footX + mx, this.footY + my)) {
                this.footX += mx;
                this.footY += my;
                return;
            }
        }
    }

    /** Один шаг к точке со скольжением вдоль препятствий. true — упёрлись и дальше не пройти */
    private stepTowards(tx: number, ty: number, finalX: number, drawsDiffMs: number): boolean {
        const dx = tx - this.footX;
        const dy = ty - this.footY;
        const dist = Math.hypot(dx, dy);
        if (dist < 0.5) {
            return false;
        }
        const step = Math.min(dist, this.moveSpeed * drawsDiffMs / 1000);
        const sx = dx / dist * step;
        const sy = dy / dist * step;
        const tx0 = finalX;
        this.face(tx, ty);
        this._isMoving = true;
        this._walkMs += drawsDiffMs;

        // оказались внутри препятствия (поставили дерево/строение на жителя) — выходим свободно
        if (this.isStaticBlocked(this.footX, this.footY)) {
            this.footX += sx;
            this.footY += sy;
            return false;
        }

        // строения и основания ресурсов обходим: скольжение вдоль стены
        const tries: [number, number][] = [[sx, sy], [sx === 0 ? step : Math.sign(sx) * step, 0], [0, sy === 0 ? step : Math.sign(sy) * step]];
        for (const [mx, my] of tries) {
            if (!this.isBlocked(this.footX + mx, this.footY + my)) {
                this.footX += mx;
                this.footY += my;
                return false;
            }
        }
        // упёрлись — обходим вбок
        const side = this.footX < tx0 ? -step : step;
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
     * Точка сброса ресурсов: ближайшее строение (потом будет склад) или указанное игроком (если оно ещё стоит).
     * Идём к ближайшей точке вокруг его основания — с любой стороны, без обхода к входу.
     */
    private getDropTarget(only?: Building): { x: number; y: number; distance: number; reached: boolean } | null {
        let best: { x: number; y: number; distance: number; reached: boolean } | null = null;
        const isOnly = !!only && !only.isMoving && only.type.acceptsResources !== false && Buildings.all.includes(only);
        Buildings.all.forEach(b => {
            if (b.isMoving || b.type.acceptsResources === false || (isOnly && b !== only)) {
                return;
            }
            const f = b.footprint;
            const distance = this.distanceToFootprint(f);
            if (best && distance >= best.distance) {
                return;
            }
            // точки сдачи вплотную к шалашу: слева и справа посередине основания, спереди по центру
            const m = 8; //отступ от основания, чтобы точка была проходимой
            const cx = (f.left + f.right) / 2;
            const cy = (f.top + f.bottom) / 2;
            const spots = [{ x: f.left - m, y: cy }, { x: f.right + m, y: cy }, { x: cx, y: f.bottom + m }];
            const spot = spots.reduce((a, s) =>
                Math.hypot(s.x - this.footX, s.y - this.footY) < Math.hypot(a.x - this.footX, a.y - this.footY) ? s : a);
            // сверху (за строением) не сдаём; иначе — только вплотную к видимой части картинки
            const reached = this.footY >= f.top && b.distanceToImage(this.footX, this.footY) <= Villager.DROP_REACH;
            best = { x: spot.x, y: spot.y, distance, reached };
        });
        return best;
    }

    /** Донести груз: true — сдан */
    private deliver(drawsDiffMs: number, building?: Building): boolean {
        const target = this.getDropTarget(building);
        if (!target) {
            return false; //сдать некуда (нет шалаша) — стоит с ношей и ждёт, пока построят
        }
        if (!target.reached) {
            this.moveTo(target.x, target.y, drawsDiffMs, 2);
            return false;
        }
        const carry = this._carry;
        if (carry) {
            if (carry.kind === 'wood') {
                Gamer.addWood(carry.amount);
            }
            else if (carry.kind === 'stone') {
                Gamer.addStone(carry.amount);
            }
            else {
                Gamer.addFood(carry.amount);
            }
            AudioSystem.playAt(this.footX, this.footY, takeSound, 100, 1, true);
            Labels.createResourceLabel(this.footX, this.y + this.height * 0.2, 200, 50, 0, 50, 0, 0, `+ ${carry.amount}`, carry.icon);
        }
        this._carry = null;
        return true;
    }

    // ---------- логика ----------

    /** Раз в 5 секунд житель ест из общего хранилища; нет еды — здоровье медленно падает, появилась — он ест и снова лечится. Ночью не ест и не голодает (таймер стоит) */
    private hungerLogic(drawsDiffMs: number): void {
        if (Gamer.isFrozen || !this.isEater || DayNight.isNight) {
            return;
        }
        this._hungerMs = Math.min(Villager.EAT_INTERVAL_MS, this._hungerMs + drawsDiffMs);
        if (this._hungerMs >= Villager.EAT_INTERVAL_MS) {
            if (Gamer.spend({ food: Villager.EAT_AMOUNT })) {
                this._hungerMs = 0;
                this._isStarving = false;
            }
            else {
                this._isStarving = true;
            }
        }
        if (this._isStarving) {
            this.health = Math.max(0, this.health - Villager.STARVE_DAMAGE_PER_SEC * drawsDiffMs / 1000);
            if (this.health <= 0) {
                this.isDead = true;
                GameLog.logStarved(this);
                this.stop();
            }
        }
    }

    logic(drawsDiffMs: number): void {
        this.buffLogic(drawsDiffMs);
        this._isMoving = false;
        this._isHeading = false;
        this.leaveTower(); //дело сменилось (рассвет, приказ игрока) — спускаемся с вышки
        const task = this._task;
        if (task.kind === 'hunt' && task.phase === 'melee') {
            this._noDamageMs = 0; //в бою не восстанавливается
        }
        else {
            this._noDamageMs += drawsDiffMs;
        }
        this.hungerLogic(drawsDiffMs);
        if (this.isDead) {
            return;
        }
        if (!this._isStarving && this.health < this.maxHealth && this._noDamageMs >= Villager.HEALTH_REGEN_DELAY_MS) {
            this.health = Math.min(this.maxHealth, this.health + Villager.HEALTH_REGEN_PER_SEC * drawsDiffMs / 1000);
        }
        this._repairSkip.forEach((ms, b) => {
            if (ms <= drawsDiffMs || !Buildings.all.includes(b)) {
                this._repairSkip.delete(b);
            }
            else {
                this._repairSkip.set(b, ms - drawsDiffMs);
            }
        });
        this.nightRoutine();
        if (DayNight.isNight && this.isWorker && this.isHuntingAtNight) {
            this.goHomeForNight();
            return;
        }
        if (this._task !== task) {
            return; //закат/рассвет сменил дело — со следующего кадра
        }
        if (this.monsterAlertLogic(drawsDiffMs)) {
            return; //заметил монстра — в бой со следующего кадра
        }
        switch (task.kind) {
            case 'walk':
                if (this.moveTo(task.x, task.y, drawsDiffMs)) {
                    if (task.thenHunt) {
                        this.huntNext();
                    }
                    else {
                        this._task = { kind: 'idle' };
                    }
                }
                break;
            case 'deliver':
                if (this.deliver(drawsDiffMs, task.building)) {
                    if (task.thenHunt) {
                        this.huntNext();
                    }
                    else {
                        this._task = { kind: 'idle' };
                    }
                }
                break;
            case 'huntWait':
                task.scanMs += drawsDiffMs;
                if (task.scanMs >= Villager.HUNT_SCAN_MS) {
                    task.scanMs = 0;
                    this.huntNext();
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
            case 'feed':
                this.feedLogic(task, drawsDiffMs);
                break;
            case 'pickup':
                this.pickupLogic(task, drawsDiffMs);
                break;
            case 'repair':
                this.repairLogic(task, drawsDiffMs);
                break;
            case 'tower':
                this.towerLogic(task, drawsDiffMs);
                break;
        }
        if (this._task.kind === 'idle' && !DayNight.isNight && this.isWorker) {
            this._repairScanMs += drawsDiffMs;
            if (this._repairScanMs >= Villager.REPAIR_SCAN_MS) {
                this._repairScanMs = 0;
                const damaged = this.findDamagedBuilding();
                if (damaged) {
                    this._task = { kind: 'repair', building: damaged, phase: 'go', then: null };
                }
            }
        }
        if (this._task.kind === 'idle' || this._task.kind === 'huntWait') {
            this.separate(drawsDiffMs);
        }
    }

    /** Подойти к лежащему на земле ресурсу, взять в руки и понести в шалаш */
    private pickupLogic(task: Extract<Task, { kind: 'pickup' }>, drawsDiffMs: number): void {
        const load = task.load;
        const carry = Villager.carryFromLoad(load);
        if (!carry || !Resources.allCollected.includes(load)) {
            this._task = { kind: 'idle' }; //ресурс уже забрали или он пропал
            if (task.then) {
                this.resumeDayTask(task.then);
            }
            return;
        }
        const pick = this.reachablePoint(load.centerX, load.y + load.height);
        if (!this.moveTo(pick.x, pick.y, drawsDiffMs, 20)) {
            return;
        }
        if (this.isStuckFar(pick.x, pick.y, Villager.WORK_REACH)) {
            if (this.isUnreachable(drawsDiffMs)) {
                this.stop(); //к ресурсу не подойти — стоим
            }
            return;
        }
        Resources.DestroyResource(load.id);
        AudioSystem.playAt(this.footX, this.footY, takeSound, 100, 1, true);
        this._carry = carry;
        this._task = { kind: 'idle' };
        if (task.then) {
            this.resumeDayTask(task.then); //бросил ношу в бою — несёт её и возвращается к своему делу (рубка, сбор, охота)
        }
        if (this._task.kind === 'idle') {
            this._task = { kind: 'deliver' };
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
        const standX = tree.trunkBaseX + side * (tree.workOffsetX + this.width * 0.35);
        const standY = tree.y + tree.height + 8;

        switch (task.phase) {
            case 'go':
                if (this.moveTo(standX, standY, drawsDiffMs)) {
                    if (this.isStuckFar(standX, standY, Villager.WORK_REACH)) {
                        if (this.isUnreachable(drawsDiffMs)) {
                            this.stop(); //к дереву не подойти — стоим
                        }
                        break;
                    }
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
                    const isRock = tree instanceof Rock;
                    if (isRock) {
                        Rock.playHitSound(this.footX, this.footY);
                    }
                    else {
                        AudioSystem.playAt(this.footX, this.footY, Axe1Sound, 100, 1, true);
                    }
                    if (task.hits >= (isRock ? Villager.MINE_HITS : Villager.CHOP_HITS)) {
                        task.hits = 0;
                        const wood = tree instanceof Rock
                            ? tree.spawnStone(tree.trunkBaseX + (this.footX < tree.trunkBaseX ? -1 : 1) * tree.workOffsetX * 0.6, tree.y + tree.height * 0.5)
                            : tree.spawnWood(tree.trunkBaseX, tree.y + tree.height * 0.6);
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
                const pick = this.reachablePoint(wood.centerX, wood.y + wood.height);
                if (this.moveTo(pick.x, pick.y, drawsDiffMs, 20)) {
                    if (this.isStuckFar(pick.x, pick.y, Villager.WORK_REACH)) {
                        if (this.isUnreachable(drawsDiffMs)) {
                            this.stop(); //к бревну не подойти — стоим
                        }
                        break;
                    }
                    Resources.DestroyResource(wood.id);
                    task.wood = null;
                    this._carry = wood instanceof Stone
                        ? { kind: 'stone', amount: Villager.STONE_AMOUNT, icon: wood.image, count: 1 }
                        : { kind: 'wood', amount: Villager.WOOD_AMOUNT, icon: wood.image, count: 1 };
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
                    if (this.isStuckFar(standX, standY, Villager.WORK_REACH)) {
                        if (this.isUnreachable(drawsDiffMs)) {
                            this.stop(); //к дереву не подойти — стоим
                        }
                        break;
                    }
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
        const fb = this._fightBack;
        if (!this.isWorker && (animal.isDowned || animal.isRemoved || animal.isTamed)) {
            //герой не разделывает туши и не охотится дальше: цель убита — возвращается туда, где стоял
            if (fb && fb.fight === task) {
                this.resumeAfterFight(fb.back);
            }
            else {
                this.stop();
            }
            return;
        }
        if (fb && fb.fight !== task) {
            this._fightBack = null; //задание сменилось (приказ игрока, закат) — возвращаться некуда
        }
        else if (fb && task.phase !== 'deliver'
            && (animal.isDowned || animal.isRemoved || animal.isTamed
                || ((task.phase === 'chase' || task.phase === 'aim') && (!task.isFight || this.isFightLost(animal))))) {
            this.resumeAfterFight(fb.back);
            return;
        }
        else if (!fb && task.isFight && (task.phase === 'chase' || task.phase === 'aim') && !animal.isDowned && this.isFightLost(animal)) {
            task.isFight = false; //хищник ушёл от боя — дальше обычная охота (если житель охотник) или стоим
            if (!task.auto && !task.isOrdered) {
                this.stop();
                return;
            }
        }
        if (animal.isTamed && !animal.isDowned && task.phase !== 'deliver') {
            //зверь приручился, пока на него охотились, — бросаем охоту
            if (animal.huntedBy === this) {
                animal.huntedBy = null;
            }
            this._isAiming = false;
            if (task.auto) {
                this.huntNext();
            }
            else {
                this._task = { kind: 'idle' };
            }
            return;
        }
        if (animal.isRemoved && task.phase !== 'deliver') {
            if (task.auto) {
                this.huntNext(); //добычу забрали — ищем другую
            }
            else {
                this.stop();
            }
            return;
        }
        if ((task.phase === 'chase' || task.phase === 'aim') && !animal.isDowned && !task.isOrdered && !task.isFight) {
            this._retargetMs += drawsDiffMs;
            if (this._retargetMs >= Villager.RETARGET_MS) {
                this._retargetMs = 0;
                if (this.switchPreyKind(animal)) {
                    return;
                }
            }
        }
        switch (task.phase) {
            case 'chase': {
                if (animal.isDowned) {
                    task.phase = 'toCarcass';
                    break;
                }
                if (animal.isPredator && this.canMelee && (!this.canShoot || this.distanceTo(animal) <= this.meleeRange)) {
                    this.engageMelee(animal);
                    break;
                }
                const dist = Math.hypot(animal.centerX - this.footX, animal.centerY - (this.footY - this.height * 0.55));
                if (this.isShotBlockedTo(animal)) {
                    this.moveTo(animal.centerX, animal.y + animal.height, drawsDiffMs, 40); //частокол мешает — обходим, пока не откроется выстрел
                }
                else if (dist > this.shootRange) {
                    this.moveTo(animal.centerX, animal.y + animal.height, drawsDiffMs, this.shootRange * 0.8);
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
                if (animal.isPredator && this.canMelee && (!this.canShoot || this.distanceTo(animal) <= this.meleeRange)) {
                    this.engageMelee(animal); //хищник сам добежал вплотную — за меч
                    break;
                }
                if (this.isShotBlockedTo(animal)) {
                    this._isAiming = false; //цель ушла за частокол — сквозь него не стреляют
                    task.phase = 'chase';
                    break;
                }
                this._actionMs += drawsDiffMs;
                if (this._isAiming && this._actionMs >= this.aimMs) {
                    this.shootAt(animal);
                    this._isAiming = false;
                    this._actionMs = 0;
                }
                else if (!this._isAiming && this._actionMs >= this.shotPauseMs) {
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
                if (this.canShoot && dist > this.meleeRange * 1.6) {
                    task.phase = 'chase'; //хищник отбежал — снова лук (за ним вплотную не бегаем)
                    this._isMeleeReady = false;
                    break;
                }
                // встаём сбоку от хищника
                const side = this.footX < animal.centerX ? -1 : 1;
                const standX = animal.centerX + side * animal.width * 0.45;
                const standY = animal.y + animal.height * 0.85;
                if (Math.hypot(standX - this.footX, standY - this.footY) > 40) {
                    this.moveTo(standX, standY, drawsDiffMs, 30);
                }
                this._isMeleeReady = Math.hypot(standX - this.footX, standY - this.footY) <= 40;
                if (!this._isMeleeReady) {
                    this._actionMs = 0; //ещё бежит к хищнику — топор не поднят, замаха нет
                    break;
                }
                this.face(animal.centerX, this.footY);
                this._actionMs += drawsDiffMs;
                if (this._actionMs >= this.swingMs) {
                    this._actionMs = 0;
                    this.meleeStrike(animal);
                }
                break;
            }
            case 'toCarcass': {
                // встаём на колени сбоку от туши (с ближней стороны), чтобы нож в кадре разделки пришёлся на неё, а не на траву
                const c = animal.carcassRect;
                const side = this.footX >= c.cx ? 1 : -1;
                const k = this.height / Villager.HEIGHT;
                const tx = c.cx + side * (c.w * 0.25 + Villager.BUTCHER_KNIFE_DX * k); //нож — на ближней четверти туши, колени рядом с ней
                const ty = c.cy + Villager.BUTCHER_KNIFE_DY * k;
                if (this.moveTo(tx, ty, drawsDiffMs, 6)) {
                    if (this.isStuckFar(tx, ty, Villager.WORK_REACH)) {
                        if (this.isUnreachable(drawsDiffMs)) {
                            this.stop(); //к туше не подойти — стоим
                        }
                        break;
                    }
                    task.phase = 'butcher';
                    this._actionMs = 0;
                }
                break;
            }
            case 'butcher':
                this._faceX = animal.carcassRect.cx >= this.footX ? 1 : -1; //лицом к туше
                this._faceY = 0;
                this._actionMs += drawsDiffMs;
                if (this._actionMs >= Villager.BUTCHER_MS) {
                    task.meat = animal.meatAmount;
                    Animals.kill(animal);
                    this._carry = { kind: 'food', amount: task.meat, icon: Cursor.meat, count: 1 };
                    task.phase = 'deliver';
                    const tameTarget = task.auto ? this.activeTameTarget : null;
                    if (tameTarget) {
                        this._task = { kind: 'feed', animal: tameTarget }; //новый кусок — несём приручаемому волку
                    }
                }
                break;
            case 'deliver':
                if (this.deliver(drawsDiffMs)) {
                    if (task.auto) {
                        this.huntNext();
                    }
                    else {
                        this._task = { kind: 'idle' };
                    }
                }
                break;
        }
    }

    private feedLogic(task: Extract<Task, { kind: 'feed' }>, drawsDiffMs: number): void {
        const animal = task.animal;
        if (!this.isCarryingMeat || animal.isDowned || animal.isRemoved || animal.isTamed) {
            this.afterFeedAborted(); //кормить некого — мясо остаётся в руках
            return;
        }
        // подходим сбоку к морде волка
        const side = this.footX < animal.centerX ? -1 : 1;
        const standX = animal.centerX + side * animal.width * 0.5;
        const standY = animal.y + animal.height * 0.85;
        const isNear = this.distanceTo(animal) <= Villager.FEED_RANGE;
        if (!isNear && !this.moveTo(standX, standY, drawsDiffMs, 30)) {
            return;
        }
        if (!isNear && this.isStuckFar(standX, standY, Villager.FEED_RANGE)) {
            this._tameTarget = null; //не подойти — бросаем приручение
            this._task = { kind: 'idle' };
            return;
        }
        this.face(animal.centerX, this.footY);
        const load = this.dropCarry();
        if (!load) {
            this.afterFeedAborted();
            return;
        }
        animal.onMeatDropped(load, this);
        // отходим от волка, чтобы он решился съесть мясо
        let dx = this.footX - animal.centerX;
        let dy = this.footY - (animal.y + animal.height * 0.85);
        const len = Math.hypot(dx, dy) || 1;
        dx /= len;
        dy /= len;
        // отойдя, охотимся дальше (этого волка не трогаем) — следующий кусок мяса снова понесём ему
        this._task = {
            kind: 'walk',
            x: animal.centerX + dx * Villager.FEED_RETREAT,
            y: animal.y + animal.height * 0.85 + dy * Villager.FEED_RETREAT,
            thenHunt: true,
        };
    }

    /** Покормить не вышло: волк приручён/погиб — мясо домой и охота дальше; мяса нет — охота дальше */
    private afterFeedAborted(): void {
        if (!this._tameTarget) {
            this._task = { kind: 'idle' };
        }
        else if (this.isCarryingMeat) {
            this._task = { kind: 'deliver', thenHunt: true };
        }
        else {
            this.huntNext();
        }
    }

    // ---------- отрисовка ----------

    /** Спрайт-лист ракурса: кадры [стоит, шаг левой, шаг правой] */
    static readonly SHEET_FRAMES: number = 3;
    /** Цикл ходьбы: шаг левой, стоит, шаг правой, стоит */
    private static readonly WALK_CYCLE: number[] = [1, 0, 2, 0];
    private static readonly WALK_FRAME_MS: number = 230; //шаг к нам/от нас/наискось (листы из 3D): 150 — ноги мельтешили
    private static readonly WALK_FRAME_MS_SIDE: number = 230; //шаг вбок шире — кадры медленнее, чтобы ноги не мельтешили

    /** Листы из 3D-рендера (к нам, вниз/вверх наискось, от нас): [стоит, 8 кадров шага] — цикл = 2 шага,
     *  покачивание корпуса уже в кадрах (scripts/blender_walk.py, scripts/sheet_from_renders.py) */
    private static readonly SHEET3D_FRAMES: number = 9;
    private static readonly WALK3D_CYCLE: number[] = [1, 2, 3, 4, 5, 6, 7, 8];
    /** Ячейка ниже ног «стоит» на столько px листа: нога, вынесенная к камере, рисуется ниже линии ног */
    private static readonly FOOT_PAD: Map<HTMLImageElement, number> = new Map();

    static readonly ACTION_FRAMES: number = 2; //листы действий: [замах/тянется, удар/взял]
    static readonly DEATH_FRAMES: number = 3; //гибель: [шатается, падает, лежит]
    /** Число кадров листов, у которых оно не стандартное (SHEET_FRAMES) */
    private static readonly FRAMES: Map<HTMLImageElement, number> = new Map();

    /** Сколько кадров в листе */
    static sheetFrames(img: HTMLImageElement): number {
        return Villager.FRAMES.get(img) ?? Villager.SHEET_FRAMES;
    }

    /** Картинка гибели (вид слева) для тела погибшего жителя */
    static get deathImage(): HTMLImageElement {
        return images.actDeath;
    }

    /** Лист действия по 5 ракурсам под текущее направление взгляда */
    private directionalSprite(sheets: DirectionalSheets, frame: number): SheetSprite {
        switch (this.faceSector) {
            case 0: return { img: sheets.left, frame, flip: -1 };
            case 1: return { img: sheets.frontLeft, frame, flip: -1 };
            case 2: return { img: sheets.front, frame, flip: 1 };
            case 3: return { img: sheets.frontLeft, frame, flip: 1 };
            case 4: return { img: sheets.left, frame, flip: 1 };
            case 5: return { img: sheets.backLeft, frame, flip: 1 };
            case 6: return { img: sheets.back, frame, flip: 1 };
            default: return { img: sheets.backLeft, frame, flip: -1 };
        }
    }

    /** Бой мечом по доле удара t (0..1): во всех ракурсах выпад из 3 кадров [стойка, полувыпад, рука вытянута и меч поднят] */
    private swordSprite(t: number): SheetSprite {
        const sprite = this.directionalSprite(swordImages, 0);
        if (sprite.img === swordImages.frontLeft) {
            sprite.flip = -sprite.flip; //лист выпада нарисован лицом вниз-вправо, а не влево
        }
        //выпад: стойка → полувыпад → рука вытянута, меч опускается сразу в стойку (без среднего кадра)
        sprite.frame = Villager.sheetFrames(sprite.img) === Villager.SWORD_LUNGE_FRAMES
            ? Villager.repairFrame(t)
            : t < Villager.SWING_WINDUP ? 0 : 1;
        return sprite;
    }

    /** Лист действия, нарисованного только видом слева: житель стоит к цели боком */
    private sideSprite(img: HTMLImageElement, frame: number): SheetSprite {
        return { img, frame, flip: this.isFacingRight ? -1 : 1 };
    }

    static readonly GATHER_FRAMES: number = 4; //сбор: [тянется, достал, несёт, взял]
    static readonly SWORD_LUNGE_FRAMES: number = 3; //бой мечом: [стойка, полувыпад, рука и меч вбок]
    static readonly REPAIR_FRAMES: number = 3; //починка: [замах, молоток на середине, удар]
    static readonly BUTCHER_FRAMES: number = 3; //разделка: [нож вперёд, середина, нож на себя] — аккуратно режет у земли
    private static readonly BUTCHER_CYCLE: number[] = [0, 1, 2, 1]; //нож ходит туда-обратно
    private static readonly BUTCHER_FRAME_MS: number = 170;
    // кончик ножа в кадрах act_butcher (лицом влево): ~62 px перед ногами и ~22 px выше них (при HEIGHT)
    private static readonly BUTCHER_KNIFE_DX: number = 62;
    private static readonly BUTCHER_KNIFE_DY: number = 22;

    /** Кадр разделки по времени: нож вперёд и обратно на себя */
    private static butcherFrame(ms: number): number {
        const cycle = Villager.BUTCHER_CYCLE;
        return cycle[Math.floor(ms / Villager.BUTCHER_FRAME_MS) % cycle.length];
    }

    /** Кадр починки по доле удара t (0..1): замах, середина, удар */
    private static repairFrame(t: number): number {
        return t < Villager.SWING_WINDUP - 0.2 ? 0 : t < Villager.SWING_WINDUP ? 1 : 2;
    }

    /** Кадр сбора по доле движения t (0..1) */
    private static pickFrame(t: number): number {
        return Math.min(Villager.GATHER_FRAMES - 1, Math.floor(t * Villager.GATHER_FRAMES));
    }

    /** Лук: натянул тетиву (aiming) или выстрелил. 8 направлений по 45° (границы через 22.5°):
     *  вбок — act_bow_right (целится вправо, влево — зеркало), вниз/вверх — act_bow_front/back,
     *  наискось — act_bow_down/up (целятся вправо, влево — зеркало) */
    private bowSprite(isAiming: boolean): SheetSprite {
        const frame = isAiming ? 0 : 1;
        const ax = Math.abs(this._faceX);
        const ay = Math.abs(this._faceY);
        const t = 0.414; //tg 22.5°
        if (ay <= ax * t) {
            return { img: images.actBowRight, frame, flip: this._faceX > 0 ? 1 : -1 };
        }
        if (ax <= ay * t) {
            return { img: this._faceY > 0 ? images.actBowFront : images.actBowBack, frame, flip: 1 };
        }
        return { img: this._faceY < 0 ? images.actBowUp : images.actBowDown, frame, flip: this._faceX >= 0 ? 1 : -1 };
    }

    /** Картинка текущего действия (рубка, сбор, починка, лук, бой топором) или null — тогда ходьба/стоит */
    private get actionSprite(): SheetSprite | null {
        if (this.sandboxAction && this._task.kind === 'idle') {
            return this.sandboxSprite;
        }
        const task = this._task;
        const swing = this._actionMs / Villager.SWING_MS < Villager.SWING_WINDUP ? 0 : 1; //замах, потом удар
        if (task.kind === 'chop' && task.phase === 'chop') {
            return this.sideSprite(task.tree instanceof Rock ? images.actMine : images.actChop, swing);
        }
        if (task.kind === 'repair' && task.phase === 'fix') {
            return this.sideSprite(images.actRepair, Villager.repairFrame(this._actionMs / Villager.SWING_MS));
        }
        if (task.kind === 'gather' && task.phase === 'gather') {
            const frame = Villager.pickFrame(this._actionMs / Villager.PICK_MS);
            return this.sideSprite(task.source instanceof FruitTree ? images.actApple : images.actBush, frame);
        }
        if (task.kind === 'hunt' && task.phase === 'butcher') {
            return this.sideSprite(images.actButcher, Villager.butcherFrame(this._actionMs));
        }
        if (task.kind === 'hunt' && task.phase === 'melee' && this._isMeleeReady) {
            return this.swordSprite(this._actionMs / Villager.SWING_MS);
        }
        if (task.kind === 'hunt' && task.phase === 'aim') {
            return this.bowSprite(this._isAiming); //натянул тетиву / выстрелил
        }
        if (task.kind === 'tower' && task.phase === 'up' && task.target) {
            return this.bowSprite(this._isAiming); //стреляет с вышки
        }
        return null;
    }

    /** Тело погибшего жителя: доигрывает падение и лежит (см. VillagerCorpse) */
    makeCorpse(): VillagerCorpse {
        return new VillagerCorpse(this.footX, this.footY, this.isFacingRight ? -1 : 1, this.height);
    }

    private walkCycle(img: HTMLImageElement): number[] {
        return Villager.sheetFrames(img) === Villager.SHEET3D_FRAMES ? Villager.WALK3D_CYCLE : Villager.WALK_CYCLE;
    }

    /** Длительность одного шага (полцикла: от «стоит» через шаг обратно к «стоит») под текущий ракурс */
    protected get walkStepMs(): number {
        const sector = this.faceSector;
        return (sector === 0 || sector === 4 ? Villager.WALK_FRAME_MS_SIDE : Villager.WALK_FRAME_MS) * 2;
    }

    protected static readonly GLOW_PAD: number = 16; //запас по краям под свечение (px исходной картинки)
    private static readonly _glowCache: Map<HTMLImageElement, HTMLCanvasElement> = new Map();

    /** Картинка выделенного жителя: светлее и с жёлтым контуром. Фильтр дорогой, поэтому рисуем один раз. */
    protected static getGlowImage(img: HTMLImageElement): HTMLCanvasElement {
        let canvas = Villager._glowCache.get(img);
        if (!canvas) {
            // каждый кадр листа — в своей ячейке с запасом pad со всех сторон
            const pad = Villager.GLOW_PAD;
            const frames = Villager.sheetFrames(img);
            const fw = img.width / frames;
            canvas = document.createElement('canvas');
            canvas.width = (fw + pad * 2) * frames;
            canvas.height = img.height + pad * 2;
            const c = canvas.getContext('2d');
            if (c) {
                c.filter = 'brightness(1.25) drop-shadow(0 0 4px rgba(255, 235, 120, 1)) drop-shadow(0 0 4px rgba(255, 235, 120, 0.8))';
                for (let i = 0; i < frames; i++) {
                    c.drawImage(img, fw * i, 0, fw, img.height, (fw + pad * 2) * i + pad, pad, fw, img.height);
                }
            }
            Villager._glowCache.set(img, canvas);
        }
        return canvas;
    }

    /** Направление взгляда: 0 вправо, 1 вниз-вправо, 2 к нам, 3 вниз-влево, 4 влево, 5 вверх-влево, 6 спиной, 7 вверх-вправо */
    private get faceSector(): number {
        const sector = Math.round(Math.atan2(this._faceY, this._faceX) / (Math.PI / 4));
        return (sector + 8) % 8;
    }

    private get isBackView(): boolean {
        const sector = this.faceSector;
        return sector >= 5 && sector <= 7;
    }

    /** Картинка под направление; flip = -1 — отразить по горизонтали */
    private get sprite(): { img: HTMLImageElement; flip: number } {
        switch (this.faceSector) {
            case 0: return { img: images.left, flip: -1 };
            case 1: return { img: images.frontLeft, flip: -1 };
            case 2: return { img: images.front, flip: 1 };
            case 3: return { img: images.frontLeft, flip: 1 };
            case 4: return { img: images.left, flip: 1 };
            case 5: return { img: images.backLeft, flip: 1 };
            case 6: return { img: images.back, flip: 1 };
            default: return { img: images.backLeft, flip: -1 };
        }
    }

    private get isFacingRight(): boolean {
        return this._faceX > 0;
    }

    /** Откуда вылетает стрела */
    protected get bowPoint(): { x: number; y: number } {
        const len = Math.hypot(this._faceX, this._faceY) || 1;
        const dx = this._faceX / len;
        const dy = this._faceY / len;
        //у лука на вытянутой руке: вбок дальше от тела, к нам — ниже груди, от нас — над головой
        return { x: this.footX + dx * this.width * 0.4, y: this.footY - this.height * (0.6 - dy * 0.15) };
    }

    draw(drawsDiffMs: number): void {
        const action = this.actionSprite;
        const { img, flip } = action ?? this.sprite;
        if (!img.complete || img.width <= 0) {
            return;
        }
        const ctx = Draw.ctx;
        // лист рисуется в своём размере (1 px картинки = 1 px мира при HEIGHT): ракурсы собраны одним масштабом,
        // вид «к нам» ниже остальных — растягивать его до общей высоты нельзя
        const h = img.height * this.height / Villager.HEIGHT;
        const fw = img.width / Villager.sheetFrames(img);
        const w = h * fw / img.height; //у ракурсов разная ширина
        const stepMs = this.walkStepMs;
        const cycle = this.walkCycle(img);
        const frameMs = stepMs * 2 / cycle.length; //цикл = 2 шага, темп шага одинаковый при любом числе кадров
        const frame = action
            ? action.frame
            : this._isMoving ? cycle[Math.floor(this._walkMs / frameMs) % cycle.length] : 0;
        // покачивание при ходьбе (позы действий нарисованы в кадрах)
        let bob = 0;
        const scaleY = 1;
        const is3D = !action && Villager.sheetFrames(img) === Villager.SHEET3D_FRAMES;
        if (this._isMoving && !action && !is3D) {
            bob = -Math.abs(Math.sin((this._walkMs - stepMs / 4) / stepMs * Math.PI)) * h * 0.015;
        }

        const carryBehind = this.isBackView;

        if (this.isSelected && !this.isDead) {
            Villager.drawSelectionRing(this.footX, this.footY, this.width * 0.42);
        }
        if (this._carry && carryBehind) {
            this.drawCarry(bob);
        }

        const isClipped = this.clipToTower();
        ctx.save();
        const footPad = (Villager.FOOT_PAD.get(img) ?? 0) * h / img.height; //у листов действий отступ есть только у меча (клинок ниже ног)
        ctx.translate(this.footX, this.footY + bob + footPad);
        ctx.scale(flip, scaleY);
        if (this.isSelected) {
            // выделенный житель светлее и обведён светящимся контуром (картинка готовится один раз)
            const glow = Villager.getGlowImage(img);
            const srcPad = Villager.GLOW_PAD;
            const cellW = fw + srcPad * 2;
            const pad = srcPad / img.height * h;
            ctx.drawImage(glow, cellW * frame, 0, cellW, glow.height, -w / 2 - pad, -h - pad, w + pad * 2, h + pad * 2);
        }
        else {
            ctx.drawImage(img, fw * frame, 0, fw, img.height, -w / 2, -h, w, h);
        }
        ctx.restore();
        if (isClipped) {
            ctx.restore();
        }
        this.updateHitRect(img, fw, frame, w, h, flip, scaleY, bob + footPad);

        if (this._carry && !carryBehind) {
            this.drawCarry(bob);
        }
        if (this.isIdle && !this.isDead) {
            this.drawZzz();
        }
        this.drawHealth();
    }

    /** На вышке: обрезать рисунок по верхнему краю перил (ноги за перилами). true — сделан ctx.save() */
    private clipToTower(): boolean {
        const t = this._task;
        if (!this._towerBase || t.kind !== 'tower') {
            return false;
        }
        const line = t.building.towerParapet;
        if (line.length < 2) {
            return false;
        }
        const ctx = Draw.ctx;
        const top = this.footY - this.height * 3;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(line[0].x, top);
        line.forEach(p => ctx.lineTo(p.x, p.y));
        ctx.lineTo(line[line.length - 1].x, top);
        ctx.closePath();
        ctx.clip();
        return true;
    }

    /** Zzz над головой простаивающего жителя: буквы по очереди уплывают вверх и гаснут */
    private drawZzz(): void {
        const ctx = Draw.ctx;
        const size = this.height * 0.11;
        const unit = size / 10;
        const startX = this.footX + this.width * 0.2;
        const startY = this.y + this.height * 0.08;
        const now = GameClock.now;
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (let i = 0; i < Villager.ZZZ_LETTERS; i++) {
            const phase = ((now / Villager.ZZZ_PERIOD_MS) + i / Villager.ZZZ_LETTERS) % 1;
            const alpha = phase < 0.15 ? phase / 0.15 : phase < 0.75 ? 1 : (1 - phase) / 0.25;
            const scale = 0.6 + phase * 0.65;
            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.translate(startX + phase * size, startY - phase * size * 2.4);
            ctx.scale(scale * unit, scale * unit);
            ctx.beginPath();
            ctx.moveTo(1.5, 1.5);
            ctx.lineTo(8.5, 1.5);
            ctx.lineTo(1.5, 8.5);
            ctx.lineTo(8.5, 8.5);
            ctx.strokeStyle = 'rgba(20, 12, 4, 0.9)';
            ctx.lineWidth = 3.2;
            ctx.stroke();
            ctx.strokeStyle = '#f4f1e4';
            ctx.lineWidth = 1.6;
            ctx.stroke();
            ctx.restore();
        }
        ctx.restore();
    }

    /** Точка приказа «идти» (null — житель никуда не идёт по приказу) */
    private get walkTarget(): Point | null {
        return this._task.kind === 'walk' ? { x: this._task.x, y: this._task.y } : null;
    }

    /**
     * Путь до цели пунктиром (рисуется под объектами, только у выделенного жителя):
     * при приказе «идти» — с кругляшом в точке приказа, при работе/охоте/доставке — пока житель идёт к цели.
     */
    drawWalkGround(timeMs: number): void {
        const target = this.walkTarget;
        if (!this.isSelected || (!target && !this._isHeading)) {
            return;
        }
        const ctx = Draw.ctx;
        const lineScale = 1 / Math.max(0.3, Camera.zoom); //линия не становится тоньше пикселя при отдалении
        ctx.save();

        // путь: ноги → промежуточные точки → конец пути (если до цели не дойти — ближайшая свободная точка)
        if (!this._gaveUp && (target || this._isHeading)) {
            const points: Point[] = [{ x: this.footX, y: this.footY }, ...this._path];
            const last = points[points.length - 1];
            if (Math.hypot(last.x - this._pathEndX, last.y - this._pathEndY) > 1) {
                points.push({ x: this._pathEndX, y: this._pathEndY });
            }
            Villager.drawDashedRoute(timeMs, points);

            if (!target) {
                // цель задачи (дерево, куст, добыча, склад): маленькая точка в конце пути
                const end = points[points.length - 1];
                ctx.beginPath();
                ctx.ellipse(end.x, end.y, 7 * lineScale, 7 * lineScale * 0.45, 0, 0, Math.PI * 2);
                ctx.fillStyle = 'rgba(255, 236, 150, 0.95)';
                ctx.fill();
                ctx.lineWidth = 2 * lineScale;
                ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
                ctx.stroke();
            }
        }
        ctx.restore();
        if (target) {
            Villager.drawTargetMarker(timeMs, target);
        }
    }

    /** Пунктир маршрута (общий для жителей и домашних волков); рисовать под объектами */
    static drawDashedRoute(timeMs: number, points: Point[]): void {
        if (points.length < 2) {
            return;
        }
        const ctx = Draw.ctx;
        const lineScale = 1 / Math.max(0.3, Camera.zoom); //линия не становится тоньше пикселя при отдалении
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(points[0].x, points[0].y);
        points.slice(1).forEach(p => ctx.lineTo(p.x, p.y));
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.setLineDash([14 * lineScale, 12 * lineScale]);
        ctx.lineDashOffset = -timeMs * 0.04 * lineScale; //штрихи «бегут» к цели
        ctx.lineWidth = 5 * lineScale;
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
        ctx.stroke();
        ctx.lineWidth = 3 * lineScale;
        ctx.strokeStyle = 'rgba(255, 236, 150, 0.9)';
        ctx.stroke();
        ctx.restore();
    }

    /** Пульсирующий кругляш точки приказа на земле (общий для жителей и домашних волков) */
    /** Жёлтое кольцо под выделенным юнитом (жители, домашний волк): центр (x, y), полуось rx */
    static drawSelectionRing(x: number, y: number, rx: number): void {
        const ctx = Draw.ctx;
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(x, y, rx, rx * 0.35, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 230, 140, 0.18)';
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(255, 230, 140, 0.95)';
        ctx.stroke();
        ctx.restore();
    }

    static drawTargetMarker(timeMs: number, target: Point): void {
        const ctx = Draw.ctx;
        const lineScale = 1 / Math.max(0.3, Camera.zoom);
        ctx.save();
        const pulse = (Math.sin(timeMs / 250) + 1) / 2;
        const rx = Villager.MARKER_RX * (0.85 + pulse * 0.15);
        ctx.beginPath();
        ctx.ellipse(target.x, target.y, rx, rx * 0.45, 0, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 216, 74, ${0.18 + pulse * 0.12})`;
        ctx.fill();
        ctx.lineWidth = 3 * lineScale;
        ctx.strokeStyle = 'rgba(217, 165, 20, 0.95)';
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(target.x, target.y, rx * 0.35, rx * 0.35 * 0.45, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 216, 74, 0.95)';
        ctx.fill();
        ctx.restore();
    }

    /** Подпрыгивающая стрелка вниз над точкой приказа (рисуется поверх объектов, только у выделенного жителя) */
    drawWalkArrow(timeMs: number): void {
        const target = this.walkTarget;
        if (!this.isSelected || !target) {
            return;
        }
        Villager.drawTargetArrow(timeMs, target);
    }

    /** Подпрыгивающая стрелка вниз над точкой приказа (общая для жителей и домашних волков) */
    static drawTargetArrow(timeMs: number, target: Point): void {
        const ctx = Draw.ctx;
        const bounce = (Math.sin(timeMs / 300) + 1) / 2 * 10; //плавное покачивание вверх-вниз
        const x = target.x;
        const tipY = target.y - 14 - bounce;
        const w = 34; //ширина наконечника
        const headH = 30;
        const notch = 8; //вырез у основания наконечника — острая «стрела», а не мультяшный треугольник
        const shaftW = 9;
        const shaftH = 34;
        const outline = (): void => {
            ctx.beginPath();
            ctx.moveTo(x, tipY);
            ctx.lineTo(x - w / 2, tipY - headH);
            ctx.lineTo(x - shaftW / 2, tipY - headH + notch);
            ctx.lineTo(x - shaftW / 2, tipY - headH - shaftH);
            ctx.lineTo(x + shaftW / 2, tipY - headH - shaftH);
            ctx.lineTo(x + shaftW / 2, tipY - headH + notch);
            ctx.lineTo(x + w / 2, tipY - headH);
            ctx.closePath();
        };
        ctx.save();
        ctx.lineJoin = 'miter';
        // тень
        ctx.save();
        ctx.translate(3, 3);
        outline();
        ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
        ctx.fill();
        ctx.restore();
        // объём: левая грань светлее, правая темнее
        outline();
        ctx.save();
        ctx.clip();
        ctx.fillStyle = '#ffd84a';
        ctx.fillRect(x - w, tipY - headH - shaftH - 2, w, headH + shaftH + 4);
        ctx.fillStyle = '#d9a514';
        ctx.fillRect(x, tipY - headH - shaftH - 2, w, headH + shaftH + 4);
        ctx.restore();
        outline();
        ctx.lineWidth = 2 / Math.max(0.3, Camera.zoom);
        ctx.strokeStyle = '#5a3d00';
        ctx.stroke();
        ctx.restore();
    }

    protected drawHealth(): void {
        if (this.health >= this.maxHealth || this.health <= 0) {
            return;
        }
        const w = this.width * 0.6;
        Draw.drawHealth(this.footX - w / 2, this.y - 4, w, this.maxHealth, this.health, 'red', 'orange', 'black');
    }

    /** Ширина одной иконки груза (px мира) */
    private carrySize(carry: Carry): number {
        return carry.kind === 'wood' ? this.width * 0.95 : carry.kind === 'stone' ? this.width * 0.4 : this.width * (carry.icon === Cursor.meat ? 0.6 : 0.3);
    }

    /** Груз в руках */
    private drawCarry(bob: number): void {
        const carry = this._carry;
        if (!carry || !carry.icon.complete || carry.icon.width <= 0) {
            return;
        }
        const ctx = Draw.ctx;
        const cx = this.footX;
        // при ходьбе вверх и вверх наискось ноша за спиной: поднимаем её к голове, иначе тело её закрывает
        const cy = this.footY - this.height * (this.isBackView ? Villager.CARRY_BACK_HEIGHT : Villager.CARRY_HEIGHT) + bob;
        const size = this.carrySize(carry);
        const ih = size / carry.icon.width * carry.icon.height;
        for (let i = 0; i < carry.count; i++) {
            const ox = (i - (carry.count - 1) / 2) * size * 0.7;
            const oy = i === 1 ? -ih * 0.5 : 0;
            ctx.drawImage(carry.icon, cx + ox - size / 2, cy + oy - ih / 2, size, ih);
        }
    }

}


/**
 * Тело погибшего жителя: доигрывает падение (шатается, падает), минуту лежит на земле, потом плавно исчезает.
 * С телом ничего сделать нельзя: оно не выделяется и не кликается.
 * Отдельно от Units.villagers: по списку жителей ходят волки, пауки, расчёт жилья и сохранение.
 */
export class VillagerCorpse {
    static readonly STAGGER_MS: number = 260; //кадр «шатается»
    static readonly FALL_MS: number = 320; //кадр «падает»
    static readonly LIE_MS: number = 30000; //лежит 30 с, потом исчезает
    static readonly FADE_MS: number = 2500; //плавно исчезает в конце лежания

    private _ms: number = 0;

    constructor(readonly footX: number, readonly footY: number, private readonly flip: number, private readonly height: number) {}

    get isDone(): boolean {
        return this._ms >= VillagerCorpse.STAGGER_MS + VillagerCorpse.FALL_MS + VillagerCorpse.LIE_MS;
    }

    logic(drawsDiffMs: number): void {
        this._ms += drawsDiffMs;
    }

    draw(): void {
        const img = Villager.deathImage;
        if (!img.complete || img.width <= 0) {
            return;
        }
        const frames = Villager.sheetFrames(img);
        const frame = this._ms < VillagerCorpse.STAGGER_MS ? 0 : this._ms < VillagerCorpse.STAGGER_MS + VillagerCorpse.FALL_MS ? 1 : 2;
        const left = VillagerCorpse.STAGGER_MS + VillagerCorpse.FALL_MS + VillagerCorpse.LIE_MS - this._ms;
        const alpha = Math.max(0, Math.min(1, left / VillagerCorpse.FADE_MS));
        const h = img.height * this.height / Villager.HEIGHT;
        const fw = img.width / frames;
        const w = h * fw / img.height;
        const ctx = Draw.ctx;
        ctx.save();
        ctx.globalAlpha *= alpha;
        ctx.translate(this.footX, this.footY);
        ctx.scale(this.flip, 1);
        ctx.drawImage(img, fw * frame, 0, fw, img.height, -w / 2, -h, w, h);
        ctx.restore();
    }
}
