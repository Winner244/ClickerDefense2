import HealerImage from '../../../assets/img/units/heroes/healer.png';
import BerserkerImage from '../../../assets/img/units/heroes/berserker.png';
import WizardImage from '../../../assets/img/units/heroes/wizard.png';
import PaladinImage from '../../../assets/img/units/heroes/paladin.png';
import ArcherImage from '../../../assets/img/units/heroes/archer.png';
import DwarfImage from '../../../assets/img/units/heroes/dwarf.png';
import SeraphimImage from '../../../assets/img/units/heroes/seraphim.png';
import DarkElfImage from '../../../assets/img/units/heroes/darkElf.png';

export type HeroType = 'healer' | 'berserker' | 'wizard' | 'paladin' | 'archer' | 'dwarf' | 'seraphim' | 'darkElf';

/** Прокачиваемые характеристики: атака, здоровье, скорость и до трёх умений (у целителя и волшебника) */
export type HeroStat = 'attack' | 'health' | 'speed' | 'skill1' | 'skill2' | 'skill3';

export type HeroLevels = Record<HeroStat, number>;

/** Чем атакует издалека */
export type HeroShot = 'arrow' | 'bullet' | 'meteor' | null;

export type HeroDef = {
    type: HeroType;
    image: string;
    health: number; //здоровье на 0 уровне
    speed: number; //скорость ходьбы (px/с)
    meleeDamage: number; //урон за удар (0 — нет ближнего боя)
    swingMs: number; //удар в ближнем бою
    rangedDamage: number; //урон выстрела (0 — нет дальнего боя)
    aimMs: number; //подготовка выстрела
    shotPauseMs?: number; //пауза после выстрела (по умолчанию как у жителя)
    arrowSpeed?: number; //скорость стрел (по умолчанию как у жителя)
    shootRange: number;
    shot: HeroShot;
    defense: number; //доля снижения получаемого урона (доспехи)
    /** Навершие посоха / откуда вылетает выстрел: доли ширины и высоты картинки от левого верхнего угла */
    tip: [number, number];
    /** Умения, которые прокачиваются (ключи — для подписей в локали) */
    skills: HeroStat[];
};

/** Все герои: характеристики на 0 уровне. Урон монстров: паук 2, волк 2 за укус; здоровье паука 6, волка 5 */
export const HERO_DEFS: Record<HeroType, HeroDef> = {
    healer: {
        type: 'healer', tip: [0.93, 0.08], image: HealerImage, health: 7.5, speed: 140,
        meleeDamage: 0, swingMs: 700, rangedDamage: 0, aimMs: 0, shootRange: 0, shot: null, defense: 0,
        skills: ['skill1', 'skill2', 'skill3'], //лечение, массовое лечение, благословения (бафы)
    },
    berserker: {
        type: 'berserker', tip: [0.2, 0.15], image: BerserkerImage, health: 75, speed: 350,
        meleeDamage: 3.2, swingMs: 850, rangedDamage: 0, aimMs: 0, shootRange: 0, shot: null, defense: 0.1,
        skills: [],
    },
    wizard: {
        type: 'wizard', tip: [0.1, 0.07], image: WizardImage, health: 6.5, speed: 135,
        meleeDamage: 0, swingMs: 700, rangedDamage: 2.5, aimMs: 900, shootRange: 480, shot: 'meteor', defense: 0,
        skills: ['skill1', 'skill2'], //метеор (обычная атака: летит из посоха, взрыв по площади), молния
    },
    paladin: {
        type: 'paladin', tip: [0.8, 0.4], image: PaladinImage, health: 237.5, speed: 130,
        meleeDamage: 2.2, swingMs: 750, rangedDamage: 0, aimMs: 0, shootRange: 0, shot: null, defense: 0.35,
        skills: [],
    },
    archer: {
        type: 'archer', tip: [0.15, 0.4], image: ArcherImage, health: 22.5, speed: 365,
        meleeDamage: 0, swingMs: 700, rangedDamage: 2, aimMs: 300, shotPauseMs: 175, arrowSpeed: 2200, shootRange: 650, shot: 'arrow', defense: 0,
        skills: [],
    },
    dwarf: {
        type: 'dwarf', tip: [0.12, 0.05], image: DwarfImage, health: 175, speed: 120,
        meleeDamage: 2.5, swingMs: 850, rangedDamage: 3.2, aimMs: 1200, shootRange: 440, shot: 'bullet', defense: 0.2,
        skills: [],
    },
    seraphim: {
        type: 'seraphim', tip: [0.8, 0.5], image: SeraphimImage, health: 30, speed: 410,
        meleeDamage: 1.4, swingMs: 420, rangedDamage: 0, aimMs: 0, shootRange: 0, shot: null, defense: 0.1,
        skills: [],
    },
    darkElf: {
        type: 'darkElf', tip: [0.8, 0.5], image: DarkElfImage, health: 27.5, speed: 380,
        meleeDamage: 2, swingMs: 600, rangedDamage: 0, aimMs: 0, shootRange: 0, shot: null, defense: 0.05,
        skills: ['skill1'], //телепорт за спину с двойным уроном
    },
};

export const HERO_TYPES: HeroType[] = ['healer', 'berserker', 'wizard', 'paladin', 'archer', 'dwarf', 'seraphim', 'darkElf'];

/** Прибавка за уровень (доля от значения на 0 уровне) */
export const HERO_LEVEL_BONUS: Record<HeroStat, number> = {
    attack: 0.15,
    health: 0.15,
    speed: 0.06,
    skill1: 0.2,
    skill2: 0.2,
    skill3: 0.2,
};

export const HERO_MAX_LEVEL: number = 20;

/** Стоимость следующего уровня характеристики в опыте */
export function heroLevelCost(level: number): number {
    return 20 + level * 15;
}

export function emptyLevels(): HeroLevels {
    return { attack: 0, health: 0, speed: 0, skill1: 0, skill2: 0, skill3: 0 };
}

/** Какие характеристики героя можно прокачивать */
export function heroStats(def: HeroDef): HeroStat[] {
    const base: HeroStat[] = ['health', 'speed'];
    if ((def.meleeDamage > 0 || def.rangedDamage > 0) && def.type !== 'wizard') { //у волшебника атаку усиливает умение «Метеор»
        base.unshift('attack');
    }
    return [...base, ...def.skills];
}
