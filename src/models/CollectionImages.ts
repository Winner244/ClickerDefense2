import AnimationInfinite from "./animations/AnimationInfinite";
import Animation from "./animations/Animation";

/// Картинки анимации с количеством кадров
export interface IImagesToAnimation {
    image: HTMLImageElement;  //картинки анимации в одной склейке
    frames: number;
}

/// Базовый класс для хранения изображений анимаций в разные стороны (вверх, вниз, влево вбок, влево наискось вверх, влево наискось вниз) - правая сторона зераклится
export interface IBaseSideImages {
    imageTop: IImagesToAnimation;  //картинки анимации вверх

    imageBottom: IImagesToAnimation;  //вниз 

    imageLeft: IImagesToAnimation;  //вбок
    imageLeftTop: IImagesToAnimation;  //вбок наискось вверх

    imageLeftBottom: IImagesToAnimation;  //вбок наискось вниз
}

/// Базовый класс для хранения изображений анимаций передвижения (ходьба + бег)
export interface IBaseMovingImages {
    imageWalking: IBaseSideImages;  //ходьба
    imageRunning: IBaseSideImages;  //бег 
}

/// Интерфейс для всех изображений животного
export interface IAnimalImages extends IBaseMovingImages {
    initialImage: HTMLImageElement;  //начальная картинка животного - для редактора карты - обозначает зону спавна животного и его ареал обитания
    imageEating: IImagesToAnimation;  //поедание пищи
    imageEatingStart: IImagesToAnimation;  //приступаем к поеданию пищи (наклон головы вниз)
    imageLooking: IImagesToAnimation;  //осматривание окрестностей
    imageHearing: IImagesToAnimation;  //прислушивание к звукам
}

/// Интерфейс дляI всех анимаций животного из AnimalImages
export interface IAnimalAnimations {
    animationEating: AnimationInfinite;  //поедание пищи
    animationEatingStart: Animation;  //приступаем к поеданию пищи (наклон головы вниз)
    animationLooking: Animation;  //осматривание окрестностей
    animationHearing: Animation;  //прислушивание к звукам
    animationWalking: AnimationInfinite;  //ходьба
    animationRunning: AnimationInfinite;  //бег 
}

export class AnimalAnimationsHelper{
    public static toAnimals(imageCollection: IAnimalImages): IAnimalAnimations{
        return {
            animationEating: new AnimationInfinite(
                imageCollection.imageEating.frames,
                imageCollection.imageEating.frames * 100,
                imageCollection.imageEating.image,
            ),
            animationEatingStart: new Animation(
                imageCollection.imageEatingStart.frames,
                imageCollection.imageEatingStart.frames * 100,
                imageCollection.imageEatingStart.image,
            ),
            animationLooking: new Animation(
                imageCollection.imageLooking.frames,
                imageCollection.imageLooking.frames * 100,
                imageCollection.imageLooking.image,
            ),
            animationHearing: new Animation(
                imageCollection.imageHearing.frames,
                imageCollection.imageHearing.frames * 100,
                imageCollection.imageHearing.image,
            ),
            animationWalking: new AnimationInfinite(
                imageCollection.imageWalking.imageTop.frames,
                imageCollection.imageWalking.imageTop.frames * 100,
                imageCollection.imageWalking.imageTop.image,
            ),
            animationRunning: new AnimationInfinite(
                imageCollection.imageRunning.imageTop.frames,
                imageCollection.imageRunning.imageTop.frames * 100,
                imageCollection.imageRunning.imageTop.image,
            ),
        }
    }

    public static toAnimalCollections(imageCollections: IAnimalImages[]): IAnimalAnimations[]{
        return imageCollections.map(x => this.toAnimals(x));
    }
}