import { Buildings } from '../buildings/Buildings';
import { Draw } from './Draw';
import { Camera } from './Camera';
import { Mouse } from '../gamer/Mouse';
import { Cursor } from '../gamer/Cursor';
import { Resources } from '../resources/Resources';
import { ResourceCollected } from '../resources/collected/ResourceCollected';
import { ResourceMined } from '../resources/mined/ResourceMined';
import { MapStorage, MapResourceDto } from '../resources/MapStorage';
import { Tree } from '../resources/mined/Tree';
import { FruitTree } from '../resources/mined/FruitTree';
import { Bush } from '../resources/mined/Bush';
import { Floor } from '../floor/Floor';
import { Grass } from '../floor/Grass';
import { Ground, GroundSnapshot } from '../floor/Ground';
import { Animals } from '../animals/Animals';
import { Animal } from '../animals/Animal';
import { Deer } from '../animals/Deer';
import { Hare } from '../animals/Hare';
import { Wolf } from '../animals/Wolf';
import { ObjectScale } from '../../models/objects/ObjectScale';


export type PaletteSelection =
    | { type: 'tree'; variant: number }
    | { type: 'fruit_tree' }
    | { type: 'bush'; variant: number }
    | { type: 'grass'; variant: number }
    | { type: 'ground'; variant: number }
    | { type: 'deer' }
    | { type: 'hare' }
    | { type: 'wolf' };

export type MapEditorUiState = {
    palette: PaletteSelection | null;
    selectedResourceId: string | null;
    hoveredResourceId: string | null;
    selectedKind: 'tree' | 'fruit_tree' | 'bush' | 'grass' | 'deer' | 'hare' | 'wolf' | null;
    brushRadius: number;
};

type HistoryEntry = { kind: 'map'; map: MapResourceDto[] } | { kind: 'ground'; snapshot: GroundSnapshot };

export class MapEditor {
    static isActive: boolean = false;
    private static isPointerBlocked: boolean = false;

    private static lastPointerWorld: { x: number; y: number } | null = null;

    private static palette: PaletteSelection | null = null;
    private static hoveredResourceId: string | null = null;
    private static selectedResourceId: string | null = null;
    private static draggingResourceId: string | null = null;

    /** Сейчас перетаскивается объект карты (камеру в это время не двигаем) */
    static get isDraggingObject(): boolean {
        return MapEditor.isActive && (MapEditor.draggingResourceId !== null || MapEditor.resizing !== null
            || MapEditor.radiusDraggingId !== null
            || MapEditor.palette?.type === 'ground'); // кисть поверхности: ЛКМ рисует, а не двигает карту
    }
    private static dragOffset: { x: number; y: number } | null = null;
    private static deleteButtonRect: { resourceId: string; x: number; y: number; size: number } | null = null;
    /** Кнопка декали пола: убрать под поверхность земли / вернуть над ней */
    private static layerButtonRect: { resourceId: string; x: number; y: number; size: number } | null = null;

    private static deerRadius: number = Deer.DEFAULT_RADIUS;
    private static deerGhostImage: HTMLImageElement | null = null;
    private static hareRadius: number = Hare.DEFAULT_RADIUS;
    private static hareGhostImage: HTMLImageElement | null = null;
    private static wolfRadius: number = Wolf.DEFAULT_RADIUS;
    private static wolfGhostImage: HTMLImageElement | null = null;
    /** Масштабирование выделенного объекта за угол рамки */
    private static readonly RESIZE_HANDLE_PX: number = 10;
    private static resizing: { resourceId: string; centerX: number; centerY: number; startDist: number; startScale: number } | null = null;
    private static isResizeCursorShown: boolean = false;
    /** Растягивание зелёного круга (радиуса) выделенного животного за его край */
    private static readonly RADIUS_MIN: number = 50;
    private static readonly RADIUS_MAX: number = 3000;
    private static radiusDraggingId: string | null = null;

    private static listeners: Array<(state: MapEditorUiState) => void> = [];

    /** История для Ctrl+Z: снимки карты до каждого изменения */
    private static readonly HISTORY_LIMIT: number = 100;
    private static readonly COALESCE_MS: number = 1000;
    private static history: HistoryEntry[] = [];

    /** Кисть поверхности земли */
    static readonly BRUSH_RADIUS_MIN: number = 32;
    static readonly BRUSH_RADIUS_MAX: number = 1024;
    private static brushRadius: number = 160;
    private static brushStroke: { x: number; y: number } | null = null;
    private static lastSnapshot: MapResourceDto[] = [];
    private static lastCoalesceKey: string | null = null;
    private static lastChangeAtMs: number = 0;

    static subscribe(listener: (state: MapEditorUiState) => void): () => void {
        this.listeners.push(listener);
        listener(this.getUiState());
        return () => {
            this.listeners = this.listeners.filter(x => x !== listener);
        };
    }

    private static notify(): void {
        const state = this.getUiState();
        this.listeners.forEach(listener => listener(state));
    }

    private static getUiState(): MapEditorUiState {
        const selectedObject = this.getObjectById(this.selectedResourceId);
        const selectedKind: 'tree' | 'fruit_tree' | 'bush' | 'grass' | 'deer' | 'hare' | 'wolf' | null =
            selectedObject instanceof Wolf
                ? 'wolf'
                : selectedObject instanceof Hare
                ? 'hare'
                : selectedObject instanceof Deer
                ? 'deer'
                : selectedObject instanceof Grass
                    ? 'grass'
                    : selectedObject instanceof FruitTree
                        ? 'fruit_tree'
                    : selectedObject instanceof Bush
                        ? 'bush'
                    : selectedObject
                        ? 'tree'
                        : null;

        return {
            palette: this.palette,
            selectedResourceId: this.selectedResourceId,
            hoveredResourceId: this.hoveredResourceId,
            selectedKind,
            brushRadius: this.brushRadius,
        };
    }

    static enter(): void {
        MapEditor.isActive = true;
        Ground.onBoundsChanged = () => MapStorage.saveTempGround();
        Buildings.cancelPlacing();
        Buildings.select(null);
        MapEditor.palette = null;
        MapEditor.hoveredResourceId = null;
        MapEditor.selectedResourceId = null;
        MapEditor.draggingResourceId = null;
        MapEditor.dragOffset = null;
        MapEditor.deleteButtonRect = null;
        MapEditor.layerButtonRect = null;
        MapEditor.lastPointerWorld = null;
        MapEditor.brushStroke = null;
        MapEditor.resetHistory();
        MapEditor.notify();
    }

    static exit(): void {
        Ground.onBoundsChanged = null;
        MapEditor.resizing = null;
        MapEditor.radiusDraggingId = null;
        MapEditor.updateResizeCursor(null);
        MapEditor.isActive = false;
        MapEditor.palette = null;
        MapEditor.hoveredResourceId = null;
        MapEditor.selectedResourceId = null;
        MapEditor.draggingResourceId = null;
        MapEditor.dragOffset = null;
        MapEditor.deleteButtonRect = null;
        MapEditor.layerButtonRect = null;
        MapEditor.lastPointerWorld = null;
        MapEditor.notify();
    }

    static setPalette(palette: PaletteSelection | null): void {
        if (MapEditor.brushStroke) {
            MapEditor.brushStroke = null;
            MapStorage.saveTempGround();
        }
        MapEditor.palette = palette;
        MapEditor.selectedResourceId = null;
        MapEditor.draggingResourceId = null;
        MapEditor.dragOffset = null;
        MapEditor.notify();
    }

    /** Радиус спавна животного; запоминается и для следующих животных того же вида */
    private static setAnimalRadius(animal: Deer | Hare | Wolf, radius: number): void {
        const value = Math.round(Math.min(MapEditor.RADIUS_MAX, Math.max(MapEditor.RADIUS_MIN, radius)));
        animal.radius = value;
        if (animal instanceof Wolf) {
            MapEditor.wolfRadius = value;
        }
        else if (animal instanceof Hare) {
            MapEditor.hareRadius = value;
        }
        else {
            MapEditor.deerRadius = value;
        }
    }

    /** Выделенное животное, если курсор на краю его зелёного круга */
    private static getRadiusEdgeAnimal(worldX: number, worldY: number): Deer | Hare | Wolf | null {
        const selected = MapEditor.getObjectById(MapEditor.selectedResourceId);
        if (!(selected instanceof Deer || selected instanceof Hare || selected instanceof Wolf)) {
            return null;
        }

        const dist = Math.hypot(worldX - selected.centerX, worldY - selected.centerY);
        return Math.abs(dist - selected.radius) <= MapEditor.RESIZE_HANDLE_PX / Camera.zoom ? selected : null;
    }

    /** Курсор растягивания по направлению от центра круга */
    private static getRadialCursor(dx: number, dy: number): string {
        const angle = ((Math.atan2(dy, dx) * 180 / Math.PI) + 180) % 180;
        if (angle < 22.5 || angle >= 157.5) {
            return 'ew-resize';
        }
        if (angle < 67.5) {
            return 'nwse-resize';
        }
        if (angle < 112.5) {
            return 'ns-resize';
        }
        return 'nesw-resize';
    }

    static setBrushRadius(radius: number): void {
        MapEditor.brushRadius = Math.max(MapEditor.BRUSH_RADIUS_MIN, Math.min(MapEditor.BRUSH_RADIUS_MAX, radius));
        MapEditor.notify();
    }

    /** Рисование поверхности: зажатая ЛКМ ведёт кисть, отпускание — конец мазка (один шаг отмены) */
    private static handleGroundBrush(worldX: number, worldY: number, type: number): void {
        const isDrawing = Mouse.isLeftDown && Mouse.isLeftDownOnCanvas;
        if (!isDrawing) {
            if (MapEditor.brushStroke) {
                MapEditor.brushStroke = null;
                MapStorage.saveTempGround();
            }
            return;
        }

        const radius = MapEditor.brushRadius;
        if (!MapEditor.brushStroke) {
            MapEditor.pushHistory({ kind: 'ground', snapshot: Ground.snapshot() });
            Ground.paintCircle(worldX, worldY, radius, type);
        }
        else {
            // промежуточные точки, чтобы быстрый мазок не был пунктиром
            const from = MapEditor.brushStroke;
            const distance = Math.hypot(worldX - from.x, worldY - from.y);
            const steps = Math.max(1, Math.ceil(distance / (radius / 3)));
            for (let i = 1; i <= steps; i++) {
                Ground.paintCircle(from.x + (worldX - from.x) * i / steps, from.y + (worldY - from.y) * i / steps, radius, type);
            }
        }
        MapEditor.brushStroke = { x: worldX, y: worldY };
    }

    private static pushHistory(entry: HistoryEntry): void {
        MapEditor.history.push(entry);
        if (MapEditor.history.length > MapEditor.HISTORY_LIMIT) {
            MapEditor.history.shift();
        }
    }

    /** Объект у границы мира или за ней — мир расширяется с этой стороны */
    private static ensureGroundAround(target: EditorSelectable | null): void {
        if (!target) {
            return;
        }
        const bounds = MapEditor.getBounds(target);
        Ground.ensureContains(bounds.x, bounds.y, bounds.x + bounds.width, bounds.y + bounds.height);
    }

    /** Изменить размер объекта, центр остаётся на месте */
    private static applyScale(target: EditorSelectable, value: number, centerX: number, centerY: number): void {
        target.scale = ObjectScale.clamp(value);
        target.x = centerX - target.width / 2;
        target.y = centerY - target.height / 2;

        if (target instanceof ResourceMined) {
            Resources.resortMined();
        }
    }

    /** Угол рамки выделенного объекта под курсором */
    private static getResizeCorner(worldX: number, worldY: number): { x: number; y: number; cursor: string } | null {
        const selected = MapEditor.getObjectById(MapEditor.selectedResourceId);
        if (!selected) {
            return null;
        }

        const half = MapEditor.RESIZE_HANDLE_PX / Camera.zoom;
        return MapEditor.getFrameCorners(MapEditor.getBounds(selected))
            .find(corner => Math.abs(worldX - corner.x) <= half && Math.abs(worldY - corner.y) <= half) ?? null;
    }

    /** Выделенный объект, если курсор внутри его рамки */
    private static getSelectedInFrame(worldX: number, worldY: number): EditorSelectable | null {
        const selected = MapEditor.getObjectById(MapEditor.selectedResourceId);
        if (!selected) {
            return null;
        }

        const corners = MapEditor.getFrameCorners(MapEditor.getBounds(selected));
        const left = corners[0].x, top = corners[0].y, right = corners[1].x, bottom = corners[1].y;
        return worldX >= left && worldX <= right && worldY >= top && worldY <= bottom ? selected : null;
    }

    private static getFrameCorners(bounds: { x: number; y: number; width: number; height: number }): Array<{ x: number; y: number; cursor: string }> {
        const padding = 6 / Camera.zoom;
        const left = bounds.x - padding;
        const top = bounds.y - padding;
        const right = bounds.x + bounds.width + padding;
        const bottom = bounds.y + bounds.height + padding;
        return [
            { x: left, y: top, cursor: 'nwse-resize' },
            { x: right, y: bottom, cursor: 'nwse-resize' },
            { x: right, y: top, cursor: 'nesw-resize' },
            { x: left, y: bottom, cursor: 'nesw-resize' },
        ];
    }

    private static updateResizeCursor(cursor: string | null): void {
        if (cursor) {
            Cursor.setSystemCursor(cursor);
            MapEditor.isResizeCursorShown = true;
        }
        else if (MapEditor.isResizeCursorShown) {
            Cursor.setCursor(Cursor.default);
            MapEditor.isResizeCursorShown = false;
        }
    }

    static setUiBlocked(isBlocked: boolean): void {
        MapEditor.isPointerBlocked = isBlocked;
    }

    static clearSelection(): void {
        MapEditor.selectedResourceId = null;
        MapEditor.hoveredResourceId = null;
        MapEditor.draggingResourceId = null;
        MapEditor.dragOffset = null;
        MapEditor.deleteButtonRect = null;
        MapEditor.layerButtonRect = null;
        MapEditor.notify();
    }

    static handleEscape(): boolean {
        if (MapEditor.palette || MapEditor.selectedResourceId) {
            MapEditor.setPalette(null);
            MapEditor.clearSelection();
            return true;
        }

        return false;
    }

    static handleDelete(): void {
        if (!MapEditor.selectedResourceId) {
            return;
        }

        MapEditor.deleteResource(MapEditor.selectedResourceId);
    }

    static handleMouse(worldX: number, worldY: number): void {
        if (!MapEditor.isActive) {
            return;
        }

        MapEditor.lastPointerWorld = { x: worldX, y: worldY };

		if (MapEditor.isPointerBlocked) {
			Mouse.isClick = false;
            MapEditor.lastPointerWorld = null;
			return;
		}

        // выделенный объект имеет приоритет в пределах своей рамки (иначе куст под деревом не перетащить)
        const hovered = MapEditor.palette
            ? null
            : MapEditor.getSelectedInFrame(worldX, worldY) ?? MapEditor.findResource(worldX, worldY);
        MapEditor.hoveredResourceId = hovered?.id ?? null;

        if (Mouse.isRightClick) {
            MapEditor.setPalette(null);
            MapEditor.clearSelection();
            Mouse.isRightClick = false;
            return;
        }

        if (MapEditor.palette?.type === 'ground') {
            MapEditor.handleGroundBrush(worldX, worldY, MapEditor.palette.variant);
            Mouse.isClick = false;
            return;
        }

        // --- масштабирование за угол рамки ---
        if (MapEditor.resizing) {
            const target = MapEditor.getObjectById(MapEditor.resizing.resourceId);
            if (!target || !Mouse.isLeftDown) {
                MapEditor.resizing = null;
                MapEditor.ensureGroundAround(target);
                MapEditor.saveTempMap();
                MapEditor.notify();
            }
            else {
                const r = MapEditor.resizing;
                const dist = Math.hypot(worldX - r.centerX, worldY - r.centerY);
                MapEditor.applyScale(target, r.startScale * dist / r.startDist, r.centerX, r.centerY);
                Mouse.isClick = false;
                return;
            }
        }

        // --- растягивание радиуса животного за край зелёного круга ---
        if (MapEditor.radiusDraggingId) {
            const target = MapEditor.getObjectById(MapEditor.radiusDraggingId);
            if (!(target instanceof Deer || target instanceof Hare || target instanceof Wolf) || !Mouse.isLeftDown) {
                MapEditor.radiusDraggingId = null;
                MapEditor.saveTempMap();
                MapEditor.notify();
            }
            else {
                MapEditor.setAnimalRadius(target, Math.hypot(worldX - target.centerX, worldY - target.centerY));
                MapEditor.updateResizeCursor(MapEditor.getRadialCursor(worldX - target.centerX, worldY - target.centerY));
                Mouse.isClick = false;
                return;
            }
        }

        const resizeCorner = MapEditor.palette ? null : MapEditor.getResizeCorner(worldX, worldY);
        const radiusEdgeAnimal = MapEditor.palette || resizeCorner ? null : MapEditor.getRadiusEdgeAnimal(worldX, worldY);
        MapEditor.updateResizeCursor(resizeCorner?.cursor
            ?? (radiusEdgeAnimal ? MapEditor.getRadialCursor(worldX - radiusEdgeAnimal.centerX, worldY - radiusEdgeAnimal.centerY) : null));

        if (Mouse.isClick && radiusEdgeAnimal) {
            MapEditor.radiusDraggingId = radiusEdgeAnimal.id;
            MapEditor.draggingResourceId = null;
            MapEditor.dragOffset = null;
            Mouse.isClick = false;
            return;
        }

        if (Mouse.isClick && resizeCorner) {
            const selected = MapEditor.getObjectById(MapEditor.selectedResourceId);
            if (selected) {
                const centerX = selected.x + selected.width / 2;
                const centerY = selected.y + selected.height / 2;
                MapEditor.resizing = {
                    resourceId: selected.id,
                    centerX,
                    centerY,
                    startDist: Math.max(1, Math.hypot(worldX - centerX, worldY - centerY)),
                    startScale: selected.scale,
                };
                MapEditor.draggingResourceId = null;
                MapEditor.dragOffset = null;
                Mouse.isClick = false;
                return;
            }
        }

        if (MapEditor.draggingResourceId && !Mouse.isLeftDown) {
            MapEditor.ensureGroundAround(MapEditor.getObjectById(MapEditor.draggingResourceId));
            MapEditor.draggingResourceId = null;
            MapEditor.dragOffset = null;
            MapEditor.saveTempMap();
        }

        if (MapEditor.draggingResourceId && Mouse.isLeftDown) {
            const dragged = MapEditor.getObjectById(MapEditor.draggingResourceId);
            if (dragged && MapEditor.dragOffset) {
                dragged.x = worldX - MapEditor.dragOffset.x;
                dragged.y = worldY - MapEditor.dragOffset.y;

				if (!(dragged instanceof Grass) && !(dragged instanceof Deer) && !(dragged instanceof Hare) && !(dragged instanceof Wolf)) {
					Resources.resortMined();
				}
            }
            return;
        }

        if (Mouse.isClick) {
            if (MapEditor.tryClickLayerButton(worldX, worldY)) {
                Mouse.isClick = false;
                return;
            }

            if (MapEditor.tryClickDeleteButton(worldX, worldY)) {
                Mouse.isClick = false;
                return;
            }

            if (MapEditor.palette) {
                MapEditor.placePalette(worldX, worldY, MapEditor.palette);
                Mouse.isClick = false;
                return;
            }

            if (hovered) {
                MapEditor.selectedResourceId = hovered.id;
                MapEditor.draggingResourceId = hovered.id;
                MapEditor.dragOffset = { x: worldX - hovered.x, y: worldY - hovered.y };
                MapEditor.notify();
            }
            else {
                MapEditor.clearSelection();
            }
        }
    }

    static draw(): void {
        if (!MapEditor.isActive) {
            return;
        }

        if (MapEditor.palette && MapEditor.lastPointerWorld) {
            MapEditor.drawPaletteGhost(MapEditor.lastPointerWorld.x, MapEditor.lastPointerWorld.y, MapEditor.palette);
        }

        const resource = MapEditor.getObjectById(MapEditor.selectedResourceId)
            || (!MapEditor.palette ? MapEditor.getObjectById(MapEditor.hoveredResourceId) : null);

        MapEditor.deleteButtonRect = null;
        MapEditor.layerButtonRect = null;
        if (!resource) {
            return;
        }

        if (MapEditor.selectedResourceId && (resource instanceof Deer || resource instanceof Hare || resource instanceof Wolf)) {
            MapEditor.drawRadiusCircle(resource.centerX, resource.centerY, resource.radius);
        }

        const bounds = MapEditor.getBounds(resource);
        const padding = 6 / Camera.zoom;
        Draw.ctx.save();
        Draw.ctx.lineWidth = 3 / Camera.zoom;
        Draw.ctx.strokeStyle = MapEditor.selectedResourceId === resource.id ? '#ffd200' : '#000000';
        Draw.ctx.strokeRect(
            bounds.x - padding,
            bounds.y - padding,
            bounds.width + padding * 2,
            bounds.height + padding * 2);

        MapEditor.drawDeleteButton(resource, bounds);
        if (resource instanceof Grass) {
            MapEditor.drawLayerButton(resource);
        }
        if (MapEditor.selectedResourceId === resource.id) {
            MapEditor.drawResizeHandles(bounds);
        }
        Draw.ctx.restore();
    }

    private static drawPaletteGhost(worldX: number, worldY: number, palette: PaletteSelection): void {
        switch (palette.type) {
            case 'tree': {
                Tree.init();
                const image = Tree.getEditorImage(palette.variant);
                if (!image || !image.complete) {
                    return;
                }

                const width = image.width || 120;
                const height = image.height || 140;
                const x = worldX - width / 2;
                const y = worldY - height / 2;

                Draw.ctx.save();
                Draw.ctx.globalAlpha = 0.9;
                Draw.ctx.drawImage(image, x, y, width, height);
                Draw.ctx.restore();
                return;
            }

            case 'fruit_tree': {
                FruitTree.init();
                const image = FruitTree.getEditorImage();
                if (!image || !image.complete) {
                    return;
                }

                const width = image.width || 120;
                const height = image.height || 140;
                const x = worldX - width / 2;
                const y = worldY - height / 2;

                Draw.ctx.save();
                Draw.ctx.globalAlpha = 0.9;
                Draw.ctx.drawImage(image, x, y, width, height);
                Draw.ctx.restore();
                return;
            }

            case 'bush': {
                Bush.init();
                const image = Bush.getEditorImage(palette.variant);
                if (!image || !image.complete) {
                    return;
                }

                const width = image.width || 120;
                const height = image.height || 90;
                const x = worldX - width / 2;
                const y = worldY - height / 2;

                Draw.ctx.save();
                Draw.ctx.globalAlpha = 0.9;
                Draw.ctx.drawImage(image, x, y, width, height);
                Draw.ctx.restore();
                return;
            }

            case 'grass': {
                Grass.init();
                const image = Grass.getEditorImage(palette.variant);
                if (!image || !image.complete) {
                    return;
                }

				const bg = Draw.backgroundCtx;
				if (!bg) {
					return;
				}

                const width = image.width || 64;
                const height = image.height || 64;
                const x = worldX - width / 2;
                const y = worldY - height / 2;

				// Grass must be previewed on the background layer.
				Camera.beginWorldFor(bg);
				bg.save();
				bg.globalAlpha = 0.9;
				bg.drawImage(image, x, y, width, height);
				bg.restore();
				Camera.endWorldFor(bg);
                return;
            }

            case 'ground': {
                Draw.ctx.save();
                Draw.ctx.beginPath();
                Draw.ctx.arc(worldX, worldY, MapEditor.brushRadius, 0, Math.PI * 2);
                Draw.ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
                Draw.ctx.fill();
                Draw.ctx.lineWidth = 2 / Camera.zoom;
                Draw.ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
                Draw.ctx.stroke();
                Draw.ctx.restore();
                return;
            }

            case 'wolf': {
                if (!MapEditor.wolfGhostImage) {
                    MapEditor.wolfGhostImage = new Image();
                    MapEditor.wolfGhostImage.src = Wolf.EDITOR_IMAGE_URL;
                }
                const image = MapEditor.wolfGhostImage;
                if (!image.complete || !image.width) {
                    return;
                }
                const width = Wolf.DISPLAY_WIDTH_PX;
                const height = width / image.width * image.height;
                MapEditor.drawRadiusCircle(worldX, worldY, MapEditor.wolfRadius);
                Draw.ctx.save();
                Draw.ctx.globalAlpha = 0.9;
                Draw.ctx.drawImage(image, worldX - width / 2, worldY - height / 2, width, height);
                Draw.ctx.restore();
                return;
            }

            case 'hare': {
                if (!MapEditor.hareGhostImage) {
                    MapEditor.hareGhostImage = new Image();
                    MapEditor.hareGhostImage.src = Hare.EDITOR_IMAGE_URL;
                }
                const image = MapEditor.hareGhostImage;
                if (!image.complete || !image.width) {
                    return;
                }
                const width = Hare.DISPLAY_WIDTH_PX;
                const height = width / image.width * image.height;
                MapEditor.drawRadiusCircle(worldX, worldY, MapEditor.hareRadius);
                Draw.ctx.save();
                Draw.ctx.globalAlpha = 0.9;
                Draw.ctx.drawImage(image, worldX - width / 2, worldY - height / 2, width, height);
                Draw.ctx.restore();
                return;
            }

            case 'deer': {
                if (!MapEditor.deerGhostImage) {
                    MapEditor.deerGhostImage = new Image();
					MapEditor.deerGhostImage.src = Deer.EDITOR_IMAGE_URL;
                }

                const image = MapEditor.deerGhostImage;
                if (!image.complete) {
                    return;
                }

                const width = image.width || 96;
                const height = image.height || 96;
                const x = worldX - width / 2;
                const y = worldY - height / 2;

                MapEditor.drawRadiusCircle(worldX, worldY, MapEditor.deerRadius);

                Draw.ctx.save();
                Draw.ctx.globalAlpha = 0.9;
                Draw.ctx.drawImage(image, x, y, width, height);
                Draw.ctx.restore();
                return;
            }
        }
    }

    private static drawRadiusCircle(centerX: number, centerY: number, radius: number): void {
        const r = Math.max(1, radius);
        Draw.ctx.save();
        Draw.ctx.beginPath();
        Draw.ctx.arc(centerX, centerY, r, 0, Math.PI * 2);
        Draw.ctx.fillStyle = 'rgba(38, 200, 80, 0.16)';
        Draw.ctx.fill();
        Draw.ctx.lineWidth = 2 / Camera.zoom;
        Draw.ctx.strokeStyle = 'rgba(38, 200, 80, 0.95)';
        Draw.ctx.stroke();
        Draw.ctx.restore();
    }

    private static drawResizeHandles(bounds: { x: number; y: number; width: number; height: number }): void {
        const size = 10 / Camera.zoom;
        Draw.ctx.lineWidth = 2 / Camera.zoom;
        Draw.ctx.fillStyle = '#fff7e0';
        Draw.ctx.strokeStyle = '#111111';
        MapEditor.getFrameCorners(bounds).forEach(corner => {
            Draw.ctx.fillRect(corner.x - size / 2, corner.y - size / 2, size, size);
            Draw.ctx.strokeRect(corner.x - size / 2, corner.y - size / 2, size, size);
        });
    }

    private static drawDeleteButton(resource: EditorSelectable, bounds: { x: number; y: number; width: number; height: number }): void {
        const size = 26 / Camera.zoom;
        const contourPadding = 6 / Camera.zoom;
        const inset = 4 / Camera.zoom;

        const contourX = bounds.x - contourPadding;
        const contourY = bounds.y - contourPadding;
        const contourWidth = bounds.width + contourPadding * 2;

        // Place inside the contour (top-right corner)
        const x = contourX + contourWidth - size - inset;
        const y = contourY + inset;

        Draw.ctx.lineWidth = 2 / Camera.zoom;
        Draw.ctx.fillStyle = '#fff7e0';
        Draw.ctx.strokeStyle = '#111111';
        Draw.ctx.fillRect(x, y, size, size);
        Draw.ctx.strokeRect(x, y, size, size);

        // trash can icon (lid + handle + body)
        Draw.ctx.strokeStyle = '#d14300';
        Draw.ctx.lineCap = 'round';
        Draw.ctx.lineJoin = 'round';

        const lidY = y + size * 0.28;
        const bodyTopY = y + size * 0.38;
        const bodyBottomY = y + size * 0.78;
        const leftX = x + size * 0.30;
        const rightX = x + size * 0.70;

        Draw.ctx.beginPath();
        // lid
        Draw.ctx.moveTo(x + size * 0.26, lidY);
        Draw.ctx.lineTo(x + size * 0.74, lidY);
        // handle
        Draw.ctx.moveTo(x + size * 0.44, y + size * 0.22);
        Draw.ctx.lineTo(x + size * 0.56, y + size * 0.22);
        Draw.ctx.moveTo(x + size * 0.46, y + size * 0.22);
        Draw.ctx.lineTo(x + size * 0.46, y + size * 0.26);
        Draw.ctx.moveTo(x + size * 0.54, y + size * 0.22);
        Draw.ctx.lineTo(x + size * 0.54, y + size * 0.26);
        // body outline
        Draw.ctx.moveTo(leftX, bodyTopY);
        Draw.ctx.lineTo(leftX, bodyBottomY);
        Draw.ctx.lineTo(rightX, bodyBottomY);
        Draw.ctx.lineTo(rightX, bodyTopY);
        // inner slats
        Draw.ctx.moveTo(x + size * 0.40, bodyTopY + size * 0.04);
        Draw.ctx.lineTo(x + size * 0.40, bodyBottomY - size * 0.04);
        Draw.ctx.moveTo(x + size * 0.50, bodyTopY + size * 0.04);
        Draw.ctx.lineTo(x + size * 0.50, bodyBottomY - size * 0.04);
        Draw.ctx.moveTo(x + size * 0.60, bodyTopY + size * 0.04);
        Draw.ctx.lineTo(x + size * 0.60, bodyBottomY - size * 0.04);
        Draw.ctx.stroke();

        MapEditor.deleteButtonRect = { resourceId: resource.id, x, y, size };
    }

    /** Кнопка слева от корзины: стрелка вниз — убрать декаль под поверхность, вверх — вернуть над ней */
    private static drawLayerButton(grass: Grass): void {
        const deleteRect = MapEditor.deleteButtonRect;
        if (!deleteRect) {
            return;
        }

        const size = deleteRect.size;
        const gap = 4 / Camera.zoom;
        const x = deleteRect.x - size - gap;
        const y = deleteRect.y;

        Draw.ctx.lineWidth = 2 / Camera.zoom;
        Draw.ctx.fillStyle = '#fff7e0';
        Draw.ctx.strokeStyle = '#111111';
        Draw.ctx.fillRect(x, y, size, size);
        Draw.ctx.strokeRect(x, y, size, size);

        // стрелка: вниз — если сейчас над поверхностью, вверх — если под ней
        const isDown = !grass.isBelowGround;
        const centerX = x + size / 2;
        const tipY = y + size * (isDown ? 0.78 : 0.22);
        const tailY = y + size * (isDown ? 0.22 : 0.78);
        const headY = tipY + size * (isDown ? -0.22 : 0.22);
        Draw.ctx.strokeStyle = '#2c6e1f';
        Draw.ctx.lineWidth = 3 / Camera.zoom;
        Draw.ctx.lineCap = 'round';
        Draw.ctx.lineJoin = 'round';
        Draw.ctx.beginPath();
        Draw.ctx.moveTo(centerX, tailY);
        Draw.ctx.lineTo(centerX, tipY);
        Draw.ctx.moveTo(centerX - size * 0.2, headY);
        Draw.ctx.lineTo(centerX, tipY);
        Draw.ctx.lineTo(centerX + size * 0.2, headY);
        Draw.ctx.stroke();

        MapEditor.layerButtonRect = { resourceId: grass.id, x, y, size };
    }

    private static tryClickLayerButton(worldX: number, worldY: number): boolean {
        const rect = MapEditor.layerButtonRect;
        if (!rect || worldX < rect.x || worldX > rect.x + rect.size || worldY < rect.y || worldY > rect.y + rect.size) {
            return false;
        }

        const grass = Floor.getGrassById(rect.resourceId);
        if (!grass) {
            return false;
        }
        grass.isBelowGround = !grass.isBelowGround;
        MapEditor.selectedResourceId = grass.id;
        MapEditor.saveTempMap();
        MapEditor.notify();
        return true;
    }

    private static tryClickDeleteButton(worldX: number, worldY: number): boolean {
        if (!MapEditor.deleteButtonRect) {
            return false;
        }

        const rect = MapEditor.deleteButtonRect;
        const isInside = worldX >= rect.x && worldX <= rect.x + rect.size
            && worldY >= rect.y && worldY <= rect.y + rect.size;

        if (isInside) {
            MapEditor.deleteResource(rect.resourceId);
            return true;
        }

        return false;
    }

    private static deleteResource(resourceId: string): void {
        const obj = MapEditor.getObjectById(resourceId);
        if (!obj) {
            return;
        }

        if (obj instanceof Grass) {
            Floor.removeGrass(obj.id);
        }
        else if (obj instanceof Deer || obj instanceof Hare || obj instanceof Wolf) {
            Animals.removeById(obj.id);
        }
        else {
            Resources.DestroyResource(resourceId);
            Resources.resortMined();
        }
        MapEditor.clearSelection();
        MapEditor.saveTempMap();
    }

    private static placePalette(worldX: number, worldY: number, palette: PaletteSelection): void {
        let newResource: ResourceMined | null = null;
        let newGrass: Grass | null = null;
        let newAnimal: Animal | null = null;
        switch (palette.type) {
            case 'tree':
                Tree.init();
                newResource = new Tree(worldX, worldY, palette.variant ?? 0);
                // Align tree center to click point for easier placement
                const width = newResource.width || 120;
                const height = newResource.height || 140;
                newResource.x = worldX - width / 2;
                newResource.y = worldY - height / 2;
                break;

            case 'fruit_tree': {
                FruitTree.init();
                newResource = new FruitTree(worldX, worldY);
                // Align center to click point for easier placement
                const fruitWidth = newResource.width || 120;
                const fruitHeight = newResource.height || 140;
                newResource.x = worldX - fruitWidth / 2;
                newResource.y = worldY - fruitHeight / 2;
                break;
            }

            case 'bush': {
                Bush.init();
                newResource = new Bush(worldX, worldY, palette.variant ?? 0);
                const bushWidth = newResource.width || 120;
                const bushHeight = newResource.height || 90;
                newResource.x = worldX - bushWidth / 2;
                newResource.y = worldY - bushHeight / 2;
                break;
            }

            case 'grass':
                Grass.init();
                newGrass = new Grass(worldX, worldY, palette.variant ?? 0);
                // Align to click center for easier placement
                newGrass.x = worldX - newGrass.width / 2;
                newGrass.y = worldY - newGrass.height / 2;
                break;

            case 'wolf': {
                Wolf.init();
                const wolf = new Wolf(worldX, worldY, MapEditor.wolfRadius);
                newAnimal = wolf;
                break;
            }

            case 'hare': {
                Hare.init();
                const hare = new Hare(worldX, worldY, MapEditor.hareRadius);
                hare.x = worldX - hare.width / 2;
                hare.y = worldY - hare.height / 2;
                newAnimal = hare;
                break;
            }

            case 'deer': {
                Deer.init();
                const deer = new Deer(worldX, worldY, MapEditor.deerRadius);
                const width = deer.width || 96;
                const height = deer.height || 96;
                deer.x = worldX - width / 2;
                deer.y = worldY - height / 2;
                newAnimal = deer;
                break;
            }
        }

        MapEditor.ensureGroundAround(newResource ?? newGrass ?? newAnimal);

        if (newResource) {
            Resources.AddResource(newResource);
            Resources.resortMined();
            MapEditor.selectedResourceId = newResource.id;
            MapEditor.saveTempMap();
            MapEditor.notify();
        }

		if (newGrass) {
			Floor.addGrass(newGrass);
			MapEditor.selectedResourceId = newGrass.id;
			MapEditor.saveTempMap();
			MapEditor.notify();
		}

        if (newAnimal) {
            Animals.add(newAnimal);
            MapEditor.selectedResourceId = newAnimal.id;
            MapEditor.saveTempMap();
            MapEditor.notify();
        }
    }

    /**
     * Сохраняет карту и кладёт предыдущее состояние в историю.
     * coalesceKey: серия изменений с одинаковым ключом = один шаг отмены.
     */
    private static saveTempMap(coalesceKey: string | null = null): void {
        const current = MapStorage.persistTempFromResources();
        if (JSON.stringify(current) === JSON.stringify(MapEditor.lastSnapshot)) {
            return;
        }

        const now = Date.now();
        const isCoalesced = coalesceKey !== null
            && coalesceKey === MapEditor.lastCoalesceKey
            && now - MapEditor.lastChangeAtMs < MapEditor.COALESCE_MS;

        if (!isCoalesced) {
            MapEditor.pushHistory({ kind: 'map', map: MapEditor.lastSnapshot });
        }

        MapEditor.lastSnapshot = current;
        MapEditor.lastCoalesceKey = coalesceKey;
        MapEditor.lastChangeAtMs = now;
    }

    private static resetHistory(): void {
        MapEditor.history = [];
        MapEditor.lastSnapshot = MapStorage.exportFromResources();
        MapEditor.lastCoalesceKey = null;
        MapEditor.lastChangeAtMs = 0;
    }

    /** Ctrl+Z — отменить последнее действие */
    static undo(): boolean {
        if (!MapEditor.isActive) {
            return false;
        }

        const entry = MapEditor.history.pop();
        if (!entry) {
            return false;
        }

        if (entry.kind === 'ground') {
            MapEditor.brushStroke = null;
            Ground.restore(entry.snapshot);
            MapStorage.saveTempGround();
            return true;
        }

        const previous = entry.map;

        // корректно уничтожаем текущих животных перед пересозданием карты
        Animals.all.slice().forEach(animal => Animals.removeById(animal.id));
        MapStorage.applyMap(previous);
        MapStorage.saveTemp(previous);

        MapEditor.lastSnapshot = previous;
        MapEditor.lastCoalesceKey = null;
        MapEditor.lastChangeAtMs = 0;
        MapEditor.draggingResourceId = null;
        MapEditor.dragOffset = null;
        MapEditor.clearSelection();
        return true;
    }

    private static findResource(worldX: number, worldY: number): EditorSelectable | null {
        // Animals are visually above resources, so check them first
        for (let i = Animals.all.length - 1; i >= 0; i--) {
            const animal = Animals.all[i];
            if (MapEditor.isPointInside(animal, worldX, worldY)) {
                return animal;
            }
        }

        // First check normal resources (they are visually above the floor)
        const all: Array<ResourceCollected | ResourceMined> = [
            ...Resources.allCollected,
            ...Resources.allMined
        ];

        for (let i = all.length - 1; i >= 0; i--) {
            const resource = all[i];
            if (MapEditor.isPointInside(resource, worldX, worldY)) {
                return resource;
            }
        }

        // Then check floor grass
        for (let i = Floor.grass.length - 1; i >= 0; i--) {
            const g = Floor.grass[i];
            if (g.containsPoint(worldX, worldY)) {
                return g;
            }
        }

        return null;
    }

    private static isPointInside(resource: EditorSelectable, worldX: number, worldY: number): boolean {
        const bounds = MapEditor.getBounds(resource);
        if (worldX < bounds.x || worldX > bounds.x + bounds.width || worldY < bounds.y || worldY > bounds.y + bounds.height) {
            return false;
        }

        if (resource.containsPoint(worldX - resource.x, worldY - resource.y)) {
            return true;
        }

        return true; // fallback to bounding box if currentCanvas is not ready
    }

    private static getBounds(resource: EditorSelectable): { x: number; y: number; width: number; height: number } {
        if (resource instanceof Grass) {
            return {
                x: resource.x,
                y: resource.y,
                width: resource.width,
                height: resource.height,
            };
        }

        if (resource.currentCanvas) {
            const width = resource.currentCanvas.width;
            const height = resource.currentCanvas.height;
            return {
                x: resource.centerX - width / 2,
                y: resource.centerY - height / 2,
                width,
                height,
            };
        }

        return {
            x: resource.x,
            y: resource.y,
            width: resource.width,
            height: resource.height,
        };
    }

    private static getObjectById(resourceId: string | null): EditorSelectable | null {
        if (!resourceId) {
            return null;
        }

        const animal = Animals.all.find(a => a.id === resourceId);
        if (animal) {
            return animal;
        }

        const found = Resources.allMined.find(r => r.id === resourceId)
            || Resources.allCollected.find(r => r.id === resourceId);
        if (found) {
            return found;
        }

        return Floor.getGrassById(resourceId);
    }
}

type EditorSelectable = ResourceCollected | ResourceMined | Grass | Animal;
