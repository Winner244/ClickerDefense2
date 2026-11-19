import * as React from 'react';
import { connect } from 'react-redux';
import clsx from 'clsx';

import { ApplicationState } from '../../store';
import * as SettingsStore from '../../store/SettingsStore';

import s from './ActionsPanel.module.scss';

import hammerImg from '../../../assets/img/ui/actions/hammer.png';

import { Buildings } from '../../../gameApp/buildings/Buildings';
import { BuildingType } from '../../../gameApp/buildings/Building';
import { BuildingSettings } from '../../../gameApp/buildings/BuildingSettings';
import { Gamer } from '../../../gameApp/gamer/Gamer';
import { Units } from '../../../gameApp/units/Units';
import { Villager } from '../../../gameApp/units/Villager';
import { Wolf } from '../../../gameApp/animals/Wolf';

import woodImg from '../../../assets/img/resources/wood/wood1.png';
import foodImg from '../../../assets/img/resources/food/meat.png';
import villagerImg from '../../../assets/img/units/villager/villager_front_left.png';

type Props = SettingsStore.SettingsState;

type ActionKey = 'build' | 'science';

type State = {
    active: ActionKey | null;
    isPlacing: boolean;
    selectedUnits: Villager[];
    selectedPets: Wolf[];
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

class ActionsPanel extends React.Component<Props, State> {
    /** Сколько портретов выделенных жителей показывать, остальные — числом */
    private static readonly MAX_PORTRAITS: number = 6;

    state: State = { active: null, isPlacing: Buildings.isPlacing, selectedUnits: Units.selected, selectedPets: Units.selectedPets };

    private unsubscribe?: () => void;

    private unsubscribeResources: (() => void)[] = [];

    componentDidMount() {
        this.unsubscribe = Buildings.subscribe(() => this.setState({ isPlacing: Buildings.isPlacing }));
        // перерисовка меню при изменении ресурсов (доступность строений)
        const refresh = () => this.forceUpdate();
        this.unsubscribeResources = [
            Gamer.woodCount.subscribe(refresh, false),
            Gamer.foodCount.subscribe(refresh, false),
            BuildingSettings.subscribe(refresh),
            Units.subscribe(() => this.setState({ selectedUnits: Units.selected, selectedPets: Units.selectedPets })),
        ];
    }

    componentWillUnmount() {
        this.unsubscribe?.();
        this.unsubscribeResources.forEach(u => u());
    }

    private onClick(key: ActionKey) {
        // TODO: окно науки
        Buildings.cancelPlacing();
        this.setState(prev => ({ active: prev.active === key ? null : key }));
    }

    /** Выбор строения: закрываем меню и переходим в режим размещения на карте */
    private onSelectBuilding(type: BuildingType) {
        if (!Gamer.canAfford(BuildingSettings.get(type).cost)) {
            return;
        }
        this.setState({ active: null });
        Buildings.startPlacing(type);
    }

    private renderBuildMenu() {
        const lang = this.props.language.ActionsPanel;
        return (
            <div className={s.buildMenu}>
                <div className={s.buildMenu__title}>{lang.BuildMenuTitle}</div>
                <div className={s.buildMenu__list}>
                    {Buildings.available.map(type => {
                        const name = lang.Buildings[type.key] ?? type.key;
                        const { cost } = BuildingSettings.get(type);
                        const isAffordable = Gamer.canAfford(cost);
                        const resLang = this.props.language.BuildingsSettings;
                        const costItems = [
                            { img: woodImg, label: resLang.WoodLabel, amount: cost.wood ?? 0, have: Gamer.woodCount.value },
                            { img: foodImg, label: resLang.FoodLabel, amount: cost.food ?? 0, have: Gamer.foodCount.value },
                        ].filter(x => x.amount > 0);
                        const lacks = costItems.filter(c => c.have < c.amount);
                        return (
                            <button
                                key={type.key}
                                className={clsx(s.buildMenu__item, !isAffordable && s.buildMenu__item_disabled)}
                                title={isAffordable ? name : undefined}
                                aria-disabled={!isAffordable}
                                onClick={() => this.onSelectBuilding(type)}
                            >
                                <img className={clsx(s.buildMenu__itemImage, 'nodrag')} src={type.imageUrl} alt="" />
                                <span className={s.buildMenu__itemName}>{name}</span>
                                {costItems.length > 0 && (
                                    <span className={s.buildMenu__cost}>
                                        {costItems.map(c => (
                                            <span key={c.img} className={clsx(s.buildMenu__costItem, c.have < c.amount && s.buildMenu__costItem_lack)}>
                                                <img className={clsx(s.buildMenu__costIcon, 'nodrag')} src={c.img} alt="" />
                                                {c.amount}
                                            </span>
                                        ))}
                                    </span>
                                )}
                                {lacks.length > 0 && (
                                    <span className={s.buildMenu__tooltip}>
                                        <span className={s.buildMenu__tooltipTitle}>{lang.NotEnoughResources}:</span>
                                        {lacks.map(c => (
                                            <span key={c.img} className={s.buildMenu__tooltipRow}>
                                                <img className={clsx(s.buildMenu__costIcon, 'nodrag')} src={c.img} alt="" />
                                                {c.label}: <b>{c.amount - c.have}</b>
                                            </span>
                                        ))}
                                    </span>
                                )}
                            </button>
                        );
                    })}
                </div>
            </div>
        );
    }

    private renderButton(key: ActionKey, label: string, icon: React.ReactNode) {
        return (
            <button
                className={clsx(s.actionsPanel__button, (this.state.active === key || (key === 'build' && this.state.isPlacing)) && s.actionsPanel__button_active)}
                title={label}
                aria-label={label}
                onClick={() => this.onClick(key)}
            >
                {icon}
            </button>
        );
    }

    /** Выбранные жители: портреты справа от кнопок и крестик для снятия выделения */
    private renderSelectedUnits(units: Villager[], pets: Wolf[]) {
        const lang = this.props.language.ActionsPanel;
        const wolfName = this.props.language.CreatureInfo.Names.Wolf;
        const all = [
            ...units.map(() => ({ img: villagerImg, name: lang.VillagerName })),
            ...pets.map(() => ({ img: Wolf.EDITOR_IMAGE_URL, name: wolfName })),
        ];
        const shown = all.slice(0, ActionsPanel.MAX_PORTRAITS);
        const rest = all.length - shown.length;
        return (
            <div className={s.unitPanel}>
                {shown.map((unit, i) => (
                    <img key={i} className={clsx(s.unitPanel__image, 'nodrag')} src={unit.img} alt={unit.name} title={unit.name} />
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
        return (
            <div className={clsx(s.actionsPanel, 'noselect')}>
                {this.renderButton('build', lang.BuildButtonLabel, <HammerIcon />)}
                {this.renderButton('science', lang.ScienceButtonLabel, <FlaskIcon />)}
                {(this.state.selectedUnits.length > 0 || this.state.selectedPets.length > 0) && this.renderSelectedUnits(this.state.selectedUnits, this.state.selectedPets)}
                {this.state.active === 'build' && this.renderBuildMenu()}
                {this.state.isPlacing && <div className={s.placingHint}>{lang.PlacingHint}</div>}
            </div>
        );
    }
}

export default connect(
    (state: ApplicationState) => ({ ...state.settings }),
    SettingsStore.actionCreators
)(ActionsPanel);
