import { Module, ModuleInitParams } from '../../types/Module';

import uwasm from './uzdoom.wasm?url'
import uzdoom from './uzdoom'

export const ModuleInstance = async ({ ENV, reportDownloadProgress, pushMessage, canvas, onExit, ...rest }: ModuleInitParams) => {
  let module: Module;
  return uzdoom(module = <Module>{
    print: msg => console.log(msg), //pushMessage?.(msg),
    printErr: msg => console.log(msg), //pushMessage?.(msg),
    canvas,
    preRun: [
      () => {
        Object.assign(module.ENV, ENV)
      },
      () => {
        module.addRunDependency('fs-sync')
        module.FS.mkdir(`${ENV.HOME}`);
        module.FS.mount(module.FS.filesystems.IDBFS, { root: '/' }, `${ENV.HOME}`);
        module.FS.syncfs(true, err => {
          if (err) throw err;
          module.removeRunDependency('fs-sync')
        });
      },
    ],
    noInitialRun: true,
    onExit,
    locateFile: (path: string) => {
      if (path.endsWith('wasm')) return uwasm;
      throw(`Unknown file[${path}] is requested by gzdoom.js module; known urls are: ${[uwasm]}`);
    },
    setStatus: (status: string | {}) => {
      if (!status) return;
      if (typeof status === 'string') {
        pushMessage(status);
        const dlProgressRE = /(?<progress>\d+)\/(?<total>\d+)/ig;
        if (!dlProgressRE.test(status)) return;
        dlProgressRE.lastIndex = 0;
        const { groups: { progress, total } } = [...status.matchAll(dlProgressRE)][0] as unknown as { groups: { progress: number, total: number } };
        reportDownloadProgress?.(Math.round(progress / total * 100));
      }
    },
    ...rest
  });
}
