import * as React from 'react';

import { App } from '../../App';
import * as MenuStore from '../../components/Menu/MenuStore';

import {Helper} from '../../helpers/Helper';

import {ImageHandler} from '../../../gameApp/ImageHandler';
import {Resources} from '../../../gameApp/resources/Resources';
import {Animals} from '../../../gameApp/animals/Animals';

import {Menu} from '../../components/Menu/Menu';
import {Game} from '../../../gameApp/gameSystems/Game';
import {Deer} from '../../../gameApp/animals/Deer';
import {Hare} from '../../../gameApp/animals/Hare';
import {Wolf} from '../../../gameApp/animals/Wolf';
import {Units} from '../../../gameApp/units/Units';
import { Tree } from '../../../gameApp/resources/mined/Tree';
import { Wood } from '../../../gameApp/resources/collected/Wood';

import './TestPage.scss';  

class TestPage extends React.Component {
    text: string = "";

    listOfTests: { key: string, code: () => void }[] = [
        {
            key: 'Tree resource test',
            code: () => {
                Tree.init();

                Resources.AddResource(new Tree(0, 50, 0));
                Resources.AddResource(new Tree(200, 550, 1));
                Resources.AddResource(new Tree(500, 50, 2));
                Resources.AddResource(new Tree(700, 450, 3));
                Resources.AddResource(new Tree(900, 50, 4));
                Resources.AddResource(new Tree(1200, 350, 5));
                Resources.AddResource(new Tree(1400, 50, 6));

                Menu.hide();
                Game.continue();
            }
        },
        
        {
            key: 'Wood',
            code: () => {
                Wood.init();

                Resources.AddResource(new Wood(200, 200, 0));
            }
        },

        {
            key: 'Deer',
            code: () => {
                Deer.init();

                Resources.AddResource(new Tree(0, 50, 0));
                Resources.AddResource(new Tree(200, 550, 1));
                Resources.AddResource(new Tree(500, 50, 2));
                Resources.AddResource(new Tree(700, 450, 3));
                Resources.AddResource(new Tree(900, 50, 4));
                Resources.AddResource(new Tree(1200, 350, 5));
                Resources.AddResource(new Tree(1400, 50, 6));

                Animals.add(new Deer(750, 350));

                Menu.hide();
                Game.continue();
            }
        },

        {
            key: 'Hare',
            code: () => {
                Hare.init();

                Resources.AddResource(new Tree(0, 50, 0));
                Resources.AddResource(new Tree(700, 450, 3));
                Resources.AddResource(new Tree(1200, 350, 5));

                Animals.add(new Hare(500, 300));
                Animals.add(new Hare(800, 250));
                Animals.add(new Hare(650, 500));

                Menu.hide();
                Game.continue();
            }
        },

        {
            key: 'Wolf',
            code: () => {
                Hare.init();
                Deer.init();
                Wolf.init();

                Resources.AddResource(new Tree(0, 50, 0));
                Resources.AddResource(new Tree(1200, 350, 5));

                Animals.add(new Wolf(150, 300));
                Animals.add(new Hare(600, 250));
                Animals.add(new Hare(750, 500));
                Animals.add(new Deer(1000, 300));

                Menu.hide();
                Game.continue();
            }
        },

    ];

    waitLoadingImage(imageHandler: ImageHandler, callback: Function){
        setTimeout(() => {
            if(imageHandler.isImagesCompleted){
                callback();
            }
            else{
                this.waitLoadingImage(imageHandler, callback);
            }
        }, 100);
    }

    getSelectedTestNumber(): number {
        return +(Helper.getUrlQuery()['variant'] || Helper.getUrlQuery()['v']);
    }

    interval:NodeJS.Timeout|null = null;
    componentWillUnmount(){
        if(this.interval){
            clearInterval(this.interval);
        }
    }

    componentDidMount(){
        (window as any).__debug = { Units, Animals, Wolf }; //отладка тестов из консоли
        //pre load sounds/images
        const variant = this.getSelectedTestNumber();
        if(variant > 0){
            var test = this.listOfTests[variant - 1];
            if(test){
                this.text = test.key;
                test.code();
            }
        }

        if(!this.text){
            App.Store.dispatch(MenuStore.actionCreators.close());
        }

        this.forceUpdate();
    }

    public render() {
        const variant = this.getSelectedTestNumber();

        if(this.text){
            return <div className='test-page'>
                <div className='test-page__name-test noselect'>{this.text}</div>
                <a className='test-page__button-prev noselect' href={'/test.html?v=' + (variant - 1)}>Prev test</a>
                <a className='test-page__button-all noselect' href={'/test.html'}>all</a>
                <a className='test-page__button-next noselect' href={'/test.html?v=' + (variant + 1)}>Next test</a>
            </div>;
        }

        return <div className='test-page'>
            <div className='test-page__list'>
                <div className='test-page__header-list-tests'>Список тестов:</div>
                {this.listOfTests.map((test, i) => {
                    return <div key={i}><a className='test-page__link-test' href={'/test.html?v=' + (i + 1)}>{test.key}</a></div>
                })}
            </div>
        </div>;
    }
}

export default TestPage;