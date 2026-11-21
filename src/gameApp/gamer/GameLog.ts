import { Gamer } from './Gamer';

/** Участник события: житель или животное (игрок — null) */
export interface LogActor {
    /** Ключ для локали: Villager, Wolf, TamedWolf, Hare, Deer */
    readonly logKey: string;
    /** На нашей стороне: житель или прирученное животное */
    readonly isOurs: boolean;
}

export type GameLogType = 'kill' | 'tame' | 'starve';

export type GameLogEntry = {
    id: number;
    time: number; //Date.now()
    type: GameLogType;
    actor: string; //кто (ключ; Player — игрок). У голода — тот, кто умер
    victim: string; //кого (ключ)
    isLoss: boolean; //потеря: погиб наш
};

/** Журнал событий справа внизу: кто кого убил (если участвует наша сторона) и кто кого приручил - единичный статичный класс */
export class GameLog {
    static readonly PLAYER_KEY: string = 'Player';
    static readonly MAX_ENTRIES: number = 50;

    static entries: GameLogEntry[] = [];

    private static readonly _listeners: Set<() => void> = new Set();
    private static _nextId: number = 1;

    static subscribe(listener: () => void): () => void {
        GameLog._listeners.add(listener);
        return () => GameLog._listeners.delete(listener);
    }

    /** Участник события из произвольного объекта (житель, животное); не участник (игрок, null) — null */
    static actorOf(obj: object | null): LogActor | null {
        const a = obj as Partial<LogActor> | null;
        return a && typeof a.logKey === 'string' ? a as LogActor : null;
    }

    static clear(): void {
        GameLog.entries = [];
        GameLog.notify();
    }

    /** Убийство; в журнал попадает, только если убийца или жертва — наши (killer null — игрок) */
    static logKill(killer: LogActor | null, victim: LogActor): void {
        const isLoss = victim.isOurs;
        if (!isLoss && killer && !killer.isOurs) {
            return;
        }
        GameLog.add('kill', killer ? killer.logKey : GameLog.PLAYER_KEY, victim.logKey, isLoss);
    }

    /** Житель умер от голода */
    static logStarved(villager: LogActor): void {
        GameLog.add('starve', villager.logKey, villager.logKey, true);
    }

    /** Волка приручили (кормил — житель, null — игрок) */
    static logTame(tamer: LogActor | null, animal: LogActor): void {
        GameLog.add('tame', tamer ? tamer.logKey : GameLog.PLAYER_KEY, animal.logKey, false);
    }

    private static add(type: GameLogType, actor: string, victim: string, isLoss: boolean): void {
        if (Gamer.isFrozen) {
            return; //песочница: мир не настоящий
        }
        GameLog.entries = [...GameLog.entries, { id: GameLog._nextId++, time: Date.now(), type, actor, victim, isLoss }]
            .slice(-GameLog.MAX_ENTRIES);
        GameLog.notify();
    }

    private static notify(): void {
        GameLog._listeners.forEach(l => l());
    }
}
