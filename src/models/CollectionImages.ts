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
    deadImage?: HTMLImageElement;  //убитое животное (лежит на боку) — туша после падения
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
    public static toAnimals(imageCollection: IAnimalImages, 
        animationEatingFrameDuration: number = 100, 
        animationEatingStartFrameDuration: number = 100,
        animationLookingFrameDuration: number = 100,
        animationHearingFrameDuration: number = 100,
        animationWalkingFrameDuration: number = 100,
        animationRunningFrameDuration: number = 100,
    ): IAnimalAnimations{
        return {
            animationEating: new AnimationInfinite(
                imageCollection.imageEating.frames,
                imageCollection.imageEating.frames * animationEatingFrameDuration,
                imageCollection.imageEating.image,
            ),
            animationEatingStart: new Animation(
                imageCollection.imageEatingStart.frames,
                imageCollection.imageEatingStart.frames * animationEatingStartFrameDuration,
                imageCollection.imageEatingStart.image,
            ),
            animationLooking: new Animation(
                imageCollection.imageLooking.frames,
                imageCollection.imageLooking.frames * animationLookingFrameDuration,
                imageCollection.imageLooking.image,
            ),
            animationHearing: new Animation(
                imageCollection.imageHearing.frames,
                imageCollection.imageHearing.frames * animationHearingFrameDuration,
                imageCollection.imageHearing.image,
            ),
            animationWalking: new AnimationInfinite(
                imageCollection.imageWalking.imageTop.frames,
                imageCollection.imageWalking.imageTop.frames * animationWalkingFrameDuration,
                imageCollection.imageWalking.imageTop.image,
            ),
            animationRunning: new AnimationInfinite(
                imageCollection.imageRunning.imageTop.frames,
                imageCollection.imageRunning.imageTop.frames * animationRunningFrameDuration,
                imageCollection.imageRunning.imageTop.image,
            ),
        }
    }

    public static toAnimalCollections(imageCollections: IAnimalImages[],
        animationEatingFrameDuration: number = 100, 
        animationEatingStartFrameDuration: number = 100,
        animationLookingFrameDuration: number = 100,
        animationHearingFrameDuration: number = 100,
        animationWalkingFrameDuration: number = 100,
        animationRunningFrameDuration: number = 100): IAnimalAnimations[]
    {
        return imageCollections.map(x => this.toAnimals(x, 
            animationEatingFrameDuration, 
            animationEatingStartFrameDuration, 
            animationLookingFrameDuration, 
            animationHearingFrameDuration, 
            animationWalkingFrameDuration, 
            animationRunningFrameDuration));
    }
}