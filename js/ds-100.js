(function (global) {
  'use strict';
  var SRCEmu = (global.SRCEmu = global.SRCEmu || {});

  var MULTITAP_MAP = {
    '1': '1QZ.',
    '2': '2ABC',
    '3': '3DEF',
    '4': '4GHI',
    '5': '5JKL',
    '6': '6MNO',
    '7': '7PRS',
    '8': '8TUV',
    '9': '9WXY',
    '0': '0 -/'
  };

  function DS100(radio, bus, audio) {
    this.id = 'm503'; // shares station identity with paired IC-M503E
    this.radio = radio;
    this.bus = bus;
    this.audio = audio;
    this.onChange = null;
    this.reset();
    if (this.radio) {
      this.radio.attachDS100(this);
    }
  }

  DS100.prototype.reset = function () {
    this.clearTimers();
    this.powerOn = this.radio ? this.radio.powerOn : true;
    this.brightness = 6; // 1..8
    this.contrast = 5;   // 1..8

    this.gpsConnected = true;
    this.gpsValid = true;
    this.gpsLat = "54°12'N";
    this.gpsLon = "008°15'E";
    this.manualPos = null; // { latStr, lonStr, latDigits, lonDigits, latHem, lonHem }
    this.manualUtc = null; // '12:34'
    this.positionStale = false;
    this.offsetTime = '00:00'; // '+02:00' -> Local

    this.addressBook = [
      { mmsi: '002111240', name: 'BREMEN RESCUE' },
      { mmsi: '002114200', name: 'KIEL RADIO' },
      { mmsi: '211456780', name: 'SEEADLER' }
    ];
    this.groupBook = [
      { mmsi: '021199001', name: 'REGATTA' }
    ];

    this.receivedDistress = [];
    this.receivedOther = [];
    this.pendingIndividualCall = null;

    this.distressNature = 'Undesignated';
    this.distressCoverOpen = false;
    this.distressHolding = false;
    this.distressCountdown = 0;
    this.waitDistressAck = false;

    this.latchedKey = null; // 'CALL' | 'Aa'
    this.heldCall = false;
    this.heldEnt = false;
    this.comboConsumed = false;
    this.screen = 'idle'; // 'idle' | 'menu' | 'rcv_alert' | 'distress_wait' | 'tx_done'
    this.menu = null;
    this.rcvAlert = null;
    this.textCase = 'num'; // 'num' | 'A' | 'a'
    this._lastTapKey = null;
    this._lastTapTime = 0;
    this._tapCycle = 0;
  };

  DS100.prototype.clearTimers = function () {
    if (this._distressTimer) { clearInterval(this._distressTimer); this._distressTimer = null; }
  };

  DS100.prototype.notify = function () {
    if (typeof this.onChange === 'function') {
      this.onChange(this);
    }
  };

  DS100.prototype.onRadioPower = function (on) {
    this.powerOn = !!on;
    if (!on) {
      this.clearTimers();
      this.distressHolding = false;
      this.waitDistressAck = false;
      this.screen = 'idle';
      this.menu = null;
      this.rcvAlert = null;
      this.latchedKey = null;
      this.heldCall = false;
      this.heldEnt = false;
      this.comboConsumed = false;
    } else {
      this.screen = 'idle';
    }
    this.notify();
  };

  DS100.prototype.beep = function () {
    if (this.audio && this.powerOn) {
      this.audio.beepKey('ds100', this.radio ? this.radio.beepEnabled : true);
    }
  };

  DS100.prototype.errorBeep = function () {
    if (this.audio && this.powerOn) {
      this.audio.beepError('ds100');
    }
  };

  function getDsValidSet(step, idx, field) {
    if (step === 'pos_lat') {
      if (idx === 0) return '0123456789';
      if (field[0] === '9' && idx >= 1 && idx <= 3) return '0';
      if (idx === 1 || idx === 3) return '0123456789';
      if (idx === 2) return '012345';
      return 'NS';
    }
    if (step === 'pos_lon') {
      if (idx === 0) return '01';
      if (idx === 1) return field[0] === '1' ? '012345678' : '0123456789';
      if (field[0] === '1' && field[1] === '8' && idx >= 2 && idx <= 4) return '0';
      if (idx === 2 || idx === 4) return '0123456789';
      if (idx === 3) return '012345';
      return 'EW';
    }
    if (step === 'pos_utc') {
      if (idx === 0) return '012';
      if (idx === 1) return field[0] === '2' ? '0123' : '0123456789';
      if (idx === 2) return '012345';
      return '0123456789';
    }
    if (step === 'offset_time') {
      if (idx === 0) return '+-';
      if (idx === 1) return '01';
      if (idx === 2) return field[1] === '1' ? '01234' : '0123456789';
      if (idx === 3) return '012345';
      return '0123456789';
    }
    return '0123456789';
  }

  function sanitizeDsField(step, field) {
    if (step === 'pos_lat' && field[0] === '9') {
      field[1] = '0';
      field[2] = '0';
      field[3] = '0';
    } else if (step === 'pos_lon') {
      if (field[0] === '1' && field[1] === '9') field[1] = '8';
      if (field[0] === '1' && field[1] === '8') {
        field[2] = '0';
        field[3] = '0';
        field[4] = '0';
      }
    } else if (step === 'pos_utc') {
      if (field[0] === '2' && field[1] !== '_' && parseInt(field[1], 10) > 3) field[1] = '3';
    } else if (step === 'offset_time') {
      if (field[1] === '1' && parseInt(field[2], 10) > 4) field[2] = '4';
    }
  }

  DS100.prototype.getPositionAndTime = function () {
    if (this.gpsConnected && this.gpsValid) {
      var d = new Date();
      var utc = String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
      var isLocal = !!(this.offsetTime && this.offsetTime !== '00:00');
      return {
        source: 'GPS:',
        hasPos: !this.positionStale,
        hasTime: !this.positionStale,
        stale: this.positionStale,
        isLocal: isLocal,
        latStr: this.gpsLat,
        lonStr: this.gpsLon,
        timeStr: isLocal ? applyOffset(utc, this.offsetTime) : utc,
        utcStr: utc
      };
    }
    if (this.manualPos || this.manualUtc) {
      return {
        source: 'MNL:',
        hasPos: !!(this.manualPos && !this.positionStale),
        hasTime: !!(this.manualUtc && !this.positionStale),
        stale: this.positionStale,
        isLocal: !!(this.offsetTime && this.offsetTime !== '00:00'),
        latStr: this.manualPos ? this.manualPos.latStr : 'No position data',
        lonStr: this.manualPos ? this.manualPos.lonStr : '',
        timeStr: this.manualUtc || 'No time data',
        utcStr: this.manualUtc || 'No time data'
      };
    }
    return {
      source: '    ',
      hasPos: false,
      hasTime: false,
      stale: false,
      isLocal: false,
      latStr: 'No position data',
      lonStr: '',
      timeStr: 'No time data',
      utcStr: 'No time data'
    };
  };

  function applyOffset(utcStr, offsetStr) {
    var parts = utcStr.split(':');
    var totalMin = parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
    var sign = offsetStr.charAt(0) === '-' ? -1 : 1;
    var op = offsetStr.replace(/^[+-]/, '').split(':');
    var offMin = (parseInt(op[0], 10) || 0) * 60 + (parseInt(op[1], 10) || 0);
    totalMin = (totalMin + sign * offMin + 1440) % 1440;
    return String(Math.floor(totalMin / 60)).padStart(2, '0') + ':' + String(totalMin % 60).padStart(2, '0');
  }

  DS100.prototype.resolveName = function (mmsi) {
    for (var i = 0; i < this.addressBook.length; i++) {
      if (this.addressBook[i].mmsi === mmsi) return this.addressBook[i].name;
    }
    if (this.bus) {
      var lbl = this.bus.getStationLabel(mmsi);
      if (lbl && lbl !== mmsi) return lbl;
    }
    return mmsi;
  };

  DS100.prototype.toggleLatchedKey = function (name) {
    if (!this.powerOn) return;
    this.latchedKey = this.latchedKey === name ? null : name;
    this.notify();
  };

  // --- DISTRESS ---
  DS100.prototype.toggleDistressCover = function () {
    this.distressCoverOpen = !this.distressCoverOpen;
    this.notify();
  };

  DS100.prototype.startDistressHold = function () {
    if (!this.powerOn || !this.distressCoverOpen || this.distressHolding) return;
    this.distressHolding = true;
    this.distressCountdown = 5;
    if (this.audio) this.audio.distressTick('ds100', 5);
    this.notify();

    var self = this;
    this._distressTimer = setInterval(function () {
      if (!self.powerOn || !self.distressHolding) {
        self.cancelDistressHold();
        return;
      }
      self.distressCountdown--;
      if (self.distressCountdown > 0) {
        if (self.audio) self.audio.distressTick('ds100', self.distressCountdown);
        self.notify();
      } else {
        clearInterval(self._distressTimer);
        self._distressTimer = null;
        self.distressHolding = false;
        self.fireDistressAlert();
      }
    }, 950);
  };

  DS100.prototype.cancelDistressHold = function () {
    if (this._distressTimer) {
      clearInterval(this._distressTimer);
      this._distressTimer = null;
    }
    this.distressHolding = false;
    this.distressCountdown = 0;
    this.notify();
  };

  DS100.prototype.fireDistressAlert = function () {
    if (this.audio) this.audio.distressTxTone('ds100');
    if (this.radio) {
      this.radio.scanActive = false;
      this.radio.dualActive = false;
      this.radio.clearTimers();
      this.radio.setChannel('16');
      this.radio.highPower = true;
    }

    var pt = this.getPositionAndTime();
    var posText = pt.hasPos ? (pt.latStr + ' ' + pt.lonStr) : 'No position data';
    var utcText = pt.hasTime ? pt.utcStr : 'No time data';

    this.waitDistressAck = true;
    this.screen = 'distress_wait';
    this.menu = null;
    this.notify();

    if (this.bus && this.radio) {
      this.bus.sendDsc({
        fromId: 'm503',
        fromMmsi: this.radio.mmsi,
        fromName: this.radio.stationName,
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

  // --- [CALL], [ENT], [CLR], [TX (CALL+ENT)] ---
  DS100.prototype.downCall = function () {
    if (!this.powerOn) return;
    this.heldCall = true;
    if (this.heldEnt) {
      this.comboConsumed = true;
      this.pressTxCombo();
    } else {
      this.notify();
    }
  };

  DS100.prototype.upCall = function (cancelled) {
    var wasHeld = this.heldCall;
    this.heldCall = false;
    var skip = !wasHeld || cancelled || this.comboConsumed;
    if (!this.heldCall && !this.heldEnt) {
      this.comboConsumed = false;
    }
    if (!skip) {
      this.pressCall();
    } else {
      this.notify();
    }
  };

  DS100.prototype.downEnt = function () {
    if (!this.powerOn) return;
    this.heldEnt = true;
    if (this.heldCall || this.latchedKey === 'CALL') {
      this.comboConsumed = true;
      this.pressTxCombo();
    } else {
      this.notify();
    }
  };

  DS100.prototype.upEnt = function (cancelled) {
    var wasHeld = this.heldEnt;
    this.heldEnt = false;
    var skip = !wasHeld || cancelled || this.comboConsumed;
    if (!this.heldCall && !this.heldEnt) {
      this.comboConsumed = false;
    }
    if (!skip) {
      this.pressEnt();
    } else {
      this.notify();
    }
  };

  DS100.prototype.pressCall = function () {
    if (!this.powerOn) return;
    this.beep();
    if (this.screen === 'menu') {
      this.screen = 'idle';
      this.menu = null;
      this.latchedKey = null;
    } else {
      this.openMainMenu();
    }
    this.notify();
  };

  DS100.prototype.pressClr = function () {
    if (!this.powerOn) return;
    this.beep();
    this.latchedKey = null;
    var activeAlarm = this.audio && this.audio.getActiveAlarm ? this.audio.getActiveAlarm() : null;
    var wasAlarming = !!(activeAlarm && activeAlarm.stationId === 'm503');
    if (this.audio) this.audio.stopAlarm('m503');

    if (this.screen === 'distress_wait') {
      this.waitDistressAck = false;
      this.screen = 'idle';
      if (this.bus && this.radio) {
        this.bus.sendDsc({
          fromId: 'm503',
          fromMmsi: this.radio.mmsi,
          fromName: this.radio.stationName,
          toMmsi: 'ALL',
          type: 'distress_cancel'
        });
      }
      this.notify();
      return;
    }

    if (this.screen === 'rcv_alert') {
      if (wasAlarming && this.rcvAlert) {
        this.notify();
        return;
      }
      this.rcvAlert = null;
      this.screen = 'idle';
      this.notify();
      return;
    }

    if (this.screen === 'menu' && this.menu) {
      if (this.menu.step === 'root') {
        this.screen = 'idle';
        this.menu = null;
      } else {
        this.openMainMenu();
      }
      this.notify();
      return;
    }

    this.screen = 'idle';
    this.notify();
  };

  DS100.prototype.pressTxCombo = function () {
    if (!this.powerOn) return;
    this.latchedKey = null;
    if (this.screen === 'menu' && this.menu && this.menu.step === 'ready_tx') {
      this.executeDscTx();
    } else {
      this.beep();
    }
    this.notify();
  };

  DS100.prototype.pressEnt = function () {
    if (!this.powerOn) return;
    if (this.latchedKey === 'CALL') {
      this.pressTxCombo();
      return;
    }
    this.beep();

    if (this.screen === 'rcv_alert' && this.rcvAlert) {
      if (this.audio) this.audio.stopAlarm('m503');
      if (this.rcvAlert.onEnt) {
        this.rcvAlert.onEnt();
      } else {
        this.rcvAlert = null;
        this.screen = 'idle';
      }
      this.notify();
      return;
    }

    if (this.screen === 'menu' && this.menu) {
      this.menuEnter();
      this.notify();
    }
  };

  DS100.prototype.pressDir = function (dir) {
    if (!this.powerOn) return;
    this.beep();
    if (this.screen !== 'menu' || !this.menu) return;
    var m = this.menu;

    if (m.step === 'pos_lat' || m.step === 'pos_lon' || m.step === 'pos_utc' || m.step === 'offset_time') {
      if (dir === 'left' || dir === 'right') {
        var max = m.field.length - 1;
        m.cursor = Math.max(0, Math.min(max, m.cursor + (dir === 'right' ? 1 : -1)));
      } else if (dir === 'up' || dir === 'down') {
        var delta = dir === 'up' ? 1 : -1;
        var set = getDsValidSet(m.step, m.cursor, m.field);
        var cur = m.field[m.cursor];
        if (!cur || cur === '_') {
          m.field[m.cursor] = delta > 0 ? set[0] : set[set.length - 1];
        } else {
          var ci = set.indexOf(cur);
          if (ci < 0) ci = 0;
          m.field[m.cursor] = set[(ci + delta + set.length) % set.length];
        }
        sanitizeDsField(m.step, m.field);
      }
      this.notify();
      return;
    }

    if (m.step === 'input_digits' || m.step === 'input_text') {
      if (dir === 'left' || dir === 'right') {
        m.cursor = Math.max(0, Math.min(m.field.length - 1, m.cursor + (dir === 'right' ? 1 : -1)));
      } else if (dir === 'up' || dir === 'down') {
        var step = dir === 'up' ? 1 : -1;
        if (m.step === 'input_text') {
          var chars = ' ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
          var ti = chars.indexOf(m.field[m.cursor] || ' ');
          m.field[m.cursor] = chars[(ti + step + chars.length) % chars.length];
        } else {
          var dv = parseInt(m.field[m.cursor], 10) || 0;
          m.field[m.cursor] = String((dv + step + 10) % 10);
        }
      }
      this.notify();
      return;
    }

    if (m.step === 'setup_brightness') {
      if (dir === 'up' || dir === 'down') {
        this.brightness = Math.max(1, Math.min(8, this.brightness + (dir === 'up' ? 1 : -1)));
      }
      this.notify();
      return;
    }
    if (m.step === 'setup_contrast') {
      if (dir === 'up' || dir === 'down') {
        this.contrast = Math.max(1, Math.min(8, this.contrast + (dir === 'up' ? 1 : -1)));
      }
      this.notify();
      return;
    }
    if (m.step === 'rcv_detail') {
      if (dir === 'up' || dir === 'down') {
        m.scroll = Math.max(0, Math.min(3, (m.scroll || 0) + (dir === 'down' ? 1 : -1)));
      }
      this.notify();
      return;
    }

    if (dir === 'up' || dir === 'down') {
      var list = m.items || m.options || [];
      if (list.length > 0) {
        var deltaIdx = dir === 'down' ? 1 : -1;
        m.idx = (m.idx + deltaIdx + list.length) % list.length;
      }
    }
    this.notify();
  };

  DS100.prototype.pressKeypad = function (key) {
    if (!this.powerOn) return;
    this.beep();
    if (this.screen !== 'menu' || !this.menu) return;
    var m = this.menu;

    if (key === 'Aa') {
      if (m.step === 'pos_lat' || m.step === 'pos_lon' || m.step === 'pos_utc') {
        // DS-100 manual p.6: [A/a] then [ENT] clears to Null data
        this.latchedKey = 'Aa';
        this.notify();
        return;
      }
      if (m.step === 'rcv_detail' && m.listRef && m.currentEntry) {
        var ridx = m.listRef.indexOf(m.currentEntry);
        if (ridx >= 0) m.listRef.splice(ridx, 1);
        this.openMainMenu();
        this.notify();
        return;
      }
      var modes = ['num', 'A', 'a'];
      this.textCase = modes[(modes.indexOf(this.textCase) + 1) % modes.length];
      this.notify();
      return;
    }

    this.latchedKey = null;

    if (key === 'BS') {
      if (m.field) {
        if (m.step === 'pos_lat' || m.step === 'pos_lon') {
          var lastIdx = m.field.length - 1;
          if (m.cursor >= lastIdx) {
            m.cursor = lastIdx - 1;
            m.field[m.cursor] = '_';
          } else if (m.field[m.cursor] !== '_') {
            m.field[m.cursor] = '_';
          } else if (m.cursor > 0) {
            m.cursor--;
            m.field[m.cursor] = '_';
          }
        } else if (m.step === 'pos_utc') {
          if (m.field[m.cursor] !== '_') {
            m.field[m.cursor] = '_';
          } else if (m.cursor > 0) {
            m.cursor--;
            m.field[m.cursor] = '_';
          }
        } else {
          if (m.cursor > 0 && (m.field[m.cursor] === ' ' || m.cursor === m.field.length - 1)) {
            m.cursor--;
          }
          m.field[m.cursor] = m.step === 'input_text' ? ' ' : '0';
        }
      }
      this.notify();
      return;
    }

    // Digit / multi-tap entry
    if (m.field && /^[0-9]$/.test(key)) {
      if (m.step === 'pos_lat' || m.step === 'pos_lon') {
        if (m.cursor >= m.field.length - 1) {
          this.errorBeep();
          return;
        }
        var pset = getDsValidSet(m.step, m.cursor, m.field);
        if (pset.indexOf(key) < 0) {
          this.errorBeep();
          return;
        }
        m.field[m.cursor] = key;
        sanitizeDsField(m.step, m.field);
        m.cursor++;
      } else if (m.step === 'pos_utc' || m.step === 'offset_time') {
        var uset = getDsValidSet(m.step, m.cursor, m.field);
        if (uset.indexOf(key) < 0) {
          this.errorBeep();
          return;
        }
        m.field[m.cursor] = key;
        sanitizeDsField(m.step, m.field);
        if (m.cursor < m.field.length - 1) m.cursor++;
      } else if (m.step === 'input_digits') {
        m.field[m.cursor] = key;
        if (m.cursor < m.field.length - 1) m.cursor++;
      } else if (m.step === 'input_text') {
        if (this.textCase === 'num') {
          m.field[m.cursor] = key;
          if (m.cursor < m.field.length - 1) m.cursor++;
        } else {
          var tapSet = MULTITAP_MAP[key] || key;
          var now = Date.now();
          if (this._lastTapKey === key && now - this._lastTapTime < 900) {
            this._tapCycle = (this._tapCycle + 1) % tapSet.length;
          } else {
            if (this._lastTapKey && m.cursor < m.field.length - 1 && m.field[m.cursor] !== ' ') {
              m.cursor++;
            }
            this._tapCycle = 0;
          }
          this._lastTapKey = key;
          this._lastTapTime = now;
          var ch = tapSet[this._tapCycle];
          m.field[m.cursor] = this.textCase === 'a' ? ch.toLowerCase() : ch;
        }
      }
      this.notify();
    }
  };

  DS100.prototype.inputDirectChar = function (ch) {
    if (!this.powerOn || this.screen !== 'menu' || !this.menu) return false;
    var m = this.menu;
    if (m.step !== 'input_text' || !m.field) return false;
    var allowed = ' ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-./';
    if (allowed.indexOf(ch) < 0) return false;
    m.field[m.cursor] = ch;
    if (m.cursor < m.field.length - 1) m.cursor++;
    this._lastTapKey = null;
    this.notify();
    return true;
  };

  // --- MENU FLOW ---
  DS100.prototype.openMainMenu = function () {
    this.screen = 'menu';
    var items = [];
    // Manual p.6: Entry position/time appears first only when no valid GPS is connected
    if (!this.gpsConnected || !this.gpsValid) {
      items.push('Entry position/time');
    }
    items.push('Individual call');
    if (this.pendingIndividualCall) items.push('Individual ACK');
    items.push('Group call');
    items.push('All ships call');
    items.push('Received calls');
    items.push('Distress setting');
    items.push('Set-up');
    this.menu = {
      step: 'root',
      title: '<Select a subject>',
      items: items,
      idx: 0
    };
  };

  DS100.prototype.menuEnter = function () {
    var m = this.menu;
    var self = this;
    if (!m) return;

    if (m.step === 'root') {
      var pick = m.items[m.idx];
      if (pick === 'Entry position/time') {
        this.startPosEntry(function () {
          self.screen = 'idle';
          self.menu = null;
        });
        return;
      }
      if (pick === 'Individual call') {
        var opts = [{ label: 'Manual entry', isManual: true }];
        for (var i = 0; i < this.addressBook.length; i++) {
          opts.push({ label: this.addressBook[i].name, mmsi: this.addressBook[i].mmsi, name: this.addressBook[i].name });
        }
        m.step = 'select_addr';
        m.callType = 'individual';
        m.title = '<Select address ID>';
        m.options = opts;
        m.idx = 0;
        return;
      }
      if (pick === 'Individual ACK' && this.pendingIndividualCall) {
        var pend = this.pendingIndividualCall;
        m.step = 'indv_comply_pick';
        m.title = '<Select to comply>';
        m.targetMmsi = pend.fromMmsi;
        m.targetName = this.resolveName(pend.fromMmsi);
        m.category = pend.category || 'Routine';
        m.trafficCh = pend.trafficCh || '08';
        m.options = ['Able to comply', 'Unable to comply'];
        m.idx = 0;
        return;
      }
      if (pick === 'Group call') {
        var gOpts = [{ label: 'Manual entry', isManual: true }];
        for (var g = 0; g < this.groupBook.length; g++) {
          gOpts.push({ label: this.groupBook[g].name, mmsi: this.groupBook[g].mmsi, name: this.groupBook[g].name });
        }
        m.step = 'select_addr';
        m.callType = 'group';
        m.title = '<Select a group>';
        m.options = gOpts;
        m.idx = 0;
        return;
      }
      if (pick === 'All ships call') {
        m.step = 'select_category';
        m.callType = 'all_ships';
        m.title = '<Select a category>';
        m.options = ['Routine', 'Safety', 'Urgency', 'Distress'];
        m.idx = 2; // Urgency
        return;
      }
      if (pick === 'Received calls') {
        m.step = 'rcv_kind';
        m.title = '<Select a message>';
        m.options = ['Distress message', 'Other message'];
        m.idx = 0;
        return;
      }
      if (pick === 'Distress setting') {
        m.step = 'distress_nature';
        m.title = '<Select a nature>';
        m.options = SRCEmu.Channels.DISTRESS_NATURES.map(function (n) { return n.ds100; });
        var foundIdx = -1;
        for (var k = 0; k < SRCEmu.Channels.DISTRESS_NATURES.length; k++) {
          if (SRCEmu.Channels.DISTRESS_NATURES[k].ds100 === this.distressNature ||
              SRCEmu.Channels.DISTRESS_NATURES[k].id === this.distressNature) {
            foundIdx = k;
            break;
          }
        }
        m.idx = foundIdx >= 0 ? foundIdx : 0;
        return;
      }
      if (pick === 'Set-up') {
        m.step = 'setup_root';
        m.title = '<Select a subject>';
        m.options = ['Address ID', 'Offset time', 'Brightness', 'Contrast', 'MMSI CHECK'];
        m.idx = 0;
        return;
      }
      return;
    }

    if (m.step === 'select_addr') {
      var addr = m.options[m.idx];
      if (addr.isManual) {
        var len = m.callType === 'group' ? 8 : 9;
        var init = m.callType === 'group' ? '02110000' : '211000000';
        m.step = 'input_digits';
        m.title = m.callType === 'group' ? '<Input an address>' : '<Input address ID>';
        m.field = init.split('');
        m.cursor = 0;
        m.onDone = function (val) {
          m.targetMmsi = val;
          m.targetName = self.resolveName(val);
          self.afterAddrSelected();
        };
        return;
      }
      m.targetMmsi = addr.mmsi;
      m.targetName = addr.name;
      this.afterAddrSelected();
      return;
    }

    if (m.step === 'input_digits') {
      if (m.onDone) m.onDone(m.field.join(''));
      return;
    }

    if (m.step === 'input_text') {
      if (m.onDone) m.onDone(m.field.join('').trim());
      return;
    }

    if (m.step === 'select_category') {
      m.category = m.options[m.idx];
      if (m.callType === 'all_ships') {
        m.trafficCh = '16';
        m.step = 'ready_tx';
        m.title = '<Push CALL+ENT to TX>';
      } else {
        m.step = 'select_traffic_ch';
        m.title = '<Select a traffic CH>';
        m.options = SRCEmu.Channels.TRAFFIC_CHANNELS.slice();
        m.idx = Math.max(0, m.options.indexOf('08'));
      }
      return;
    }

    if (m.step === 'select_traffic_ch') {
      m.trafficCh = m.options[m.idx];
      m.step = 'ready_tx';
      m.title = '<Push CALL+ENT to TX>';
      return;
    }

    if (m.step === 'distress_nature') {
      this.distressNature = m.options[m.idx];
      if (!this.gpsConnected || !this.gpsValid) {
        this.startPosEntry(function () {
          var pt = self.getPositionAndTime();
          m.step = 'distress_push_prompt';
          m.title = '<Push and hold [DISTRESS] for 5 sec>';
          m.summaryPos = pt.hasPos ? (pt.latStr + ' ' + pt.lonStr) : 'No position data';
          m.summaryTime = pt.source + ' ' + pt.timeStr;
        });
      } else {
        var ptLive = this.getPositionAndTime();
        m.step = 'distress_push_prompt';
        m.title = '<Push and hold [DISTRESS] for 5 sec>';
        m.summaryPos = ptLive.latStr + ' ' + ptLive.lonStr;
        m.summaryTime = ptLive.source + ' ' + ptLive.timeStr;
      }
      return;
    }

    if (m.step === 'pos_lat' || m.step === 'pos_lon' || m.step === 'pos_utc' || m.step === 'offset_time') {
      if (this.latchedKey === 'Aa' && m.onNull) {
        this.latchedKey = null;
        m.onNull();
        return;
      }
      if (m.field.indexOf('_') >= 0) {
        this.errorBeep();
        m.cursor = m.field.indexOf('_');
        return;
      }
      if (m.onDone) m.onDone(m.field.join(''));
      return;
    }

    if (m.step === 'rcv_kind') {
      var list = m.options[m.idx] === 'Distress message' ? this.receivedDistress : this.receivedOther;
      if (list.length === 0) {
        m.step = 'empty';
        m.title = '<No message>';
        return;
      }
      m.step = 'rcv_list';
      m.listRef = list;
      m.title = '<Select a message>';
      m.options = list.map(function (e, idx) {
        return { label: (idx + 1) + ':' + e.type + ' ' + (e.time || '12:00'), item: e };
      });
      m.idx = 0;
      return;
    }

    if (m.step === 'rcv_list') {
      var entry = m.options[m.idx].item;
      entry.unread = false;
      m.currentEntry = entry;
      m.step = 'rcv_detail';
      m.title = '<Message contents>';
      m.scroll = 0;
      return;
    }

    if (m.step === 'indv_comply_pick') {
      var comply = m.options[m.idx] === 'Able to comply';
      if (this.bus && this.radio) {
        this.bus.sendDsc({
          fromId: 'm503',
          fromMmsi: this.radio.mmsi,
          fromName: this.radio.stationName,
          toMmsi: m.targetMmsi,
          toName: m.targetName,
          type: 'individual_ack',
          category: m.category || 'Routine',
          comply: comply,
          trafficCh: m.trafficCh || '08'
        });
      }
      if (comply && this.radio && m.trafficCh) {
        this.radio.setChannel(m.trafficCh);
      }
      this.pendingIndividualCall = null;
      this.screen = 'idle';
      this.menu = null;
      return;
    }

    if (m.step === 'setup_root') {
      var sp = m.options[m.idx];
      if (sp === 'Address ID') {
        m.step = 'addr_manage';
        m.title = '<Select a subject>';
        m.options = ['Add an address ID', 'Delete address ID', 'Add a group ID', 'Delete a group ID'];
        m.idx = 0;
      } else if (sp === 'Offset time') {
        m.step = 'offset_time';
        m.title = '<Offset time>';
        var cur = (this.offsetTime && this.offsetTime.length === 5) ? '+' + this.offsetTime : (this.offsetTime || '+00:00');
        m.field = cur.replace(':', '').split(''); // [+,-,h,h,m,m]
        m.cursor = 0;
        m.onDone = function (val) {
          var hhmm = val.slice(1, 3) + ':' + val.slice(3, 5);
          self.offsetTime = hhmm === '00:00' ? '00:00' : val[0] + hhmm;
          self.openMainMenu();
        };
      } else if (sp === 'Brightness') {
        m.step = 'setup_brightness';
        m.title = '<Brightness>';
      } else if (sp === 'Contrast') {
        m.step = 'setup_contrast';
        m.title = '<Contrast>';
      } else if (sp === 'MMSI CHECK') {
        m.step = 'mmsi_check';
        m.title = '<MMSI CHECK>';
      }
      return;
    }

    if (m.step === 'addr_manage') {
      var ap = m.options[m.idx];
      if (ap === 'Add an address ID') {
        m.step = 'input_digits';
        m.title = '<Add an address ID>';
        m.field = '211000000'.split('');
        m.cursor = 0;
        m.onDone = function (mmsiVal) {
          m.step = 'input_text';
          m.title = '<Input Name>';
          m.field = '               '.split('');
          m.cursor = 0;
          self.textCase = 'A';
          self._lastTapKey = null;
          self._lastTapTime = 0;
          self._tapCycle = 0;
          m.onDone = function (nameVal) {
            self.addressBook.push({ mmsi: mmsiVal, name: nameVal || mmsiVal });
            self.openMainMenu();
          };
        };
      } else if (ap === 'Add a group ID') {
        m.step = 'input_digits';
        m.title = '<Add a group ID>';
        m.field = '02110000'.split('');
        m.cursor = 0;
        m.onDone = function (mmsiVal) {
          m.step = 'input_text';
          m.title = '<Input Name>';
          m.field = '               '.split('');
          m.cursor = 0;
          self.textCase = 'A';
          self._lastTapKey = null;
          self._lastTapTime = 0;
          self._tapCycle = 0;
          m.onDone = function (nameVal) {
            self.groupBook.push({ mmsi: mmsiVal, name: nameVal || mmsiVal });
            self.openMainMenu();
          };
        };
      } else if (ap === 'Delete address ID') {
        if (this.addressBook.length === 0) { m.step = 'empty'; return; }
        m.step = 'del_addr';
        m.title = '<Delete address ID>';
        m.options = this.addressBook.map(function (a) { return a.name; });
        m.idx = 0;
      } else if (ap === 'Delete a group ID') {
        if (this.groupBook.length === 0) { m.step = 'empty'; return; }
        m.step = 'del_group';
        m.title = '<Delete group ID>';
        m.options = this.groupBook.map(function (g) { return g.name; });
        m.idx = 0;
      }
      return;
    }

    if (m.step === 'del_addr') {
      this.addressBook.splice(m.idx, 1);
      this.openMainMenu();
      return;
    }
    if (m.step === 'del_group') {
      this.groupBook.splice(m.idx, 1);
      this.openMainMenu();
    }
  };

  DS100.prototype.afterAddrSelected = function () {
    var m = this.menu;
    // Manual p.7: Coast station (00...) automatically decides traffic channel
    if (m.callType === 'individual' && m.targetMmsi && m.targetMmsi.indexOf('00') === 0) {
      m.category = 'Routine';
      m.trafficCh = '--';
      m.step = 'ready_tx';
      m.title = '<Push CALL+ENT to TX>';
      return;
    }
    m.step = 'select_category';
    m.title = '<Select a category>';
    m.options = ['Routine', 'Safety', 'Urgency', 'Distress'];
    m.idx = 0;
  };

  DS100.prototype.startPosEntry = function (onFinished) {
    var m = this.menu;
    var self = this;

    function startUtcStep() {
      m.step = 'pos_utc';
      m.title = '<Input a Time>';
      m.field = (self.manualUtc ? self.manualUtc.replace(':', '') : '____').split('');
      m.cursor = 0;
      m.onNull = function () {
        self.manualUtc = null;
        if (onFinished) onFinished();
      };
      m.onDone = function (uRaw) {
        self.manualUtc = uRaw.slice(0, 2) + ':' + uRaw.slice(2, 4);
        self.positionStale = false;
        if (onFinished) onFinished();
      };
    }

    m.latField = (this.manualPos ? this.manualPos.latRaw : '____N').split('');
    m.lonField = (this.manualPos ? this.manualPos.lonRaw : '_____E').split('');
    m.step = 'pos_lat';
    m.title = '<Input a position>';
    m.field = m.latField; // [d,d,m,m,N/S]
    m.cursor = 0;
    m.onNull = function () {
      self.manualPos = null;
      startUtcStep();
    };
    m.onDone = function (latRaw) {
      var latStr = latRaw.slice(0, 2) + '°' + latRaw.slice(2, 4) + "'" + latRaw[4];
      m.step = 'pos_lon';
      m.field = m.lonField; // [d,d,d,m,m,E/W]
      m.cursor = 0;
      m.onNull = function () {
        self.manualPos = null;
        startUtcStep();
      };
      m.onDone = function (lonRaw) {
        var lonStr = lonRaw.slice(0, 3) + '°' + lonRaw.slice(3, 5) + "'" + lonRaw[5];
        self.manualPos = { latStr: latStr, lonStr: lonStr, latRaw: latRaw, lonRaw: lonRaw };
        self.positionStale = false;
        startUtcStep();
      };
    };
  };

  DS100.prototype.executeDscTx = function () {
    var m = this.menu;
    var self = this;
    if (!m || !this.bus || !this.radio) return;
    if (this.audio) this.audio.beepConfirm('ds100');

    var chosenCh = m.trafficCh && m.trafficCh !== '--' ? m.trafficCh : '16';
    this.bus.sendDsc({
      fromId: 'm503',
      fromMmsi: this.radio.mmsi,
      fromName: this.radio.stationName,
      toMmsi: m.targetMmsi || 'ALL',
      toName: m.targetName || '',
      type: m.callType,
      category: m.category || 'Routine',
      trafficCh: chosenCh
    });

    if (m.callType === 'all_ships' || m.callType === 'group') {
      this.radio.setChannel(chosenCh);
      this.screen = 'tx_done';
      this.menu = null;
      setTimeout(function () {
        if (self.screen === 'tx_done') {
          self.screen = 'idle';
          self.notify();
        }
      }, 1500);
    } else {
      // Individual call waits for ACK
      m.step = 'wait_ack';
      m.title = '<Individual Call>';
    }
  };

  // --- RECEIVE DSC ---
  DS100.prototype.receiveDsc = function (msg) {
    if (!this.powerOn) return;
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
        latStr: msg.latStr || 'No position data',
        lonStr: msg.lonStr || '',
        utcText: msg.utcText || 'No time data',
        time: msg.utcText || '12:00'
      });
      if (this.receivedDistress.length > 20) this.receivedDistress.length = 20;
      if (this.radio) {
        this.radio.scanActive = false;
        this.radio.dualActive = false;
        this.radio.clearTimers();
        this.radio.setChannel('16');
        this.radio.highPower = true;
      }
      this.screen = 'rcv_alert';
      this.rcvAlert = {
        header: '-RCV Distress call-',
        lines: [
          'Distress ID: ' + fromLabel,
          'Nature: ' + (msg.nature || 'Undesignated'),
          'Time: UTC ' + (msg.utcText || '--:--'),
          'Pos.: ' + (msg.latStr || '') + ' ' + (msg.lonStr || '')
        ]
      };
      if (this.audio) this.audio.startAlarm('m503', 'distress');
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
        time: msg.utcText || '12:00'
      });
      if (this.radio) {
        this.radio.setChannel('16');
        this.radio.highPower = true;
      }
      this.screen = 'rcv_alert';
      this.rcvAlert = {
        header: '-RCV Distress ACK-',
        lines: [
          'From: ' + fromLabel,
          'Distress ID: ' + (msg.distressName || msg.distressMmsi),
          '<CLR->Exit / ENT->OK>'
        ]
      };
      if (this.audio) this.audio.startAlarm('m503', 'distress');
      this.notify();
      return;
    }

    if (msg.type === 'all_ships') {
      var targetCh = msg.trafficCh || '16';
      this.receivedOther.unshift({
        id: msg.id,
        unread: true,
        type: 'All ships call',
        category: msg.category || 'Urgency',
        fromMmsi: msg.fromMmsi,
        fromLabel: fromLabel,
        trafficCh: targetCh,
        time: '12:00'
      });
      this.screen = 'rcv_alert';
      this.rcvAlert = {
        header: '-RCV All ships call-',
        lines: [
          'From: ' + fromLabel,
          'Category: ' + (msg.category || 'Urgency'),
          'Traffic CH: ' + targetCh,
          '<CLR->Exit / ENT->OK>'
        ],
        onEnt: function () {
          if (self.radio) self.radio.setChannel(targetCh);
          self.rcvAlert = null;
          self.screen = 'idle';
        }
      };
      if (this.audio) {
        var urg = msg.category === 'Urgency' || msg.category === 'Distress';
        this.audio.startAlarm('m503', urg ? 'distress' : 'routine');
      }
      this.notify();
      return;
    }

    if (msg.type === 'individual') {
      this.pendingIndividualCall = msg;
      this.receivedOther.unshift({
        id: msg.id,
        unread: true,
        type: 'Individual call',
        category: msg.category || 'Routine',
        fromMmsi: msg.fromMmsi,
        fromLabel: fromLabel,
        trafficCh: msg.trafficCh || '08',
        time: '12:00'
      });
      this.screen = 'rcv_alert';
      this.rcvAlert = {
        header: '-RCV Individual call-',
        lines: [
          'From: ' + fromLabel,
          'Category: ' + (msg.category || 'Routine'),
          'Traffic CH: ' + (msg.trafficCh || '08'),
          '<CLR->Exit / ENT->OK>'
        ],
        onEnt: function () {
          self.rcvAlert = null;
          self.screen = 'menu';
          self.menu = {
            step: 'indv_comply_pick',
            title: '<Select to comply>',
            targetMmsi: msg.fromMmsi,
            targetName: fromLabel,
            category: msg.category || 'Routine',
            trafficCh: msg.trafficCh || '08',
            options: ['Able to comply', 'Unable to comply'],
            idx: 0
          };
        }
      };
      if (this.audio) this.audio.startAlarm('m503', 'routine');
      this.notify();
      return;
    }

    if (msg.type === 'individual_ack') {
      this.receivedOther.unshift({
        id: msg.id,
        unread: true,
        type: 'Individual ACK',
        fromMmsi: msg.fromMmsi,
        fromLabel: fromLabel,
        comply: msg.comply,
        trafficCh: msg.trafficCh || '08',
        time: '12:00'
      });
      if (msg.comply && msg.trafficCh && this.radio) {
        this.radio.setChannel(msg.trafficCh);
      }
      this.screen = 'rcv_alert';
      this.rcvAlert = {
        header: '-RCV Individual ACK-',
        lines: [
          'From: ' + fromLabel,
          msg.comply ? 'Able to comply' : 'Unable to comply',
          'Traffic CH: ' + (msg.trafficCh || '--'),
          '<CLR->Exit / ENT->OK>'
        ]
      };
      if (this.audio) this.audio.startAlarm('m503', 'routine');
      this.notify();
      return;
    }

    if (msg.type === 'group') {
      var gCh = msg.trafficCh || '08';
      this.receivedOther.unshift({
        id: msg.id, unread: true, type: 'Group call', fromMmsi: msg.fromMmsi, fromLabel: fromLabel, trafficCh: gCh, time: '12:00'
      });
      this.screen = 'rcv_alert';
      this.rcvAlert = {
        header: '-RCV Group call-',
        lines: ['From: ' + fromLabel, 'Traffic CH: ' + gCh, '<CLR->Exit / ENT->OK>'],
        onEnt: function () {
          if (self.radio) self.radio.setChannel(gCh);
          self.rcvAlert = null;
          self.screen = 'idle';
        }
      };
      if (this.audio) this.audio.startAlarm('m503', 'routine');
      this.notify();
      return;
    }

    if (msg.type === 'pos_request') {
      this.receivedOther.unshift({
        id: msg.id, unread: true, type: 'Pos request', fromMmsi: msg.fromMmsi, fromLabel: fromLabel, time: '12:00'
      });
      this.screen = 'rcv_alert';
      this.rcvAlert = {
        header: '-RCV Pos request-',
        lines: ['From: ' + fromLabel, 'To reply, push ENT', '<CLR->Exit / ENT->OK>'],
        onEnt: function () {
          if (self.bus && self.radio) {
            var pt = self.getPositionAndTime();
            self.bus.sendDsc({
              fromId: 'm503', fromMmsi: self.radio.mmsi, fromName: self.radio.stationName,
              toMmsi: msg.fromMmsi, toName: fromLabel,
              type: 'pos_reply',
              latStr: pt.latStr, lonStr: pt.lonStr, posText: pt.latStr + ' ' + pt.lonStr
            });
          }
          self.rcvAlert = null;
          self.screen = 'idle';
        }
      };
      if (this.audio) this.audio.startAlarm('m503', 'routine');
      this.notify();
      return;
    }

    if (msg.type === 'pos_reply' || msg.type === 'pos_report') {
      this.receivedOther.unshift({
        id: msg.id,
        unread: true,
        type: msg.type === 'pos_reply' ? 'Pos reply' : 'Pos report',
        fromMmsi: msg.fromMmsi,
        fromLabel: fromLabel,
        latStr: msg.latStr || '',
        lonStr: msg.lonStr || '',
        time: '12:00'
      });
      this.screen = 'rcv_alert';
      this.rcvAlert = {
        header: msg.type === 'pos_reply' ? '-RCV Pos reply-' : '-RCV Pos report-',
        lines: [
          'From: ' + fromLabel,
          'Pos.: ' + (msg.latStr || '') + ' ' + (msg.lonStr || ''),
          '<CLR->Exit>'
        ]
      };
      if (this.audio) this.audio.startAlarm('m503', 'routine');
      this.notify();
    }
  };

  // --- LCD MODEL ---
  DS100.prototype.getDisplayModel = function () {
    if (!this.powerOn) return { off: true };
    var pt = this.getPositionAndTime();
    var lines = [];

    if (this.distressHolding) {
      lines = [
        '<Push and hold',
        ' [DISTRESS] for ' + this.distressCountdown + ' sec>',
        'Nature of distress:',
        '  ' + this.distressNature,
        pt.source + ' ' + pt.latStr + ' ' + pt.lonStr
      ];
      return { off: false, brightness: this.brightness, contrast: this.contrast, lines: lines, caseBadge: '' };
    }

    if (this.screen === 'distress_wait') {
      lines = [
        'Distress alert',
        '         Completed',
        'Now waiting for',
        '     acknowledgment',
        '<CLR->Exit>'
      ];
      return { off: false, brightness: this.brightness, contrast: this.contrast, lines: lines, caseBadge: '' };
    }

    if (this.screen === 'tx_done') {
      lines = [
        'DSC Call',
        '         TX Complete',
        '',
        'CH ' + (this.radio ? this.radio.channel : '16'),
        '<CLR->Exit>'
      ];
      return { off: false, brightness: this.brightness, contrast: this.contrast, lines: lines, caseBadge: '' };
    }

    if (this.screen === 'rcv_alert' && this.rcvAlert) {
      lines = [this.rcvAlert.header].concat(this.rcvAlert.lines).slice(0, 5);
      return { off: false, brightness: this.brightness, contrast: this.contrast, lines: lines, caseBadge: '' };
    }

    if (this.screen === 'menu' && this.menu) {
      return {
        off: false,
        brightness: this.brightness,
        contrast: this.contrast,
        lines: this.buildMenuLines(),
        caseBadge: this.menu.step === 'input_text' ? (this.textCase === 'num' ? '1' : this.textCase) : ''
      };
    }

    // Idle screen (manual p.2)
    var tzText = pt.hasTime ? (pt.isLocal ? 'Local ' : 'UTC   ') + pt.timeStr : 'No time data';
    lines = [
      '-VHF DSC CONTROLLER-',
      '   CH70 WATCHING',
      pt.source + ' ' + (pt.stale ? '??   ' + tzText : tzText),
      pt.hasPos ? ('Lat  ' + (pt.stale ? '??' : pt.latStr)) : ('Pos.  ' + pt.latStr),
      pt.hasPos ? ('Lon ' + (pt.stale ? '??' : pt.lonStr)) : ''
    ];
    return { off: false, brightness: this.brightness, contrast: this.contrast, lines: lines, caseBadge: '' };
  };

  function fmtDsField(digits, cursor, spec) {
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

  DS100.prototype.buildMenuLines = function () {
    var m = this.menu;
    var lines = [m.title || '<Menu>'];
    if (m.step === 'root') {
      lines.push.apply(lines, pageList(m.items, m.idx, 3));
      lines.push('<CLR->Exit / ENT->OK>');
    } else if (m.step === 'select_addr' || m.step === 'select_category' || m.step === 'select_traffic_ch' ||
               m.step === 'distress_nature' || m.step === 'rcv_kind' || m.step === 'rcv_list' ||
               m.step === 'indv_comply_pick' || m.step === 'setup_root' || m.step === 'addr_manage' ||
               m.step === 'del_addr' || m.step === 'del_group') {
      lines.push.apply(lines, pageList(m.options, m.idx, 3));
      lines.push('<CLR->Exit / ENT->OK>');
    } else if (m.step === 'input_digits' || m.step === 'input_text') {
      var val = m.field.map(function (c, i) { return i === m.cursor ? '[' + c + ']' : c; }).join('');
      lines.push('Input: ' + val);
      lines.push(m.step === 'input_text' ? 'A/a:Case  BS:Del' : '0-9 or ▲▼');
      lines.push('<CLR->Exit / ENT->OK>');
    } else if (m.step === 'pos_lat' || m.step === 'pos_lon') {
      lines.push('Lat  ' + fmtDsField(m.latField, m.step === 'pos_lat' ? m.cursor : -1, "##°##'#"));
      lines.push('Lon ' + fmtDsField(m.lonField, m.step === 'pos_lon' ? m.cursor : -1, "###°##'#"));
      lines.push('<A/a->Null data>');
      lines.push('<CLR->Exit / ENT->OK>');
    } else if (m.step === 'pos_utc') {
      lines.push('UTC: ' + fmtDsField(m.field, m.cursor, '##:##'));
      lines.push('<A/a->Null data>');
      lines.push('<CLR->Exit / ENT->OK>');
    } else if (m.step === 'offset_time') {
      lines.push('Offset: ' + fmtDsField(m.field, m.cursor, '###:##'));
      lines.push('<CLR->Exit / ENT->OK>');
    } else if (m.step === 'ready_tx') {
      lines.push('To: ' + (m.targetName || m.targetMmsi || 'ALL SHIPS'));
      lines.push('Cat:' + (m.category || 'Routine') + ' CH:' + (m.trafficCh || '--'));
      lines.push('Press TX (CALL+ENT)');
    } else if (m.step === 'wait_ack') {
      lines.push('TX Complete');
      lines.push('Waiting for ACK...');
      lines.push('<CLR->Exit>');
    } else if (m.step === 'distress_push_prompt') {
      lines.push('Nature: ' + this.distressNature);
      lines.push(m.summaryTime || '');
      lines.push(m.summaryPos || '');
    } else if (m.step === 'rcv_detail') {
      var e = m.currentEntry;
      var det = [e.type + ' From:' + (e.fromLabel || e.fromMmsi)];
      if (e.nature) det.push('Nature: ' + e.nature);
      if (e.latStr) det.push('Pos: ' + e.latStr + ' ' + (e.lonStr || ''));
      if (e.utcText) det.push('Time: ' + e.utcText);
      if (e.trafficCh) det.push('Traffic CH: ' + e.trafficCh);
      var s = m.scroll || 0;
      lines.push.apply(lines, det.slice(s, s + 3));
      lines.push('<A/a->Data clear>');
    } else if (m.step === 'setup_brightness') {
      lines.push('Level: ' + this.brightness + ' / 8');
      lines.push('Use ▲ / ▼');
      lines.push('<CLR->Exit>');
    } else if (m.step === 'setup_contrast') {
      lines.push('Level: ' + this.contrast + ' / 8');
      lines.push('Use ▲ / ▼');
      lines.push('<CLR->Exit>');
    } else if (m.step === 'mmsi_check') {
      lines.push('Own MMSI:');
      lines.push(this.radio ? this.radio.mmsi : '211987650');
      lines.push('<CLR->Exit>');
    } else if (m.step === 'empty') {
      lines.push('No stored entries');
      lines.push('<CLR->Exit>');
    }
    return lines.slice(0, 5);
  };

  function pageList(arr, idx, maxRows) {
    var start = Math.max(0, Math.min(idx - 1, Math.max(0, arr.length - maxRows)));
    return arr.slice(start, start + maxRows).map(function (item, i) {
      var real = start + i;
      var txt = typeof item === 'string' ? item : item.label;
      var unread = item && item.item && item.item.unread;
      return (real === idx ? '▶' : ' ') + (unread ? '*' : '') + txt;
    });
  }

  SRCEmu.DS100 = DS100;
})(typeof window !== 'undefined' ? window : globalThis);
