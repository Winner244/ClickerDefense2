import { Draw } from './Draw';
import { Mouse } from '../gamer/Mouse';

/** Simple camera/viewport for panning the world on the canvas. */
export class Camera {
    static x: number = 0;
    static y: number = 0;
    static zoom: number = 1;

    private static readonly MIN_ZOOM: number = 0.1;
    private static readonly MAX_ZOOM: number = 1;

    private static _keysDown: Set<string> = new Set<string>();
    /** Клавиши, которыми камеру не двигаем (в песочнице WASD управляют существом) */
    static ignoredKeys: Set<string> = new Set<string>();
    private static _lastPanMouseX: number | null = null;
    private static _lastPanMouseY: number | null = null;
    private static _panStartMouseX: number | null = null;
    private static _panStartMouseY: number | null = null;
    private static _isPanning: boolean = false;
    /** Сдвиг курсора (px canvas), после которого зажатая кнопка начинает двигать карту (редактор карты; в игре — panThreshold из update) */
    static readonly PAN_THRESHOLD: number = 5;
    private static _isPaused: boolean = true;
    private static _isBlockMouseLogic: boolean = false;
    private static _boundOnKeyDown: (e: KeyboardEvent) => void;
    private static _boundOnKeyUp: (e: KeyboardEvent) => void;
    private static _boundOnWheel: (e: WheelEvent) => void;
    private static _boundCanvas: HTMLCanvasElement | null = null;

    private static _clampZoom(value: number): number {
        if (!Number.isFinite(value)) {
            return 1;
        }
        return Math.max(Camera.MIN_ZOOM, Math.min(Camera.MAX_ZOOM, value));
    }

    private static readonly _moveListeners: Set<() => void> = new Set();

    /** Подписка на перемещение карты игроком (мышью или клавишами) — для подсказки в React */
    static subscribeUserMove(listener: () => void): () => void {
        Camera._moveListeners.add(listener);
        return () => Camera._moveListeners.delete(listener);
    }

    private static notifyUserMove(): void {
        Camera._moveListeners.forEach(l => l());
    }

    /** Ключ localStorage: центр экрана (мировые координаты) и зум на момент закрытия/обновления вкладки */
    private static readonly SAVED_VIEW_KEY: string = 'camera_view';
    private static _isSaveOnUnloadBound: boolean = false;
    /** false — вкладка песочницы/редактора: её камера не записывается в сохранённый вид игры */
    static isSaveViewEnabled: boolean = true;

    /**
     * Сохранить центр экрана и зум, чтобы после перезагрузки вернуться туда же.
     * Пишется только при закрытии/обновлении вкладки — между вкладками не синхронизируется.
     */
    static saveView(): void {
        if (!Draw.canvas || !Camera.isSaveViewEnabled) {
            return;
        }
        const z = Camera._clampZoom(Camera.zoom);
        const centerX = Camera.x + Draw.canvas.width / 2 / z;
        const centerY = Camera.y + Draw.canvas.height / 2 / z;
        if (!Number.isFinite(centerX) || !Number.isFinite(centerY)) {
            return;
        }
        try {
            localStorage.setItem(Camera.SAVED_VIEW_KEY, JSON.stringify({ centerX, centerY, zoom: z }));
        }
        catch (e) {
            console.warn('Camera.saveView failed', e);
        }
    }

    /** Восстановить центр экрана и зум из прошлой сессии (canvas уже должен иметь итоговый размер) */
    static loadSavedView(): void {
        try {
            const raw = localStorage.getItem(Camera.SAVED_VIEW_KEY);
            if (!raw) {
                return;
            }
            const view = JSON.parse(raw);
            const z = Camera._clampZoom(Number(view?.zoom));
            const centerX = Number(view?.centerX);
            const centerY = Number(view?.centerY);
            if (!Number.isFinite(centerX) || !Number.isFinite(centerY)) {
                return;
            }
            Camera.zoom = z;
            Camera.x = centerX - Draw.canvas.width / 2 / z;
            Camera.y = centerY - Draw.canvas.height / 2 / z;
        }
        catch (e) {
            console.warn('Camera.loadSavedView failed', e);
        }
    }

    /** Подписка на закрытие/обновление вкладки (pagehide — для мобильных, где beforeunload может не прийти) */
    private static bindSaveOnUnload(): void {
        if (Camera._isSaveOnUnloadBound) {
            return;
        }
        Camera._isSaveOnUnloadBound = true;
        window.addEventListener('beforeunload', Camera.saveView);
        window.addEventListener('pagehide', Camera.saveView);
    }

    static reset(): void {
        Camera.x = 0;
        Camera.y = 0;
        Camera.zoom = 1;
        Camera._keysDown.clear();
        Camera._lastPanMouseX = null;
        Camera._lastPanMouseY = null;
    }

    static init(canvas: HTMLCanvasElement): void {
        // Lazily create stable bound handlers.
        if (!Camera._boundOnKeyDown) {
            Camera._boundOnKeyDown = (e: KeyboardEvent) => Camera.onKeyDown(e);
            Camera._boundOnKeyUp = (e: KeyboardEvent) => Camera.onKeyUp(e);
            Camera._boundOnWheel = (e: WheelEvent) => Camera.onWheel(e);
        }

        // Rebind wheel to the current canvas.
        if (Camera._boundCanvas) {
            Camera._boundCanvas.removeEventListener('wheel', Camera._boundOnWheel as any);
        }
        Camera._boundCanvas = canvas;
        Camera._boundCanvas.addEventListener('wheel', Camera._boundOnWheel as any, { passive: false });

        // Ensure key handlers are registered exactly once.
        document.removeEventListener('keydown', Camera._boundOnKeyDown);
        document.removeEventListener('keyup', Camera._boundOnKeyUp);
        document.addEventListener('keydown', Camera._boundOnKeyDown);
        document.addEventListener('keyup', Camera._boundOnKeyUp);

        Camera.bindSaveOnUnload();
    }

    static setInputState(isPaused: boolean, isBlockMouseLogic: boolean): void {
        Camera._isPaused = isPaused;
        Camera._isBlockMouseLogic = isBlockMouseLogic;
        if (Camera._isPaused) {
            Camera._keysDown.clear();
            Camera.resetPan();
        }
    }

    /** Карта сейчас перетаскивается зажатой кнопкой мыши */
    static get isPanning(): boolean {
        return Camera._isPanning;
    }

    private static resetPan(): void {
        Camera._lastPanMouseX = null;
        Camera._lastPanMouseY = null;
        Camera._panStartMouseX = null;
        Camera._panStartMouseY = null;
        Camera._isPanning = false;
    }

    /**
     * isAllowLeftPan — зажатая ЛКМ двигает карту; isAllowRightPan — зажатая ПКМ тоже двигает карту
     * (редактор карты; в игре ПКМ — рамка выделения жителей).
     */
    static update(drawsDiffMs: number, isPaused: boolean, isBlockMouseLogic: boolean, isBlockPan: boolean = false, isAllowLeftPan: boolean = false, isAllowRightPan: boolean = true, panThreshold: number = Camera.PAN_THRESHOLD): void {
        Camera.setInputState(isPaused, isBlockMouseLogic);

        if (Camera._isPaused) {
            return;
        }

        const dt = drawsDiffMs / 1000;
        const speedPxPerSec = 700;
        const step = speedPxPerSec * dt;
        const worldStep = step / Math.max(0.01, Camera.zoom);
        const prevX = Camera.x;
        const prevY = Camera.y;

        const isKey = (k: string) => Camera._keysDown.has(k) && !Camera.ignoredKeys.has(k);
        if (isKey('ArrowLeft') || isKey('a')) {
            Camera.move(-worldStep, 0);
        }
        if (isKey('ArrowRight') || isKey('d')) {
            Camera.move(worldStep, 0);
        }
        if (isKey('ArrowUp') || isKey('w')) {
            Camera.move(0, -worldStep);
        }
        if (isKey('ArrowDown') || isKey('s')) {
            Camera.move(0, worldStep);
        }

        // Зажатая ЛКМ двигает карту (в игре и редакторе); ПКМ — только в редакторе. Ctrl+ЛКМ — рамка выделения, карту не двигает.
        // Панорамирование начинается только после сдвига на panThreshold, чтобы обычный клик не дёргал карту.
        const mx = Mouse.canvasX;
        const my = Mouse.canvasY;
        const isLeftPan = isAllowLeftPan && !isBlockPan && Mouse.isLeftDown && Mouse.isLeftDownOnCanvas && !Mouse.isLeftCtrlDown;
        const isRightPan = isAllowRightPan && Mouse.isRightDown && Mouse.isRightDownOnCanvas;

        if (!Camera._isBlockMouseLogic && (isLeftPan || isRightPan)) {
            if (Camera._panStartMouseX === null || Camera._panStartMouseY === null) {
                Camera._panStartMouseX = mx;
                Camera._panStartMouseY = my;
            }

            if (!Camera._isPanning
                && Math.hypot(mx - Camera._panStartMouseX, my - Camera._panStartMouseY) >= panThreshold) {
                Camera._isPanning = true;
                Camera._lastPanMouseX = Camera._panStartMouseX;
                Camera._lastPanMouseY = Camera._panStartMouseY;
            }

            if (Camera._isPanning && Camera._lastPanMouseX !== null && Camera._lastPanMouseY !== null) {
                const dx = mx - Camera._lastPanMouseX;
                const dy = my - Camera._lastPanMouseY;
                Camera.move(-dx / Math.max(0.01, Camera.zoom), -dy / Math.max(0.01, Camera.zoom));
                Camera._lastPanMouseX = mx;
                Camera._lastPanMouseY = my;
            }
        }
        else {
            Camera.resetPan();
        }

        if (Camera.x !== prevX || Camera.y !== prevY) {
            Camera.notifyUserMove();
        }
    }

    /** Зажата ли клавиша (буквы — по физической клавише в нижнем регистре: 'w', 'a'...; 'Shift') */
    static isKeyDown(key: string): boolean {
        return Camera._keysDown.has(key);
    }

    private static normalizeKey(key: string): string {
        return key.length === 1 ? key.toLowerCase() : key;
    }

    private static normalizeCode(code: string): string | null {
        // Use physical key codes for layout-independent controls.
        // e.g. KeyW -> 'w', KeyA -> 'a', Digit1 -> '1'
        if (code && code.startsWith('Key') && code.length === 4) {
            return code.substring(3).toLowerCase();
        }
        if (code && code.startsWith('Digit') && code.length === 6) {
            return code.substring(5);
        }
        return null;
    }

    private static getKeyTokens(event: KeyboardEvent): string[] {
        const tokens: string[] = [];

        if (event.key) {
            tokens.push(Camera.normalizeKey(event.key));
        }

        const fromCode = Camera.normalizeCode(event.code);
        if (fromCode) {
            tokens.push(fromCode);
        }

        return tokens;
    }

    private static onKeyDown(event: KeyboardEvent): void {
        Camera.getKeyTokens(event).forEach(k => Camera._keysDown.add(k));
    }

    private static onKeyUp(event: KeyboardEvent): void {
        Camera.getKeyTokens(event).forEach(k => Camera._keysDown.delete(k));
    }

    private static onWheel(event: WheelEvent): void {
        if (Camera._isPaused || Camera._isBlockMouseLogic) {
            return;
        }

        const mx = Mouse.canvasX;
        const my = Mouse.canvasY;
        const isInCanvas = mx >= 0 && my >= 0 && mx <= Draw.canvas.width && my <= Draw.canvas.height;
        if (!isInCanvas) {
            return;
        }

        event.preventDefault();
        const direction = event.deltaY > 0 ? -1 : 1;
        const factor = direction > 0 ? 1.1 : 1 / 1.1;
        Camera.setZoomAtScreenPoint(mx, my, Camera.zoom * factor);
    }

    static move(dx: number, dy: number): void {
        if (Number.isFinite(dx)) {
            Camera.x += dx;
        }
        if (Number.isFinite(dy)) {
            Camera.y += dy;
        }
    }

    /** Плавно ведёт камеру так, чтобы точка мира (x, y) оказалась в центре экрана */
    static followPoint(worldX: number, worldY: number, drawsDiffMs: number): void {
        if (!Number.isFinite(worldX) || !Number.isFinite(worldY)) {
            return;
        }
        const z = Camera._clampZoom(Camera.zoom);
        const targetX = worldX - Draw.canvas.width / 2 / z;
        const targetY = worldY - Draw.canvas.height / 2 / z;
        const k = 1 - Math.exp(-Math.max(0, drawsDiffMs) / Camera.FOLLOW_SMOOTH_MS);
        Camera.x += (targetX - Camera.x) * k;
        Camera.y += (targetY - Camera.y) * k;
    }

    /** Постоянная времени плавного следования камеры за существом, мс */
    private static readonly FOLLOW_SMOOTH_MS: number = 120;

    static beginWorld(): void {
        Camera.beginWorldFor(Draw.ctx);
    }

    static beginWorldFor(ctx: CanvasRenderingContext2D): void {
        ctx.save();
        const z = Camera._clampZoom(Camera.zoom);
        // World -> Screen: (world - (x,y)) * zoom
        ctx.setTransform(z, 0, 0, z, -Camera.x * z, -Camera.y * z);
    }

    static endWorld(): void {
        Camera.endWorldFor(Draw.ctx);
    }

    static endWorldFor(ctx: CanvasRenderingContext2D): void {
        ctx.restore();
    }

    static screenToWorldX(screenX: number): number {
        const z = Camera._clampZoom(Camera.zoom);
        return screenX / z + Camera.x;
    }

    static screenToWorldY(screenY: number): number {
        const z = Camera._clampZoom(Camera.zoom);
        return screenY / z + Camera.y;
    }

    static setZoomAtScreenPoint(screenX: number, screenY: number, nextZoom: number): void {
        const prevZoom = Camera._clampZoom(Camera.zoom);
        const targetZoom = Camera._clampZoom(nextZoom);

        if (!Number.isFinite(screenX) || !Number.isFinite(screenY)) {
            Camera.zoom = targetZoom;
            return;
        }

        // Keep the world point under the cursor stable while zooming.
        const worldX = screenX / prevZoom + Camera.x;
        const worldY = screenY / prevZoom + Camera.y;

        Camera.zoom = targetZoom;
        Camera.x = worldX - screenX / targetZoom;
        Camera.y = worldY - screenY / targetZoom;
    }
}
