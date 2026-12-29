import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {applyThemePatches} from './theme-patches.mjs';

const base=path.dirname(fileURLToPath(import.meta.url));
const upstream=process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(base,'..');
const out=path.join(base,'bundle');
const release=path.join(base,'release');
if(!fs.existsSync(path.join(upstream,'src/sdk/library.js'))){
  throw new Error('Upstream NiceNCM source was not found at '+upstream);
}
fs.mkdirSync(out,{recursive:true});
fs.mkdirSync(release,{recursive:true});
const read=file=>fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'').replaceAll('\r\n','\n');
const local=file=>read(path.join(base,file));
const manifest=JSON.parse(local('manifest.json'));
const license=`/* NiceNCM Legacy ${manifest.version} | AGPL-3.0 | Based on Asumiv/NiceNCM v1.2.0
 * https://github.com/Asumiv/NiceNCM/tree/v1.2.0
 * Modified 2026-12-29 for BetterNCM on 32-bit CloudMusic 2.10.x.
 * Changes: legacy CloudMusic SDK bridge, isolated theme host, BetterNCM plugin
 * settings, original Apple Music and Spotify theme modules, legacy playback
 * and lyric adapters. The upstream plugin market and installer are omitted.
 */`;

const apple=[
  'themes/AppleMusic/styles.js',
  'themes/AppleMusic/album-styles.js',
  'themes/AppleMusic/stage-styles.js',
  'themes/AppleMusic/report-styles.js',
  'themes/AppleMusic/liquid.js',
  'themes/AppleMusic/stage.js',
  'themes/AppleMusic/report.js',
  'themes/AppleMusic/library.js',
  'themes/AppleMusic/theme.js'
];
const spotify=[
  'themes/Spotify/styles.js',
  'themes/Spotify/styles-panels.js',
  'themes/Spotify/styles-lyrics.js',
  'themes/Spotify/styles-report.js',
  'themes/Spotify/shared.js',
  'themes/Spotify/report.js',
  'themes/Spotify/lyrics.js',
  'themes/Spotify/queue.js',
  'themes/Spotify/browse.js',
  'themes/Spotify/library-views.js',
  'themes/Spotify/song-menu.js',
  'themes/Spotify/window-shell.js',
  'themes/Spotify/player-bar.js',
  'themes/Spotify/playlists-dialog.js',
  'themes/Spotify/theme.js'
];
const sdkHelpers=[
  'src/sdk/theme-settings.js',
  'src/sdk/listening.js',
  'src/sdk/library.js',
  'src/sdk/presentation.js',
  'src/sdk/lyrics.js',
  'src/ui/comments.js',
  'src/ui/recognition.js',
  'src/ui/lyric-card.js'
];
const onlineSdk=[
  'src/sdk/playlist-sync.js',
  'src/sdk/cloud.js',
  'src/sdk/comments.js',
  'src/sdk/daily-plus.js',
  'src/sdk/api.js'
];
const fields=JSON.parse(read(path.join(upstream,'themes/Spotify/settings.json')));
const bootstrap=`(function(){
  "use strict";
  const root=window;
  const ns=root.NiceNCM=root.NiceNCM||{};
  const registry=ns.themes&&ns.themes._registered||Object.create(null);
  ns.themes={
    _registered:registry,
    register(definition){
      if(!definition||typeof definition.mount!=="function")return;
      const name=String(definition.name||"").toLowerCase();
      registry[name==="spotify"?"spotify":name]=definition;
    },
    get(id){return registry[id]||null;},
    list(){return ["spotify","apple"];},
    describe(){return [
      {id:"spotify",name:"Spotify",description:"Spotify 风格界面",builtin:true,hasSettings:true},
      {id:"apple",name:"Apple Music",description:"Apple Music 风格界面",builtin:true,hasSettings:true}
    ];}
  };
  const spotifySettingsFields=${JSON.stringify(fields).replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029')};
`;
const modules=[...sdkHelpers,...onlineSdk,...apple,...spotify]
  .map(file=>'// ---- '+file+' ----\n'+
    applyThemePatches(file,read(path.join(upstream,file)))+
    '\n// ---- end '+file+' ----');
const code=[
  license,
  bootstrap,
  local('online.js'),
  local('idb-cache.js'),
  local('shortcuts.js'),
  ...modules,
  'window.NiceNCM.themes._registered.apple={name:"Apple Music",fields:appleMusicTheme.fields,mount:appleMusicTheme.mount};',
  '// ---- NiceNCM Legacy compatibility layer ----',
  local('adapter.js'),
  local('compat.js'),
  local('settings.js'),
  local('app.js'),
  '})();'
].join('\n');

fs.writeFileSync(path.join(out,'main.js'),code);
fs.copyFileSync(path.join(upstream,'LICENSE'),path.join(out,'LICENSE'));
fs.copyFileSync(path.join(base,'manifest.json'),path.join(out,'manifest.json'));
execFileSync(process.execPath,['--check',path.join(out,'main.js')]);

const target=path.join(release,manifest.slug+'-'+manifest.version+'.plugin');
const seven=process.env.SEVEN_ZIP || [
  'C:/Program Files/7-Zip/7z.exe',
  'C:/Program Files (x86)/7-Zip/7z.exe'
].find(fs.existsSync) || '7z';
for(const args of [['a','-tzip','-mx=7','-mtc=off',target,'main.js','manifest.json','LICENSE'],['t',target]]) {
  execFileSync(seven,args,{cwd:out,stdio:'pipe'});
}
console.log('Built and verified',target,fs.statSync(target).size);
