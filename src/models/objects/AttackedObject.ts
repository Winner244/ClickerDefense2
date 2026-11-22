import { Helper } from '../../gameApp/helpers/Helper';

import AnimationInfinite from '../animations/AnimationInfinite';
import Animation from '../animations/Animation';
import AnimationRandom from '../animations/AnimationRandom';

import { Modifier } from '../../modifiers/Modifier';

import { Labels } from '../../gameApp/labels/Labels';

import { Draw } from '../../gameApp/gameSystems/Draw';

import { ImageHandler } from '../../gameApp/ImageHandler';
import { ObjectScale } from './ObjectScale';
import { ContentBounds } from '../../gameApp/helpers/ContentBounds';



/** атакуемый объект (Монстр, Строение, Юнит, Ресурс) */
export class AttackedObject {
    readonly imageHandler: ImageHandler; //управление lazy загрузкой картинок и их готовности к отображению
    readonly id: string;

    name: string;

    image: HTMLImageElement; //статичная картинка или фреймы анимации
    animation: AnimationInfinite | null = null;

    angle: number = 0; //угол поворота при отрисовке в градусах

    /** масштаб относительно оригинального размера (ObjectScale.MIN..ObjectScale.MAX) */
    get scale(): number {
        return this._scale;
    }
    set scale(value: number) {
        this._scale = ObjectScale.clamp(value);
    }
    protected _scale: number = 1;

    healthMax: number; //максимум хп
    defense: number = 0; //защита (уменьшает урон)

    protected _canvas: any = {}; //{image.src|frame => OffscreenCanvas} содержит отрисованное изображение для второстепенных использований
    // Минотавр атакует строения и создаются ощмётки из частей изображения
    // для проверки наведения мыши на конкретного монстра в толпе
    public currentCanvas: OffscreenCanvas | null = null; //текущий canvas

    get health(): number {
        return this._health;
    }
    set health(value: number) {
        if (value < this._health) { //урон
            this.applyDamage(this._health - value);
        }
        else { //восстановление/лечение
            this._health = value;
        }
    }
    protected _health: number;

    x: number;
    y: number;

    modifiers: Modifier[]; //бафы/дебафы

    constructor(x: number, y: number, healthMax: number, name: string,
        image: HTMLImageElement,
        imageHandler: ImageHandler,
        frames: number,
        animationDurationMs: number) {
        this.id = Helper.generateUid();

        this.animation = frames > 1
            ? new AnimationInfinite(frames, animationDurationMs, image)
            : null;
        this.image = image;

        this.healthMax = this._health = healthMax; //максимум хп

        this.x = x;
        this.y = y;

        this.name = name;

        this.imageHandler = imageHandler;

        this.modifiers = [];
    }

    get height(): number {
        if (this.animation) {
            return this.width / ((this.animation.image.width || 1) / this.animation.frames) * (this.animation.image.height || 1);
        }

        return this.image.height * this.scale;
    }
    get width(): number {
        if (this.animation) {
            return this.animation.image.width / this.animation.frames * this.scale;
        }

        return this.image.width * this.scale;
    }

    get shiftXForCenter() {
        return 0;
    }
    get shiftYForCenter() {
        return 0;
    }

    get centerX(): number {
        return this.x + this.width / 2 + this.shiftXForCenter;
    }
    get centerY(): number {
        return this.y + this.height / 2 + this.shiftYForCenter;
    }

    logicBase(drawsDiffMs: number): void {
        if (!this.imageHandler.isImagesCompleted) {
            return;
        }

        this.modifiers.forEach(modifier => modifier.logic(this, drawsDiffMs));
    }

    applyDamage(damage: number, x: number | null = null, y: number | null = null, attackingObject: AttackedObject | null = null, isCreateLabel: boolean = true): number {
        if (damage <= 0) {
            console.error('negative damage', damage);
            return 0;
        }

        let defense = Math.max(0, this.defense + this.defense * this.modifiers.reduce((sum, el) => sum + el.defenceMultiplier, 0));
        let damageMultiplier = Helper.sum(this.modifiers, (modifier: Modifier) => modifier.damageInMultiplier);

        const realDamage = Math.max(0, damage + damage * damageMultiplier - defense);
        if (realDamage <= 0) {
            return 0;
        }

        this._health -= realDamage;
        if (isCreateLabel)
            Labels.createDamageLabel(x || this.centerX, y || this.centerY, '-' + realDamage.toFixed(1), 3000);
        return realDamage;
    }

    destroy(): void {
        this.modifiers.forEach(modifier => modifier.destroy());
    }

    containsPoint(x: number, y: number): boolean {
        if (!this.currentCanvas) {
            return false;
        }

        var context = this.currentCanvas.getContext('2d');
        if (!context) {
            return false;
        }

        const canvasWidth = this.currentCanvas.width;
        const canvasHeight = this.currentCanvas.height;

        const shiftedX = Math.floor(x - this.width / 2 + canvasWidth / 2);
        const shiftedY = Math.floor(y - this.height / 2 + canvasHeight / 2);

        if (shiftedX < 0 || shiftedY < 0 || shiftedX >= canvasWidth || shiftedY >= canvasHeight) {
            return false;
        }

        let alpha = context.getImageData(shiftedX, shiftedY, 1, 1).data[3]; //pixel alpha
        let isHoverFound = alpha > 200;

        return isHoverFound;

    }

    /** Наведение/клик: точка внутри рамки текущего кадра без пустых прозрачных полей по краям (не попиксельно) */
    containsPointBounds(x: number, y: number): boolean {
        if (!this.currentCanvas) {
            return false;
        }
        const rect = ContentBounds.get(this.currentCanvas);
        if (!rect) {
            return false;
        }
        const shiftedX = x - this.width / 2 + this.currentCanvas.width / 2;
        const shiftedY = y - this.height / 2 + this.currentCanvas.height / 2;
        return shiftedX >= rect.x && shiftedX <= rect.x + rect.w
            && shiftedY >= rect.y && shiftedY <= rect.y + rect.h;
    }

    addModifier(newModifier: Modifier): void {
        const existedModifier = this.modifiers.find(modifier => modifier.name == newModifier.name);
        if (existedModifier) {
            existedModifier.damageOutMultiplier += newModifier.damageOutMultiplier;
            existedModifier.damageInMultiplier += newModifier.damageInMultiplier;
            existedModifier.healthMultiplier += newModifier.healthMultiplier;
            existedModifier.speedMultiplier += newModifier.speedMultiplier;
        }
        else {
            this.modifiers.push(newModifier);
        }
    }

    get isInvertDraw(): boolean {
        return false;
    }

    setCanvas(imageOrAnimation: HTMLImageElement | Animation | AnimationInfinite | AnimationRandom, frame: number = 0, invertSign: number = 1): void {
        var src = imageOrAnimation instanceof HTMLImageElement
            ? imageOrAnimation.src
            : imageOrAnimation.image.src;
        const isInverted = invertSign < 0;
        // canvas строится в реальном размере отрисовки (this.width/height), а не в размере исходного кадра:
        // иначе у объектов с уменьшенным спрайтом (зайцы, олени) рамка и зона наведения больше картинки
        const drawWidth = Math.max(1, this.width);
        const drawHeight = Math.max(1, this.height);
        var key = src + '|' + frame + '|' + this.angle + '|' + (isInverted ? '1' : '0') + '|' + Math.round(drawWidth) + 'x' + Math.round(drawHeight);
        if (key in this._canvas) {
            this.currentCanvas = this._canvas[key];
        }
        else {
            var width = drawWidth;
            var height = drawHeight;

            const angleRad = Math.abs(this.angle * Math.PI / 180);
            const canvasWidth = Math.max(1, Math.ceil(Math.abs(width * Math.cos(angleRad)) + Math.abs(height * Math.sin(angleRad))));
            const canvasHeight = Math.max(1, Math.ceil(Math.abs(width * Math.sin(angleRad)) + Math.abs(height * Math.cos(angleRad))));

            var newCanvas = new OffscreenCanvas(canvasWidth, canvasHeight);
            // canvas нужен для проверки наведения (getImageData каждый кадр) — держим его в памяти, а не на видеокарте
            var context = newCanvas.getContext('2d', { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D | null;
            if (context) {
                context.setTransform(1, 0, 0, 1, canvasWidth / 2, canvasHeight / 2);
                context.rotate(this.angle * Math.PI / 180);
                if (isInverted) {
                    context.scale(-1, 1);
                }

                if (imageOrAnimation instanceof HTMLImageElement) {
                    context.drawImage(imageOrAnimation, - width / 2, - height / 2, width, height);
                }
                else {
                    imageOrAnimation.drawBase(context, null, - width / 2, - height / 2, width, height);
                }

                context.setTransform(1, 0, 0, 1, 0, 0);
                context.rotate(0);
                this.currentCanvas = this._canvas[key] = newCanvas;
            }
            else {
                console.error('AttackedObject. setCanvas. 2d context of OffscreenCanvas is null!');
            }
        }
    }

    drawBase(drawsDiffMs: number, x: number | null = null, y: number | null = null, filter: string | null = null) {
        if (!this.imageHandler.isImagesCompleted) {
            return;
        }

        x = x ?? this.x;
        y = y ?? this.y;
        let isInvert = this.isInvertDraw;
        let invertSign = isInvert ? -1 : 1;

        this.drawObject(drawsDiffMs, this.animation ?? this.image, invertSign, x, y, filter);

    }

    drawObject(drawsDiffMs: number, imageOrAnimation: AnimationInfinite | Animation | HTMLImageElement | OffscreenCanvas,
        invertSign: number = 1, x: number | null = null, y: number | null = null, filter: string | null = null,
        isInvertAnimation: boolean = false) {
        if (!this.imageHandler.isImagesCompleted) {
            return;
        }

        const centerX = (x ?? this.x) + this.width / 2;
        const centerY = (y ?? this.y) + this.height / 2;

        // If we were given a pre-rendered offscreen (already rotated and expanded),
        // draw it centered with its true dimensions (do not squash into this.width/height).
        if (imageOrAnimation instanceof OffscreenCanvas) {
            Draw.ctx.save();
            Draw.ctx.translate(centerX, centerY);
            Draw.ctx.drawImage(
                imageOrAnimation,
                -imageOrAnimation.width / 2,
                -imageOrAnimation.height / 2,
                imageOrAnimation.width,
                imageOrAnimation.height
            );
            Draw.ctx.restore();
            this.currentCanvas = imageOrAnimation;
            return;
        }

        Draw.ctx.save();
        Draw.ctx.translate(centerX, centerY);
        Draw.ctx.rotate(this.angle * Math.PI / 180);
        if (invertSign < 0) {
            Draw.ctx.scale(-1, 1);
        }

        const drawX = -this.width / 2;
        const drawY = -this.height / 2;

        if (imageOrAnimation instanceof HTMLImageElement) {
            let image = Draw.getFilteredImage(filter, imageOrAnimation, this.width, this.height);
            Draw.ctx.drawImage(image, drawX, drawY, this.width, this.height);
            this.setCanvas(imageOrAnimation, 0, invertSign);
        }
        else {
            // кадр шире рамки объекта (например, галоп вбок) рисуется своей шириной, без сжатия:
            // высота кадра = высота объекта, ширина — пропорционально кадру
            const img = imageOrAnimation.image;
            const frameW = img.width && img.height && imageOrAnimation.frames ? img.width / imageOrAnimation.frames * this.height / img.height : this.width;
            const drawW = frameW > this.width ? frameW : this.width;
            var frame = imageOrAnimation.draw(drawsDiffMs, -drawW / 2, drawY, drawW, this.height, filter, isInvertAnimation);
            this.setCanvas(imageOrAnimation, frame, invertSign);
        }

        Draw.ctx.restore();
    }

    drawHealthBase(x: number | null = null, y: number | null = null, width: number | null = null,
        mainColor: string = "red",
        borderColor: string = "orange",
        otherColor: string = "black"): void {
        x = x ?? this.x;
        y = y ?? this.y;
        width = width ?? this.width;

        if (this.health < this.healthMax && this.health > 0) {
            Draw.drawHealth(x, y, width, this.healthMax, this.health, mainColor, borderColor, otherColor);
        }
    }
}