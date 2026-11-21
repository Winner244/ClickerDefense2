export type DayPhase = 'day' | 'dusk' | 'night' | 'dawn';

/**
 * Общее состояние дня и ночи без зависимостей (чтобы любые системы могли читать его без циклических импортов).
 * Фазу пишет Lighting, читают животные и т.п.
 */
export class DayNight {
    static phase: DayPhase = 'day';
    /** 0 — день, 1 — глубокая ночь */
    static nightness: number = 0;
    /** Идёт цикл (игра); false — ручной режим (песочница), позиция в цикле не значима */
    static isCycle: boolean = true;
    /** Позиция в цикле: 0..dayMs — день, dayMs..dayMs+nightMs — ночь */
    static cycleMs: number = 0;
    static dayMs: number = 1;
    static nightMs: number = 1;

    /** Темнеет или уже ночь — животные прячутся */
    static get isNight(): boolean {
        return DayNight.phase === 'dusk' || DayNight.phase === 'night';
    }

    /** Дополнительная прозрачность объектов (плавное исчезновение/появление), 0..1; нет записи — 1 */
    static readonly fadeAlpha: WeakMap<object, number> = new WeakMap();
}
