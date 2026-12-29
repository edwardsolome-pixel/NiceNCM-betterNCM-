function replaceOnce(source, before, after, label) {
  const index = source.indexOf(before);
  if (index < 0) throw new Error("Theme patch target not found: " + label);
  return source.slice(0, index) + after + source.slice(index + before.length);
}

export function applyThemePatches(file, source) {
  if (file === "src/sdk/library.js") {
    source = replaceOnce(
      source,
      'if (name === "recommended") items = await sdk.recommendations.getRecommendedPlaylists();',
      'if (name === "recommended") items = await sdk.recommendations.getRecommendedPlaylists(previous.items);',
      "Library recommendation page cursor"
    );
    source = replaceOnce(
      source,
      `        if (Array.isArray(value?.items)) patch[name] = { ...page(), key: name, loaded: true, items: value.items,
          offset: value.offset ?? value.items.length, more: !!value.more };`,
      `        if (Array.isArray(value?.items)) patch[name] = { ...page(), key: name,
          loaded: name !== "recommended" || value.items.length >= 15, items: value.items,
          offset: value.offset ?? value.items.length, more: !!value.more };`,
      "Library refresh stale legacy recommendation cache"
    );
  }

  if (file === "themes/AppleMusic/theme.js") {
    source = replaceOnce(
      source,
      `    function grid(items,page){
      return '<div class="grid">'+items.map(item=>'<button data-page="'+page+'" data-id="'+esc(item.id)+'" title="'+esc(item.name)+'">'+`,
      `    function grid(items,page,slot){
      return '<div class="grid"'+(slot?' data-home-grid="'+slot+'"':'')+'>'+items.map(item=>'<button data-page="'+page+'" data-id="'+esc(item.id)+'" title="'+esc(item.name)+'">'+`,
      "Apple grid slot"
    );
    source = replaceOnce(
      source,
      `    function featured(items){`,
      `    function fitHomeGrid(selector,rows){
      const container=main.querySelector(selector);
      if(!container)return;
      const template=String(getComputedStyle(container).gridTemplateColumns||'');
      const columns=template.split(/\\s+/).filter(value=>value&&value!=='none').length||1;
      Array.from(container.children).slice(Math.max(1,columns*rows)).forEach(child=>child.remove());
    }
    function featured(items){`,
      "Apple home grid fitter"
    );
    source = replaceOnce(
      source,
      `      const albums=new Map();
      if(!home||prefs.showRecent!==false){
        for(const song of home?historyStore().list():state.queue){
          const a=album(song);
          if(a.id>0&&!albums.has(a.id))albums.set(a.id,{...a,artist:{name:artists(song)}});
          if(albums.size>=6)break;
        }
      }
      const records=albums.size?(home?'<div class="artist-heading"><h2>最近播放</h2><button data-page="recent">查看全部'+icon('forward')+'</button></div>':'<h2>队列中的专辑</h2>')+grid([...albums.values()],'album'):'';
      const playlists=recommendations&&items.length>picks.length?'<h2>推荐歌单</h2>'+grid(items.slice(picks.length,limit),'playlist'):'';`,
      `      if(home)tracks=historyStore().list();
      const recent=home&&prefs.showRecent!==false?tracks.slice(0,18):[];
      const recentGrid=recent.length?'<div class="grid" data-home-grid="recent">'+recent.map((song,index)=>'<button data-play="'+index+'" title="'+esc(song.name)+'"><span class="tile-art">'+cover(songInfo(song,400).coverUrl)+
        '<span class="play-badge" aria-hidden="true">'+icon('play')+'</span></span>'+
        '<b class="cut">'+esc(song.name)+'</b><small class="cut">'+esc(artists(song))+'</small></button>').join('')+'</div>':'';
      const queueAlbums=new Map();
      if(!home){
        for(const song of state.queue){
          const a=album(song);
          if(a.id>0&&!queueAlbums.has(a.id))queueAlbums.set(a.id,{...a,artist:{name:artists(song)}});
          if(queueAlbums.size>=6)break;
        }
      }
      const records=home
        ?(recent.length?'<div class="artist-heading"><h2>最近播放</h2><button data-page="recent">查看全部'+icon('forward')+'</button></div>'+recentGrid:'')
        :(queueAlbums.size?'<h2>队列中的专辑</h2>'+grid([...queueAlbums.values()],'album'):'');
      const playlists=recommendations&&items.length>picks.length?'<h2>推荐歌单</h2>'+grid(items.slice(picks.length,limit),'playlist','recommended'):'';`,
      "Apple home recent and two-row recommendations"
    );
    source = replaceOnce(
      source,
      `      main.innerHTML=html;
      if(!collection)highlight();
    }`,
      `      main.innerHTML=html;
      if(page==='home'){
        fitHomeGrid('[data-home-grid="recent"]',1);
        fitHomeGrid('[data-home-grid="recommended"]',2);
      }
      if(!collection)highlight();
    }`,
      "Apple home grid fitting after render"
    );
  }

  if (file === "themes/Spotify/shared.js") {
    source = replaceOnce(
      source,
      `              <section class="recommendations"><div class="section-heading"><h2>推荐歌单</h2>`,
      `              <section class="home-library" id="home-recent" hidden><div class="section-heading"><h2>最近播放</h2><button class="text-button" id="open-recent">查看全部</button></div><div class="album-grid" id="home-recent-grid"></div></section>
              <section class="recommendations"><div class="section-heading"><h2>推荐歌单</h2>`,
      "Spotify home recent section"
    );
  }

  if (file === "themes/Spotify/library-views.js") {
    source = replaceOnce(
      source,
      `    function drawAlbums() {
      const model = getModel();
      $("#albums").innerHTML = model.recommended.items.slice(0, 12).map(function (item) {`,
      `    function gridColumnCount(id) {
      const grid = $(id);
      if (!grid) return 1;
      const template = String(getComputedStyle(grid).gridTemplateColumns || "");
      return Math.max(1, template.split(/\\s+/).filter(value => value && value !== "none").length);
    }

    function drawAlbums() {
      const model = getModel();
      const visibleCount = gridColumnCount("#albums") * 2;
      $("#albums").innerHTML = model.recommended.items.slice(0, visibleCount).map(function (item) {`,
      "Spotify two-row recommendations"
    );
    source = replaceOnce(
      source,
      `      $("#refresh-home-playlists").disabled = model.recommended.loading;
    }

    function markPlaylist() {`,
      `      $("#refresh-home-playlists").disabled = model.recommended.loading;
    }

    function drawHomeRecent() {
      const section = $("#home-recent"), grid = $("#home-recent-grid");
      if (!section || !grid) return;
      const recent = getRecentTracks();
      const songs = recent ? recent.list().filter(song => song && song.name) : [];
      section.hidden = !songs.length;
      const visibleCount = gridColumnCount("#home-recent-grid");
      grid.innerHTML = songs.slice(0, visibleCount).map(function (song) {
        const artists = (song.ar || song.artists || []).map(function (artist) {
          return artist && artist.name || "";
        }).filter(Boolean).join(" / ") || "未知艺人";
        return '<button class="album-card recent-card" data-recent-song="' + escape(song.id) +
          '" aria-label="播放 ' + escape(song.name) + '"><span class="album-art">' + cover(song) +
          '<span class="album-play">' + icon("play") + '</span></span><strong>' + escape(song.name) +
          '</strong><small>' + escape(artists) + '</small></button>';
      }).join("");
    }

    function markPlaylist() {`,
      "Spotify home recent renderer"
    );
    source = replaceOnce(
      source,
      `        $("#home-" + kind + "-grid").innerHTML = (kind === "created" ? createdPlaylists : data.items).slice(0, 6).map(playlistCard).join("");`,
      `        const visibleCount = gridColumnCount("#home-" + kind + "-grid");
        $("#home-" + kind + "-grid").innerHTML = (kind === "created" ? createdPlaylists : data.items).slice(0, visibleCount).map(playlistCard).join("");`,
      "Spotify one-row personal playlists"
    );
    source = replaceOnce(
      source,
      `    root.addEventListener("resize", refreshTrackWindow);`,
      `    root.addEventListener("resize", refreshTrackWindow);
    function refreshHomeGrids() {
      if (state.view !== "discover") return;
      drawAlbums();
      drawHomeLibrary();
      drawHomeRecent();
    }
    root.addEventListener("resize", refreshHomeGrids);`,
      "Spotify home grid resize refresh"
    );
    source = replaceOnce(
      source,
      `      drawAlbums,
      drawHomeLibrary,
      drawLibrary,`,
      `      drawAlbums,
      drawHomeLibrary,
      drawHomeRecent,
      drawLibrary,`,
      "Spotify export home recent renderer"
    );
    source = replaceOnce(
      source,
      `        if (trackFrame !== null) root.cancelAnimationFrame(trackFrame);
        root.removeEventListener("resize", refreshTrackWindow);`,
      `        if (trackFrame !== null) root.cancelAnimationFrame(trackFrame);
        root.removeEventListener("resize", refreshTrackWindow);
        root.removeEventListener("resize", refreshHomeGrids);`,
      "Spotify remove home resize listener"
    );
  }

  if (file === "themes/Spotify/theme.js") {
    source = replaceOnce(
      source,
      `      recentTracks = namespace._recentTracks(root.localStorage, owner);
    }`,
      `      recentTracks = namespace._recentTracks(root.localStorage, owner);
      if (libraryViews) libraryViews.drawHomeRecent();
    }`,
      "Spotify refresh home recent after account change"
    );
    source = replaceOnce(
      source,
      `      libraryViews.drawLibrary();
      libraryViews.drawSubscribed();
      if (view === "cloud"`,
      `      libraryViews.drawLibrary();
      libraryViews.drawSubscribed();
      if (view === "discover") libraryViews.drawAlbums();
      libraryViews.drawHomeRecent();
      if (view === "cloud"`,
      "Spotify redraw home grids on navigation"
    );
    source = replaceOnce(
      source,
      `      if (data.view) return visit(data.view);
      if (data.play) playerBar.playSong(libraryViews.findSong(data.play), libraryViews.visibleSongs());`,
      `      if (data.view) return visit(data.view);
      if (data.recentSong) {
        const recent = recentTracks ? recentTracks.list() : [];
        const song = recent.find(item => String(item.id) === String(data.recentSong));
        if (song) playerBar.playSong(song, recent);
        return;
      }
      if (data.play) playerBar.playSong(libraryViews.findSong(data.play), libraryViews.visibleSongs());`,
      "Spotify recent card playback"
    );
    source = replaceOnce(
      source,
      `    $("#open-created").onclick = () => visit("created");`,
      `    $("#open-recent").onclick = () => visit("recent");
    $("#open-created").onclick = () => visit("created");`,
      "Spotify open recent link"
    );
    source = replaceOnce(
      source,
      `    renderLibrary(model, model);
    shellReleases.push(catalog.subscribe(renderLibrary), music.lyrics.subscribe(lyrics.render), music.onError(playerBar.playbackError));`,
      `    renderLibrary(model, model);
    libraryViews.drawHomeRecent();
    shellReleases.push(catalog.subscribe(renderLibrary), music.lyrics.subscribe(lyrics.render), music.onError(playerBar.playbackError));`,
      "Spotify initial home recent draw"
    );
  }

  if (file === "themes/Spotify/window-shell.js") {
    source = replaceOnce(
      source,
      `    bumpPlayVersion, nextTrack
  }) {`,
      `    bumpPlayVersion, nextTrack, refresh
  }) {`,
      "Spotify window shell refresh callback"
    );
    source = replaceOnce(
      source,
      `    root.addEventListener("keydown", themeShortcut, true);
    $("#refresh").onclick = () => navigate(() => root.location.reload());`,
      `    root.addEventListener("keydown", themeShortcut, true);
    async function refreshInterface() {
      if (leaving || state.disposed || $("#refresh").disabled) return;
      const button = $("#refresh"), status = $("#shell-status");
      button.disabled = true;
      status.textContent = "正在刷新…";
      report("");
      try {
        await refresh();
        if (state.disposed) return;
        status.textContent = "已刷新";
        root.setTimeout(() => {
          if (!state.disposed && status.textContent === "已刷新") status.textContent = "";
        }, 1600);
      } catch (error) {
        if (state.disposed) return;
        status.textContent = "";
        namespace._postDiagnostic?.("frontend.refresh", error);
        report("刷新界面失败，请重试。", true, refreshInterface);
      } finally {
        if (!state.disposed) button.disabled = false;
      }
    }
    $("#refresh").onclick = refreshInterface;`,
      "Spotify in-theme refresh without reloading the client"
    );
  }

  if (file === "themes/Spotify/theme.js") {
    source = replaceOnce(
      source,
      `    windowShell = spotify.mountWindowShell({
      shadow, $, options, music, player, state, report,
      playbackError: playerBar.playbackError,
      bumpPlayVersion: playerBar.bumpPlayVersion,
      nextTrack: playerBar.nextTrack
    });`,
      `    windowShell = spotify.mountWindowShell({
      shadow, $, options, music, player, state, report,
      playbackError: playerBar.playbackError,
      bumpPlayVersion: playerBar.bumpPlayVersion,
      nextTrack: playerBar.nextTrack,
      refresh: refreshCurrentView
    });`,
      "Spotify refresh callback wiring"
    );
    source = replaceOnce(
      source,
      `    async function refreshData(action) {
      await catalog.refresh();
      if (!state.disposed) await action();
    }`,
      `    async function refreshData(action) {
      await catalog.refresh();
      if (!state.disposed) await action();
    }

    async function refreshCurrentView() {
      const current = catalog.getState();
      const tasks = [loadHomePlaylists()];
      if (current.verified) tasks.push(loadLibrary());
      if (current.verified && state.view === "liked") tasks.push(loadLiked());
      if (current.verified && state.view === "playlist") tasks.push(loadPlaylist(state.playlistId));
      if (current.verified && state.view === "cloud") tasks.push(catalog.load("cloud"));
      if (state.view !== "recommended" && recommendationModes[state.view]) tasks.push(loadRecommendation(state.view));
      await Promise.all(tasks);
      if (state.disposed) return;
      if (model.recommended.error) throw model.recommended.error;
      libraryViews.drawHomeRecent();
    }`,
      "Spotify current view refresh"
    );
  }

  if (file === "themes/Spotify/player-bar.js") {
    source = replaceOnce(
      source,
      `        const recentTracks = getRecentTracks();
        if (recentTracks && recentTracks.record(value) && state.view === "recent") getLibraryViews().drawTracks();`,
      `        const recentTracks = getRecentTracks();
        if (recentTracks && recentTracks.record(value)) {
          if (state.view === "recent") getLibraryViews().drawTracks();
          getLibraryViews().drawHomeRecent();
        }`,
      "Spotify refresh home recent after recording playback"
    );
  }

  return source;
}
