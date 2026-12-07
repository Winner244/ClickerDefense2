import * as React from 'react';
import { connect } from 'react-redux';
import clsx from 'clsx';

import { ApplicationState } from '../../store';
import * as SettingsStore from '../../store/SettingsStore';

import s from './ActionsPanel.module.scss';

import hammerImg from '../../../assets/img/ui/actions/hammer.png';

import { Buildings } from '../../../gameApp/buildings/Buildings';
import { DayNight } from '../../../gameApp/gameSystems/DayNight';
import { BuildingType } from '../../../gameApp/buildings/Building';
import { BuildingSettings } from '../../../gameApp/buildings/BuildingSettings';
import { Gamer, ResourceCost } from '../../../gameApp/gamer/Gamer';
import { Science, TechKey } from '../../../gameApp/gameSystems/Science';
import { Planting, PlantType } from '../../../gameApp/resources/Planting';
import { ObservableSavedValue } from '../../../models/common/ObservableSavedValue';
import { Units } from '../../../gameApp/units/Units';
import { Villager } from '../../../gameApp/units/Villager';
import { Wolf } from '../../../gameApp/animals/Wolf';

import woodImg from '../../../assets/img/resources/wood/wood1.png';
import foodImg from '../../../assets/img/resources/food/meat.png';
import stoneImg from '../../../assets/img/resources/stone/stone1.png';
import villagerImg from '../../../assets/img/units/villager/initial.png';

type Props = SettingsStore.SettingsState;

type BuildCategory = 'herbalism' | 'farming' | 'buildings';

/** Свёрнутые категории меню строительства (запоминаются) */
const collapsedCategories = new ObservableSavedValue<BuildCategory[]>('buildMenu_collapsed', []);

type ActionKey = 'build' | 'science';

type State = {
    active: ActionKey | null;
    isPlacing: boolean;
    selectedUnits: Villager[];
    selectedPets: Wolf[];
    /** Темнеет или ночь: строить и изучать нельзя */
    isNight: boolean;
};

/** Иконка молотка (строительство) */
const HammerIcon = () => (
    <img className={clsx(s.actionsPanel__icon, 'nodrag')} src={hammerImg} alt="" aria-hidden="true" />
);

/** Иконка колбы (наука) */
const FlaskIcon = () => (
    <svg viewBox="0 0 64 64" className={s.actionsPanel__icon} aria-hidden="true">
        <path d="M22 6 H42 V11 H39 V26 L54 50 Q58 58 50 58 H14 Q6 58 10 50 L25 26 V11 H22 Z
                 M30 11 V28 L23 40 H41 L34 28 V11 Z" fillRule="evenodd" />
        <circle cx="47" cy="12" r="3" />
        <circle cx="52" cy="22" r="2" />
    </svg>
);

/** Три буквы Z, уплывающие вверх по одной (спит / без дела) */
const Zzz = ({ className }: { className: string }) => (
    <div className={clsx(s.zzz, className)} aria-hidden="true">
        {[0, 1, 2, 3].map(i => (
            <svg key={i} viewBox="0 0 10 10" className={s.zzz__letter} style={{ animationDelay: `${i * 0.55}s` }}>
                <path d="M1.5 1.5 H8.5 L1.5 8.5 H8.5" className={s.zzz__outline} />
                <path d="M1.5 1.5 H8.5 L1.5 8.5 H8.5" className={s.zzz__fill} />
            </svg>
        ))}
    </div>
);

class ActionsPanel extends React.Component<Props, State> {
    /** Сколько портретов выделенных жителей показывать, остальные — числом */
    private static readonly MAX_PORTRAITS: number = 6;
    private static readonly ACTIVITY_REFRESH_MS: number = 250;

    state: State = { active: null, isPlacing: Buildings.isPlacing, selectedUnits: Units.selected, selectedPets: Units.selectedPets, isNight: DayNight.isNight };

    private unsubscribe?: () => void;

    private unsubscribeResources: (() => void)[] = [];

    private activityTimer?: number;

    private idleCount: number = 0; //сколько бездельников показано в последней отрисовке

    componentDidMount() {
        // задания жителей меняются без событий — обновляем значки активности и блок «без дела» по таймеру
        this.activityTimer = window.setInterval(() => {
            this.checkNight();
            if (this.state.selectedUnits.length > 0 || this.state.selectedPets.length > 0 || Units.getIdleUnselected().length !== this.idleCount) {
                this.forceUpdate();
            }
        }, ActionsPanel.ACTIVITY_REFRESH_MS);
        this.unsubscribe = Buildings.subscribe(() => this.setState({ isPlacing: Buildings.isPlacing }));
        // перерисовка меню при изменении ресурсов (доступность строений)
        const refresh = () => this.forceUpdate();
        this.unsubscribeResources = [
            Gamer.woodCount.subscribe(refresh, false),
            Gamer.foodCount.subscribe(refresh, false),
            Gamer.stoneCount.subscribe(refresh, false),
            BuildingSettings.subscribe(refresh),
            Science.subscribe(refresh),
            Planting.subscribeKnown(refresh),
            collapsedCategories.subscribe(refresh, false),
            Units.subscribe(() => this.setState({ selectedUnits: Units.selected, selectedPets: Units.selectedPets })),
        ];
    }

    componentWillUnmount() {
        window.clearInterval(this.activityTimer);
        this.unsubscribe?.();
        this.unsubscribeResources.forEach(u => u());
    }

    /** С наступлением ночи кнопки блокируются, открытые меню закрываются, размещение нового строения отменяется */
    private checkNight() {
        const isNight = DayNight.isNight;
        if (isNight === this.state.isNight) {
            return;
        }
        if (isNight && Buildings.isPlacing && !Buildings.moving) {
            Buildings.cancelPlacing();
        }
        this.setState(prev => ({ isNight, active: isNight ? null : prev.active }));
    }

    private onClick(key: ActionKey) {
        if (this.state.isNight) {
            return;
        }
        Buildings.cancelPlacing();
        this.setState(prev => ({ active: prev.active === key ? null : key }));
    }

    /** Выбор строения: закрываем меню и переходим в режим размещения на карте */
    private onSelectBuilding(type: BuildingType) {
        if (this.state.isNight || !Gamer.canAfford(BuildingSettings.get(type).cost)) {
            return;
        }
        this.setState({ active: null });
        Buildings.startPlacing(type);
    }

    /** Выбор растения (после Травоведчества): режим посадки на карте */
    private onSelectPlant(type: PlantType) {
        if (this.state.isNight || !Gamer.canAfford(type.cost)) {
            return;
        }
        this.setState({ active: null });
        Buildings.startPlanting(type);
    }

    private onResearch(key: TechKey) {
        if (!this.state.isNight && Science.research(key)) {
            this.forceUpdate();
        }
    }

    /** Цена: значки ресурсов, нехватка — красным */
    private getCostItems(cost: ResourceCost) {
        const resLang = this.props.language.BuildingsSettings;
        return [
            { img: woodImg, label: resLang.WoodLabel, amount: cost.wood ?? 0, have: Gamer.woodCount.value },
            { img: foodImg, label: resLang.FoodLabel, amount: cost.food ?? 0, have: Gamer.foodCount.value },
            { img: stoneImg, label: resLang.StoneLabel, amount: cost.stone ?? 0, have: Gamer.stoneCount.value },
        ].filter(x => x.amount > 0);
    }

    private renderCost(cost: ResourceCost) {
        const costItems = this.getCostItems(cost);
        return costItems.length > 0 && (
            <span className={s.buildMenu__cost}>
                {costItems.map(c => (
                    <span key={c.img} className={clsx(s.buildMenu__costItem, c.have < c.amount && s.buildMenu__costItem_lack)}>
                        <img className={clsx(s.buildMenu__costIcon, 'nodrag')} src={c.img} alt="" />
                        {c.amount}
                    </span>
                ))}
            </span>
        );
    }

    /** Подсказка «не хватает ресурсов» при наведении */
    private renderLacks(cost: ResourceCost) {
        const lacks = this.getCostItems(cost).filter(c => c.have < c.amount);
        return lacks.length > 0 && (
            <span className={s.buildMenu__tooltip}>
                <span className={s.buildMenu__tooltipTitle}>{this.props.language.ActionsPanel.NotEnoughResources}:</span>
                {lacks.map(c => (
                    <span key={c.img} className={s.buildMenu__tooltipRow}>
                        <img className={clsx(s.buildMenu__costIcon, 'nodrag')} src={c.img} alt="" />
                        {c.label}: <b>{c.amount - c.have}</b>
                    </span>
                ))}
            </span>
        );
    }

    private renderMenuItem(key: string, name: string, imageUrl: string, cost: ResourceCost, onClick: () => void, isSmall: boolean = false) {
        const isAffordable = Gamer.canAfford(cost);
        return (
            <button
                key={key}
                className={clsx(s.buildMenu__item, isSmall && s.buildMenu__item_small, !isAffordable && s.buildMenu__item_disabled)}
                aria-disabled={!isAffordable}
                onClick={onClick}
            >
                <img className={clsx(s.buildMenu__itemImage, 'nodrag')} src={imageUrl} alt="" />
                <span className={s.buildMenu__itemName}>{name}</span>
                {this.renderCost(cost)}
                {this.renderLacks(cost)}
            </button>
        );
    }

    private toggleCategory(key: BuildCategory) {
        const collapsed = collapsedCategories.value ?? [];
        collapsedCategories.value = collapsed.includes(key) ? collapsed.filter(k => k !== key) : [...collapsed, key];
    }

    /** Категория меню строительства: заголовок сворачивает/разворачивает список */
    private renderCategory(key: BuildCategory, title: string, content: React.ReactNode) {
        const isCollapsed = (collapsedCategories.value ?? []).includes(key);
        return (
            <div key={key} className={s.buildMenu__category}>
                <button className={s.buildMenu__title} aria-expanded={!isCollapsed} onClick={() => this.toggleCategory(key)}>
                    <span className={clsx(s.buildMenu__arrow, isCollapsed && s.buildMenu__arrow_collapsed)} aria-hidden="true">▾</span>
                    {title}
                </button>
                {!isCollapsed && content}
            </div>
        );
    }

    private renderBuildMenu() {
        const lang = this.props.language.ActionsPanel;
        const knownPlants = Planting.known;
        return (
            <div className={s.buildMenu}>
                {Science.has('herbalism') && this.renderCategory('herbalism', lang.Science.herbalism.Name, knownPlants.length > 0
                    ? (
                        <div className={clsx(s.buildMenu__list, s.buildMenu__list_plants)}>
                            {knownPlants.map(type => this.renderMenuItem(
                                type.key, lang.Plants[Planting.nameKey(type)], type.imageUrl,
                                type.cost, () => this.onSelectPlant(type), true))}
                        </div>
                    )
                    : <div className={s.buildMenu__empty}>{lang.HerbalismEmptyHint}</div>)}
                {Science.has('farming') && this.renderCategory('farming', lang.Science.farming.Name, (
                    <div className={s.buildMenu__list}>
                        {Buildings.farming.map(type => this.renderMenuItem(
                            type.key, lang.Buildings[type.key] ?? type.key, type.imageUrl,
                            BuildingSettings.get(type).cost, () => this.onSelectBuilding(type)))}
                    </div>
                ))}
                {this.renderCategory('buildings', lang.BuildMenuTitle, (
                    <div className={s.buildMenu__list}>
                        {Buildings.available.map(type => this.renderMenuItem(
                            type.key, lang.Buildings[type.key] ?? type.key, type.imageUrl,
                            BuildingSettings.get(type).cost, () => this.onSelectBuilding(type)))}
                    </div>
                ))}
            </div>
        );
    }

    /** Окно науки: технологии, их цена, изученные отмечены */
    private renderScienceMenu() {
        const lang = this.props.language.ActionsPanel;
        return (
            <div className={s.buildMenu}>
                <div className={s.buildMenu__title}>{lang.ScienceMenuTitle}</div>
                <div className={s.scienceMenu__list}>
                    {Science.techs.map(tech => {
                        const texts = lang.Science[tech.key];
                        const isDone = Science.has(tech.key);
                        const isAffordable = Gamer.canAfford(tech.cost);
                        return (
                            <button
                                key={tech.key}
                                className={clsx(s.scienceMenu__item, isDone && s.scienceMenu__item_done, !isDone && !isAffordable && s.buildMenu__item_disabled)}
                                aria-disabled={isDone || !isAffordable}
                                onClick={() => this.onResearch(tech.key)}
                            >
                                <span className={s.scienceMenu__name}>{texts?.Name ?? tech.key}</span>
                                <span className={s.scienceMenu__description}>{texts?.Description}</span>
                                {isDone
                                    ? <span className={s.scienceMenu__done}>{lang.Researched}</span>
                                    : this.renderCost(tech.cost)}
                                {!isDone && this.renderLacks(tech.cost)}
                            </button>
                        );
                    })}
                </div>
            </div>
        );
    }

    private renderButton(key: ActionKey, label: string, icon: React.ReactNode) {
        const isDisabled = this.state.isNight;
        const lang = this.props.language.ActionsPanel;
        const title = isDisabled ? (key === 'build' ? lang.NightNoBuildHint : lang.NightNoScienceHint) : label;
        // подсказку держит обёртка: на disabled-кнопке события мыши не везде срабатывают
        return (
            <span className={s.actionsPanel__buttonWrap} title={title}>
                <button
                    className={clsx(s.actionsPanel__button, !isDisabled && (this.state.active === key || (key === 'build' && this.state.isPlacing)) && s.actionsPanel__button_active)}
                    aria-label={title}
                    disabled={isDisabled}
                    onClick={() => this.onClick(key)}
                >
                    {icon}
                </button>
            </span>
        );
    }

    /** Жители без дела, которые не выделены: портрет с Zzz и числом, клик выделяет первого */
    private renderIdleUnits(count: number) {
        const lang = this.props.language.ActionsPanel;
        const label = `${lang.IdleUnitsLabel}: ${count}`;
        return (
            <div className={s.idleUnits} title={label} onClick={() => Units.select(Units.getIdleUnselected()[0] ?? null)}>
                <img className={clsx(s.idleUnits__image, 'nodrag')} src={villagerImg} alt={label} title={label} />
                <Zzz className={s.idleUnits__zzz} />
                <span className={s.idleUnits__count}>{count}</span>
            </div>
        );
    }

    /** Выбранные жители: портреты справа от кнопок и крестик для снятия выделения */
    private renderSelectedUnits(units: Villager[], pets: Wolf[]) {
        const lang = this.props.language.ActionsPanel;
        const wolfName = this.props.language.CreatureInfo.Names.Wolf;
        const all = [
            ...units.map(v => ({ img: villagerImg, name: lang.VillagerName, pick: () => Units.selectMany([v]), activity: v.activity, isIdle: v.isIdle, isWolf: false })),
            ...pets.map(w => ({ img: Wolf.EDITOR_IMAGE_URL, name: wolfName, pick: () => Units.selectMany([], [w]), activity: w.activity, isIdle: false, isWolf: true })),
        ];
        const shown = all.slice(0, ActionsPanel.MAX_PORTRAITS);
        const rest = all.length - shown.length;
        return (
            <div className={s.unitPanel}>
                {shown.map((unit, i) => (
                    <div key={i} className={s.unitPanel__unit} onClick={unit.pick}>
                        <img className={clsx(s.unitPanel__image, unit.isWolf && s.unitPanel__image_wolf, 'nodrag')} src={unit.img} alt={unit.name} title={unit.name} />
                        {unit.isIdle && <Zzz className={s.unitPanel__zzz} />}
                        {unit.activity && (unit.activity.icons.length > 0 || unit.activity.target) && (
                            <div className={s.unitPanel__activity}>
                                {unit.activity.icons.map((icon, k) => (
                                    <img key={k} className={clsx(s.unitPanel__activityIcon, icon.tall && s.unitPanel__activityIcon_tall, 'nodrag')} src={icon.src} alt="" aria-hidden="true" />
                                ))}
                                {unit.activity.target instanceof Wolf && (
                                    <img className={clsx(s.unitPanel__activityIcon, s.unitPanel__activityWolf, 'nodrag')} src={Wolf.EDITOR_IMAGE_URL} alt="" aria-hidden="true" />
                                )}
                            </div>
                        )}
                    </div>
                ))}
                {rest > 0 && <span className={s.unitPanel__more}>+{rest}</span>}
                <button
                    className={s.unitPanel__close}
                    title={lang.DeselectUnitLabel}
                    aria-label={lang.DeselectUnitLabel}
                    onClick={() => Units.select(null)}
                >
                    ×
                </button>
            </div>
        );
    }

    render() {
        const lang = this.props.language.ActionsPanel;
        const idleCount = Units.getIdleUnselected().length;
        this.idleCount = idleCount;
        return (
            <div className={clsx(s.actionsPanel, 'noselect')}>
                {idleCount > 0 && !this.state.active && !this.state.isPlacing && this.renderIdleUnits(idleCount)}
                {this.renderButton('build', lang.BuildButtonLabel, <HammerIcon />)}
                {this.renderButton('science', lang.ScienceButtonLabel, <FlaskIcon />)}
                {(this.state.selectedUnits.length > 0 || this.state.selectedPets.length > 0) && this.renderSelectedUnits(this.state.selectedUnits, this.state.selectedPets)}
                {this.state.active === 'build' && this.renderBuildMenu()}
                {this.state.active === 'science' && this.renderScienceMenu()}
                {this.state.isPlacing && <div className={s.placingHint}>{lang.PlacingHint}{Buildings.placing?.rotated ? `, ${lang.PlacingRotateHint}` : ''}</div>}
            </div>
        );
    }
}

export default connect(
    (state: ApplicationState) => ({ ...state.settings }),
    SettingsStore.actionCreators
)(ActionsPanel);
