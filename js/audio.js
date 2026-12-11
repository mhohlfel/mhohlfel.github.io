(function (global) {
  'use strict';
  var SRCEmu = (global.SRCEmu = global.SRCEmu || {});

  var ctx = null;
  var muted = true; // Silent default per user preference; visual indicators remain active
  var squelchNode = null;
  var squelchGain = null;
  var alarmTimer = null;
  var activeAlarm = null; // { stationId, kind }
  var listeners = [];

  function ensureContext() {
    if (muted || typeof window === 'undefined') return null;
    if (!ctx) {
      var AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
    }
    if (ctx.state === 'suspended') {
      try {
        ctx.resume();
      } catch (e) { /* ignore */ }
    }
    return ctx;
  }

  function emit(event) {
    for (var i = 0; i < listeners.length; i++) {
      try {
        listeners[i](event);
      } catch (e) { /* ignore */ }
    }
  }

  function onEvent(fn) {
    listeners.push(fn);
  }

  function playTone(freq, durationSec, volume, type) {
    var c = ensureContext();
    if (!c) return;
    try {
      var now = c.currentTime;
      var osc = c.createOscillator();
      var gain = c.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.01, volume || 0.12), now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(now);
      osc.stop(now + durationSec + 0.02);
    } catch (e) { /* ignore */ }
  }

  function setMuted(val) {
    muted = !!val;
    if (muted) {
      stopSquelchNoise();
    } else {
      ensureContext();
    }
    emit({ type: 'mute_changed', muted: muted });
  }

  function isMuted() {
    return muted;
  }

  function beepKey(stationId, enabled) {
    emit({ type: 'indicator', stationId: stationId, kind: 'beep' });
    if (enabled === false || muted) return;
    playTone(1850, 0.045, 0.08, 'sine');
  }

  function beepError(stationId) {
    emit({ type: 'indicator', stationId: stationId, kind: 'error' });
    if (muted) return;
    playTone(900, 0.08, 0.1, 'square');
    setTimeout(function () { playTone(750, 0.1, 0.1, 'square'); }, 100);
  }

  function beepConfirm(stationId) {
    emit({ type: 'indicator', stationId: stationId, kind: 'confirm' });
    if (muted) return;
    playTone(1700, 0.08, 0.1, 'sine');
    setTimeout(function () { playTone(2100, 0.12, 0.1, 'sine'); }, 95);
  }

  function distressTick(stationId, secLeft) {
    emit({ type: 'indicator', stationId: stationId, kind: 'distress_tick', secLeft: secLeft });
    if (muted) return;
    playTone(2200, 0.14, 0.18, 'square');
  }

  function distressTxTone(stationId) {
    emit({ type: 'indicator', stationId: stationId, kind: 'distress_tx' });
    if (muted) return;
    playTone(1700, 0.55, 0.2, 'square');
  }

  function startAlarm(stationId, kind) {
    // kind: 'distress' (Pi-po high-low) or 'routine' (Pi-pi)
    stopAlarm(stationId);
    activeAlarm = { stationId: stationId, kind: kind || 'routine' };
    emit({ type: 'alarm_start', stationId: stationId, kind: activeAlarm.kind });
    var step = 0;
    function tick() {
      if (!activeAlarm) return;
      if (!muted) {
        if (activeAlarm.kind === 'distress') {
          playTone(step % 2 === 0 ? 2200 : 1300, 0.24, 0.18, 'square');
        } else {
          playTone(1800, 0.12, 0.12, 'sine');
        }
      }
      emit({ type: 'alarm_pulse', stationId: stationId, kind: activeAlarm.kind, step: step });
      step++;
    }
    tick();
    alarmTimer = setInterval(tick, activeAlarm.kind === 'distress' ? 280 : 520);
  }

  function stopAlarm(stationId) {
    if (alarmTimer) {
      clearInterval(alarmTimer);
      alarmTimer = null;
    }
    if (activeAlarm && (!stationId || activeAlarm.stationId === stationId)) {
      var prev = activeAlarm;
      activeAlarm = null;
      emit({ type: 'alarm_stop', stationId: prev.stationId });
    }
  }

  function getActiveAlarm() {
    return activeAlarm;
  }

  function updateSquelchNoise(openAndAudible, volumeLevel) {
    if (muted || !openAndAudible || volumeLevel <= 0) {
      stopSquelchNoise();
      return;
    }
    var c = ensureContext();
    if (!c) return;
    if (!squelchNode) {
      try {
        var bufferSize = c.sampleRate * 2;
        var buffer = c.createBuffer(1, bufferSize, c.sampleRate);
        var data = buffer.getChannelData(0);
        for (var i = 0; i < bufferSize; i++) {
          data[i] = (Math.random() * 2 - 1) * 0.25;
        }
        squelchNode = c.createBufferSource();
        squelchNode.buffer = buffer;
        squelchNode.loop = true;

        var filter = c.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = 1100;
        filter.Q.value = 0.7;

        squelchGain = c.createGain();
        squelchGain.gain.value = (volumeLevel / 10) * 0.08;

        squelchNode.connect(filter);
        filter.connect(squelchGain);
        squelchGain.connect(c.destination);
        squelchNode.start();
      } catch (e) {
        squelchNode = null;
      }
    } else if (squelchGain) {
      squelchGain.gain.value = (volumeLevel / 10) * 0.08;
    }
  }

  function stopSquelchNoise() {
    if (squelchNode) {
      try { squelchNode.stop(); } catch (e) { /* ignore */ }
      try { squelchNode.disconnect(); } catch (e) { /* ignore */ }
      squelchNode = null;
      squelchGain = null;
    }
  }

  SRCEmu.Audio = {
    setMuted: setMuted,
    isMuted: isMuted,
    beepKey: beepKey,
    beepError: beepError,
    beepConfirm: beepConfirm,
    distressTick: distressTick,
    distressTxTone: distressTxTone,
    startAlarm: startAlarm,
    stopAlarm: stopAlarm,
    getActiveAlarm: getActiveAlarm,
    updateSquelchNoise: updateSquelchNoise,
    stopSquelchNoise: stopSquelchNoise,
    onEvent: onEvent
  };
})(typeof window !== 'undefined' ? window : globalThis);
