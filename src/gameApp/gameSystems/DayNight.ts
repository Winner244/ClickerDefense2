export type DayPhase = 'day' | 'dusk' | 'night' | 'dawn';

/**
 * Общее состояние дня и ночи без зависимостей (чтобы любые системы могли читать его без циклических импортов).
 * Фазу пишет Lighting, читают животные и т.п.
 */
export class DayNight {
    static phase: DayPhase = 'day';

    /** Темнеет или уже ночь — животные прячутся */
    static get isNight(): boolean {
        return DayNight.phase === 'dusk' || DayNight.phase === 'night';
    }

    /** Дополнительная прозрачность объектов (плавное исчезновение/появление), 0..1; нет записи — 1 */
    static readonly fadeAlpha: WeakMap<object, number> = new WeakMap();
}
