(function (global) {
  'use strict';
  var SRCEmu = (global.SRCEmu = global.SRCEmu || {});

  function ICM503(bus, audio) {
    this.id = 'm503';
    this.bus = bus;
    this.audio = audio;
    this.ds100 = null; // linked DS-100 controller
    this.onChange = null;
    this.reset();
    if (this.bus) {
      this.bus.registerUnit(this.id, this);
    }
  }

  ICM503.prototype.attachDS100 = function (ds100) {
    this.ds100 = ds100;
  };

  ICM503.prototype.reset = function () {
    this.clearTimers();
    this.powerOn = true;
    this.mmsi = '211987650';
    this.atisId = '9211987650';
    this.stationName = 'NORDWIND';
    this.callsign = 'DCBA';

    this.band = 'INT'; // 'INT' | 'ATIS' (note: manual p.6-7: INT/DSC and ATIS)
    this.channel = '16';
    this.workingChannel = '16';
    this.callChannel = { INT: '09', ATIS: '10' };
    this.isCallChannel = false;
    this.highPower = true;
    this.workingHighPower = true;

    this.vol = 6;
    this.sql = 4;
    this.dialAngle = 0;

    this.dimmer = 6; // 1..8
    this.contrast = 4; // 1..8
    this.beepEnabled = true;
    this.internalSpeaker = true;
    this.scanMode = 'P-'; // 'P-' priority | 'n-' normal
    this.scanTimer = true;
    this.dualType = 'd-'; // 'd-' dual | 't-' tri

    this.scanActive = false;
    this.dualActive = false;
    this.intercomActive = false;

    this.tags = { INT: { '06': true, '16': true, '72': true }, ATIS: { '10': true, '16': true } };
    this.channelLabels = {};

    this.txVoice = false;
    this.remoteBusyCh = null;
    this.latchedKey = null; // 'HI/LO' | '16'
    this.heldKey = null;    // Multitouch physical hold: 'HI/LO' | '16'
    this.heldKeyUsed = false;

    this.screen = 'main'; // 'main' | 'set_mode' | 'call_prog' | 'ch_label'
    this.setIdx = 0;
    this.labelEdit = null;
    this.callProgCh = '09';
    this.statusHint = '';

    if (this.ds100 && this.ds100.reset) {
      this.ds100.reset();
    }
  };

  ICM503.prototype.clearTimers = function () {
    if (this._scanTimer) { clearInterval(this._scanTimer); this._scanTimer = null; }
    if (this._dualTimer) { clearInterval(this._dualTimer); this._dualTimer = null; }
  };

  ICM503.prototype.notify = function () {
    if (this.audio) {
      var squelchOpen = this.powerOn && this.internalSpeaker && !this.intercomActive && this.sql < 3;
      this.audio.updateSquelchNoise(squelchOpen, this.vol);
    }
    if (typeof this.onChange === 'function') {
      this.onChange(this);
    }
  };

  ICM503.prototype.isPoweredOn = function () {
    return this.powerOn;
  };

  ICM503.prototype.getMmsi = function () {
    return this.mmsi;
  };

  ICM503.prototype.getStationName = function () {
    return this.stationName;
  };

  ICM503.prototype.receiveDsc = function (msg) {
    if (this.ds100) {
      this.ds100.receiveDsc(msg);
    }
  };

  ICM503.prototype.setRemoteBusy = function (ch) {
    this.remoteBusyCh = ch;
    this.notify();
  };

  ICM503.prototype.beep = function () {
    if (this.audio && this.powerOn) {
      this.audio.beepKey(this.id, this.beepEnabled);
    }
  };

  ICM503.prototype.errorBeep = function () {
    if (this.audio && this.powerOn) {
      this.audio.beepError(this.id);
    }
  };

  ICM503.prototype.getEffectivePower = function () {
    if (SRCEmu.Channels.isLowPowerOnly(this.channel, this.band)) return '1W';
    return this.highPower ? '25W' : '1W';
  };

  ICM503.prototype.setChannel = function (ch) {
    var norm = String(ch).padStart(2, '0');
    if (!SRCEmu.Channels.getInfo(norm)) return;
    var prev = this.channel;
    this.channel = norm;
    if (norm === '16') {
      this.highPower = true;
    } else {
      if (prev === '16') {
        this.highPower = this.workingHighPower;
      }
      if (!this.isCallChannel) {
        this.workingChannel = norm;
      }
    }
    this.notify();
  };

  ICM503.prototype.toggleLatchedKey = function (keyName) {
    if (!this.powerOn && keyName !== '16') return;
    this.latchedKey = this.latchedKey === keyName ? null : keyName;
    this.notify();
  };

  ICM503.prototype.isModifierActive = function (keyName) {
    return this.heldKey === keyName || this.latchedKey === keyName;
  };

  ICM503.prototype.consumeModifier = function (keyName) {
    if (this.heldKey === keyName) {
      this.heldKeyUsed = true;
    }
    if (this.latchedKey === keyName) {
      this.latchedKey = null;
    }
  };

  ICM503.prototype.downModifier = function (keyName) {
    if (keyName === 'HI/LO' && !this.powerOn) return;
    this.heldKey = keyName;
    this.heldKeyUsed = false;
    this.notify();
  };

  ICM503.prototype.upModifier = function (keyName, cancelled) {
    var wasHeld = this.heldKey === keyName;
    var used = this.heldKeyUsed;
    if (wasHeld) {
      this.heldKey = null;
      this.heldKeyUsed = false;
    }
    if (!cancelled && wasHeld && !used) {
      if (keyName === 'HI/LO') {
        this.pressHiLo();
        return;
      }
      if (keyName === '16' && this.powerOn) {
        this.press16();
        return;
      }
    }
    this.notify();
  };

  // --- POWER (also powers DS-100 on/off per DS-100 manual) ---
  ICM503.prototype.pressPower = function () {
    if (!this.powerOn) {
      this.powerOn = true;
      var enterSet = this.isModifierActive('16');
      this.consumeModifier('16');
      this.latchedKey = null;
      this.beep();
      if (enterSet) {
        this.screen = 'set_mode';
        this.setIdx = 0;
      } else {
        this.screen = 'main';
      }
      if (this.ds100) this.ds100.onRadioPower(true);
      this.notify();
      return;
    }
    // Turn OFF (exits SET mode per manual p.14)
    this.powerOn = false;
    this.clearTimers();
    this.scanActive = false;
    this.dualActive = false;
    this.intercomActive = false;
    this.screen = 'main';
    this.latchedKey = null;
    this.heldKey = null;
    this.heldKeyUsed = false;
    if (this.audio) this.audio.stopAlarm(this.id);
    if (this.ds100) this.ds100.onRadioPower(false);
    this.notify();
  };

  ICM503.prototype.adjustVol = function (delta) {
    this.vol = Math.max(0, Math.min(10, this.vol + (delta > 0 ? 1 : -1)));
    this.notify();
  };

  ICM503.prototype.adjustSql = function (delta) {
    this.sql = Math.max(0, Math.min(10, this.sql + (delta > 0 ? 1 : -1)));
    this.notify();
  };

  ICM503.prototype.press16 = function () {
    if (!this.powerOn) return;
    this.beep();
    if (this.screen === 'set_mode') {
      this.setIdx = (this.setIdx + 1) % 7;
      this.notify();
      return;
    }
    this.scanActive = false;
    this.dualActive = false;
    this.clearTimers();
    this.intercomActive = false;
    if (!this.isCallChannel && this.channel !== '16') {
      this.workingChannel = this.channel;
      this.workingHighPower = this.highPower;
    }
    this.isCallChannel = false;
    this.channel = '16';
    this.highPower = true;
    this.screen = 'main';
    this.notify();
  };

  ICM503.prototype.pressDual = function () {
    if (!this.powerOn || this.screen !== 'main') return;
    this.beep();
    if (this.dualActive) {
      this.dualActive = false;
      this.clearTimers();
    } else {
      this.scanActive = false;
      this.clearTimers();
      this.dualActive = true;
      var self = this;
      this._dualTimer = setInterval(function () {
        if (!self.powerOn || !self.dualActive) return;
        if (self.remoteBusyCh === '16') {
          self.channel = '16';
          self.highPower = true;
          self.notify();
        }
      }, 900);
    }
    this.notify();
  };

  ICM503.prototype.pressScan = function (holdType) {
    if (!this.powerOn || this.screen === 'set_mode') return;
    if (this.screen === 'ch_label' && this.labelEdit) {
      this.beep();
      this.labelEdit.cursor = Math.max(0, this.labelEdit.cursor - 1);
      this.notify();
      return;
    }
    if (this.isModifierActive('HI/LO') && holdType === 'long3') {
      this.consumeModifier('HI/LO');
      this.beep();
      this.tags[this.band] = {};
      this.notify();
      return;
    }
    this.latchedKey = null;
    this.beep();
    if (holdType === 'long1') {
      var tmap = this.tags[this.band] || {};
      tmap[this.channel] = !tmap[this.channel];
      this.tags[this.band] = tmap;
      this.notify();
      return;
    }
    if (this.scanActive) {
      this.scanActive = false;
      this.clearTimers();
    } else {
      this.dualActive = false;
      this.clearTimers();
      this.scanActive = true;
      var self = this;
      this._scanTimer = setInterval(function () {
        if (!self.powerOn || !self.scanActive) return;
        if (self.scanMode === 'P-' && self.remoteBusyCh === '16') {
          self.channel = '16';
          self.highPower = true;
          self.notify();
          return;
        }
        if (self.remoteBusyCh && self.remoteBusyCh === self.channel) return;
        var map = self.tags[self.band] || {};
        var tagged = SRCEmu.Channels.LIST.filter(function (c) { return c !== '70' && map[c]; });
        if (tagged.length === 0) return;
        var idx = tagged.indexOf(self.channel);
        self.channel = tagged[(idx + 1) % tagged.length];
        if (self.channel === '16') self.highPower = true;
        self.notify();
      }, 650);
    }
    this.notify();
  };

  ICM503.prototype.pressDial = function () {
    if (!this.powerOn) return;
    if (this.isModifierActive('HI/LO')) {
      this.consumeModifier('HI/LO');
      this.beep();
      this.scanActive = false;
      this.dualActive = false;
      this.clearTimers();
      this.band = this.band === 'INT' ? 'ATIS' : 'INT';
      this.isCallChannel = false;
      this.notify();
      return;
    }
    if (this.screen === 'ch_label' && this.labelEdit) {
      this.beep();
      this.labelEdit.cursor = Math.min(9, this.labelEdit.cursor + 1);
      this.notify();
      return;
    }
    this.beep();
    if (this.screen === 'call_prog') {
      this.screen = 'main';
      this.notify();
      return;
    }
    this.isCallChannel = false;
    this.channel = this.workingChannel || '08';
    this.highPower = this.channel === '16' ? true : this.workingHighPower;
    this.notify();
  };

  ICM503.prototype.pressCall = function (holdType) {
    if (!this.powerOn) return;
    if (this.isModifierActive('HI/LO')) {
      this.consumeModifier('HI/LO');
      this.beep();
      this.scanActive = false;
      this.dualActive = false;
      this.clearTimers();
      var existing = (this.channelLabels[this.channel] || (SRCEmu.Channels.getInfo(this.channel) || {}).label || '').padEnd(10, ' ').slice(0, 10);
      this.labelEdit = { text: existing.split(''), cursor: 0 };
      this.screen = 'ch_label';
      this.notify();
      return;
    }
    this.beep();
    if (this.screen === 'ch_label' && this.labelEdit) {
      this.channelLabels[this.channel] = this.labelEdit.text.join('').trim();
      this.labelEdit = null;
      this.screen = 'main';
      this.notify();
      return;
    }
    if (this.screen === 'call_prog') {
      this.callChannel[this.band] = this.callProgCh;
      this.channel = this.callProgCh;
      this.isCallChannel = true;
      this.screen = 'main';
      this.notify();
      return;
    }
    if (holdType === 'long3') {
      this.callProgCh = this.channel;
      this.screen = 'call_prog';
      this.notify();
      return;
    }
    this.scanActive = false;
    this.dualActive = false;
    this.clearTimers();
    if (!this.isCallChannel && this.channel !== '16') {
      this.workingChannel = this.channel;
      this.workingHighPower = this.highPower;
    }
    this.isCallChannel = true;
    this.channel = this.callChannel[this.band] || '09';
    if (this.channel === '16') this.highPower = true;
    this.notify();
  };

  ICM503.prototype.pressHiLo = function () {
    if (!this.powerOn) return;
    this.beep();
    if (SRCEmu.Channels.isLowPowerOnly(this.channel, this.band)) {
      this.errorBeep();
      this.statusHint = 'Auf CH ' + this.channel + ' (' + this.band + ') nur 1W zulässig';
    } else {
      this.highPower = !this.highPower;
      if (!this.isCallChannel && this.channel !== '16') {
        this.workingHighPower = this.highPower;
      }
    }
    this.notify();
  };

  ICM503.prototype.pressDimmer = function (isLong) {
    if (!this.powerOn) return;
    this.beep();
    if (isLong) {
      this.intercomActive = !this.intercomActive;
    } else if (this.intercomActive) {
      this.intercomActive = false;
    } else {
      this.dimmer = (this.dimmer % 8) + 1;
    }
    this.notify();
  };

  ICM503.prototype.rotateDial = function (delta) {
    if (!this.powerOn) return;
    var step = delta > 0 ? 1 : -1;
    this.dialAngle = (this.dialAngle + step * 15) % 360;
    this.beep();

    if (this.screen === 'set_mode') {
      this.changeSetModeValue(step);
      this.notify();
      return;
    }
    if (this.screen === 'ch_label' && this.labelEdit) {
      var chars = SRCEmu.Channels.LABEL_CHARS;
      var cur = this.labelEdit.text[this.labelEdit.cursor] || ' ';
      var idx = chars.indexOf(cur);
      if (idx < 0) idx = 0;
      this.labelEdit.text[this.labelEdit.cursor] = chars[(idx + step + chars.length) % chars.length];
      this.notify();
      return;
    }
    if (this.screen === 'call_prog') {
      this.callProgCh = SRCEmu.Channels.step(this.callProgCh, step, false);
      this.notify();
      return;
    }

    this.isCallChannel = false;
    var prev = this.channel;
    var next = SRCEmu.Channels.step(this.channel, step, false);
    this.channel = next;
    if (next === '16') {
      this.highPower = true;
    } else {
      if (prev === '16') {
        this.highPower = this.workingHighPower;
      }
      this.workingChannel = next;
      if (!SRCEmu.Channels.isLowPowerOnly(next, this.band)) {
        this.workingHighPower = this.highPower;
      }
    }
    this.notify();
  };

  ICM503.prototype.changeSetModeValue = function (step) {
    // 0: Scan mode, 1: Scan timer, 2: DUAL/TRI, 3: Beep, 4: Internal speaker, 5: LCD contrast, 6: ATIS check
    if (this.setIdx === 0) this.scanMode = this.scanMode === 'P-' ? 'n-' : 'P-';
    else if (this.setIdx === 1) this.scanTimer = !this.scanTimer;
    else if (this.setIdx === 2) this.dualType = this.dualType === 'd-' ? 't-' : 'd-';
    else if (this.setIdx === 3) this.beepEnabled = !this.beepEnabled;
    else if (this.setIdx === 4) this.internalSpeaker = !this.internalSpeaker;
    else if (this.setIdx === 5) this.contrast = Math.max(1, Math.min(8, this.contrast + step));
  };

  ICM503.prototype.startPtt = function () {
    if (!this.powerOn) return;
    if (this.intercomActive) {
      this.statusHint = 'Senden im Intercom-Modus deaktiviert';
      this.notify();
      return;
    }
    if (!SRCEmu.Channels.isVoiceAllowed(this.channel)) {
      this.errorBeep();
      this.statusHint = 'CH 70 ist nur für DSC reserviert (kein Sprechfunk)';
      this.notify();
      return;
    }
    if (this.scanActive) {
      this.scanActive = false;
      this.clearTimers();
    }
    this.txVoice = true;
    if (this.bus) {
      this.bus.startVoiceTx(this.id, this.channel, this.getEffectivePower(), this.band);
    }
    this.notify();
  };

  ICM503.prototype.stopPtt = function () {
    if (!this.txVoice) return;
    this.txVoice = false;
    if (this.bus) {
      this.bus.stopVoiceTx(this.id);
    }
    this.notify();
  };

  ICM503.prototype.getDisplayModel = function () {
    if (!this.powerOn) return { off: true };

    if (this.screen === 'set_mode') {
      var names = ['Scan mode', 'Scan timer', 'DUAL/TRI', 'Beep', 'Internal speaker', 'LCD contrast', 'ATIS check'];
      var vals = [
        this.scanMode,
        this.scanTimer ? 'on' : 'oF',
        this.dualType,
        this.beepEnabled ? 'on' : 'oF',
        this.internalSpeaker ? 'on' : 'oF',
        String(this.contrast),
        ''
      ];
      return {
        off: false,
        dimmer: this.dimmer,
        contrast: this.contrast,
        setMode: true,
        line1: 'Set mode',
        line2: names[this.setIdx],
        atisNum: this.setIdx === 6 ? this.atisId : '',
        digits: vals[this.setIdx]
      };
    }

    var chInfo = SRCEmu.Channels.getInfo(this.channel) || {};
    var tmap = this.tags[this.band] || {};
    var busy = (this.sql < 3) || (this.remoteBusyCh && this.remoteBusyCh === this.channel);
    var label = this.channelLabels[this.channel] || chInfo.label || '';
    if (this.intercomActive) label = this.txVoice ? 'TALK' : 'Intercom';
    else if (this.dualActive) label = this.dualType === 't-' ? 'TRI' : 'DUAL';
    else if (this.scanActive) label = 'SCAN';

    return {
      off: false,
      dimmer: this.dimmer,
      contrast: this.contrast,
      setMode: false,
      busy: busy && !this.txVoice,
      tx: this.txVoice,
      power: this.getEffectivePower(),
      tag: !!tmap[this.channel],
      band: this.band,
      isCall: this.isCallChannel,
      dup: !!chInfo.dup,
      digits: this.screen === 'call_prog' ? this.callProgCh : this.channel,
      blinkingCh: this.screen === 'call_prog',
      label: label,
      labelEdit: this.screen === 'ch_label' ? this.labelEdit : null
    };
  };

  SRCEmu.ICM503 = ICM503;
})(typeof window !== 'undefined' ? window : globalThis);
