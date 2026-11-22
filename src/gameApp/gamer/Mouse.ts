import { Point } from "../../models/Point";

import { Draw } from "../gameSystems/Draw";

/** Данные по вводу клавиш через мышку - единичный статичный класс */
export class Mouse {
    static x: number = 0;
    static y: number = 0;
    static isClick: boolean;
    static isRightClick: boolean;
    static isRightDown: boolean;
    static isLeftDown: boolean;
    /** Левая кнопка была нажата именно на canvas (а не на UI поверх него) */
    static isLeftDownOnCanvas: boolean;
    /** ЛКМ отпущена после нажатия на canvas (сбрасывается игровой логикой, как isClick) */
    static isLeftUp: boolean = false;
    /** Сдвиг курсора (px экрана) от нажатия ЛКМ до отпускания — для последнего isLeftUp */
    static leftUpMoved: number = 0;
    /** Правая кнопка была нажата именно на canvas */
    static isRightDownOnCanvas: boolean;
    /** ЛКМ-клик по canvas: отпущена без перетаскивания (зажатая ЛКМ двигает карту). Сбрасывается игровой логикой */
    static isLeftClick: boolean = false;
    /** ЛКМ зажата на canvas вместе с Ctrl (рамка выделения, карта при этом не двигается) */
    static isLeftCtrlDown: boolean = false;
    /** Ctrl+ЛКМ только что нажата на canvas (начало рамки выделения). Сбрасывается игровой логикой */
    static isCtrlLeftPress: boolean = false;

    /** Сдвиг курсора (px экрана), после которого нажатие считается перетаскиванием, а не кликом */
    static readonly DRAG_THRESHOLD: number = 5;
    /** Сдвиг (px экрана), до которого ЛКМ в игре — ещё клик (рука дрожит при выборе юнита/ударе); в редакторе карты — DRAG_THRESHOLD */
    static readonly GAME_CLICK_THRESHOLD: number = 15;
    /** Текущий порог ЛКМ-клика для isLeftClick: игра — GAME_CLICK_THRESHOLD, редактор карты — DRAG_THRESHOLD (задаёт Game) */
    static leftClickThreshold: number = Mouse.GAME_CLICK_THRESHOLD;
    private static rightDownX: number = 0;
    private static rightDownY: number = 0;
    private static leftDownX: number = 0;
    private static leftDownY: number = 0;

    static get canvasX(): number {
        return Mouse.x / (Draw.canvas.clientWidth / Draw.canvas.width)
    }

    static get canvasY(): number {
        return Mouse.y / (Draw.canvas.clientHeight / Draw.canvas.height);
    }

    static init(): void {
        window.removeEventListener('mousemove', Mouse.onMove);
        window.removeEventListener('mousedown', Mouse.onClick);
        window.removeEventListener('mouseup', Mouse.onMouseUp);
        window.addEventListener('mousemove', Mouse.onMove, { passive: true });
        window.addEventListener('mousedown', Mouse.onClick);
        window.addEventListener('mouseup', Mouse.onMouseUp);
        this.isClick = false;
        this.isRightDown = false;
        this.isLeftDown = false;
        this.isLeftDownOnCanvas = false;
        this.isRightDownOnCanvas = false;
        this.isLeftClick = false;
        this.isLeftCtrlDown = false;
        this.isCtrlLeftPress = false;
    }

    static onClick(event: MouseEvent): void {
        // Клики по интерфейсу поверх canvas (хедер, панели) не передаём в игру
        const isOnCanvas = event.target instanceof HTMLCanvasElement;
        if (isOnCanvas) {
            Mouse.updatePosition(event);
        }
        Mouse.isClick = event.button == 0 && isOnCanvas;
        if (event.button == 0) {
            Mouse.isLeftDown = true;
            Mouse.isLeftDownOnCanvas = isOnCanvas;
            Mouse.isLeftCtrlDown = isOnCanvas && event.ctrlKey;
            Mouse.isCtrlLeftPress = Mouse.isLeftCtrlDown;
            if (Mouse.isLeftCtrlDown) {
                event.preventDefault();
            }
            Mouse.leftDownX = event.pageX;
            Mouse.leftDownY = event.pageY;
        }
        if (event.button == 2) {
            Mouse.isRightDown = true;
            Mouse.isRightDownOnCanvas = isOnCanvas;
            Mouse.rightDownX = event.pageX;
            Mouse.rightDownY = event.pageY;
        }
    }

    static onMouseUp(event: MouseEvent): void {
        if (event.target instanceof HTMLCanvasElement) {
            Mouse.updatePosition(event);
        }
        if (event.button == 0) {
            Mouse.isLeftUp = Mouse.isLeftDownOnCanvas;
            const movedLeft = Math.hypot(event.pageX - Mouse.leftDownX, event.pageY - Mouse.leftDownY);
            Mouse.leftUpMoved = movedLeft;
            Mouse.isLeftClick = Mouse.isLeftDownOnCanvas && movedLeft < Mouse.leftClickThreshold;
            Mouse.isLeftDown = false;
            Mouse.isLeftDownOnCanvas = false;
            Mouse.isLeftCtrlDown = false;
        }
        if (event.button == 2) {
            // ПКМ-клик засчитывается при отпускании и только если не было перетаскивания
            // (в редакторе карты зажатая ПКМ двигает карту)
            const moved = Math.hypot(event.pageX - Mouse.rightDownX, event.pageY - Mouse.rightDownY);
            Mouse.isRightClick = Mouse.isRightDownOnCanvas && moved < Mouse.DRAG_THRESHOLD;
            Mouse.isRightDown = false;
            Mouse.isRightDownOnCanvas = false;
        }
    }

    /** Позиция курсора из события (и при нажатии/отпускании — без mousemove перед ними клик ушёл бы в старую точку) */
    private static updatePosition(event: MouseEvent): void {
        const reactDiv = document.getElementById('react');
        const scrollTopMain = reactDiv?.scrollTop ?? 0;

        Mouse.x = event.pageX;
        Mouse.y = event.pageY + scrollTopMain; // topHeader — оверлей поверх канваса, высоту не вычитаем
    }

    static onMove(event: MouseEvent): void {
        Mouse.updatePosition(event);

        // Keep button state in sync while moving.
        // (Left button is bit 1, right button is bit 2 in MouseEvent.buttons.)
        Mouse.isRightDown = (event.buttons & 2) === 2;
        Mouse.isLeftDown = (event.buttons & 1) === 1;
        if (!Mouse.isLeftDown && Mouse.isLeftDownOnCanvas) {
            Mouse.isLeftUp = true; //кнопку отпустили вне окна
            Mouse.leftUpMoved = Infinity;
            Mouse.isLeftDownOnCanvas = false;
        }
        if (!Mouse.isLeftDown) {
            Mouse.isLeftCtrlDown = false;
        }
    }

    static getCanvasMousePoint(): Point {
        let x = Mouse.x / (Draw.canvas.clientWidth / Draw.canvas.width);
        let y = Mouse.y / (Draw.canvas.clientHeight / Draw.canvas.height);
        return new Point(x, y);
    }
}