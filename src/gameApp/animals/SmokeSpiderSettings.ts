/**
 * Настройки монстра «Дымный паук» (SmokeSpider) и его появления ночью (SmokeSpiders).
 */
export class SmokeSpiderSettings {
    // ---------- появление ----------
    /** Как часто появляется новый паук ночью, мс (по одному, пока не набрано нужное количество) */
    static readonly SPAWN_INTERVAL_MS: number = 4000;
    /**
     * Частота распределения: сколько пауков на 100 px² видимой области мира.
     * 1 — один на 100 px², 0.1 — один на 1000 px², 0.0004 — один на 250 000 px² (≈ 500×500 px).
     * Нужное количество = SPAWN_DENSITY × площадь экрана в мире / 100 (не больше MAX_COUNT).
     * TODO: множитель от расстояния до начальной точки — чем дальше, тем чаще и плотнее.
     */
    static readonly SPAWN_DENSITY: number = 0.0004;
    /** Предел одновременно живущих ночных пауков */
    static readonly MAX_COUNT: number = 30;
    /** Пауки появляются за краем экрана на таком расстоянии, px мира */
    static readonly SPAWN_MARGIN_PX: number = 120;

    // ---------- поведение ----------
    /** Скорость блуждания, px/с (ходит без остановки) */
    static readonly WANDER_SPEED: number = 140;
    /** Блуждание: новое направление не дальше этого угла от прошлого движения, градусы (90 — сектор 180° вперёд, назад не разворачивается) */
    static readonly WANDER_MAX_TURN_DEG: number = 90;
    /** Блуждая, тянется к строениям и юнитам игрока в этом радиусе, px */
    static readonly ATTRACT_RADIUS: number = 1500;
    /** Вероятность повернуть к ближайшему строению/юниту вплотную; к краю ATTRACT_RADIUS падает до 0 */
    static readonly ATTRACT_MAX_CHANCE: number = 0.9;
    /** Скорость, когда бежит к цели, px/с */
    static readonly CHASE_SPEED: number = 210;
    /** Видит живых существ и строения в этом радиусе, px */
    static readonly VISION_RADIUS: number = 380;
    /** Достаёт до цели, если центр паука ближе, px */
    static readonly ATTACK_RANGE: number = 60;
    /** Урон по жителю или животному за удар */
    static readonly CREATURE_DAMAGE: number = 2;
    /** Урон по строению за удар (прочность строения — Building.HEALTH_MAX) */
    static readonly BUILDING_DAMAGE: number = 2;
    /** Пауза между ударами, мс (после анимации удара) */
    static readonly ATTACK_PAUSE_MS: number = 250;
    /** Рассвет: ночные пауки получают постоянный урон и гибнут к этой доле рассвета (1 — ровно к началу дня) */
    static readonly DAWN_DEATH_SHARE: number = 0.9;
    /** Ударов топором/стрелой до гибели — здоровье */
    static readonly HEALTH: number = 6;
}
