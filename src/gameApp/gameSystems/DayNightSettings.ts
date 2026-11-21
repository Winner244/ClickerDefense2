/**
 * Настройки цикла дня и ночи: продолжительность каждой фазы, мс.
 * Цикл идёт по кругу: день → закат → ночь → рассвет.
 * Закат и рассвет — плавное потемнение и посветление, полная темнота длится NIGHT_MS.
 */
export class DayNightSettings {
    /** День */
    static readonly DAY_MS: number = 10 * 60 * 1000;
    /** Закат: свет плавно гаснет */
    static readonly DUSK_MS: number = 20 * 1000;
    /** Ночь: полная темнота */
    static readonly NIGHT_MS: number = 80 * 1000;
    /** Рассвет: свет плавно возвращается */
    static readonly DAWN_MS: number = 20 * 1000;
}
