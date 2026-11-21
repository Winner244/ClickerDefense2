/** Игровое время (мс): идёт только когда идёт мир — стоит на паузе (пробел, меню) и в паузе песочницы */
export class GameClock {
    static now: number = 0;

    static advance(drawsDiffMs: number): void {
        GameClock.now += drawsDiffMs;
    }
}
