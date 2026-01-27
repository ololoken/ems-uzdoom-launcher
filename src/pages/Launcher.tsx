import {
  Card,
  Box,
  CardContent,
  CardHeader,
  ToggleButton,
  Tooltip,
  tooltipClasses,
  Button,
  Stack,
  CircularProgress, Typography,
  Menu,
  MenuItem,
  ListItemIcon,
  ListItemText
} from '@mui/material';
import BackgroundImage from '../assets/images/bg.jpg'

import { useEffect, useRef, useState } from 'react';
import { useTheme } from '@mui/material/styles';
import { useTranslation} from 'react-i18next';
import { Module } from '../types/Module';
import { ModuleInstance } from '../assets/module/umodule';
import { directoryInputReader, zipInputReader } from './dataInput';

import DeleteIcon from '../components/icons/DeleteIcon';
import LaunchIcon from '../components/icons/LaunchIcon';

import ActionConfirmation from '../components/ActionConfirmation';
import DemoIcon from '../components/icons/DemoIcon';
import FolderIcon from '../components/icons/FolderIcon';
import GlobeIcon from '../components/icons/GlobeIcon';
import TerminalIcon from '../components/icons/TerminalIcon';
import UploadIcon from '../components/icons/UploadIcon';
import ZipIcon from '../components/icons/ZipIcon';
import useConfig from '../hooks/useConfig';
const brutalPack = 'https://gamesturch.in/uzdoom/BRUTAL_PACK_10.5.1.pk3'
const brutalPackFallback = 'https://storage.yandexcloud.net/yandex-games/uzdoom/BRUTAL_PACK_10.5.1.pk3'


import uzdoomAshesConfig from '../assets/module/uzdoom.ini';
import uzdoomBrutalPackConfig from '../assets/module/uzdoom+brutalpack.ini';
import data from '../assets/module/udata.zip?url'
import throwExpression from '../common/throwExpression';
import useYSDK from '../hooks/useYSDK';
//import.meta.env.PROD = true
export default () => {
  const { t } = useTranslation();
  const theme = useTheme();
  const config = useConfig();

  const [instance, setInstance] = useState<Module>();
  const [readyToRun, setReadyToRun] = useState(false);
  const [mainRunning, setMainRunning] = useState(false);
  const [hasData, setHasData] = useState(false);

  const [showConsole, setShowConsole] = useState(import.meta.env.DEV)
  const [messages, setMessages] = useState<Array<string>>([]);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [downloadTimer, setDownloadTimer] = useState(0);
  const pushMessage = (msg: string) => setMessages(messages => {
    if (msg === 'Running...') return messages;
    messages.reverse().length = Math.min(messages.length, 200);
    return [...messages.reverse(), msg]
  });

  const [langAnchorEl, setLangAnchorEl] = useState<HTMLElement>();
  const [uploadAnchorEl, setUploadAnchorEl] = useState<HTMLButtonElement>();

  const [openDeleteConfirmation, setOpenDeleteConfirmation] = useState(false)

  const [logbox, canvas, directoryInput, zipInput] = [
    useRef<HTMLDivElement>(null),
    useRef<HTMLCanvasElement>(null),
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null)
  ];

  const { sdk } = useYSDK();

  useEffect(() => {
    config.onChangeLocalization(sdk.environment.i18n.lang === 'ru' ? 'ru-RU' : 'en-US');
  }, [sdk.environment.i18n.lang]);

  useEffect(() => {
    if (!readyToRun || !instance || mainRunning) return;
    if (import.meta.env.PROD) runInstance();
  }, [readyToRun, instance, mainRunning]);

  useEffect(() => {
    if (!instance) return;
    const handler = () => {
      if (document.hidden) {
        instance.SDL2?.audioContext.suspend();
      } else {
        instance.SDL2?.audioContext.resume();
      }
    }
    document.addEventListener('visibilitychange', handler);
    return () => document.removeEventListener('visibilitychange', handler);
  }, [instance]);

  useEffect(() => {
    if (!hasData || !instance) return;
    instance.print(t(`Data bundle looks ok. Continue initialization...`))

    instance.FS.syncfs(false, err => {
      if (err) return instance.print(t('error.Failed to sync FS'));
      instance.FS.chdir(`${instance?.ENV.HOME}`);
      setReadyToRun(true);
      return true;
    })

  }, [hasData, instance]);

  useEffect(() => {
    logbox.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'end'
    });
  }, [showConsole, messages]);

  useEffect(function critical () {//init wasm module instance
    if ((critical as any)['lock']) return;
    (critical as any)['lock'] = true;
    pushMessage(t(`Starting wasm module...`));

    (async () => {
      if (!canvas.current) return;
      ModuleInstance({
        ENV: {
          HOME: `/uzdoom_bp`,
          DOOMWADDIR: `/uzdoom_bp`
        },
        canvas: canvas.current,
        pushMessage,
        reportDownloadProgress: () => {},
        onExit: (code) => {
          console.info('!+EXIT+!', code);
          if (import.meta.env.PROD) {
            console.log('wasm terminated')
          }
        }
      })
      .then(instance => {
        Object.assign(instance, {
          callbacks: {
            onFileWrite: () => {
              instance?.FS.syncfs(err => {
                if (err) console.error("Failed to sync fs", err);
                return true;
              })
            },
            onReady: () => {
              sdk.features.LoadingAPI.ready()
              if (!canvas.current) return;
            },
          },
        })
        return instance;
      }).then(setInstance)
        .catch((e: Error) => {
          pushMessage(t(`error.WASM module start failed`));
          console.error(e);
        })
    })()

  }, [canvas])

  useEffect(() => {
    if (!instance) return;
    Object.assign(window,  { instance });//debug purposes
    instance.print(t(`Looking up data in [{{path}}]`, { path: instance.ENV.HOME }));

    (async () => {

      //instance.FS.writeFile(`${instance.ENV.HOME}/uzdoom-ashes.ini`, uzdoomAshesConfig, { encoding: 'utf8' });


      const { DEFAULT_SETTINGS } = await sdk.getFlags();
      const hasDefaults = DEFAULT_SETTINGS === 'yes';

      //if (!instance.FS.analyzePath(`${instance.ENV.HOME}/uzdoom+brutalpack.ini`).exists)
        instance.FS.writeFile(
          `${instance.ENV.HOME}/uzdoom+brutalpack.ini`,
          uzdoomBrutalPackConfig
            .replace('{language}', sdk.environment.i18n.lang)
            .replace('{console-binding}', hasDefaults ? '`=toggleconsole' : 'Joy99=toggleconsole'),
          { encoding: 'utf8' }
        );

      if (instance.FS.analyzePath(`${instance.ENV.DOOMWADDIR}/uzdoom.pk3`).exists)
        return setHasData(true);

      //instance.FS.writeFile(`${instance.ENV.HOME}/uzdoom.ini`, uzdoomConfig.replace('{language}', sdk.environment.i18n.lang), { encoding: 'utf8' });

      instance.FS.mkdirTree(`${instance.ENV.DOOMWADDIR}`);
      Promise.all([
        fetch(data)
          .then(async resp => {
            const reader = resp.body?.getReader() ?? throwExpression(`failed to fetch get data.zip`);
            let totalDataSize = Number(resp.headers.get('Content-Length'));
            let totalDataDownloaded = 0;
            const chunks = [];
            while(true) {
              const { done, value } = await reader.read();
              if (done) break;

              chunks.push(value);
              totalDataDownloaded += value.length;
              setDownloadProgress(totalDataDownloaded/totalDataSize*100);
            }
            return new Blob(chunks);
          }),
        fetch(brutalPack)
          .catch((e) => {
            console.warn('Failed to fetch, using fallback', e);
            return fetch(brutalPackFallback);
          })
          .then(res=> res.arrayBuffer())
          .then(buff => instance.FS.writeFile(`${instance.ENV.HOME}/BRUTAL_PACK_10.5.1.pk3`, new Uint8Array(buff), { encoding: 'binary' }))])
        .then(([blob]) => zipInputReader(`${instance.ENV.HOME}`, instance, blob))
        .then(setHasData)
        .catch(error => {
          instance.print(`Failed to build local data ${error.message ?? error}`);
          console.error(error)
        })
        .finally(() => setDownloadProgress(0));


    })()



  }, [instance])

  const clearPath = (basePath: string) => {
    if (!instance) return;
    try {
      Object.entries(instance.FS.lookupPath(basePath).node.contents).forEach(([path, { isFolder }]) => {
        instance.print(`Clearing ${basePath}/${path}`)
        isFolder
            ? clearPath(`${basePath}/${path}`)
            : instance.FS.unlink(`${basePath}/${path}`)
      })
      instance.FS.rmdir(`${basePath}`)
    } catch (err) {
      instance.print(`Failed to remove stored data`)
      console.error(err)
    }
  };

  const removeData = () => {
    setOpenDeleteConfirmation(true);
  }

  const runInstance = () => {
    if (!instance || mainRunning || !canvas.current) return;
    try {
      sdk.getFlags().then(flags => {
        const hasDefaults = flags?.DEFAULT_SETTINGS === 'yes';

        instance.callMain([
          '-config', 'uzdoom+brutalpack.ini',
          '-iwad', `${instance.ENV.DOOMWADDIR}/freedoom2.wad`,
          //'-iwad', `${instance.ENV.DOOMWADDIR}/UACPrisonLab666.wad`,
          //'-file', 'AshesSAMenu.pk3', 'lightmodepatch.pk3', 'Ashes2063Enriched2_23.pk3', 'Ashes2063EnrichedFDPatch.pk3'
          //'-file', 'ASTARTES_LITE_V1.6.pk3', 'hxrtchud_ASTARTESLITE.pk3'
          //'-file', 'brutalv22test4.pk3'
          //'-file', 'VoxelDoom_v2.4.pk3'
          //'-file', 'brutality.pk3'
          //'-file', 'PB-0_3_1-alpha.pk3', 'mapsofchaos.wad'
          //'-file', 'brutalv21.16.1.pk3'
          //'-file', 'inqstr3d.pk3'
          '-file',
          'BRUTAL_PACK_10.5.1.pk3', 'flashlight_plus_plus_v9_1.pk3', 'mapsofchaos.wad',
          `CatsVisorBASE1.10.11.${sdk.environment.i18n.lang}.pk3`,
          'CatsVisorC1.10.11_Dynamic.pk3',
          hasDefaults ? `patch.${sdk.environment.i18n.lang}.pk3` : `patch.${sdk.environment.i18n.lang}.0.pk3`
          //'-file', 'totalchaos.pk3'
        ]);
      });
    }
    catch (e) {
      console.log(e);
    }
    setMainRunning(true);
    setShowConsole(false);
  }

  useEffect(() => {//handle folder input
    const { current } = directoryInput;
    if (!current || !instance) return;

    const handler = () =>
      directoryInputReader(`${instance.ENV.HOME}`, instance, Array.from(current.files!))
        .then(setHasData);
    current.addEventListener('input', handler);

    return () => current.removeEventListener('input', handler);
  }, [directoryInput, instance]);

  const fetchDemoData = () => {
    if (!instance) return;
    /*instance.print(`Fetching demo data from [${demoData}]`)
    fetch(demoData)
      .then(res => res.blob())
      .then(blob => zipInputReader(`${instance.ENV.HOME}/ThemeHospital`, instance, blob))
      .then(setHasData)
      .catch(e => instance.print(`Failed to get demo version: ${e?.message ?? 'unknow error'}`))
      .finally(() => setReadyToRun(true))*/
  }


  return (
    <Card
      elevation={0}
      sx={{
        position: 'relative',
        border: import.meta.env.PROD ? '0px' : '1px solid',
        borderRadius: 1,
        borderColor: theme.palette.divider,
      }}
    >
      <CardHeader
        slotProps={{
          title: { variant: 'subtitle1' }
        }}
        title={''}
        sx={{ p: '8px 12px', heigt: '44px', '& .MuiCardHeader-action': { width: '100%' }, ...(import.meta.env.PROD ? {display: 'none'} : {}) }}
        action={<>
          <Stack direction={"row"} spacing={2}>
            <Tooltip title='Language' slotProps={{ popper: { sx: {
                  [`&.${tooltipClasses.popper}[data-popper-placement*="bottom"] .${tooltipClasses.tooltip}`]: { marginTop: '0px', color: '#000', fontSize: '1em' }
                } }}}>
              <ToggleButton value={-1} selected={Boolean(langAnchorEl)} sx={{ p: '3px 6px', height: '36px' }} onClick={e => setLangAnchorEl(e.currentTarget)}>
                <GlobeIcon width="2.4em" height="2.4em" />
              </ToggleButton>
            </Tooltip>
            <Menu open={Boolean(langAnchorEl)} anchorEl={langAnchorEl} onClose={() => setLangAnchorEl(undefined)}>
              <MenuItem onClick={() => { config.onChangeLocalization('ru-RU'); setLangAnchorEl(undefined) }} disabled={!zipInput.current} sx={{fontSize: '10px', textDecoration: config.i18n === 'ru-RU' ? 'underline' : '' }}>RU</MenuItem>
              <MenuItem onClick={() => { config.onChangeLocalization('en-US'); setLangAnchorEl(undefined) }} disabled={!directoryInput.current} sx={{fontSize: '10px', textDecoration: config.i18n === 'en-US' ? 'underline' : ''}}>EN</MenuItem>
            </Menu>
            <Box flex={1} />
            {!readyToRun && <CircularProgress color="warning" size="34px" />}
            {<Button
                sx={{ fontSize: '1em', height: '36px' }}
                variant="contained"
                onClick={() => runInstance()}
            ><LaunchIcon width="2.4em" height="2.4em" style={{ margin: '0 1em 0 0' }} /> {t('menu.Run')}</Button>}
            {readyToRun && hasData && !mainRunning && <Button
              sx={{ fontSize: '1em', height: '36px' }}
              variant="contained"
              onClick={() => removeData()}
            ><DeleteIcon width="2.4em" height="2.4em" style={{ margin: '0 1em 0 0' }} /> {t('menu.Remove data')}</Button>}
            {readyToRun && !hasData && <Button
                sx={{ fontSize: '1em', height: '36px' }}
                variant="contained"
                onClick={e => setUploadAnchorEl(e.currentTarget)}
            >
                <UploadIcon width="2.4em" height="2.4em" style={{ margin: '0 1em 0 0' }} />{t('menu.Add game data')}
            </Button>}
            {readyToRun && !hasData && !mainRunning && <Button onClick={() => { fetchDemoData() }} sx={{fontSize: '10px'}}>
              <DemoIcon width="2.4em" height="2.4em" style={{ margin: '0 1em 0 0' }} />
              {t('menu.Try demo')}
            </Button>}
            <Menu open={Boolean(uploadAnchorEl)} anchorEl={uploadAnchorEl} onClose={() => setUploadAnchorEl(undefined)}>
              <MenuItem onClick={() => { zipInput.current?.click(); setUploadAnchorEl(undefined) }} disabled={!zipInput.current} sx={{fontSize: '10px'}}>
                <ListItemIcon><ZipIcon width="2.4em" height="2.4em" style={{ margin: '0 1em 0 0' }} /></ListItemIcon>
                <ListItemText>{t('menu.Select zip archive')}</ListItemText>
              </MenuItem>
              <MenuItem onClick={() => { directoryInput.current?.click(); setUploadAnchorEl(undefined) }} disabled={!directoryInput.current} sx={{fontSize: '10px'}}>
                <ListItemIcon><FolderIcon width="2.4em" height="2.4em" style={{ margin: '0 1em 0 0' }} /></ListItemIcon>
                <ListItemText>{t('menu.Select data folder')}</ListItemText>
              </MenuItem>
            </Menu>
            <Tooltip title={t('menu.Toggle Console')} slotProps={{ popper: { sx: {
                [`&.${tooltipClasses.popper}[data-popper-placement*="bottom"] .${tooltipClasses.tooltip}`]: { marginTop: '0px', color: '#000', fontSize: '1em' }
              } }}}>
                <ToggleButton value={-1} selected={showConsole} sx={{ p: '3px 6px', height: '36px' }} onClick={() => {
                  setShowConsole(!showConsole)
                }}>
                  <TerminalIcon width="2.4em" height="2.4em" />
              </ToggleButton>
            </Tooltip>
          </Stack>
        </>}
      />
      <input
        ref={directoryInput}
        style={{ display: 'none' }}
        type="file"
        multiple
        //@ts-ignore
        webkitdirectory={'directory'}
        directory={'directory'}
      />
      <input
        ref={zipInput}
        type="file"
        accept="application/zip"
        style={{ display: 'none' }}
      />
      <CardContent sx={{
        p: 0,
        m: 0,
        background: `url(${BackgroundImage}) center center`,
        backgroundSize: 'cover',
        height: import.meta.env.PROD ? 'calc(100vh)' : 'calc(100vh - 46px)',
        position: 'relative',
        '&:last-child': {
          paddingBottom: 0
        }}}>
        <Box sx={{
          bgcolor: 'rgba(0, 0, 0, 0.4)',
          height: showConsole ? '100%' : 0,
          width: '100%',
          whiteSpace: 'pre',
          overflowY: 'auto',
          fontFamily: 'Fallout',
          position: 'absolute',
          zIndex: 1000
        }}>
          {messages.join('\n')}
          <div ref={logbox}></div>
        </Box>
        <canvas id="canvas" ref={canvas} style={{
          position: 'absolute', zIndex: 100,
          top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
          imageRendering: 'pixelated',
          background: 'transparent',
          width: '100%',
          height: '100%'
        }}></canvas>
      </CardContent>
      {downloadProgress ? <Box sx={{ position: 'absolute', display: 'inline-flex', zIndex: 120, top: 'calc(100vh / 2 - 100px)', left: 'calc(100vw / 2 - 100px)' }}>
        <CircularProgress variant="indeterminate" value={downloadProgress} size={200} />
        <Box
          sx={{
            top: 0,
            left: 0,
            bottom: 0,
            right: 0,
            position: 'absolute',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Typography
            variant="caption"
            fontSize={40}
            fontWeight={'bold'}
            component="div"
            sx={{ color: 'text.primary' }}
          >{`${Math.round(downloadProgress)}%`}</Typography>
          {downloadTimer ? <Typography
              variant="subtitle1"
              component="div"
              sx={{ color: 'text.primary' }}
          >{`${downloadTimer.toFixed(2)} c`}</Typography> : <Typography
            variant="subtitle1"
            component="div"
            sx={{ color: 'text.primary' }}
          >{Math.round(downloadProgress) === 100 ? t('Unpacking') : t('Downloading')}</Typography>}
        </Box>
      </Box> : ''}
      <ActionConfirmation
        open={openDeleteConfirmation}
        title={t('confirm.Are you sure?')}
        handleClose={(status) => {
          setOpenDeleteConfirmation(false);
          if (!status || !instance) return;

          clearPath(`${instance.ENV.HOME}`);
          instance.FS.syncfs(false, err => {
            if (err) return instance.print(`Failed to remove data at [${instance.ENV.HOME}]`);
            setHasData(false)
            setShowConsole(true)
          });

        }}
        color="error" />
    </Card>
  )
}
