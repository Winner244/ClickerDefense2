import * as React from 'react';
import { connect } from 'react-redux';

import { MapEditor, PaletteSelection, MapEditorUiState } from '../../../gameApp/gameSystems/MapEditor';
import { MapStorage } from '../../../gameApp/resources/MapStorage';
import { Game } from '../../../gameApp/gameSystems/Game';
import { Menu } from '../../components/Menu/Menu';
import { Tree } from '../../../gameApp/resources/mined/Tree';
import { FruitTree } from '../../../gameApp/resources/mined/FruitTree';
import { Bush } from '../../../gameApp/resources/mined/Bush';
import { Grass } from '../../../gameApp/floor/Grass';
import { Ground } from '../../../gameApp/floor/Ground';
import { Deer } from '../../../gameApp/animals/Deer';
import { Hare } from '../../../gameApp/animals/Hare';
import { Wolf } from '../../../gameApp/animals/Wolf';

import { ApplicationState } from '../../store';
import * as SettingsStore from '../../store/SettingsStore';

import './EditMapPage.scss';



type State = {
    ui: MapEditorUiState;
    saveStatus: string | null;
    isResourcesOpen: boolean;
    isBushesOpen: boolean;
    isGrassOpen: boolean;
    isGroundOpen: boolean;
    isAnimalsOpen: boolean;
    isControlsOpen: boolean;
};
    
const treeVariants = Tree.EDITOR_VARIANT_IMAGE_URLS;
const grassVariants = Grass.EDITOR_VARIANT_IMAGE_URLS;
const bushVariants = Bush.EDITOR_VARIANT_IMAGE_URLS;

type Props = SettingsStore.SettingsState;

export class EditMapPage extends React.Component<Props, State> {
    private unsubscribe?: () => void;
    private saveTimer?: number;

    constructor(props: Props) {
        super(props);

        this.state = {
            ui: { palette: null, hoveredResourceId: null, selectedResourceId: null, selectedKind: null, deerRadius: null, brushRadius: 160 },
            saveStatus: null,
            isResourcesOpen: true,
            isBushesOpen: true,
            isGrassOpen: true,
            isGroundOpen: true,
            isAnimalsOpen: true,
            isControlsOpen: true,
        };
    }

    componentDidMount(): void {
        Tree.init();
        FruitTree.init();
        Bush.init();
        Grass.init();
        Deer.init();
        Hare.init();
        Wolf.init();
        MapStorage.loadWorkingToResources();
        MapStorage.persistTempFromResources();
        MapEditor.enter();
        Menu.hide();
        Game.continue();

        this.unsubscribe = MapEditor.subscribe(ui => this.setState({ ui }));
    }

    componentWillUnmount(): void {
        if (this.unsubscribe) {
            this.unsubscribe();
        }
        MapEditor.setUiBlocked(false);
        MapEditor.exit();
        MapStorage.persistTempFromResources();
        Game.pause();
        Menu.show();

        if (this.saveTimer) {
            window.clearTimeout(this.saveTimer);
        }
    }

    onSelectTree(variantIndex: number): void {
        const nextPalette: PaletteSelection | null =
            this.state.ui.palette?.type === 'tree' && this.state.ui.palette?.variant === variantIndex
                ? null
                : { type: 'tree', variant: variantIndex };

        MapEditor.setPalette(nextPalette);
    }

    onSelectBush(variantIndex: number): void {
        const nextPalette: PaletteSelection | null =
            this.state.ui.palette?.type === 'bush' && this.state.ui.palette?.variant === variantIndex
                ? null
                : { type: 'bush', variant: variantIndex };

        MapEditor.setPalette(nextPalette);
    }

    onSelectGrass(variantIndex: number): void {
        const nextPalette: PaletteSelection | null =
            this.state.ui.palette?.type === 'grass' && this.state.ui.palette?.variant === variantIndex
                ? null
                : { type: 'grass', variant: variantIndex };

        MapEditor.setPalette(nextPalette);
    }

    onSelectGround(type: number): void {
        const nextPalette: PaletteSelection | null =
            this.state.ui.palette?.type === 'ground' && this.state.ui.palette?.variant === type
                ? null
                : { type: 'ground', variant: type };

        MapEditor.setPalette(nextPalette);
    }

    onSelectDeer(): void {
        const nextPalette: PaletteSelection | null = this.state.ui.palette?.type === 'deer' ? null : { type: 'deer' };
        MapEditor.setPalette(nextPalette);
    }

    onSelectHare(): void {
        const nextPalette: PaletteSelection | null = this.state.ui.palette?.type === 'hare' ? null : { type: 'hare' };
        MapEditor.setPalette(nextPalette);
    }

    onSelectWolf(): void {
        const nextPalette: PaletteSelection | null = this.state.ui.palette?.type === 'wolf' ? null : { type: 'wolf' };
        MapEditor.setPalette(nextPalette);
    }

    onSelectFruitTree(): void {
        const nextPalette: PaletteSelection | null = this.state.ui.palette?.type === 'fruit_tree' ? null : { type: 'fruit_tree' };
        MapEditor.setPalette(nextPalette);
    }

    toggleSection(section: 'resources' | 'bushes' | 'grass' | 'ground' | 'animals' | 'controls'): void {
        switch (section) {
            case 'resources':
                this.setState({ isResourcesOpen: !this.state.isResourcesOpen });
                return;
            case 'bushes':
                this.setState({ isBushesOpen: !this.state.isBushesOpen });
                return;
            case 'grass':
                this.setState({ isGrassOpen: !this.state.isGrassOpen });
                return;
            case 'ground':
                this.setState({ isGroundOpen: !this.state.isGroundOpen });
                return;
            case 'animals':
                this.setState({ isAnimalsOpen: !this.state.isAnimalsOpen });
                return;
            case 'controls':
                this.setState({ isControlsOpen: !this.state.isControlsOpen });
                return;
        }
    }

    renderSectionTitle(section: 'resources' | 'bushes' | 'grass' | 'ground' | 'animals' | 'controls', label: string, isOpen: boolean): React.ReactNode {
        return <div
            className='edit-map__sectionTitle'
            onClick={() => this.toggleSection(section)}
            role='button'
            aria-expanded={isOpen}
        >
            <span>{label}</span>
            <span className={'edit-map__chevron' + (isOpen ? ' edit-map__chevron--open' : '')} aria-hidden='true'></span>
        </div>;
    }

    onSave(): void {
        MapStorage.commitTempToSaved();
        this.setState({ saveStatus: this.props.language.EditMap.SavedStatusLabel });
        if (this.saveTimer) {
            window.clearTimeout(this.saveTimer);
        }
        this.saveTimer = window.setTimeout(() => this.setState({ saveStatus: null }), 2200);
    }

    render(): React.ReactNode {
        const lang = this.props.language.EditMap;
        const isDeerPaletteSelected = this.state.ui.palette?.type === 'deer';
        const isDeerSelected = this.state.ui.selectedKind === 'deer';
        const isHarePaletteSelected = this.state.ui.palette?.type === 'hare';
        const isHareSelected = this.state.ui.selectedKind === 'hare';
        const isWolfPaletteSelected = this.state.ui.palette?.type === 'wolf';
        const isWolfSelected = this.state.ui.selectedKind === 'wolf';
        const deerRadius = this.state.ui.deerRadius;

        return <div className='edit-map'>
            <div className='edit-map__panel' onMouseEnter={() => MapEditor.setUiBlocked(true)} onMouseLeave={() => MapEditor.setUiBlocked(false)}>
                <div className='edit-map__header'>
                    <div className='edit-map__title'>{lang.HeaderLabel}</div>
                    <div className='edit-map__subtitle'>{lang.SubtitleLabel}</div>
                </div>

                <div className='edit-map__section'>
                    {this.renderSectionTitle('ground', lang.SectionGroundLabel, this.state.isGroundOpen)}
                    {this.state.isGroundOpen ? (
                        <>
                            <div className='edit-map__items'>
                                {Ground.TEXTURE_URLS.map((src, type) => {
                                    const isSelected = this.state.ui.palette?.type === 'ground' && this.state.ui.palette.variant === type;
                                    const label = lang.GroundTypeLabels[type] ?? '#' + (type + 1);
                                    return <button
                                        key={type}
                                        className={'edit-map__itemButton' + (isSelected ? ' edit-map__itemButton--selected' : '')}
                                        onClick={() => this.onSelectGround(type)}
                                        aria-pressed={isSelected}
                                        title={label}
                                    >
                                        <img src={src} alt={label} />
                                        <span className='edit-map__itemLabel'>{label}</span>
                                    </button>;
                                })}
                                {(() => {
                                    const isSelected = this.state.ui.palette?.type === 'ground' && this.state.ui.palette.variant === Ground.TYPE_EMPTY;
                                    return <button
                                        key='erase'
                                        className={'edit-map__itemButton' + (isSelected ? ' edit-map__itemButton--selected' : '')}
                                        onClick={() => this.onSelectGround(Ground.TYPE_EMPTY)}
                                        aria-pressed={isSelected}
                                        title={lang.GroundEraseLabel}
                                        aria-label={lang.GroundEraseLabel}
                                    >
                                        <span className='edit-map__eraseIcon' aria-hidden='true'></span>
                                        <span className='edit-map__itemLabel'>{lang.GroundEraseLabel}</span>
                                    </button>;
                                })()}
                            </div>
                            {this.state.ui.palette?.type === 'ground' ? (
                                <div className='edit-map__slider'>
                                    <div className='edit-map__sliderLabel'>
                                        {lang.BrushSizeLabel}: <b>{this.state.ui.brushRadius}</b>
                                    </div>
                                    <input
                                        type='range'
                                        min={MapEditor.BRUSH_RADIUS_MIN}
                                        max={MapEditor.BRUSH_RADIUS_MAX}
                                        step={16}
                                        value={this.state.ui.brushRadius}
                                        onChange={(e) => MapEditor.setBrushRadius(Number(e.target.value))}
                                    />
                                </div>
                            ) : null}
                            <button className='edit-map__saveButton' onClick={() => MapEditor.regenerateGround()}>{lang.GenerateGroundButtonLabel}</button>
                        </>
                    ) : null}
                </div>

                <div className='edit-map__section'>
                    {this.renderSectionTitle('resources', lang.SectionResourcesTreesLabel, this.state.isResourcesOpen)}
                    {this.state.isResourcesOpen ? (
                        <div className='edit-map__items'>
                            {treeVariants.map((src, i) => {
                                const isSelected = this.state.ui.palette?.type === 'tree' && this.state.ui.palette.variant === i;
                                return <button
                                    key={i}
                                    className={'edit-map__itemButton' + (isSelected ? ' edit-map__itemButton--selected' : '')}
                                    onClick={() => this.onSelectTree(i)}
                                    aria-pressed={isSelected}
                                >
                                    <img src={src} alt={lang.TreeLabel + ' ' + (i + 1)} />
                                    <span className='edit-map__itemLabel'>#{i + 1}</span>
                                </button>;
                            })}

                            {(() => {
                                const isSelected = this.state.ui.palette?.type === 'fruit_tree';
                                return <button
                                    key='fruit_tree'
                                    className={'edit-map__itemButton' + (isSelected ? ' edit-map__itemButton--selected' : '')}
                                    onClick={() => this.onSelectFruitTree()}
                                    aria-pressed={isSelected}
                                >
                                    <img src={FruitTree.EDITOR_IMAGE_URL} alt={lang.FruitTreeLabel} />
                                    <span className='edit-map__itemLabel'>{lang.FruitTreeShortLabel}</span>
                                </button>;
                            })()}
                        </div>
                    ) : null}
                </div>

                <div className='edit-map__section'>
                    {this.renderSectionTitle('bushes', lang.SectionBushesLabel, this.state.isBushesOpen)}
                    {this.state.isBushesOpen ? (
                        <div className='edit-map__items'>
                            {bushVariants.map((src, i) => {
                                const isSelected = this.state.ui.palette?.type === 'bush' && this.state.ui.palette.variant === i;
                                const isBerry = Bush.isBerryVariant(i);
                                const label = isBerry ? lang.BerryBushLabel : lang.BushLabel;
                                return <button
                                    key={i}
                                    className={'edit-map__itemButton' + (isSelected ? ' edit-map__itemButton--selected' : '')}
                                    onClick={() => this.onSelectBush(i)}
                                    aria-pressed={isSelected}
                                    title={label}
                                >
                                    <img src={src} alt={label} />
                                    <span className='edit-map__itemLabel'>{isBerry ? lang.BerryBushShortLabel : '#' + (i + 1)}</span>
                                </button>;
                            })}
                        </div>
                    ) : null}
                </div>

                <div className='edit-map__section'>
                    {this.renderSectionTitle('grass', lang.SectionFloorLabel, this.state.isGrassOpen)}
                    <div className='edit-map__sectionSubtitle' onClick={() => this.toggleSection('grass')}>{lang.SectionFloorGrassLabel}</div>
                    {this.state.isGrassOpen ? (
                        <div className='edit-map__items'>
                            {grassVariants.map((src, i) => {
                                const isSelected = this.state.ui.palette?.type === 'grass' && this.state.ui.palette.variant === i;
                                return <button
                                    key={i}
                                    className={'edit-map__itemButton' + (isSelected ? ' edit-map__itemButton--selected' : '')}
                                    onClick={() => this.onSelectGrass(i)}
                                    aria-pressed={isSelected}
                                >
                                    <img src={src} alt={lang.GrassLabel + ' ' + (i + 1)} />
                                    <span className='edit-map__itemLabel'>#{i + 1}</span>
                                </button>;
                            })}
                        </div>
                    ) : null}
                </div>

                <div className='edit-map__section'>
                    {this.renderSectionTitle('animals', lang.SectionAnimalsLabel, this.state.isAnimalsOpen)}
                    <div className='edit-map__sectionSubtitle' onClick={() => this.toggleSection('animals')}>{lang.SectionAnimalsDeerLabel}</div>
                    {this.state.isAnimalsOpen ? (
                        <>
                            <div className='edit-map__items'>
                                <button
                                    className={'edit-map__itemButton' + (isDeerPaletteSelected ? ' edit-map__itemButton--selected' : '')}
                                    onClick={() => this.onSelectDeer()}
                                    aria-pressed={isDeerPaletteSelected}
                                >
                                    <img src={Deer.EDITOR_IMAGE_URL} alt={lang.SectionAnimalsDeerLabel} />
                                    <span className='edit-map__itemLabel'>{lang.SectionAnimalsDeerLabel}</span>
                                </button>
                                <button
                                    className={'edit-map__itemButton' + (isHarePaletteSelected ? ' edit-map__itemButton--selected' : '')}
                                    onClick={() => this.onSelectHare()}
                                    aria-pressed={isHarePaletteSelected}
                                >
                                    <img src={Hare.EDITOR_IMAGE_URL} alt={lang.SectionAnimalsHareLabel} />
                                    <span className='edit-map__itemLabel'>{lang.SectionAnimalsHareLabel}</span>
                                </button>
                                <button
                                    className={'edit-map__itemButton' + (isWolfPaletteSelected ? ' edit-map__itemButton--selected' : '')}
                                    onClick={() => this.onSelectWolf()}
                                    aria-pressed={isWolfPaletteSelected}
                                >
                                    <img src={Wolf.EDITOR_IMAGE_URL} alt={lang.SectionAnimalsWolfLabel} />
                                    <span className='edit-map__itemLabel'>{lang.SectionAnimalsWolfLabel}</span>
                                </button>
                            </div>

                            {(isDeerPaletteSelected || isDeerSelected || isHarePaletteSelected || isHareSelected || isWolfPaletteSelected || isWolfSelected) && deerRadius != null ? (
                                <div className='edit-map__slider'>
                                    <div className='edit-map__sliderLabel'>
                                        {lang.AnimalCreatingRadiusLabel}: <b>{deerRadius}</b>
                                    </div>
                                    <input
                                        type='range'
                                        min={200}
                                        max={3000}
                                        step={100}
                                        value={deerRadius}
                                        onChange={(e) => MapEditor.setDeerRadius(Number(e.target.value))}
                                    />
                                </div>
                            ) : null}
                        </>
                    ) : null}
                </div>

                <div className='edit-map__section'>
                    {this.renderSectionTitle('controls', lang.SectionControlsLabel, this.state.isControlsOpen)}
                    <div className='edit-map__sectionSubtitle' onClick={() => this.toggleSection('controls')}>{lang.SectionControlsHintsLabel}</div>
                    {this.state.isControlsOpen ? (
                        <>
                            <div className='edit-map__hint'>
                                {lang.HintLine1}
                                <br></br>
                                {lang.HintLine2}
                                <br></br>
                                {lang.HintLine3}
                                <br></br>
                                {lang.HintLine4}
                                <br></br>
                                {lang.HintLine5}
                            </div>
                            <button className='edit-map__saveButton' onClick={() => this.onSave()}>{lang.SaveButtonLabel}</button>
                            {this.state.saveStatus
                                ? <div className='edit-map__status'>{this.state.saveStatus}</div>
                                : null}
                        </>
                    ) : (
                        <>
                            <button className='edit-map__saveButton' onClick={() => this.onSave()}>{lang.SaveButtonLabel}</button>
                            {this.state.saveStatus
                                ? <div className='edit-map__status'>{this.state.saveStatus}</div>
                                : null}
                        </>
                    )}
                </div>
            </div>
        </div>;
    }
}

export default connect((state: ApplicationState) => {
    return {
        ...(state.settings as SettingsStore.SettingsState),
    };
})(EditMapPage);
