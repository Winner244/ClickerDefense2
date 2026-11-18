/** Масштаб объектов карты относительно оригинального размера картинки */
export class ObjectScale {
    /** не меньше 10-кратного уменьшения */
    static readonly MIN: number = 0.1;
    /** не больше оригинального размера */
    static readonly MAX: number = 1;

    static clamp(scale: number): number {
        if (!Number.isFinite(scale)) {
            return ObjectScale.MAX;
        }
        return Math.min(ObjectScale.MAX, Math.max(ObjectScale.MIN, scale));
    }
}
