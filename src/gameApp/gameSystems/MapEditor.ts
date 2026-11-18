import { Buildings } from '../buildings/Buildings';
import { Draw } from './Draw';
import { Camera } from './Camera';
import { Mouse } from '../gamer/Mouse';
import { Resources } from '../resources/Resources';
import { ResourceCollected } from '../resources/collected/ResourceCollected';
import { ResourceMined } from '../resources/mined/ResourceMined';
import { MapStorage } from '../resources/MapStorage';
import { Tree } from '../resources/mined/Tree';
import { FruitTree } from '../resources/mined/FruitTree';
import { Bush } from '../resources/mined/Bush';
import { Floor } from '../floor/Floor';
import { Grass } from '../floor/Grass';
import { Animals } from '../animals/Animals';
import { Animal } from '../animals/Animal';
import { Deer } from '../animals/Deer';
import { Hare } from '../animals/Hare';


export type PaletteSelection =
    | { type: 'tree'; variant: number }
    | { type: 'fruit_tree' }
    | { type: 'bush'; variant: number }
    | { type: 'grass'; variant: number }
    | { type: 'deer' }
    | { type: 'hare' };

export type MapEditorUiState = {
    palette: PaletteSelection | null;
    selectedResourceId: string | null;
    hoveredResourceId: string | null;
    selectedKind: 'tree' | 'fruit_tree' | 'bush' | 'grass' | 'deer' | 'hare' | null;
    deerRadius: number | null;
};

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
        return MapEditor.isActive && MapEditor.draggingResourceId !== null;
    }
    private static dragOffset: { x: number; y: number } | null = null;
    private static deleteButtonRect: { resourceId: string; x: number; y: number; size: number } | null = null;

    private static deerRadius: number = Deer.DEFAULT_RADIUS;
    private static deerGhostImage: HTMLImageElement | null = null;
    private static hareRadius: number = Hare.DEFAULT_RADIUS;
    private static hareGhostImage: HTMLImageElement | null = null;

    private static listeners: Array<(state: MapEditorUiState) => void> = [];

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
        const selectedKind: 'tree' | 'fruit_tree' | 'bush' | 'grass' | 'deer' | 'hare' | null =
            selectedObject instanceof Hare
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

        const deerRadius: number | null =
            selectedObject instanceof Deer || selectedObject instanceof Hare
                ? selectedObject.radius
                : this.palette?.type === 'deer'
                    ? this.deerRadius
                    : this.palette?.type === 'hare'
                        ? this.hareRadius
                        : null;

        return {
            palette: this.palette,
            selectedResourceId: this.selectedResourceId,
            hoveredResourceId: this.hoveredResourceId,
            selectedKind,
            deerRadius,
        };
    }

    static enter(): void {
        MapEditor.isActive = true;
        Buildings.cancelPlacing();
        Buildings.select(null);
        MapEditor.palette = null;
        MapEditor.hoveredResourceId = null;
        MapEditor.selectedResourceId = null;
        MapEditor.draggingResourceId = null;
        MapEditor.dragOffset = null;
        MapEditor.deleteButtonRect = null;
        MapEditor.lastPointerWorld = null;
        MapEditor.notify();
    }

    static exit(): void {
        MapEditor.isActive = false;
        MapEditor.palette = null;
        MapEditor.hoveredResourceId = null;
        MapEditor.selectedResourceId = null;
        MapEditor.draggingResourceId = null;
        MapEditor.dragOffset = null;
        MapEditor.deleteButtonRect = null;
        MapEditor.lastPointerWorld = null;
        MapEditor.notify();
    }

    static setPalette(palette: PaletteSelection | null): void {
        MapEditor.palette = palette;
        MapEditor.selectedResourceId = null;
        MapEditor.draggingResourceId = null;
        MapEditor.dragOffset = null;
        MapEditor.notify();
    }

    /** Радиус спавна для выбранного/создаваемого животного (олень или заяц) */
    static setDeerRadius(radius: number): void {
        const selected = MapEditor.getObjectById(MapEditor.selectedResourceId);
        if (selected instanceof Hare || MapEditor.palette?.type === 'hare') {
            MapEditor.hareRadius = radius;
        }
        else {
            MapEditor.deerRadius = radius;
        }

        if (selected instanceof Deer || selected instanceof Hare) {
            selected.radius = radius;
            MapEditor.saveTempMap();
        }

        MapEditor.notify();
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

        const hovered = MapEditor.palette ? null : MapEditor.findResource(worldX, worldY);
        MapEditor.hoveredResourceId = hovered?.id ?? null;

        if (Mouse.isRightClick) {
            MapEditor.setPalette(null);
            MapEditor.clearSelection();
            Mouse.isRightClick = false;
            return;
        }

        if (MapEditor.draggingResourceId && !Mouse.isLeftDown) {
            MapEditor.draggingResourceId = null;
            MapEditor.dragOffset = null;
            MapEditor.saveTempMap();
        }

        if (MapEditor.draggingResourceId && Mouse.isLeftDown) {
            const dragged = MapEditor.getObjectById(MapEditor.draggingResourceId);
            if (dragged && MapEditor.dragOffset) {
                dragged.x = worldX - MapEditor.dragOffset.x;
                dragged.y = worldY - MapEditor.dragOffset.y;

				if (!(dragged instanceof Grass) && !(dragged instanceof Deer) && !(dragged instanceof Hare)) {
					Resources.resortMined();
				}
            }
            return;
        }

        if (Mouse.isClick) {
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
        if (!resource) {
            return;
        }

        if (MapEditor.selectedResourceId && (resource instanceof Deer || resource instanceof Hare)) {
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
        else if (obj instanceof Deer || obj instanceof Hare) {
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

    private static saveTempMap(): void {
        MapStorage.persistTempFromResources();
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
