import * as React from 'react';
import { connect } from 'react-redux';

import { ApplicationState } from '../../store';
import * as SettingsStore from '../../store/SettingsStore';

import { Buildings } from '../../../gameApp/buildings/Buildings';
import { BuildingType } from '../../../gameApp/buildings/Building';
import { BuildingSettings, BuildingConfig } from '../../../gameApp/buildings/BuildingSettings';

import woodImg from '../../../assets/img/resources/wood/wood1.png';
import foodImg from '../../../assets/img/resources/food/meat.png';
import stoneImg from '../../../assets/img/resources/stone/stone1.png';
import populationImg from '../../../assets/img/units/villager/initial.png';

import './BuildingsSettingsPage.scss';

type Props = SettingsStore.SettingsState;

/** Страница настройки строений: стоимость и что даёт каждое строение */
class BuildingsSettingsPage extends React.Component<Props> {
    private unsubscribe?: () => void;

    componentDidMount() {
        this.unsubscribe = BuildingSettings.subscribe(() => this.forceUpdate());
    }

    componentWillUnmount() {
        this.unsubscribe?.();
    }

    private update(type: BuildingType, change: (config: BuildingConfig) => void) {
        const config = BuildingSettings.get(type);
        change(config);
        BuildingSettings.set(type, config);
    }

    private toNumber(value: string): number {
        const n = Math.floor(Number(value));
        return isFinite(n) && n > 0 ? n : 0;
    }

    private renderField(icon: string, label: string, value: number, onChange: (value: number) => void) {
        return (
            <label className='buildings-settings__field' title={label}>
                <img className='buildings-settings__fieldIcon nodrag' src={icon} alt="" />
                <span className='buildings-settings__fieldLabel'>{label}</span>
                <input
                    className='buildings-settings__input'
                    type='number'
                    min={0}
                    value={value}
                    onChange={e => onChange(this.toNumber(e.target.value))}
                />
            </label>
        );
    }

    private renderBuilding(type: BuildingType) {
        const lang = this.props.language.BuildingsSettings;
        const name = this.props.language.ActionsPanel.Buildings[type.key] ?? type.key;
        const config = BuildingSettings.get(type);
        const isOverridden = BuildingSettings.isOverridden(type);

        return (
            <div key={type.key} className='buildings-settings__card'>
                <div className='buildings-settings__preview'>
                    <img className='buildings-settings__image nodrag' src={type.imageUrl} alt="" />
                    <div className='buildings-settings__name'>{name}</div>
                </div>

                <div className='buildings-settings__column'>
                    <div className='buildings-settings__columnTitle'>{lang.CostLabel}</div>
                    {this.renderField(woodImg, lang.WoodLabel, config.cost.wood ?? 0, v => this.update(type, c => c.cost.wood = v))}
                    {this.renderField(foodImg, lang.FoodLabel, config.cost.food ?? 0, v => this.update(type, c => c.cost.food = v))}
                    {this.renderField(stoneImg, lang.StoneLabel, config.cost.stone ?? 0, v => this.update(type, c => c.cost.stone = v))}
                </div>

                <div className='buildings-settings__column'>
                    <div className='buildings-settings__columnTitle'>{lang.GivesLabel}</div>
                    {this.renderField(populationImg, lang.PopulationLabel, config.gives.population ?? 0, v => this.update(type, c => c.gives.population = v))}
                </div>

                <button
                    className='buildings-settings__reset'
                    disabled={!isOverridden}
                    onClick={() => BuildingSettings.reset(type)}
                >
                    {lang.ResetLabel}
                </button>
            </div>
        );
    }

    render() {
        const lang = this.props.language.BuildingsSettings;
        return (
            <div className='buildings-settings'>
                <div className='buildings-settings__header'>
                    <div className='buildings-settings__title'>{lang.HeaderLabel}</div>
                    <div className='buildings-settings__subtitle'>{lang.SubtitleLabel}</div>
                    <a className='buildings-settings__back' href='/'>{lang.BackLabel}</a>
                </div>
                <div className='buildings-settings__list'>
                    {Buildings.buildable.map(type => this.renderBuilding(type))}
                </div>
            </div>
        );
    }
}

export default connect(
    (state: ApplicationState) => ({ ...state.settings }),
    SettingsStore.actionCreators
)(BuildingsSettingsPage);
