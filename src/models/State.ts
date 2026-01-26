import AnimationInfinite from "./animations/AnimationInfinite";
import Animation from "./animations/Animation";

export class State {
    public name: string;
    public animation: AnimationInfinite|Animation;

    constructor(name: string, animation: AnimationInfinite|Animation) {
        this.name = name;
        this.animation = animation;
    }
}