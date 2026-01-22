import { Module } from '../../types/Module';

export = uzdoom;
declare function uzdoom(moduleArg?: Partial<Module>): Promise<Module>;
declare namespace uzdoom {
    export { uzdoom as default };
}
