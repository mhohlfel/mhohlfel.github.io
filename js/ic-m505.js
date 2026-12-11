(function (global) {
  'use strict';
  var SRCEmu = (global.SRCEmu = global.SRCEmu || {});

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function createDefaultAddressBook() {
    return [
      { mmsi: '002111240', name: 'BREMEN RES' },
      { mmsi: '002114200', name: 'KIEL RADIO' },
      { mmsi: '211987650', name: 'NORDWIND' }
    ];
  }

  function createDefaultGroupBook() {
    return [
      { mmsi: '021199001', name: 'REGATTA' }
    ];
  }

  function ICM505(bus, audio) {
    this.id = 'm505';
    this.bus = bus;
    this.audio = audio;
    this.onChange = null;
    this.timers = [];
    this.reset();
    if (this.bus) {
      this.bus.registerUnit(this.id, this);
    }
  }

  ICM505.prototype.reset = function () {
    this.clearAllTimers();
    this.powerOn = true;
    this.mmsi = '211456780';
    this.atisId = '9211456780';
    this.stationName = 'SEEADLER';
    this.callsign = 'ABCD';

    this.band = 'DSC'; // 'DSC' (Seefunk+DSC, Standard) | 'INT' (analog ohne DSC) | 'ATIS' (Binnenfunk)
    this.channel = '16';
    this.workingChannel = '16';
    this.callChannel = { INT: '09', ATIS: '10', DSC: '09' };
    this.isCallChannel = false;
    this.highPower = true; // 25W vs 1W
    this.workingHighPower = true;

    this.vol = 6;
    this.sql = 4;
    this.dialAngle = 0;

    this.backlight = 6; // 0..7
    this.contrast = 5;  // 1..8
    this.beepEnabled = true;
    this.dualMode = 'Dualwatch'; // 'Dualwatch' | 'Tri-watch'
    this.dualActive = false;
    this.scanType = 'Priority'; // 'Priority' | 'Normal'
    this.scanTimer = false;
    this.scanActive = false;
    this.foghornFreq = 400;

    this.tags = { INT: { '06': true, '16': true, '72': true }, ATIS: { '10': true, '16': true }, DSC: { '16': true } };
    this.channelLabels = {};

    this.rxSpeaker = false;
    this.hailerActive = false;
    this.hailerVolume = 15;
    this.intercomActive = false;
    this.foghornActive = false;
    this.foghornPattern = 'UNDERWAY';

    this.gpsConnected = true;
    this.gpsValid = true;
    this.gpsLat = '54°12.400N';
    this.gpsLon = '008°15.200E';
    this.manualPos = null; // { latStr, lonStr, enteredAt }
    this.manualUtc = null; // '12:34'
    this.positionStale = false; // triggers blinking ??
    this.offsetTime = '00:00'; // '+02:00' -> Local
    this.autoAck = true;
    this.nmeaOutput = 'List Station';

    this.addressBook = createDefaultAddressBook();
    this.groupBook = createDefaultGroupBook();

    this.receivedDistress = [];
    this.receivedOther = [];
    this.pendingIndividualCall = null;
    this.pendingPosRequest = null;
    this.pendingPosReport = null;
    this.pendingPollingReq = null;

    this.distressNature = 'Undesignated';
    this.distressCoverOpen = false;
    this.distressHolding = false;
    this.distressCountdown = 0;
    this.distressFlash = false;

    this.waitDistressAck = false;
    this.banner = null; // e.g. { kind, line1, line2, line3, ackMsg }

    this.txVoice = false;
    this.remoteBusyCh = null;
    this.latchedKey = null; // 'H/L' | '16•C' | 'HAIL'
    this.heldKey = null;    // Multitouch physical hold: 'H/L' | '16•C'
    this.heldKeyUsed = false;

    // Screen mode: 'main' | 'dsc_menu' | 'set_mode' | 'gps_info' | 'call_prog' | 'ch_label'
    this.screen = 'main';
    this.dscMenu = null;
    this.setMenu = null;
    this.labelEdit = null;
    this.callProgCh = '09';
    this.statusHint = '';
  };

  ICM505.prototype.clearAllTimers = function () {
    for (var i = 0; i < this.timers.length; i++) {
      clearTimeout(this.timers[i]);
      clearInterval(this.timers[i]);
    }
    this.timers = [];
    if (this._distressTimer) { clearInterval(this._distressTimer); this._distressTimer = null; }
    if (this._scanTimer) { clearInterval(this._scanTimer); this._scanTimer = null; }
    if (this._dualTimer) { clearInterval(this._dualTimer); this._dualTimer = null; }
  };

  ICM505.prototype.notify = function () {
    if (this.audio) {
      var squelchOpen = this.powerOn && !this.hailerActive && !this.intercomActive && this.sql < 3;
      this.audio.updateSquelchNoise(squelchOpen, this.vol);
    }
    if (typeof this.onChange === 'function') {
      this.onChange(this);
    }
  };

  ICM505.prototype.isPoweredOn = function () {
    return this.powerOn;
  };

  ICM505.prototype.getMmsi = function () {
    return this.mmsi;
  };

  ICM505.prototype.getStationName = function () {
    return this.stationName;
  };

  ICM505.prototype.beep = function () {
    if (this.audio && this.powerOn) {
      this.audio.beepKey(this.id, this.beepEnabled);
    }
  };

  ICM505.prototype.errorBeep = function () {
    if (this.audio && this.powerOn) {
      this.audio.beepError(this.id);
    }
  };

  ICM505.prototype.getEffectivePower = function () {
    if (SRCEmu.Channels.isLowPowerOnly(this.channel, this.band)) return '1W';
    return this.highPower ? '25W' : '1W';
  };

  ICM505.prototype.getPositionAndTime = function () {
    if (this.gpsConnected && this.gpsValid) {
      var d = new Date();
      var utc = String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
      var timeLabel = this.offsetTime && this.offsetTime !== '00:00' ? applyOffset(utc, this.offsetTime) : utc;
      return {
        hasPos: !this.positionStale,
        hasTime: !this.positionStale,
        stale: this.positionStale,
        isLocal: !!(this.offsetTime && this.offsetTime !== '00:00'),
        latStr: this.gpsLat,
        lonStr: this.gpsLon,
        timeStr: timeLabel,
        utcStr: utc
      };
    }
    if (this.manualPos || this.manualUtc) {
      return {
        hasPos: !!(this.manualPos && !this.positionStale),
        hasTime: !!(this.manualUtc && !this.positionStale),
        stale: this.positionStale,
        isLocal: !!(this.offsetTime && this.offsetTime !== '00:00'),
        latStr: this.manualPos ? this.manualPos.latStr : 'No Position',
        lonStr: this.manualPos ? this.manualPos.lonStr : '',
        timeStr: this.manualUtc ? this.manualUtc : 'No Time',
        utcStr: this.manualUtc || 'No Time'
      };
    }
    return {
      hasPos: false,
      hasTime: false,
      stale: false,
      isLocal: false,
      latStr: 'No Position',
      lonStr: '',
      timeStr: 'No Time',
      utcStr: 'No Time'
    };
  };

  function applyOffset(utcStr, offsetStr) {
    var parts = utcStr.split(':');
    var totalMin = parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
    var sign = offsetStr.charAt(0) === '-' ? -1 : 1;
    var op = offsetStr.replace(/^[+-]/, '').split(':');
    var offMin = (parseInt(op[0], 10) || 0) * 60 + (parseInt(op[1], 10) || 0);
    totalMin = (totalMin + sign * offMin + 1440) % 1440;
    var hh = String(Math.floor(totalMin / 60)).padStart(2, '0');
    var mm = String(totalMin % 60).padStart(2, '0');
    return hh + ':' + mm;
  }

  ICM505.prototype.resolveName = function (mmsi) {
    if (!mmsi) return '';
    for (var i = 0; i < this.addressBook.length; i++) {
      if (this.addressBook[i].mmsi === mmsi) return this.addressBook[i].name;
    }
    if (this.bus) {
      var lbl = this.bus.getStationLabel(mmsi);
      if (lbl && lbl !== mmsi) return lbl;
    }
    return mmsi;
  };

  ICM505.prototype.setChannel = function (ch) {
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

  ICM505.prototype.toggleLatchedKey = function (keyName) {
    if (!this.powerOn && keyName !== '16•C') return;
    this.latchedKey = this.latchedKey === keyName ? null : keyName;
    this.notify();
  };

  ICM505.prototype.isModifierActive = function (keyName) {
    return this.heldKey === keyName || this.latchedKey === keyName;
  };

  ICM505.prototype.consumeModifier = function (keyName) {
    if (this.heldKey === keyName) {
      this.heldKeyUsed = true;
    }
    if (this.latchedKey === keyName) {
      this.latchedKey = null;
    }
  };

  ICM505.prototype.downModifier = function (keyName) {
    if (keyName === 'H/L' && !this.powerOn) return;
    this.heldKey = keyName;
    this.heldKeyUsed = false;
    this.notify();
  };

  ICM505.prototype.upModifier = function (keyName, cancelled) {
    var wasHeld = this.heldKey === keyName;
    var used = this.heldKeyUsed;
    if (wasHeld) {
      this.heldKey = null;
      this.heldKeyUsed = false;
    }
    if (!cancelled && wasHeld && !used) {
      if (keyName === 'H/L') {
        this.pressHL();
        return;
      }
      if (keyName === '16•C' && this.powerOn) {
        this.press16C('short');
        return;
      }
    }
    this.notify();
  };

  // --- POWER ---
  ICM505.prototype.pressPower = function (isLong) {
    if (!this.powerOn) {
      this.powerOn = true;
      var enterSetMode = this.isModifierActive('16•C');
      this.consumeModifier('16•C');
      this.latchedKey = null;
      this.beep();
      if (enterSetMode) {
        this.openSetMode();
      } else {
        this.screen = 'main';
      }
      this.notify();
      return;
    }
    if (isLong) {
      this.powerOn = false;
      this.stopScan();
      this.stopDual();
      this.cancelDistressHold();
      this.waitDistressAck = false;
      this.banner = null;
      this.screen = 'main';
      this.latchedKey = null;
      this.heldKey = null;
      this.heldKeyUsed = false;
      if (this.audio) this.audio.stopAlarm(this.id);
      this.notify();
    } else {
      // Short press on power when ON shows brief hint in UI
      this.statusHint = 'Zum Ausschalten POWER 1 Sek. gedrückt halten';
      this.notify();
    }
  };

  // --- VOLUME / SQUELCH ---
  ICM505.prototype.adjustVol = function (delta) {
    this.vol = Math.max(0, Math.min(10, this.vol + (delta > 0 ? 1 : -1)));
    this.notify();
  };

  ICM505.prototype.adjustSql = function (delta) {
    this.sql = Math.max(0, Math.min(10, this.sql + (delta > 0 ? 1 : -1)));
    this.notify();
  };

  // --- [H/L] ---
  ICM505.prototype.pressHL = function () {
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

  // --- [SCAN • TAG] ---
  ICM505.prototype.pressScan = function (holdType) {
    if (!this.powerOn) return;
    if (this.isModifierActive('H/L') && holdType === 'long3') {
      this.consumeModifier('H/L');
      this.beep();
      var groupTags = this.tags[this.band] || {};
      var anySet = Object.keys(groupTags).some(function (k) { return groupTags[k]; });
      if (anySet) {
        this.tags[this.band] = {};
      } else {
        var list = SRCEmu.Channels.LIST;
        for (var i = 0; i < list.length; i++) groupTags[list[i]] = true;
        this.tags[this.band] = groupTags;
      }
      this.notify();
      return;
    }
    this.latchedKey = null;
    if (holdType === 'long1') {
      this.beep();
      var tmap = this.tags[this.band] || {};
      tmap[this.channel] = !tmap[this.channel];
      this.tags[this.band] = tmap;
      this.notify();
      return;
    }
    if (this.scanActive) {
      this.stopScan();
    } else {
      this.startScan();
    }
    this.beep();
    this.notify();
  };

  ICM505.prototype.startScan = function () {
    this.stopDual();
    this.scanActive = true;
    var self = this;
    this._scanTimer = setInterval(function () {
      if (!self.powerOn || !self.scanActive) return;
      if (self.scanType === 'Priority' && self.remoteBusyCh === '16') {
        self.channel = '16';
        self.highPower = true;
        self.notify();
        return;
      }
      if (self.remoteBusyCh && self.remoteBusyCh === self.channel) return;
      var tmap = self.tags[self.band] || {};
      var tagged = SRCEmu.Channels.LIST.filter(function (c) { return c !== '70' && tmap[c]; });
      if (tagged.length === 0) return;
      var idx = tagged.indexOf(self.channel);
      self.channel = tagged[(idx + 1) % tagged.length];
      if (self.channel === '16') self.highPower = true;
      self.notify();
    }, 650);
  };

  ICM505.prototype.stopScan = function () {
    this.scanActive = false;
    if (this._scanTimer) {
      clearInterval(this._scanTimer);
      this._scanTimer = null;
    }
  };

  // --- [DIAL • DUAL/GRP] ---
  ICM505.prototype.pressDial = function (isLong) {
    if (!this.powerOn) return;
    if (this.isModifierActive('H/L')) {
      this.consumeModifier('H/L');
      this.beep();
      this.stopScan();
      this.stopDual();
      var order = ['DSC', 'INT', 'ATIS'];
      this.band = order[(order.indexOf(this.band) + 1) % order.length];
      this.isCallChannel = false;
      if (this.band !== 'DSC' && this.screen === 'dsc_menu') {
        this.screen = 'main';
        this.dscMenu = null;
      }
      this.notify();
      return;
    }
    if (this.screen === 'dsc_menu' && this.dscMenu && this.dscMenu.cursorMove) {
      this.beep();
      this.dscMenu.cursorMove(-1);
      this.notify();
      return;
    }
    if (this.screen === 'ch_label' && this.labelEdit) {
      this.beep();
      this.labelEdit.cursor = Math.max(0, this.labelEdit.cursor - 1);
      this.notify();
      return;
    }
    this.beep();
    if (isLong) {
      if (this.dualActive) {
        this.stopDual();
      } else {
        this.startDual();
      }
      this.notify();
      return;
    }
    if (this.dualActive) {
      this.stopDual();
    } else if (this.screen === 'call_prog') {
      this.screen = 'main';
    } else {
      this.isCallChannel = false;
      this.channel = this.workingChannel || '08';
      this.highPower = this.channel === '16' ? true : this.workingHighPower;
    }
    this.notify();
  };

  ICM505.prototype.startDual = function () {
    this.stopScan();
    this.dualActive = true;
    var self = this;
    var step = 0;
    this._dualTimer = setInterval(function () {
      if (!self.powerOn || !self.dualActive) return;
      step++;
      if (self.remoteBusyCh === '16') {
        self.channel = '16';
        self.highPower = true;
      } else if (self.dualMode === 'Tri-watch' && step % 3 === 1) {
        // Brief check visual
      }
      self.notify();
    }, 900);
  };

  ICM505.prototype.stopDual = function () {
    this.dualActive = false;
    if (this._dualTimer) {
      clearInterval(this._dualTimer);
      this._dualTimer = null;
    }
  };

  // --- [16 • C] ---
  ICM505.prototype.press16C = function (holdType) {
    if (!this.powerOn) return;
    if (this.isModifierActive('H/L')) {
      this.consumeModifier('H/L');
      this.beep();
      this.openChannelLabelEdit();
      this.notify();
      return;
    }
    if (this.screen === 'dsc_menu' && this.dscMenu && this.dscMenu.cursorMove) {
      this.beep();
      this.dscMenu.cursorMove(1);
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
    this.stopScan();
    this.stopDual();
    this.hailerActive = false;
    this.intercomActive = false;
    this.foghornActive = false;

    if (this.screen === 'call_prog') {
      this.callChannel[this.band] = this.callProgCh;
      this.channel = this.callProgCh;
      this.isCallChannel = true;
      this.screen = 'main';
      this.notify();
      return;
    }

    if (holdType === 'long3' && this.isCallChannel) {
      this.callProgCh = this.channel;
      this.screen = 'call_prog';
      this.notify();
      return;
    }

    if (holdType === 'long1') {
      if (!this.isCallChannel && this.channel !== '16') {
        this.workingChannel = this.channel;
        this.workingHighPower = this.highPower;
      }
      this.isCallChannel = true;
      this.channel = this.callChannel[this.band] || '09';
      if (this.channel === '16') this.highPower = true;
      this.screen = 'main';
      this.notify();
      return;
    }

    // Short press -> CH 16, 25W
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

  // --- [HAIL] & [IC] ---
  ICM505.prototype.pressHail = function (isLong) {
    if (!this.powerOn) return;
    this.beep();
    if (this.isModifierActive('H/L')) {
      this.consumeModifier('H/L');
      this.foghornActive = !this.foghornActive;
      this.hailerActive = false;
      this.intercomActive = false;
      this.notify();
      return;
    }
    if (isLong) {
      this.rxSpeaker = !this.rxSpeaker;
    } else {
      this.hailerActive = !this.hailerActive;
      this.intercomActive = false;
      this.foghornActive = false;
    }
    this.notify();
  };

  ICM505.prototype.pressIC = function () {
    if (!this.powerOn) return;
    this.beep();
    this.intercomActive = !this.intercomActive;
    if (this.intercomActive) {
      this.hailerActive = false;
      this.foghornActive = false;
    }
    this.notify();
  };

  // --- [CHANNEL • ENTER] ROTATE & PUSH ---
  ICM505.prototype.rotateDial = function (delta) {
    if (!this.powerOn) return;
    var step = delta > 0 ? 1 : -1;
    this.dialAngle = (this.dialAngle + step * 15) % 360;

    if (this.isModifierActive('H/L')) {
      if (this.heldKey === 'H/L') this.heldKeyUsed = true;
      this.backlight = Math.max(0, Math.min(7, this.backlight + step));
      this.notify();
      return;
    }

    if (this.screen === 'dsc_menu') {
      this.beep();
      this.dscRotate(step);
      this.notify();
      return;
    }

    if (this.screen === 'set_mode') {
      this.beep();
      this.setModeRotate(step);
      this.notify();
      return;
    }

    if (this.screen === 'ch_label' && this.labelEdit) {
      this.beep();
      var chars = SRCEmu.Channels.LABEL_CHARS;
      var curChar = this.labelEdit.text[this.labelEdit.cursor] || ' ';
      var idx = chars.indexOf(curChar);
      if (idx < 0) idx = 0;
      idx = (idx + step + chars.length) % chars.length;
      this.labelEdit.text[this.labelEdit.cursor] = chars[idx];
      this.notify();
      return;
    }

    if (this.screen === 'call_prog') {
      this.beep();
      this.callProgCh = SRCEmu.Channels.step(this.callProgCh, step, false);
      this.notify();
      return;
    }

    if (this.hailerActive) {
      this.hailerVolume = Math.max(1, Math.min(30, this.hailerVolume + step));
      this.notify();
      return;
    }

    if (this.foghornActive) {
      var patterns = ['UNDERWAY', 'STOP', 'SAIL', 'TOW'];
      var pidx = patterns.indexOf(this.foghornPattern);
      this.foghornPattern = patterns[(pidx + step + patterns.length) % patterns.length];
      this.notify();
      return;
    }

    // Normal channel selection
    this.beep();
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

  ICM505.prototype.pressEnter = function (isLong) {
    if (!this.powerOn) return;
    this.beep();
    if (this.screen === 'dsc_menu') {
      this.dscEnter();
      this.notify();
      return;
    }
    if (this.screen === 'set_mode') {
      this.setModeEnter();
      this.notify();
      return;
    }
    if (this.screen === 'ch_label' && this.labelEdit) {
      this.channelLabels[this.channel] = this.labelEdit.text.join('').trim();
      this.labelEdit = null;
      this.screen = 'main';
      this.notify();
      return;
    }
    if (this.screen === 'gps_info') {
      this.screen = 'main';
      this.notify();
      return;
    }
    if (this.banner && this.banner.onEnter) {
      this.banner.onEnter();
      this.notify();
      return;
    }
    if (isLong && this.gpsConnected) {
      this.screen = 'gps_info';
      this.notify();
    }
  };

  ICM505.prototype.openChannelLabelEdit = function () {
    this.stopScan();
    this.stopDual();
    var existing = (this.channelLabels[this.channel] || (SRCEmu.Channels.getInfo(this.channel) || {}).label || '').padEnd(10, ' ').slice(0, 10);
    this.labelEdit = {
      text: existing.split(''),
      cursor: 0
    };
    this.screen = 'ch_label';
  };

  // --- [CLR] ---
  ICM505.prototype.pressClr = function (isLong) {
    if (!this.powerOn) return;
    this.latchedKey = null;
    this.beep();
    var activeAlarm = this.audio && this.audio.getActiveAlarm ? this.audio.getActiveAlarm() : null;
    var wasAlarming = !!(activeAlarm && activeAlarm.stationId === this.id);
    if (this.audio) {
      this.audio.stopAlarm(this.id);
    }
    if (this.screen === 'dsc_menu') {
      this.dscClr(isLong);
      this.notify();
      return;
    }
    if (this.screen === 'set_mode' || this.screen === 'gps_info' || this.screen === 'call_prog' || this.screen === 'ch_label') {
      this.screen = 'main';
      this.setMenu = null;
      this.labelEdit = null;
      this.notify();
      return;
    }
    if (this.hailerActive || this.intercomActive || this.foghornActive) {
      this.hailerActive = false;
      this.intercomActive = false;
      this.foghornActive = false;
      this.notify();
      return;
    }
    if (this.screen === 'main' && this.banner && wasAlarming) {
      this.banner.hint = this.banner.onEnter ? '<CLR->Exit / ENT->OK>' : '<CLR->Exit>';
      this.notify();
      return;
    }
    if (this.banner) {
      this.banner = null;
      this.notify();
      return;
    }
    if (this.waitDistressAck) {
      this.waitDistressAck = false;
      if (this.bus) {
        this.bus.sendDsc({
          fromId: this.id,
          fromMmsi: this.mmsi,
          fromName: this.stationName,
          toMmsi: 'ALL',
          type: 'distress_cancel'
        });
      }
      this.notify();
    }
  };

  // --- [MENU] ---
  ICM505.prototype.pressMenu = function () {
    if (!this.powerOn) return;
    this.latchedKey = null;
    if (this.band !== 'DSC') {
      this.errorBeep();
      this.statusHint = 'DSC deaktiviert (Modus ' + this.band + ') — mit [H/L]+[DIAL] auf DSC schalten';
      this.notify();
      return;
    }
    this.beep();
    if (this.screen === 'dsc_menu') {
      this.screen = 'main';
      this.dscMenu = null;
    } else {
      this.openDscMenu();
    }
    this.notify();
  };

  // --- [DISTRESS] ---
  ICM505.prototype.toggleDistressCover = function () {
    this.distressCoverOpen = !this.distressCoverOpen;
    this.notify();
  };

  ICM505.prototype.startDistressHold = function () {
    if (!this.powerOn || !this.distressCoverOpen) return;
    if (this.band !== 'DSC') {
      this.errorBeep();
      this.statusHint = 'DSC-Notalarm nur im DSC-Modus möglich ([H/L]+[DIAL])';
      this.notify();
      return;
    }
    if (this.distressHolding) return;
    this.distressHolding = true;
    this.distressCountdown = 5;
    this.distressFlash = true;
    if (this.audio) this.audio.distressTick(this.id, 5);
    this.notify();

    var self = this;
    this._distressTimer = setInterval(function () {
      if (!self.powerOn || !self.distressHolding) {
        self.cancelDistressHold();
        return;
      }
      self.distressCountdown--;
      self.distressFlash = !self.distressFlash;
      if (self.distressCountdown > 0) {
        if (self.audio) self.audio.distressTick(self.id, self.distressCountdown);
        self.notify();
      } else {
        clearInterval(self._distressTimer);
        self._distressTimer = null;
        self.distressHolding = false;
        self.distressFlash = false;
        self.fireDistressAlert();
      }
    }, 950);
  };

  ICM505.prototype.cancelDistressHold = function () {
    if (this._distressTimer) {
      clearInterval(this._distressTimer);
      this._distressTimer = null;
    }
    this.distressHolding = false;
    this.distressCountdown = 0;
    this.distressFlash = false;
    this.notify();
  };

  ICM505.prototype.fireDistressAlert = function () {
    if (this.audio) this.audio.distressTxTone(this.id);
    this.stopScan();
    this.stopDual();
    this.hailerActive = false;
    this.intercomActive = false;
    this.screen = 'main';
    this.dscMenu = null;
    this.channel = '16';
    this.highPower = true;
    this.waitDistressAck = true;

    var pt = this.getPositionAndTime();
    var posText = pt.hasPos ? (pt.latStr + ' ' + pt.lonStr) : 'No Position';
    var utcText = pt.hasTime ? pt.utcStr : 'No Time';

    this.banner = {
      kind: 'tx_complete',
      line1: 'Distress Call',
      line2: 'TX Complete',
      line3: 'Now Waiting for ACK',
      hint: '<CLR->Cancel ACK>'
    };
    this.notify();

    var self = this;
    setTimeout(function () {
      if (self.banner && self.banner.kind === 'tx_complete') {
        self.banner = null;
        self.notify();
      }
    }, 1800);

    if (this.bus) {
      this.bus.sendDsc({
        fromId: this.id,
        fromMmsi: this.mmsi,
        fromName: this.stationName,
        toMmsi: 'ALL',
        type: 'distress',
        nature: this.distressNature || 'Undesignated',
        posText: posText,
        latStr: pt.latStr,
        lonStr: pt.lonStr,
        utcText: utcText
      });
    }
  };

  // --- PTT / VOICE ---
  ICM505.prototype.startPtt = function () {
    if (!this.powerOn) return;
    if (this.hailerActive || this.intercomActive) {
      this.statusHint = 'Senden im Megafon-/Intercom-Modus deaktiviert';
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
      this.stopScan();
    }
    this.txVoice = true;
    if (this.bus) {
      this.bus.startVoiceTx(this.id, this.channel, this.getEffectivePower(), this.band);
    }
    this.notify();
  };

  ICM505.prototype.stopPtt = function () {
    if (!this.txVoice) return;
    this.txVoice = false;
    if (this.bus) {
      this.bus.stopVoiceTx(this.id);
    }
    this.notify();
  };

  ICM505.prototype.setRemoteBusy = function (ch) {
    this.remoteBusyCh = ch;
    this.notify();
  };

  // --- RECEIVE DSC ---
  ICM505.prototype.receiveDsc = function (msg) {
    if (!this.powerOn || this.band !== 'DSC') return;
    var self = this;
    var fromLabel = this.resolveName(msg.fromMmsi) || msg.fromName || msg.fromMmsi;

    if (msg.type === 'distress') {
      this.receivedDistress.unshift({
        id: msg.id,
        unread: true,
        type: 'Distress',
        fromMmsi: msg.fromMmsi,
        fromLabel: fromLabel,
        nature: msg.nature || 'Undesignated',
        latStr: msg.latStr || 'No Position',
        lonStr: msg.lonStr || '',
        utcText: msg.utcText || 'No Time',
        time: msg.utcText || '12:00'
      });
      if (this.receivedDistress.length > 20) this.receivedDistress.length = 20;
      this.hailerActive = false;
      this.intercomActive = false;
      this.stopScan();
      this.stopDual();
      this.channel = '16';
      this.highPower = true;
      this.screen = 'main';
      this.banner = {
        kind: 'rcv_distress',
        line1: 'Received',
        line2: 'Distress',
        line3: '<' + fromLabel,
        hint: '<CLR> Beep Off>'
      };
      if (this.audio) this.audio.startAlarm(this.id, 'distress');
      this.notify();
      return;
    }

    if (msg.type === 'distress_ack') {
      this.waitDistressAck = false;
      this.receivedOther.unshift({
        id: msg.id,
        unread: true,
        type: 'Distress ACK',
        fromMmsi: msg.fromMmsi,
        fromLabel: fromLabel,
        distressMmsi: msg.distressMmsi,
        nature: msg.nature || 'Undesignated',
        latStr: msg.latStr || '',
        lonStr: msg.lonStr || '',
        utcText: msg.utcText || '',
        time: msg.utcText || '12:00'
      });
      if (this.receivedOther.length > 20) this.receivedOther.length = 20;
      this.channel = '16';
      this.highPower = true;
      this.screen = 'main';
      this.banner = {
        kind: 'rcv_distress_ack',
        line1: 'Received',
        line2: 'DistressACK',
        line3: '<' + fromLabel,
        hint: '<CLR> Beep Off>'
      };
      if (this.audio) this.audio.startAlarm(this.id, 'distress');
      this.notify();
      return;
    }

    if (msg.type === 'distress_relay') {
      this.receivedOther.unshift({
        id: msg.id,
        unread: true,
        type: 'Distress RLY',
        fromMmsi: msg.fromMmsi,
        fromLabel: fromLabel,
        distressMmsi: msg.distressMmsi,
        nature: msg.nature || 'Undesignated',
        time: msg.utcText || '12:00'
      });
      this.channel = '16';
      this.highPower = true;
      this.banner = {
        kind: 'rcv_distress_rly',
        line1: 'Received',
        line2: 'DistressRLY',
        line3: '<' + fromLabel,
        hint: '<CLR> Beep Off>'
      };
      if (this.audio) this.audio.startAlarm(this.id, 'distress');
      this.notify();
      return;
    }

    if (msg.type === 'all_ships') {
      var targetCh = msg.trafficCh || '16';
      this.receivedOther.unshift({
        id: msg.id,
        unread: true,
        type: 'All Ships Call',
        category: msg.category || 'Urgency',
        fromMmsi: msg.fromMmsi,
        fromLabel: fromLabel,
        trafficCh: targetCh,
        time: '12:00'
      });
      if (this.receivedOther.length > 20) this.receivedOther.length = 20;
      this.banner = {
        kind: 'rcv_all_ships',
        line1: 'Received',
        line2: 'All Ships',
        line3: '<' + fromLabel,
        hint: '<CLR> Beep Off>',
        onEnter: function () {
          self.setChannel(targetCh);
          self.banner = null;
          if (self.audio) self.audio.stopAlarm(self.id);
        }
      };
      if (this.audio) {
        var isUrg = msg.category === 'Urgency' || msg.category === 'Distress';
        this.audio.startAlarm(this.id, isUrg ? 'distress' : 'routine');
      }
      this.notify();
      return;
    }

    if (msg.type === 'individual') {
      this.pendingIndividualCall = msg;
      this.receivedOther.unshift({
        id: msg.id,
        unread: true,
        type: 'Individual Call',
        category: msg.category || 'Routine',
        fromMmsi: msg.fromMmsi,
        fromLabel: fromLabel,
        trafficCh: msg.trafficCh || '08',
        time: '12:00'
      });
      if (this.receivedOther.length > 20) this.receivedOther.length = 20;
      this.banner = {
        kind: 'rcv_individual',
        line1: 'Received',
        line2: 'Individual',
        line3: '<' + fromLabel,
        hint: '<CLR> Beep Off>',
        onEnter: function () {
          self.banner = null;
          if (self.audio) self.audio.stopAlarm(self.id);
          self.openIndividualAckMenu(msg);
        }
      };
      if (this.audio) this.audio.startAlarm(this.id, 'routine');
      this.notify();
      return;
    }

    if (msg.type === 'individual_ack') {
      this.receivedOther.unshift({
        id: msg.id,
        unread: true,
        type: 'INDV ACK',
        category: msg.category || 'Routine',
        fromMmsi: msg.fromMmsi,
        fromLabel: fromLabel,
        comply: msg.comply,
        trafficCh: msg.trafficCh || '08',
        time: '12:00'
      });
      if (msg.comply && msg.trafficCh) {
        this.setChannel(msg.trafficCh);
      }
      if (this.screen === 'dsc_menu' && this.dscMenu && this.dscMenu.step === 'wait_ack') {
        this.screen = 'main';
        this.dscMenu = null;
      }
      this.banner = {
        kind: 'rcv_indv_ack',
        line1: 'Received',
        line2: msg.comply ? 'INDV ACK' : 'Unable ACK',
        line3: '<' + fromLabel,
        hint: '<CLR> Beep Off>'
      };
      if (this.audio) this.audio.startAlarm(this.id, 'routine');
      this.notify();
      return;
    }

    if (msg.type === 'group') {
      var gCh = msg.trafficCh || '08';
      this.receivedOther.unshift({
        id: msg.id,
        unread: true,
        type: 'Group Call',
        category: msg.category || 'Routine',
        fromMmsi: msg.fromMmsi,
        fromLabel: fromLabel,
        trafficCh: gCh,
        time: '12:00'
      });
      this.banner = {
        kind: 'rcv_group',
        line1: 'Received',
        line2: 'Group',
        line3: '<' + fromLabel,
        hint: '<CLR> Beep Off>',
        onEnter: function () {
          self.setChannel(gCh);
          self.banner = null;
          if (self.audio) self.audio.stopAlarm(self.id);
        }
      };
      if (this.audio) this.audio.startAlarm(this.id, 'routine');
      this.notify();
      return;
    }

    if (msg.type === 'pos_request') {
      this.pendingPosRequest = msg;
      if (this.autoAck && this.bus) {
        var pt = this.getPositionAndTime();
        this.bus.sendDsc({
          fromId: this.id, fromMmsi: this.mmsi, fromName: this.stationName,
          toMmsi: msg.fromMmsi, toName: fromLabel,
          type: 'pos_reply',
          latStr: pt.latStr, lonStr: pt.lonStr, posText: pt.latStr + ' ' + pt.lonStr
        });
      }
      this.banner = { kind: 'rcv_pos_req', line1: 'Received', line2: 'POS Request', line3: '<' + fromLabel, hint: '<CLR->Exit>' };
      this.notify();
      return;
    }

    if (msg.type === 'pos_reply' || msg.type === 'pos_report') {
      this.receivedOther.unshift({
        id: msg.id,
        unread: true,
        type: msg.type === 'pos_reply' ? 'POS Reply' : 'POS Report',
        fromMmsi: msg.fromMmsi,
        fromLabel: fromLabel,
        latStr: msg.latStr || '',
        lonStr: msg.lonStr || '',
        time: '12:00'
      });
      this.banner = {
        kind: 'rcv_pos_reply',
        line1: 'Received',
        line2: msg.type === 'pos_reply' ? 'POS Reply' : 'POS Report',
        line3: '<' + fromLabel,
        hint: '<CLR> Beep Off>'
      };
      if (this.audio) this.audio.startAlarm(this.id, 'routine');
      this.notify();
      return;
    }

    if (msg.type === 'polling_request') {
      this.pendingPollingReq = msg;
      if (this.autoAck && this.bus) {
        this.bus.sendDsc({
          fromId: this.id, fromMmsi: this.mmsi, fromName: this.stationName,
          toMmsi: msg.fromMmsi, toName: fromLabel,
          type: 'polling_reply'
        });
      }
      this.banner = { kind: 'rcv_poll_req', line1: 'Received', line2: 'POLL REQ', line3: '<' + fromLabel, hint: '<CLR->Exit>' };
      this.notify();
      return;
    }

    if (msg.type === 'polling_reply') {
      this.receivedOther.unshift({
        id: msg.id,
        unread: true,
        type: 'POLL Reply',
        fromMmsi: msg.fromMmsi,
        fromLabel: fromLabel,
        time: '12:00'
      });
      this.banner = { kind: 'rcv_poll_reply', line1: 'Received', line2: 'POLL Reply', line3: '<' + fromLabel, hint: '<CLR> Beep Off>' };
      if (this.audio) this.audio.startAlarm(this.id, 'routine');
      this.notify();
    }
  };

  // --- DSC MENU SYSTEM ---
  ICM505.prototype.getMainDscItems = function () {
    var items = [];
    if (!this.gpsConnected) items.push('Position Input');
    items.push('Individual Call');
    if (this.pendingIndividualCall) items.push('Individual ACK');
    items.push('Group Call');
    items.push('All Ships Call');
    items.push('Position Request');
    items.push('Position Report');
    if (this.pendingPosRequest) items.push('Position Reply');
    items.push('Polling Request');
    if (this.pendingPollingReq) items.push('Polling Reply');
    items.push('Received Calls');
    items.push('Distress Setting');
    items.push('Set up');
    items.push('Exit');
    return items;
  };

  ICM505.prototype.openDscMenu = function () {
    this.screen = 'dsc_menu';
    this.dscMenu = {
      step: 'root',
      items: this.getMainDscItems(),
      idx: 0
    };
  };

  ICM505.prototype.openIndividualAckMenu = function (callMsg) {
    this.screen = 'dsc_menu';
    this.dscMenu = {
      step: 'indv_ack_action',
      targetMmsi: callMsg.fromMmsi,
      targetName: this.resolveName(callMsg.fromMmsi),
      trafficCh: callMsg.trafficCh || '08',
      category: callMsg.category || 'Routine',
      options: ['Able to Comply', 'Unable to Comply'],
      idx: 0
    };
  };

  ICM505.prototype.dscRotate = function (step) {
    var m = this.dscMenu;
    if (!m) return;

    if (m.step === 'pos_input' || m.step === 'pos_input_lat' || m.step === 'pos_input_lon' ||
        m.step === 'pos_input_utc' || m.step === 'offset_input' || m.step === 'manual_digits') {
      if (m.rotateChar) m.rotateChar(step);
      return;
    }

    if (m.step === 'select_traffic_ch') {
      var list = SRCEmu.Channels.TRAFFIC_CHANNELS;
      var cidx = list.indexOf(m.trafficCh);
      if (cidx < 0) cidx = 0;
      m.trafficCh = list[(cidx + step + list.length) % list.length];
      return;
    }

    if (m.step === 'rcv_detail') {
      m.scroll = Math.max(0, Math.min(2, (m.scroll || 0) + step));
      return;
    }

    var arr = m.items || m.options || [];
    if (arr.length > 0) {
      m.idx = (m.idx + step + arr.length) % arr.length;
    }
  };

  ICM505.prototype.startDigitEditor = function (stepName, length, initial, charset, onDone, onNull) {
    var m = this.dscMenu;
    var buf = (initial || '').split('');
    while (buf.length < length) buf.push('_');
    m.step = stepName;
    m.digits = buf.slice(0, length);
    m.cursor = 0;
    m.charset = charset;
    m.onDone = onDone;
    m.onNull = onNull || null;
    m.onSanitize = null;
    m.rotateChar = function (dir) {
      var set = typeof m.charset === 'function' ? m.charset(m.cursor) : m.charset;
      var cur = m.digits[m.cursor];
      if (!cur || cur === '_') {
        m.digits[m.cursor] = dir >= 0 ? set[0] : set[set.length - 1];
      } else {
        var i = set.indexOf(cur);
        if (i < 0) i = 0;
        m.digits[m.cursor] = set[(i + dir + set.length) % set.length];
      }
      if (m.onSanitize) m.onSanitize(m.digits);
    };
    m.cursorMove = function (dir) {
      m.cursor = Math.max(0, Math.min(m.digits.length - 1, m.cursor + dir));
    };
  };

  ICM505.prototype.inputDirectChar = function (ch) {
    if (!this.powerOn || this.screen !== 'dsc_menu' || !this.dscMenu) return false;
    var m = this.dscMenu;
    if (!m.digits) return false;
    var set = typeof m.charset === 'function' ? m.charset(m.cursor) : m.charset;
    if (set.indexOf(ch.toUpperCase()) >= 0) ch = ch.toUpperCase();
    if (set.indexOf(ch) < 0) {
      this.errorBeep();
      return false;
    }
    m.digits[m.cursor] = ch;
    if (m.onSanitize) m.onSanitize(m.digits);
    if (m.cursor < m.digits.length - 1) m.cursor++;
    this.notify();
    return true;
  };

  ICM505.prototype.inputBackspace = function () {
    if (!this.powerOn || this.screen !== 'dsc_menu' || !this.dscMenu) return false;
    var m = this.dscMenu;
    if (!m.digits) return false;
    if (m.step === 'pos_input') {
      if (m.cursor === 7 || m.cursor === 16) {
        m.cursor--;
        m.digits[m.cursor] = '_';
      } else if (m.digits[m.cursor] !== '_') {
        m.digits[m.cursor] = '_';
      } else if (m.cursor > 0) {
        m.cursor--;
        if (m.cursor === 7 || m.cursor === 16) m.cursor--;
        m.digits[m.cursor] = '_';
      }
      this.notify();
      return true;
    }
    if (m.step === 'pos_input_utc') {
      if (m.digits[m.cursor] !== '_') {
        m.digits[m.cursor] = '_';
      } else if (m.cursor > 0) {
        m.cursor--;
        m.digits[m.cursor] = '_';
      }
      this.notify();
      return true;
    }
    if (m.cursor > 0 && m.digits[m.cursor] === ' ') m.cursor--;
    var set = typeof m.charset === 'function' ? m.charset(m.cursor) : m.charset;
    if (set && set.indexOf(' ') >= 0) m.digits[m.cursor] = ' ';
    else if (set && set.indexOf('0') >= 0) m.digits[m.cursor] = '0';
    if (m.cursor > 0) m.cursor--;
    this.notify();
    return true;
  };

  ICM505.prototype.dscEnter = function () {
    var m = this.dscMenu;
    var self = this;
    if (!m) return;

    if (m.step === 'root') {
      var choice = m.items[m.idx];
      if (choice === 'Exit') {
        this.screen = 'main';
        this.dscMenu = null;
        return;
      }
      if (choice === 'Position Input') {
        this.openPositionInput(function () { self.openDscMenu(); });
        return;
      }
      if (choice === 'Individual Call') {
        this.openAddressSelect('individual');
        return;
      }
      if (choice === 'Individual ACK' && this.pendingIndividualCall) {
        this.openIndividualAckMenu(this.pendingIndividualCall);
        return;
      }
      if (choice === 'Group Call') {
        this.openGroupSelect();
        return;
      }
      if (choice === 'All Ships Call') {
        m.step = 'select_category';
        m.callType = 'all_ships';
        m.options = ['Routine', 'Safety', 'Urgency', 'Distress'];
        m.idx = 2; // Urgency common
        return;
      }
      if (choice === 'Position Request' || choice === 'Position Report' || choice === 'Polling Request') {
        var map = { 'Position Request': 'pos_request', 'Position Report': 'pos_report', 'Polling Request': 'polling_request' };
        this.openAddressSelect(map[choice]);
        return;
      }
      if (choice === 'Position Reply' && this.pendingPosRequest) {
        m.step = 'ready_confirm';
        m.callType = 'pos_reply';
        m.targetMmsi = this.pendingPosRequest.fromMmsi;
        m.targetName = this.resolveName(this.pendingPosRequest.fromMmsi);
        m.readyTitle = 'Position Reply Ready';
        if (!this.gpsConnected) {
          this.openPositionInput(function () {
            m.step = 'ready_confirm';
            m.callType = 'pos_reply';
            m.readyTitle = 'Position Reply Ready';
          });
        }
        return;
      }
      if (choice === 'Polling Reply' && this.pendingPollingReq) {
        m.step = 'ready_confirm';
        m.callType = 'polling_reply';
        m.targetMmsi = this.pendingPollingReq.fromMmsi;
        m.targetName = this.resolveName(this.pendingPollingReq.fromMmsi);
        m.readyTitle = 'Polling Reply Ready';
        return;
      }
      if (choice === 'Received Calls') {
        m.step = 'rcv_kind';
        m.options = ['Distress', 'Other'];
        m.idx = 0;
        return;
      }
      if (choice === 'Distress Setting') {
        m.step = 'distress_nature';
        m.options = SRCEmu.Channels.DISTRESS_NATURES.map(function (n) { return n.m505; });
        var curIdx = m.options.indexOf(this.distressNature);
        m.idx = curIdx >= 0 ? curIdx : 0;
        return;
      }
      if (choice === 'Set up') {
        m.step = 'setup_root';
        m.options = ['Add:INDV ID', 'Add:Group ID', 'DEL:INDV ID', 'DEL:Group ID', 'Offset Time', 'MMSI Check', 'Auto ACK', 'NMEA Output', 'Exit'];
        m.idx = 0;
        return;
      }
      return;
    }

    if (m.step === 'select_address') {
      var addrChoice = m.options[m.idx];
      if (addrChoice.isManual) {
        this.startDigitEditor('manual_digits', m.callType === 'group' ? 8 : 9,
          m.callType === 'group' ? '02110000' : '211000000',
          function () { return '0123456789'; },
          function (val) {
            m.targetMmsi = val;
            m.targetName = self.resolveName(val);
            self.afterAddressChosen();
          });
        m.title = m.callType === 'group' ? 'Add:Group 8 digits' : 'Input 9 digits';
        return;
      }
      m.targetMmsi = addrChoice.mmsi;
      m.targetName = addrChoice.name;
      this.afterAddressChosen();
      return;
    }

    if (m.step === 'manual_digits') {
      var entered = m.digits.join('');
      if (m.onDone) m.onDone(entered);
      return;
    }

    if (m.step === 'select_category') {
      m.category = m.options[m.idx];
      if (m.callType === 'all_ships') {
        m.trafficCh = '16';
        m.step = 'ready_confirm';
        m.readyTitle = 'All Ships Call Ready';
      } else {
        m.step = 'select_traffic_ch';
        m.trafficCh = '08';
      }
      return;
    }

    if (m.step === 'select_traffic_ch') {
      m.step = 'ready_confirm';
      m.readyTitle = m.callType === 'group' ? 'Group Call Ready' : 'Individual Call Ready';
      return;
    }

    if (m.step === 'ready_confirm') {
      this.transmitDscMenuCall();
      return;
    }

    if (m.step === 'indv_ack_action') {
      m.comply = m.options[m.idx] === 'Able to Comply';
      m.step = 'indv_ack_ready';
      return;
    }

    if (m.step === 'indv_ack_ready') {
      if (this.bus) {
        this.bus.sendDsc({
          fromId: this.id,
          fromMmsi: this.mmsi,
          fromName: this.stationName,
          toMmsi: m.targetMmsi,
          toName: m.targetName,
          type: 'individual_ack',
          category: m.category,
          comply: m.comply,
          trafficCh: m.trafficCh
        });
      }
      this.pendingIndividualCall = null;
      if (m.comply && m.trafficCh) {
        this.setChannel(m.trafficCh);
      }
      this.screen = 'main';
      this.dscMenu = null;
      return;
    }

    if (m.step === 'distress_nature') {
      this.distressNature = m.options[m.idx];
      if (!this.gpsConnected) {
        this.openPositionInput(function () {
          m.step = 'distress_ready_hint';
        });
      } else {
        this.screen = 'main';
        this.dscMenu = null;
        this.statusHint = 'Notfallart "' + this.distressNature + '" gespeichert (10 Min.) — DISTRESS 5 Sek. halten';
      }
      return;
    }

    if (m.step === 'distress_ready_hint') {
      this.screen = 'main';
      this.dscMenu = null;
      return;
    }

    if (m.step === 'pos_input' || m.step === 'pos_input_utc') {
      if (m.digits.indexOf('_') >= 0) {
        if (m.digits[m.cursor] === '_') {
          var cs = typeof m.charset === 'function' ? m.charset(m.cursor) : m.charset;
          m.digits[m.cursor] = cs[0];
          if (m.onSanitize) m.onSanitize(m.digits);
        }
        if (m.digits.indexOf('_') >= 0) {
          var nextBlank = -1;
          for (var nb = m.cursor + 1; nb < m.digits.length; nb++) {
            if (m.digits[nb] === '_') { nextBlank = nb; break; }
          }
          if (nextBlank < 0) nextBlank = m.digits.indexOf('_');
          m.cursor = nextBlank;
          return;
        }
      }
      if (m.onDone) m.onDone(m.digits.join(''));
      return;
    }

    if (m.step === 'pos_input_lat' || m.step === 'pos_input_lon' || m.step === 'offset_input') {
      if (m.onDone) m.onDone(m.digits.join(''));
      return;
    }

    // Received calls
    if (m.step === 'rcv_kind') {
      m.rcvKind = m.options[m.idx];
      var list = m.rcvKind === 'Distress' ? this.receivedDistress : this.receivedOther;
      if (list.length === 0) {
        m.step = 'no_msg';
        return;
      }
      m.step = 'rcv_list';
      m.listRef = list;
      m.options = list.map(function (item) {
        return { label: (item.time || '12:00') + ' ' + (item.fromLabel || item.fromMmsi), item: item };
      });
      m.idx = 0;
      return;
    }

    if (m.step === 'rcv_list') {
      var entry = m.options[m.idx].item;
      entry.unread = false;
      m.currentEntry = entry;
      m.step = 'rcv_detail';
      m.scroll = 0;
      return;
    }

    // Set up
    if (m.step === 'setup_root') {
      var sChoice = m.options[m.idx];
      if (sChoice === 'Exit') { this.openDscMenu(); return; }
      if (sChoice === 'MMSI Check') { m.step = 'mmsi_check'; return; }
      if (sChoice === 'Offset Time') {
        var rawOff = (this.offsetTime && this.offsetTime !== '00:00') ? this.offsetTime : '+00:00';
        if (rawOff.charAt(0) !== '+' && rawOff.charAt(0) !== '-') rawOff = '+' + rawOff;
        var initOff = rawOff.replace(':', '');
        this.startDigitEditor('offset_input', 5, initOff,
          function (pos) {
            if (pos === 0) return '+-';
            if (pos === 1) return '01';
            if (pos === 2) return (self.dscMenu.digits[1] === '1') ? '01234' : '0123456789';
            if (pos === 3) return '012345';
            return '0123456789';
          },
          function (val) {
            self.offsetTime = val.slice(1) === '0000' ? '00:00' : (val[0] + val.slice(1, 3) + ':' + val.slice(3, 5));
            self.openDscMenu();
          });
        this.dscMenu.onSanitize = function (d) {
          if (d[1] === '1' && parseInt(d[2], 10) > 4) d[2] = '4';
        };
        return;
      }
      if (sChoice === 'Auto ACK') {
        m.step = 'auto_ack_pick';
        m.options = ['ON', 'OFF'];
        m.idx = this.autoAck ? 0 : 1;
        return;
      }
      if (sChoice === 'NMEA Output') {
        m.step = 'nmea_pick';
        m.options = ['List Station', 'All Station', 'OFF'];
        m.idx = Math.max(0, m.options.indexOf(this.nmeaOutput));
        return;
      }
      if (sChoice === 'Add:INDV ID') {
        this.startDigitEditor('manual_digits', 9, '211000000', function () { return '0123456789'; },
          function (mmsiVal) {
            self.startDigitEditor('manual_digits', 10, '          ',
              function () { return ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'; },
              function (nameVal) {
                self.addressBook.push({ mmsi: mmsiVal, name: nameVal.trim() || mmsiVal });
                self.openDscMenu();
              });
            m.title = 'Input name';
          });
        m.title = 'Add:Individual ID';
        return;
      }
      if (sChoice === 'Add:Group ID') {
        this.startDigitEditor('manual_digits', 8, '02110000', function () { return '0123456789'; },
          function (mmsiVal) {
            self.startDigitEditor('manual_digits', 10, '          ',
              function () { return ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'; },
              function (nameVal) {
                self.groupBook.push({ mmsi: mmsiVal, name: nameVal.trim() || mmsiVal });
                self.openDscMenu();
              });
            m.title = 'Input name';
          });
        m.title = 'Add:Group ID';
        return;
      }
      if (sChoice === 'DEL:INDV ID') {
        if (this.addressBook.length === 0) { m.step = 'no_msg'; return; }
        m.step = 'del_indv';
        m.options = this.addressBook.map(function (a) { return a.name; });
        m.idx = 0;
        return;
      }
      if (sChoice === 'DEL:Group ID') {
        if (this.groupBook.length === 0) { m.step = 'no_msg'; return; }
        m.step = 'del_group';
        m.options = this.groupBook.map(function (g) { return g.name; });
        m.idx = 0;
        return;
      }
    }

    if (m.step === 'auto_ack_pick') {
      this.autoAck = m.options[m.idx] === 'ON';
      m.step = 'setup_root';
      m.options = ['Add:INDV ID', 'Add:Group ID', 'DEL:INDV ID', 'DEL:Group ID', 'Offset Time', 'MMSI Check', 'Auto ACK', 'NMEA Output', 'Exit'];
      m.idx = 6;
      return;
    }

    if (m.step === 'nmea_pick') {
      this.nmeaOutput = m.options[m.idx];
      m.step = 'setup_root';
      m.options = ['Add:INDV ID', 'Add:Group ID', 'DEL:INDV ID', 'DEL:Group ID', 'Offset Time', 'MMSI Check', 'Auto ACK', 'NMEA Output', 'Exit'];
      m.idx = 7;
      return;
    }

    if (m.step === 'del_indv') {
      this.addressBook.splice(m.idx, 1);
      this.openDscMenu();
      return;
    }

    if (m.step === 'del_group') {
      this.groupBook.splice(m.idx, 1);
      this.openDscMenu();
    }
  };

  function posCharset(idx, d) {
    if (idx === 0) return '0123456789';
    if (idx >= 1 && idx <= 6) {
      if (d[0] === '9') return '0';
      if (idx === 2) return '012345';
      return '0123456789';
    }
    if (idx === 7) return 'NS';
    if (idx === 8) return '01';
    if (idx === 9) return d[8] === '1' ? '012345678' : '0123456789';
    if (idx >= 10 && idx <= 15) {
      if (d[8] === '1' && d[9] === '8') return '0';
      if (idx === 11) return '012345';
      return '0123456789';
    }
    return 'EW';
  }

  function sanitizePosDigits(d) {
    if (d[0] === '9') {
      for (var i = 1; i <= 6; i++) d[i] = '0';
    }
    if (d[8] === '1' && d[9] === '9') d[9] = '8';
    if (d[8] === '1' && d[9] === '8') {
      for (var j = 10; j <= 15; j++) d[j] = '0';
    }
    for (var k = 0; k < 17; k++) {
      if (d[k] === '_') continue;
      var set = posCharset(k, d);
      if (set.indexOf(d[k]) < 0) d[k] = set[set.length - 1];
    }
  }

  function utcCharset(idx, d) {
    if (idx === 0) return '012';
    if (idx === 1) return d[0] === '2' ? '0123' : '0123456789';
    if (idx === 2) return '012345';
    return '0123456789';
  }

  ICM505.prototype.openPositionInput = function (onFinished) {
    var self = this;

    function startUtcStep() {
      var initUtc = self.manualUtc ? self.manualUtc.replace(':', '') : '____';
      self.startDigitEditor('pos_input_utc', 4, initUtc,
        function (pos) { return utcCharset(pos, self.dscMenu.digits); },
        function (uRaw) {
          self.manualUtc = uRaw.slice(0, 2) + ':' + uRaw.slice(2, 4);
          self.positionStale = false;
          if (onFinished) onFinished();
        },
        function () {
          self.manualUtc = null;
          if (onFinished) onFinished();
        });
      self.dscMenu.onSanitize = function (d) {
        if (d[0] === '2' && d[1] !== '_' && parseInt(d[1], 10) > 3) d[1] = '3';
      };
    }

    var initPos = this.manualPos ? (this.manualPos.latRaw + this.manualPos.lonRaw) : '_______N________E';
    this.startDigitEditor('pos_input', 17, initPos,
      function (pos) { return posCharset(pos, self.dscMenu.digits); },
      function (posRaw) {
        var latRaw = posRaw.slice(0, 8);
        var lonRaw = posRaw.slice(8, 17);
        var latStr = latRaw.slice(0, 2) + '°' + latRaw.slice(2, 4) + '.' + latRaw.slice(4, 7) + latRaw[7];
        var lonStr = lonRaw.slice(0, 3) + '°' + lonRaw.slice(3, 5) + '.' + lonRaw.slice(5, 8) + lonRaw[8];
        self.manualPos = { latStr: latStr, lonStr: lonStr, latRaw: latRaw, lonRaw: lonRaw, enteredAt: Date.now() };
        self.positionStale = false;
        startUtcStep();
      },
      function () {
        self.manualPos = null;
        startUtcStep();
      });
    this.dscMenu.onSanitize = sanitizePosDigits;
  };

  ICM505.prototype.openAddressSelect = function (callType) {
    var m = this.dscMenu;
    m.step = 'select_address';
    m.callType = callType;
    var opts = [{ label: 'Manual Input', isManual: true }];
    for (var i = 0; i < this.addressBook.length; i++) {
      opts.push({ label: this.addressBook[i].name, mmsi: this.addressBook[i].mmsi, name: this.addressBook[i].name });
    }
    m.options = opts;
    m.idx = 0;
  };

  ICM505.prototype.openGroupSelect = function () {
    var m = this.dscMenu;
    m.step = 'select_address';
    m.callType = 'group';
    var opts = [{ label: 'Manual Input', isManual: true }];
    for (var i = 0; i < this.groupBook.length; i++) {
      opts.push({ label: this.groupBook[i].name, mmsi: this.groupBook[i].mmsi, name: this.groupBook[i].name });
    }
    m.options = opts;
    m.idx = 0;
  };

  ICM505.prototype.afterAddressChosen = function () {
    var m = this.dscMenu;
    if (m.callType === 'individual' || m.callType === 'group') {
      m.step = 'select_category';
      m.options = ['Routine', 'Safety', 'Urgency', 'Distress'];
      m.idx = 0;
    } else if (m.callType === 'pos_request') {
      m.step = 'ready_confirm';
      m.readyTitle = 'POS Request Ready';
    } else if (m.callType === 'pos_report') {
      if (!this.gpsConnected) {
        this.openPositionInput(function () {
          m.step = 'ready_confirm';
          m.readyTitle = 'Position Report Ready';
        });
      } else {
        m.step = 'ready_confirm';
        m.readyTitle = 'Position Report Ready';
      }
    } else if (m.callType === 'polling_request') {
      m.step = 'ready_confirm';
      m.readyTitle = 'Polling Request Ready';
    }
  };

  ICM505.prototype.transmitDscMenuCall = function () {
    var m = this.dscMenu;
    var self = this;
    var pt = this.getPositionAndTime();
    var msg = {
      fromId: this.id,
      fromMmsi: this.mmsi,
      fromName: this.stationName,
      toMmsi: m.targetMmsi || 'ALL',
      toName: m.targetName || '',
      type: m.callType,
      category: m.category || 'Routine',
      trafficCh: m.trafficCh || '16',
      latStr: pt.latStr,
      lonStr: pt.lonStr,
      posText: pt.hasPos ? (pt.latStr + ' ' + pt.lonStr) : 'No Position'
    };

    if (this.audio) this.audio.beepConfirm(this.id);
    if (this.bus) this.bus.sendDsc(msg);

    if (m.callType === 'individual' || m.callType === 'pos_request' || m.callType === 'pos_report' || m.callType === 'polling_request') {
      m.step = 'wait_ack';
      m.waitLabel = m.callType === 'individual' ? 'Individual Call' : 'DSC Call';
      setTimeout(function () {
        if (self.screen === 'dsc_menu' && self.dscMenu && self.dscMenu.step === 'wait_ack') {
          self.screen = 'main';
          self.dscMenu = null;
          self.notify();
        }
      }, 2800);
    } else if (m.callType === 'pos_reply' || m.callType === 'polling_reply') {
      if (m.callType === 'pos_reply') this.pendingPosRequest = null;
      if (m.callType === 'polling_reply') this.pendingPollingReq = null;
      m.step = 'tx_complete';
      setTimeout(function () {
        if (self.screen === 'dsc_menu' && self.dscMenu && self.dscMenu.step === 'tx_complete') {
          self.screen = 'main';
          self.dscMenu = null;
          self.notify();
        }
      }, 1500);
    } else {
      m.step = 'tx_complete';
      var chosenCh = m.trafficCh || '16';
      this.setChannel(chosenCh);
      setTimeout(function () {
        if (self.screen === 'dsc_menu' && self.dscMenu && self.dscMenu.step === 'tx_complete') {
          self.setChannel(chosenCh);
          self.screen = 'main';
          self.dscMenu = null;
          self.notify();
        }
      }, 1500);
    }
  };

  ICM505.prototype.dscClr = function (isLong) {
    var m = this.dscMenu;
    if (!m) { this.screen = 'main'; return; }
    if (isLong && m.onNull) {
      m.onNull();
      return;
    }
    if (isLong && m.step === 'rcv_detail' && m.listRef && m.currentEntry) {
      var idx = m.listRef.indexOf(m.currentEntry);
      if (idx >= 0) m.listRef.splice(idx, 1);
      this.openDscMenu();
      return;
    }
    if (m.step === 'root') {
      this.screen = 'main';
      this.dscMenu = null;
      return;
    }
    if (m.step === 'tx_complete' && m.trafficCh && (m.callType === 'all_ships' || m.callType === 'group')) {
      this.setChannel(m.trafficCh);
      this.screen = 'main';
      this.dscMenu = null;
      return;
    }
    this.openDscMenu();
  };

  // --- POWER-ON SET MODE ---
  ICM505.prototype.openSetMode = function () {
    this.screen = 'set_mode';
    this.setMenu = {
      step: 'root',
      options: ['Scan Type', 'Scan Timer', 'Dual/Tri', 'Beep', 'Contrast', 'Foghorn Frequency', 'Exit'],
      idx: 0
    };
  };

  ICM505.prototype.setModeRotate = function (step) {
    var s = this.setMenu;
    if (!s) return;
    s.idx = (s.idx + step + s.options.length) % s.options.length;
  };

  ICM505.prototype.setModeEnter = function () {
    var s = this.setMenu;
    if (!s) return;
    if (s.step === 'root') {
      var pick = s.options[s.idx];
      if (pick === 'Exit') {
        this.screen = 'main';
        this.setMenu = null;
        return;
      }
      s.editing = pick;
      s.step = 'value';
      if (pick === 'Scan Type') { s.options = ['Priority', 'Normal']; s.idx = this.scanType === 'Priority' ? 0 : 1; }
      else if (pick === 'Scan Timer') { s.options = ['ON', 'OFF']; s.idx = this.scanTimer ? 0 : 1; }
      else if (pick === 'Dual/Tri') { s.options = ['Dualwatch', 'Tri-watch']; s.idx = this.dualMode === 'Dualwatch' ? 0 : 1; }
      else if (pick === 'Beep') { s.options = ['ON', 'OFF']; s.idx = this.beepEnabled ? 0 : 1; }
      else if (pick === 'Contrast') { s.options = ['8','7','6','5','4','3','2','1']; s.idx = s.options.indexOf(String(this.contrast)); }
      else if (pick === 'Foghorn Frequency') { s.options = ['850','700','600','500','400','300','200']; s.idx = Math.max(0, s.options.indexOf(String(this.foghornFreq))); }
      return;
    }
    var val = s.options[s.idx];
    if (s.editing === 'Scan Type') this.scanType = val;
    else if (s.editing === 'Scan Timer') this.scanTimer = (val === 'ON');
    else if (s.editing === 'Dual/Tri') this.dualMode = val;
    else if (s.editing === 'Beep') this.beepEnabled = (val === 'ON');
    else if (s.editing === 'Contrast') this.contrast = parseInt(val, 10);
    else if (s.editing === 'Foghorn Frequency') this.foghornFreq = parseInt(val, 10);
    this.openSetMode();
  };

  // --- LCD RENDER DATA ---
  ICM505.prototype.getDisplayModel = function () {
    if (!this.powerOn) {
      return { off: true };
    }
    var chInfo = SRCEmu.Channels.getInfo(this.channel) || {};
    var pt = this.getPositionAndTime();
    var busy = (this.sql < 3) || (this.remoteBusyCh && this.remoteBusyCh === this.channel);
    var label = this.channelLabels[this.channel] || chInfo.label || '';
    var tmap = this.tags[this.band] || {};

    var base = {
      off: false,
      backlight: this.backlight,
      contrast: this.contrast,
      flash: this.distressFlash,
      screen: this.screen,
      power: this.getEffectivePower(),
      band: this.band,
      dscActive: this.band === 'DSC',
      dup: !!chInfo.dup,
      tag: !!tmap[this.channel],
      isCall: this.isCallChannel,
      rxSpeaker: this.rxSpeaker,
      busy: busy && !this.txVoice,
      tx: this.txVoice,
      channel: this.channel,
      label: label,
      pt: pt,
      scanLabel: this.scanActive ? (this.scanType === 'Priority' ? 'PRI-SCAN 16' : 'NORMAL SCAN') :
                 (this.dualActive ? (this.dualMode === 'Tri-watch' ? 'TRI 16' : 'DUAL 16') : ''),
      waitDistressAck: this.waitDistressAck,
      banner: this.banner
    };

    if (this.distressHolding) {
      base.overlay = {
        title: 'Distress Call',
        lines: ['Push for ' + this.distressCountdown + ' sec.', '', 'Nature: ' + this.distressNature]
      };
      return base;
    }

    if (this.hailerActive) {
      base.special = { kind: 'HAILER', vol: this.hailerVolume, talk: this.txVoice };
      return base;
    }

    if (this.intercomActive) {
      base.special = { kind: 'INTERCOM', talk: this.txVoice };
      return base;
    }

    if (this.foghornActive) {
      base.foghorn = this.foghornPattern;
    }

    if (this.screen === 'gps_info') {
      base.menuLines = [
        '--GPS Info--',
        'DATE : DEC/07/2026',
        'UTC  : ' + pt.utcStr,
        'POS  : ' + pt.latStr,
        '       ' + pt.lonStr,
        'COURSE: 275°M  SPD: 6.2kt'
      ];
      return base;
    }

    if (this.screen === 'set_mode' && this.setMenu) {
      var sLines = ['--Set Mode--'];
      if (this.setMenu.step === 'root') {
        sLines.push.apply(sLines, formatPagedList(this.setMenu.options, this.setMenu.idx, 5));
      } else {
        sLines.push(this.setMenu.editing);
        sLines.push.apply(sLines, formatPagedList(this.setMenu.options, this.setMenu.idx, 4));
        sLines.push('<ENT->OK>');
      }
      base.menuLines = sLines;
      return base;
    }

    if (this.screen === 'dsc_menu' && this.dscMenu) {
      base.menuLines = this.buildDscMenuLines();
      return base;
    }

    if (this.screen === 'ch_label' && this.labelEdit) {
      base.labelEdit = this.labelEdit;
    }
    if (this.screen === 'call_prog') {
      base.channel = this.callProgCh;
      base.isCall = true;
      base.blinkingCh = true;
    }

    return base;
  };

  function formatPagedList(arr, selectedIdx, maxRows) {
    var start = Math.max(0, Math.min(selectedIdx - Math.floor(maxRows / 2), Math.max(0, arr.length - maxRows)));
    var slice = arr.slice(start, start + maxRows);
    return slice.map(function (item, i) {
      var realIdx = start + i;
      var text = typeof item === 'string' ? item : item.label;
      var unread = item && item.item && item.item.unread;
      return (realIdx === selectedIdx ? '▶' : ' ') + (unread ? '*' : '') + text;
    });
  }

  function fmtField(digits, cursor, spec) {
    var out = '';
    var di = 0;
    for (var i = 0; i < spec.length; i++) {
      if (spec[i] === '#') {
        var ch = di < digits.length ? digits[di] : '_';
        out += (di === cursor ? '[' + ch + ']' : ch);
        di++;
      } else {
        out += spec[i];
      }
    }
    return out;
  }

  ICM505.prototype.buildDscMenuLines = function () {
    var m = this.dscMenu;
    var lines = ['--DSC Menu--'];
    if (m.step === 'root') {
      lines.push('Select Item');
      lines.push.apply(lines, formatPagedList(m.items, m.idx, 5));
    } else if (m.step === 'select_address') {
      lines.push('Select Address');
      lines.push.apply(lines, formatPagedList(m.options, m.idx, 4));
      lines.push('<CLR->Exit / ENT->OK>');
    } else if (m.step === 'manual_digits') {
      lines.push(m.title || 'Input Digits');
      var disp = m.digits.map(function (c, i) { return i === m.cursor ? '[' + c + ']' : c; }).join('');
      lines.push(disp);
      lines.push('Dial:Edit  16C/DIAL:Cur');
      lines.push('<CLR->Exit / ENT->OK>');
    } else if (m.step === 'select_category') {
      lines.push('Select Category');
      lines.push.apply(lines, formatPagedList(m.options, m.idx, 4));
      lines.push('<CLR->Exit / ENT->OK>');
    } else if (m.step === 'select_traffic_ch') {
      lines.push('Select Traffic CH');
      lines.push('CH ' + m.trafficCh);
      lines.push('');
      lines.push('<CLR->Exit / ENT->OK>');
    } else if (m.step === 'ready_confirm') {
      lines.push(m.readyTitle || 'Call Ready');
      if (m.targetMmsi) lines.push('To: ' + (m.targetName || m.targetMmsi));
      if (m.category) lines.push('Cat: ' + m.category + ' CH:' + (m.trafficCh || '16'));
      lines.push('<CLR->Exit / ENT->TX>');
    } else if (m.step === 'wait_ack') {
      lines.push(m.waitLabel || 'DSC Call');
      lines.push('TX Complete');
      lines.push('Now Waiting for ACK');
      lines.push('<CLR->Exit>');
    } else if (m.step === 'tx_complete') {
      lines.push('TX Complete');
      lines.push('CH ' + (m.trafficCh || '16'));
      lines.push('<CLR->Exit>');
    } else if (m.step === 'indv_ack_action') {
      lines.push('Select Action');
      lines.push.apply(lines, formatPagedList(m.options, m.idx, 3));
      lines.push('<CLR->Exit / ENT->OK>');
    } else if (m.step === 'indv_ack_ready') {
      lines.push('Individual ACK Ready');
      lines.push(m.comply ? 'Able to Comply' : 'Unable to Comply');
      lines.push('CH ' + m.trafficCh);
      lines.push('<CLR->Exit / ENT->TX>');
    } else if (m.step === 'distress_nature') {
      lines.push('Select Nature');
      lines.push.apply(lines, formatPagedList(m.options, m.idx, 4));
      lines.push('<CLR->Exit / ENT->OK>');
    } else if (m.step === 'distress_ready_hint') {
      lines.push('Nature: ' + this.distressNature);
      lines.push('Pos/Time Saved');
      lines.push('Hold DISTRESS 5 sec');
      lines.push('<ENT->Done>');
    } else if (m.step === 'pos_input') {
      lines.push('Input Position');
      lines.push('LAT: ' + fmtField(m.digits.slice(0, 8), m.cursor < 8 ? m.cursor : -1, '##°##.####'));
      lines.push('LON: ' + fmtField(m.digits.slice(8, 17), m.cursor >= 8 ? m.cursor - 8 : -1, '###°##.####'));
      lines.push('16C/DIAL:Cur  CLR 1s:Null');
      lines.push('<CLR->Exit / ENT->OK>');
    } else if (m.step === 'pos_input_utc') {
      lines.push('Input UTC Time');
      lines.push('UTC: ' + fmtField(m.digits, m.cursor, '##:##'));
      lines.push('16C/DIAL:Cur  CLR 1s:Null');
      lines.push('<CLR->Exit / ENT->OK>');
    } else if (m.step === 'offset_input') {
      lines.push('Input Offset Time');
      lines.push('Offset: ' + fmtField(m.digits, m.cursor, '###:##'));
      lines.push('<CLR->Exit / ENT->OK>');
    } else if (m.step === 'rcv_kind') {
      lines.push('Select Message');
      lines.push.apply(lines, formatPagedList(m.options, m.idx, 3));
      lines.push('<CLR->Exit / ENT->OK>');
    } else if (m.step === 'rcv_list') {
      lines.push('Select Message');
      lines.push.apply(lines, formatPagedList(m.options, m.idx, 4));
      lines.push('<CLR->Exit / ENT->OK>');
    } else if (m.step === 'rcv_detail') {
      var e = m.currentEntry;
      var detail = [e.type, '<' + (e.fromLabel || e.fromMmsi)];
      if (e.nature) detail.push(e.nature);
      if (e.latStr) detail.push('LAT:' + e.latStr);
      if (e.lonStr) detail.push('LON:' + e.lonStr);
      if (e.utcText) detail.push('UTC:' + e.utcText);
      if (e.trafficCh) detail.push('CH ' + e.trafficCh);
      var sIdx = m.scroll || 0;
      lines.push.apply(lines, detail.slice(sIdx, sIdx + 4));
      lines.push('<CLR->Exit/CLR 1s->Del>');
    } else if (m.step === 'no_msg') {
      lines.push('No Data / Empty');
      lines.push('<CLR->Exit>');
    } else if (m.step === 'setup_root') {
      lines.push('Set up');
      lines.push.apply(lines, formatPagedList(m.options, m.idx, 4));
      lines.push('<CLR->Exit / ENT->OK>');
    } else if (m.step === 'mmsi_check') {
      lines.push('MMSI Check');
      lines.push(this.mmsi);
      lines.push('');
      lines.push('<CLR->Exit>');
    } else if (m.step === 'auto_ack_pick' || m.step === 'nmea_pick' || m.step === 'del_indv' || m.step === 'del_group') {
      lines.push('Select Option');
      lines.push.apply(lines, formatPagedList(m.options, m.idx, 4));
      lines.push('<CLR->Exit / ENT->OK>');
    }
    return lines;
  };

  SRCEmu.ICM505 = ICM505;
})(typeof window !== 'undefined' ? window : globalThis);
