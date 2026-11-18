type TabSyncMessage =
    | { type: 'claim'; id: string } //вкладка стала активной — остальные должны сохраниться и уснуть
    | { type: 'released'; id: string; to: string }; //активная вкладка сохранилась и уснула

/**
 * Синхронизация игры между несколькими открытыми вкладками.
 * Логика идёт только в активной вкладке (видимой и последней получившей фокус/клик), остальные спят:
 * не считают логику и не пишут в localStorage. При переключении на спящую вкладку она забирает
 * у активной сохранение (через BroadcastChannel) и перечитывает всё из localStorage.
 */
export class TabSync {
    private static readonly CHANNEL_NAME = 'ClickerDefense2.tabSync';
    private static readonly LAST_ACTIVE_KEY = 'tabSync_lastActiveId'; //какая вкладка последней писала сохранение
    private static readonly CLAIM_TIMEOUT_MS = 300; //сколько ждём ответа активной вкладки

    static isActive: boolean = true; //спящая вкладка не считает логику и ничего не сохраняет

    private static readonly id: string = Math.random().toString(36).slice(2) + Date.now().toString(36);
    private static channel: BroadcastChannel | null = null;
    private static isInited: boolean = false;
    private static isFirstClaim: boolean = true;
    private static claimTimer: number = 0;
    private static isClaiming: boolean = false;
    private static isReleasedReceived: boolean = false;

    private static onSleep: () => void = () => {};
    private static onWake: () => void = () => {};

    /**
     * @param onSleep сохранить всё в localStorage (вызывается перед засыпанием)
     * @param onWake перечитать всё из localStorage (вызывается, если пока вкладка спала, писала другая)
     */
    static init(onSleep: () => void, onWake: () => void): void {
        TabSync.onSleep = onSleep;
        TabSync.onWake = onWake;
        if (TabSync.isInited) {
            return;
        }
        TabSync.isInited = true;

        if (typeof BroadcastChannel !== 'undefined') {
            TabSync.channel = new BroadcastChannel(TabSync.CHANNEL_NAME);
            TabSync.channel.onmessage = (event: MessageEvent<TabSyncMessage>) => TabSync.onMessage(event.data);
        }

        document.addEventListener('visibilitychange', TabSync.onVisibilityChange);
        window.addEventListener('focus', TabSync.activate);
        window.addEventListener('pointerdown', TabSync.activate, true);
        window.addEventListener('pagehide', TabSync.sleep);

        // до ответа других вкладок новая вкладка ничего не пишет (её данные только что прочитаны)
        TabSync.isActive = false;
        if (document.visibilityState === 'visible') {
            TabSync.activate();
        }
    }

    private static onVisibilityChange(): void {
        if (document.visibilityState === 'visible') {
            TabSync.activate();
        }
        else {
            TabSync.sleep();
        }
    }

    /** Сохранить и уснуть */
    private static sleep(): void {
        TabSync.cancelClaim();
        if (!TabSync.isActive) {
            return;
        }
        TabSync.onSleep();
        TabSync.isActive = false;
    }

    /** Стать активной: дождаться, пока прежняя активная вкладка сохранится, затем перечитать данные */
    private static activate(): void {
        if (TabSync.isActive || TabSync.isClaiming || document.visibilityState !== 'visible') {
            return;
        }
        TabSync.isClaiming = true;
        TabSync.isReleasedReceived = false;
        if (!TabSync.channel) {
            TabSync.finishClaim();
            return;
        }
        TabSync.channel.postMessage({ type: 'claim', id: TabSync.id } as TabSyncMessage);
        TabSync.claimTimer = window.setTimeout(TabSync.finishClaim, TabSync.CLAIM_TIMEOUT_MS);
    }

    private static finishClaim(): void {
        if (!TabSync.isClaiming) {
            return;
        }
        TabSync.cancelClaim();

        const lastActiveId = localStorage.getItem(TabSync.LAST_ACTIVE_KEY);
        // при первом запуске данные уже прочитаны в Game.init — перечитываем, только если активная вкладка их обновила
        const isNeedReload = TabSync.isFirstClaim
            ? TabSync.isReleasedReceived
            : lastActiveId !== TabSync.id;
        TabSync.isFirstClaim = false;

        if (isNeedReload) {
            try {
                TabSync.onWake();
            }
            catch (error) {
                console.error('TabSync.onWake error', error);
            }
        }
        localStorage.setItem(TabSync.LAST_ACTIVE_KEY, TabSync.id);
        TabSync.isActive = true;
    }

    private static cancelClaim(): void {
        TabSync.isClaiming = false;
        if (TabSync.claimTimer) {
            window.clearTimeout(TabSync.claimTimer);
            TabSync.claimTimer = 0;
        }
    }

    private static onMessage(message: TabSyncMessage): void {
        if (!message || message.id === TabSync.id) {
            return;
        }
        switch (message.type) {
            case 'claim':
                // активной становится другая вкладка: и наш незавершённый захват уступаем ей
                TabSync.cancelClaim();
                if (TabSync.isActive) {
                    TabSync.sleep();
                    TabSync.channel?.postMessage({ type: 'released', id: TabSync.id, to: message.id } as TabSyncMessage);
                }
                break;
            case 'released':
                if (message.to === TabSync.id && TabSync.isClaiming) {
                    TabSync.isReleasedReceived = true;
                    TabSync.finishClaim();
                }
                break;
        }
    }
}
