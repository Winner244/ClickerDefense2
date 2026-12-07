import {Draw} from '../gameSystems/Draw';

import {Mouse} from './Mouse';
import {Arrows} from '../units/Arrows';

import StandartImage from '../../assets/cursors/Standart.png';
import HandImage from '../../assets/cursors/Hand.png';
import HandActiveImage from '../../assets/cursors/HandActive.png';
import BowImage from '../../assets/img/cursors/bow.png';
import SwordImage from '../../assets/img/cursors/sword.png';
import ShieldImage from '../../assets/img/cursors/shield.png';
import MeatImage from '../../assets/img/resources/food/meat.png';
import HammerImage from '../../assets/img/cursors/hammer.png';
import TowerImage from '../../assets/img/cursors/tower.png';

/** Отображение курсора мыши - единичный статичный класс */
export class Cursor{
	static readonly default: string = StandartImage;
    
    static readonly hand: HTMLImageElement = (() => {
        const img = new Image();
        img.src = HandImage;
        return img;
    })();

    static readonly handActive: HTMLImageElement = (() => {
        const img = new Image();
        img.src = HandActiveImage;
        return img;
    })();

    /** Лук — охота на животных */
    static readonly bow: HTMLImageElement = (() => {
        const img = new Image();
        img.src = BowImage;
        return img;
    })();

    /** Меч — бой с хищниками */
    static readonly sword: HTMLImageElement = (() => {
        const img = new Image();
        img.src = SwordImage;
        return img;
    })();

    /** Щит — домашний волк охраняет жителя */
    static readonly shield: HTMLImageElement = (() => {
        const img = new Image();
        img.src = ShieldImage;
        return img;
    })();

    /** Молоток — ремонт строения */
    static readonly hammer: HTMLImageElement = (() => {
        const img = new Image();
        img.src = HammerImage;
        return img;
    })();

    /** Вышка со стрелкой — приказ жителю подняться на смотровую вышку */
    static readonly tower: HTMLImageElement = (() => {
        const img = new Image();
        img.src = TowerImage;
        return img;
    })();

    /** Мясо — разделка туши */
    static readonly meat: HTMLImageElement = (() => {
        const img = new Image();
        img.src = MeatImage;
        return img;
    })();

    static customCursor: HTMLImageElement|null = null;
    static customCursorAngle: number = 0;
    static customCursorAngleReturnSpeed: number = 0;

	private static cursorProgress: { current: number; max: number; color: string; borderColor: string; backgroundColor: string } | null = null;

	static init(){
		var canvas = document.querySelector('.game-canvas');
		if(canvas){
			canvas.addEventListener('mouseleave', () => {
                this.setCursor(Cursor.default);
			});
		}
	}

	static setCursor(cursor: string)
	{
        this.customCursor = null;
		document.body.style.cursor = "url(" + cursor + "), auto";
	}

	/** Системный CSS-курсор (например 'nwse-resize') */
	static setSystemCursor(cursor: string)
	{
        this.customCursor = null;
		document.body.style.cursor = cursor;
	}

	/** Указательный палец (системный курсор) — для кликабельных объектов вроде строений */
	static setPointer()
	{
        this.customCursor = null;
		document.body.style.cursor = "pointer";
	}

	static setCustomCursor(cursor: HTMLImageElement)
	{
        document.body.style.cursor = "none";
        this.customCursor = cursor;
	}

    static rotateCustomCursor(cursor: HTMLImageElement, angle: number, returnSpeed: number)
    {
        document.body.style.cursor = "none";
        this.customCursor = cursor;
        this.customCursorAngle = angle;
        this.customCursorAngleReturnSpeed = -1 * Math.sign(angle) * returnSpeed;
    }

    static setCursorProgress(current: number, max: number, color: string = '#0bff2a', borderColor: string = '#053000', backgroundColor: string = 'rgba(0,0,0,0.35)'){
        const safeMax = Math.max(1, Math.floor(max));
        const safeCurrent = Math.min(safeMax, Math.max(0, Math.floor(current)));
        Cursor.cursorProgress = {
            current: safeCurrent,
            max: safeMax,
            color,
            borderColor,
            backgroundColor,
        };
    }

    static clearCursorProgress(){
        Cursor.cursorProgress = null;
    }

    static logic(drawsDiffMs: number){
        if(this.customCursor !== null && this.customCursorAngle !== 0 && this.customCursorAngleReturnSpeed !== 0){
            const delta = this.customCursorAngleReturnSpeed * (drawsDiffMs / 1000);
            const nextAngle = this.customCursorAngle + delta;

            if(Math.sign(nextAngle) !== Math.sign(this.customCursorAngle) || Math.abs(nextAngle) < 0.1){
                this.customCursorAngle = 0;
                this.customCursorAngleReturnSpeed = 0;
            }
            else{
                this.customCursorAngle = nextAngle;
            }
        }
    }

    static draw(drawsDiffMs: number){
        if(this.customCursor !== null){
            if(this.customCursor === Cursor.bow){
                Cursor.drawBow();
                Cursor.drawCursorProgress();
                return;
            }

            const w = 32;
            const h = 32;

			Draw.ctx.setTransform(1, 0, 0, 1, Mouse.canvasX + w, Mouse.canvasY + h);
			Draw.ctx.rotate(this.customCursorAngle * Math.PI / 180);

            Draw.ctx.drawImage(this.customCursor, -w, -h, w, h);

			Draw.ctx.setTransform(1, 0, 0, 1, 0, 0);
			Draw.ctx.rotate(0);
        }

        Cursor.drawCursorProgress();
    }

    /** Направление выстрела игрока: от центра экрана к курсору (радианы) */
    static getAimAngle(): number {
        const dx = Mouse.canvasX - Draw.canvas.width / 2;
        const dy = Mouse.canvasY - Draw.canvas.height / 2;
        return (dx === 0 && dy === 0) ? -Math.PI / 2 : Math.atan2(dy, dx);
    }

    /**
     * Лук в натуральную величину (файл обрезан по содержимому, высота 64), развёрнут от центра экрана к курсору.
     * Наконечник заряженной стрелы — в точке курсора; после выстрела (пока лук возвращается после отдачи) стрелы нет.
     */
    private static drawBow(){
        const img = Cursor.bow;
        if(!img.complete || img.width <= 0){
            return;
        }
        const ctx = Draw.ctx;
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        const angle = Cursor.getAimAngle();
        const arrowLen = Arrows.LENGTH;
        const gripOffset = arrowLen * 0.6; //рукоять лука позади наконечника
        const isLoaded = this.customCursorAngle === 0;
        const recoil = this.customCursorAngle * Math.PI / 180;

        ctx.save();
        ctx.setTransform(1, 0, 0, 1, Mouse.canvasX, Mouse.canvasY);
        ctx.rotate(angle);
        ctx.translate(-gripOffset, 0);
        ctx.rotate(recoil);
        if(Math.cos(angle) < 0){
            ctx.scale(1, -1); //при стрельбе влево не переворачиваем лук вверх ногами
        }
        ctx.drawImage(img, -w / 2, -h / 2, w, h); //у картинки лука дуга выгнута вправо (стреляет вправо)
        if(isLoaded){
            Arrows.drawArrow(gripOffset, 0, 0, 0, 1, ctx);
        }
        ctx.restore();
    }

    private static drawCursorProgress(){
        if(!Cursor.cursorProgress){
            return;
        }

        const { current, max, color, borderColor, backgroundColor } = Cursor.cursorProgress;
        const ratio = max > 0 ? Math.max(0, Math.min(1, current / max)) : 0;
        const width = 46;
        const height = 5;
        const x = Mouse.canvasX - width / 2;
        const y = Mouse.canvasY - 18;

        Draw.ctx.save();
        Draw.ctx.fillStyle = backgroundColor;
        Draw.ctx.fillRect(x, y, width, height);

        Draw.ctx.strokeStyle = borderColor;
        Draw.ctx.lineWidth = 1;
        Draw.ctx.strokeRect(x, y, width, height);

        Draw.ctx.fillStyle = color;
        Draw.ctx.fillRect(x + 1, y + 1, Math.max(0, (width - 2) * ratio), Math.max(0, height - 2));
        Draw.ctx.restore();
    }
}
