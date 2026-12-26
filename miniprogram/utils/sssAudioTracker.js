const storage = require('../services/storage');
const { formatDate } = require('./date');

const TRACKER_KEY = 'mm_sss_audio_tracker_v1';
const SYNC_THROTTLE_MS = 15000;
const MAX_UNHEARTBEATED_SEC = 180;
let _syncChain = Promise.resolve();
let _lastSyncAttemptAt = 0;

function getDefaultState(dateKey) {
  return {
    dateKey: dateKey || formatDate(Date.now()),
    accumulatedSec: 0,
    syncedMin: 0,
    recordId: '',
    songTitles: [],
    activeStartAt: 0,
    lastHeartbeatAt: 0,
    activeSongId: '',
    activeSongTitle: '',
    activeSongZhTitle: '',
    sessionSec: 0,
    playMode: 'single', // 'single' | 'playlist'
    playlistSongIds: [],
    sleepTimerEndAt: 0, // 0=off, -1=after_current_song, >0=timestamp
    sleepTimerLabel: ''
  };
}

function loadState(nowTs) {
  const todayKey = formatDate(nowTs || Date.now());
  try {
    if (typeof wx !== 'undefined' && wx.getStorageSync) {
      const raw = wx.getStorageSync(TRACKER_KEY);
      if (raw && typeof raw === 'object' && raw.dateKey === todayKey) {
        return {
          ...getDefaultState(todayKey),
          ...raw,
          songTitles: Array.isArray(raw.songTitles) ? raw.songTitles : [],
          playlistSongIds: Array.isArray(raw.playlistSongIds) ? raw.playlistSongIds : []
        };
      }
    }
  } catch (e) {}
  return getDefaultState(todayKey);
}

function saveState(state) {
  try {
    if (typeof wx !== 'undefined' && wx.setStorageSync) {
      wx.setStorageSync(TRACKER_KEY, state);
    }
  } catch (e) {}
  return state;
}

function settleElapsed(state, nowTs, options) {
  const opts = options || {};
  const now = nowTs || Date.now();
  if (state.activeStartAt > 0) {
    const rawDeltaMs = Math.max(0, now - state.activeStartAt);
    let deltaSec = Math.floor(rawDeltaMs / 1000);
    // 仅在满整秒时推进 activeStartAt（保留亚秒余数，彻底避免 250ms onTimeUpdate 不断清零计时）
    if (deltaSec >= 1) {
      if (opts.capStale && state.lastHeartbeatAt > 0 && now - state.lastHeartbeatAt > MAX_UNHEARTBEATED_SEC * 1000) {
        deltaSec = Math.min(deltaSec, MAX_UNHEARTBEATED_SEC);
      }
      state.accumulatedSec += deltaSec;
      state.sessionSec = (Number(state.sessionSec) || 0) + deltaSec;
      state.activeStartAt = state.activeStartAt + deltaSec * 1000;
      if (now - state.activeStartAt > MAX_UNHEARTBEATED_SEC * 1000) {
        state.activeStartAt = now;
      }
    }
    state.lastHeartbeatAt = now;
  }
  return state;
}

function startSession(songOrTitle, nowTs, metaArg) {
  let songTitle = songOrTitle;
  let meta = metaArg;
  if (songOrTitle && typeof songOrTitle === 'object') {
    meta = songOrTitle;
    songTitle = songOrTitle.songTitle || songOrTitle.title || '';
  }
  const now = nowTs || Date.now();
  const state = loadState(now);
  settleElapsed(state, now);
  const title = String(songTitle || '').trim();
  const prevSongId = state.activeSongId || '';
  const nextSongId = meta && (meta.songId || meta.id) ? String(meta.songId || meta.id) : prevSongId;
  if (nextSongId && nextSongId !== prevSongId) {
    state.sessionSec = 0;
  }
  if (!state.activeStartAt) {
    state.activeStartAt = now;
  }
  state.lastHeartbeatAt = now;
  if (title) {
    state.activeSongTitle = title;
    if (!state.songTitles.includes(title)) {
      state.songTitles = [title, ...state.songTitles].slice(0, 6);
    }
  }
  if (meta && typeof meta === 'object') {
    if (meta.songId || meta.id) state.activeSongId = String(meta.songId || meta.id);
    const zh = meta.songZhTitle != null ? meta.songZhTitle : meta.zhTitle;
    if (zh != null) state.activeSongZhTitle = String(zh);
    if (meta.playMode) state.playMode = meta.playMode;
    if (Array.isArray(meta.playlistSongIds)) state.playlistSongIds = meta.playlistSongIds.slice();
  }
  return saveState(state);
}

function pauseSession(nowTs) {
  const now = nowTs || Date.now();
  const state = loadState(now);
  settleElapsed(state, now);
  state.activeStartAt = 0;
  return saveState(state);
}

function stopSession(nowTs) {
  const now = nowTs || Date.now();
  const state = loadState(now);
  settleElapsed(state, now);
  state.activeStartAt = 0;
  state.activeSongId = '';
  state.activeSongTitle = '';
  state.activeSongZhTitle = '';
  state.sessionSec = 0;
  state.sleepTimerEndAt = 0;
  state.sleepTimerLabel = '';
  return saveState(state);
}

function setPlayConfig(patch) {
  const state = loadState(Date.now());
  if (patch && typeof patch === 'object') {
    if (patch.playMode) state.playMode = patch.playMode;
    if (Array.isArray(patch.playlistSongIds)) state.playlistSongIds = patch.playlistSongIds.slice();
    if (patch.sleepTimerEndAt !== undefined) state.sleepTimerEndAt = Number(patch.sleepTimerEndAt) || 0;
    if (patch.sleepTimerLabel !== undefined) state.sleepTimerLabel = String(patch.sleepTimerLabel || '');
  }
  return saveState(state);
}

function getPlaybackMeta() {
  const state = loadState(Date.now());
  const snap = getBgAudioSnapshot();
  const todaySec = getTodayPlaybackSec();
  const mins = Math.floor(todaySec / 60);
  const secs = todaySec % 60;
  const todayText = `${mins < 10 ? '0' + mins : mins}:${secs < 10 ? '0' + secs : secs}`;
  return {
    isPlaying: snap.isPlaying,
    isStopped: snap.isStopped,
    songId: state.activeSongId || '',
    title: state.activeSongTitle || '',
    songTitle: state.activeSongTitle || '',
    zhTitle: state.activeSongZhTitle || '',
    songZhTitle: state.activeSongZhTitle || '',
    playMode: state.playMode || 'single',
    playlistSongIds: state.playlistSongIds || [],
    sleepTimerEndAt: Number(state.sleepTimerEndAt) || 0,
    sleepTimerLabel: state.sleepTimerLabel || '',
    sessionSec: getSessionPlaybackSec(),
    todaySec,
    todayText
  };
}

function getTodayPlaybackSec(nowTs) {
  const now = nowTs || Date.now();
  const state = loadState(now);
  const running = state.activeStartAt > 0 ? Math.max(0, Math.floor((now - state.activeStartAt) / 1000)) : 0;
  return state.accumulatedSec + running;
}

function getSessionPlaybackSec(nowTs) {
  const now = nowTs || Date.now();
  const state = loadState(now);
  const running = state.activeStartAt > 0 ? Math.max(0, Math.floor((now - state.activeStartAt) / 1000)) : 0;
  return (Number(state.sessionSec) || 0) + running;
}

function addManualMinutesOffset(extraMin, nowTs) {
  const mins = Math.max(0, Number(extraMin) || 0);
  if (!mins) return;
  const now = nowTs || Date.now();
  const state = loadState(now);
  settleElapsed(state, now);
  state.syncedMin = (Number(state.syncedMin) || 0) + mins;
  state.sessionSec = 0;
  saveState(state);
}

function syncToRecords(options) {
  const opts = options || {};
  const nowCheck = Date.now();
  if (!opts.flushStop && !opts.force && nowCheck - _lastSyncAttemptAt < SYNC_THROTTLE_MS) {
    return Promise.resolve({ synced: false, throttled: true });
  }
  _lastSyncAttemptAt = nowCheck;

  _syncChain = _syncChain
    .then(async () => {
      const now = Date.now();
      const state = loadState(now);
      settleElapsed(state, now, { capStale: Boolean(opts.capStale) });
      saveState(state);

      const totalSec = state.accumulatedSec;
      const targetMin = opts.flushStop
        ? totalSec >= 30
          ? Math.max(1, Math.round(totalSec / 60))
          : 0
        : Math.floor(totalSec / 60);

      const prevSyncedMin = Number(state.syncedMin) || 0;
      if (targetMin <= 0 || targetMin <= prevSyncedMin) {
        return { synced: false, totalSec, syncedMin: prevSyncedMin, deltaMin: 0 };
      }
      const deltaMin = targetMin - prevSyncedMin;

      const titlesText =
        state.songTitles.length > 0 ? state.songTitles.slice(0, 3).join('、') : '英文儿歌磨耳朵';
      const payload = {
        mode: '磨耳朵音频',
        resource: `英文儿歌 · ${titlesText}`,
        guideTitle: state.activeSongTitle || state.songTitles[0] || '英文儿歌磨耳朵',
        durationMin: targetMin,
        spokenWords: '',
        note: `音频播放自动同步（累计 ${Math.floor(totalSec / 60)}分${totalSec % 60}秒）`
      };

      if (state.recordId) {
        try {
          await storage.updateRecord({
            id: state.recordId,
            recordTime: now,
            payload
          });
          state.syncedMin = targetMin;
          saveState(state);
          return { synced: true, totalSec, syncedMin: targetMin, deltaMin };
        } catch (e) {
          state.recordId = '';
        }
      }

      const created = await storage.addRecord({
        type: 'english',
        recordTime: now,
        payload
      });
      if (created && created._id) {
        state.recordId = created._id;
      }
      state.syncedMin = targetMin;
      saveState(state);
      return { synced: true, totalSec, syncedMin: targetMin, deltaMin };
    })
    .catch(() => ({ synced: false }));

  return _syncChain;
}

function getBgAudioSnapshot() {
  if (typeof wx === 'undefined' || typeof wx.getBackgroundAudioManager !== 'function') {
    return { supported: false, isPlaying: false, isStopped: true };
  }
  try {
    const bg = wx.getBackgroundAudioManager();
    const hasSrc = Boolean(bg && bg.src);
    const isPlaying = Boolean(hasSrc && bg.paused === false);
    const isStopped = !hasSrc || bg.paused === undefined;
    return { supported: true, bg, isPlaying, isStopped };
  } catch (e) {
    return { supported: false, isPlaying: false, isStopped: true };
  }
}

async function reconcileBackgroundAudio(innerAudioPlaying) {
  const snap = getBgAudioSnapshot();
  const state = loadState(Date.now());
  const activeInTracker = state.activeStartAt > 0;

  if (innerAudioPlaying) {
    await syncToRecords({ flushStop: false });
    return { isPlaying: true, isStopped: false, meta: getPlaybackMeta() };
  }

  if (snap.isPlaying) {
    // 检查是否已到定时关闭时间
    if (state.sleepTimerEndAt > 0 && Date.now() >= state.sleepTimerEndAt) {
      try {
        if (snap.bg) snap.bg.stop();
      } catch (e) {}
      stopSession();
      await syncToRecords({ flushStop: true });
      return { isPlaying: false, isStopped: true, sleepTimerStopped: true, meta: getPlaybackMeta() };
    }
    await syncToRecords({ flushStop: false });
    return { isPlaying: true, isStopped: false, meta: getPlaybackMeta() };
  }

  if (activeInTracker) {
    if (snap.isStopped) {
      stopSession();
    } else {
      pauseSession();
    }
    await syncToRecords({ flushStop: true, capStale: true });
  }

  return { isPlaying: false, isStopped: snap.isStopped, meta: getPlaybackMeta() };
}

module.exports = {
  startSession,
  pauseSession,
  stopSession,
  setPlayConfig,
  getPlaybackMeta,
  getTodayPlaybackSec,
  getSessionPlaybackSec,
  addManualMinutesOffset,
  syncToRecords,
  getBgAudioSnapshot,
  reconcileBackgroundAudio
};
