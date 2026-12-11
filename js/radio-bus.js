(function (global) {
  'use strict';
  var SRCEmu = (global.SRCEmu = global.SRCEmu || {});

  var BREMEN_MMSI = '002111240';
  var KIEL_MMSI = '002114200';

  function RadioBus() {
    this.units = {};       // id -> unit adapter
    this.logEntries = [];  // chronological log of DSC & Voice traffic
    this.listeners = [];
    this.bremenAutoAck = true;
    this.partnerAutoReply = true;
    this.pendingTimers = [];
    this.activeDistressHolders = {}; // senderMmsi -> msg
    this.lastVoiceTx = null;
    this.coastStations = {};
    this.coastStations[BREMEN_MMSI] = { mmsi: BREMEN_MMSI, name: 'BREMEN RESCUE', assignedCh: '16' };
    this.coastStations[KIEL_MMSI] = { mmsi: KIEL_MMSI, name: 'KIEL RADIO', assignedCh: '24' };
  }

  RadioBus.prototype.registerUnit = function (id, unit) {
    this.units[id] = unit;
  };

  RadioBus.prototype.onEvent = function (fn) {
    this.listeners.push(fn);
  };

  RadioBus.prototype.emit = function (ev) {
    for (var i = 0; i < this.listeners.length; i++) {
      try {
        this.listeners[i](ev);
      } catch (e) { /* ignore */ }
    }
  };

  RadioBus.prototype.clearTimers = function () {
    for (var i = 0; i < this.pendingTimers.length; i++) {
      clearTimeout(this.pendingTimers[i]);
    }
    this.pendingTimers = [];
  };

  RadioBus.prototype.schedule = function (ms, fn) {
    var self = this;
    var t = setTimeout(function () {
      var idx = self.pendingTimers.indexOf(t);
      if (idx >= 0) self.pendingTimers.splice(idx, 1);
      fn();
    }, ms);
    this.pendingTimers.push(t);
    return t;
  };

  RadioBus.prototype.addLog = function (entry) {
    var enriched = Object.assign({
      id: 'log_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      timeStr: formatUtcNow()
    }, entry);
    this.logEntries.unshift(enriched);
    if (this.logEntries.length > 80) {
      this.logEntries.length = 80;
    }
    this.emit({ type: 'log', entry: enriched });
    return enriched;
  };

  RadioBus.prototype.clearLog = function () {
    this.logEntries = [];
    this.emit({ type: 'log_cleared' });
  };

  function formatUtcNow() {
    var d = new Date();
    var hh = String(d.getUTCHours()).padStart(2, '0');
    var mm = String(d.getUTCMinutes()).padStart(2, '0');
    var ss = String(d.getUTCSeconds()).padStart(2, '0');
    return hh + ':' + mm + ':' + ss + ' UTC';
  }

  RadioBus.prototype.getStationLabel = function (mmsi) {
    if (this.coastStations[mmsi]) return this.coastStations[mmsi].name;
    var keys = Object.keys(this.units);
    for (var i = 0; i < keys.length; i++) {
      var u = this.units[keys[i]];
      if (u && u.getMmsi && u.getMmsi() === mmsi) {
        return u.getStationName ? u.getStationName() : u.id;
      }
    }
    return mmsi;
  };

  RadioBus.prototype.sendDsc = function (msg) {
    var full = Object.assign({
      id: 'dsc_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      timestamp: Date.now()
    }, msg);

    var fromLabel = full.fromName || this.getStationLabel(full.fromMmsi);
    var toLabel = full.toMmsi ? (full.toName || this.getStationLabel(full.toMmsi)) : 'ALL SHIPS';

    var summary = '';
    if (full.type === 'distress') {
      summary = 'DSC DISTRESS ALERT (' + (full.nature || 'Undesignated') + ') | Pos: ' +
        (full.posText || 'No Position') + ' | ' + (full.utcText || 'No Time');
      this.activeDistressHolders[full.fromMmsi] = full;
    } else if (full.type === 'distress_cancel') {
      summary = 'DSC DISTRESS SELF-CANCEL (Abbruch Rufwiederholung) von ' + full.fromMmsi;
      delete this.activeDistressHolders[full.fromMmsi];
    } else if (full.type === 'distress_ack') {
      summary = 'DSC DISTRESS ACK an ' + full.distressMmsi + ' (von ' + fromLabel + ')';
    } else if (full.type === 'distress_relay') {
      summary = 'DSC DISTRESS RELAY (' + (full.nature || 'Undesignated') + ') für ' + full.distressMmsi;
    } else if (full.type === 'all_ships') {
      summary = 'DSC ALL SHIPS [' + full.category + '] → CH ' + (full.trafficCh || '16');
    } else if (full.type === 'individual') {
      summary = 'DSC INDIVIDUAL [' + full.category + '] → ' + toLabel + ' (' + full.toMmsi + ') | CH ' + (full.trafficCh || '--');
    } else if (full.type === 'individual_ack') {
      summary = 'DSC INDIVIDUAL ACK (' + (full.comply ? 'Able to comply' : 'Unable to comply') + ') → CH ' + (full.trafficCh || '--');
    } else if (full.type === 'group') {
      summary = 'DSC GROUP CALL [' + full.category + '] → ' + full.toMmsi + ' | CH ' + (full.trafficCh || '--');
    } else if (full.type === 'pos_request') {
      summary = 'DSC POSITION REQUEST → ' + toLabel;
    } else if (full.type === 'pos_reply') {
      summary = 'DSC POSITION REPLY → ' + toLabel + ' (' + (full.posText || '') + ')';
    } else if (full.type === 'pos_report') {
      summary = 'DSC POSITION REPORT → ' + toLabel + ' (' + (full.posText || '') + ')';
    } else if (full.type === 'polling_request') {
      summary = 'DSC POLLING REQUEST → ' + toLabel;
    } else if (full.type === 'polling_reply') {
      summary = 'DSC POLLING REPLY → ' + toLabel;
    }

    this.addLog({
      kind: 'dsc',
      direction: full.fromId === 'bremen' || full.fromId === 'coast2' || full.fromId === 'distress_ship' ? 'rx' : 'tx',
      fromId: full.fromId,
      fromLabel: fromLabel,
      toLabel: toLabel,
      channel: '70',
      summary: summary,
      dsc: full
    });

    // Deliver to all other powered-on registered units
    var keys = Object.keys(this.units);
    for (var i = 0; i < keys.length; i++) {
      var uid = keys[i];
      if (uid === full.fromId) continue;
      var unit = this.units[uid];
      if (!unit || !unit.isPoweredOn || !unit.isPoweredOn()) continue;

      var myMmsi = unit.getMmsi ? unit.getMmsi() : '';
      var shouldDeliver = false;
      if (full.type === 'distress' || full.type === 'distress_cancel' || full.type === 'distress_ack' ||
          full.type === 'distress_relay' || full.type === 'all_ships') {
        shouldDeliver = true;
      } else if (full.type === 'group') {
        shouldDeliver = true;
      } else if (full.toMmsi === myMmsi) {
        shouldDeliver = true;
      }

      if (shouldDeliver && unit.receiveDsc) {
        unit.receiveDsc(full);
      }
    }

    this.emit({ type: 'dsc_sent', msg: full });

    // Simulated Coast Station & Bremen Rescue behavior
    this.handleAutomatedStationReplies(full);
    return full;
  };

  RadioBus.prototype.handleAutomatedStationReplies = function (msg) {
    var self = this;

    // 1. Bremen Rescue Distress ACK
    if (msg.type === 'distress' && (msg.fromId === 'm505' || msg.fromId === 'm503')) {
      if (this.bremenAutoAck) {
        var delay = 3200;
        this.schedule(delay, function () {
          // Only send ACK if still awaiting (wasn't cancelled via CLR)
          if (!self.activeDistressHolders[msg.fromMmsi]) return;
          self.triggerBremenDistressAck(msg.fromMmsi, msg.fromName, msg.nature, msg.posText, msg.utcText);
        });
      }
    }

    // 2. Coast station Individual Routine Call auto-reply (Bremen Rescue or Kiel Radio)
    if (msg.type === 'individual' && this.coastStations[msg.toMmsi]) {
      var coast = this.coastStations[msg.toMmsi];
      var assignedCh = coast.assignedCh || '24';
      this.schedule(2200, function () {
        self.sendDsc({
          fromId: msg.toMmsi === BREMEN_MMSI ? 'bremen' : 'coast2',
          fromMmsi: coast.mmsi,
          fromName: coast.name,
          toMmsi: msg.fromMmsi,
          toName: msg.fromName,
          type: 'individual_ack',
          category: msg.category || 'Routine',
          comply: true,
          trafficCh: assignedCh
        });
        self.addLog({
          kind: 'voice_rx',
          fromId: 'coast',
          fromLabel: coast.name,
          channel: assignedCh,
          summary: 'Eingehender Sprechfunk (CH ' + assignedCh + '): "' + (msg.fromName || msg.fromMmsi) +
            ', this is ' + coast.name + ', go ahead on channel ' + assignedCh + ', over."'
        });
      });
    }

    // 3. Partner Auto-Reply when calling another ship
    if (this.partnerAutoReply && (msg.fromId === 'm505' || msg.fromId === 'm503')) {
      var targetUnitId = msg.fromId === 'm505' ? 'm503' : 'm505';
      var targetUnit = this.units[targetUnitId];
      if (targetUnit && targetUnit.isPoweredOn() && targetUnit.getMmsi() === msg.toMmsi) {
        if (msg.type === 'individual') {
          var partnerCh = msg.trafficCh || '08';
          var partnerName = targetUnit.getStationName();
          this.schedule(2400, function () {
            self.sendDsc({
              fromId: targetUnitId,
              fromMmsi: targetUnit.getMmsi(),
              fromName: partnerName,
              toMmsi: msg.fromMmsi,
              toName: msg.fromName,
              type: 'individual_ack',
              category: msg.category || 'Routine',
              comply: true,
              trafficCh: partnerCh
            });
            self.addLog({
              kind: 'voice_rx',
              fromId: targetUnitId,
              fromLabel: partnerName,
              channel: partnerCh,
              summary: 'Eingehender Sprechfunk (CH ' + partnerCh + '): "' + (msg.fromName || msg.fromMmsi) +
                ', this is ' + partnerName + ', received your DSC call, listening on channel ' + partnerCh + ', over."'
            });
          });
        }
      }
    }
  };

  RadioBus.prototype.triggerBremenDistressAck = function (distressMmsi, distressName, nature, posText, utcText) {
    var targetMmsi = distressMmsi;
    var targetName = distressName;
    if (!targetMmsi) {
      var holderKeys = Object.keys(this.activeDistressHolders);
      if (holderKeys.length > 0) {
        var h = this.activeDistressHolders[holderKeys[0]];
        targetMmsi = h.fromMmsi;
        targetName = h.fromName;
        nature = h.nature;
        posText = h.posText;
        utcText = h.utcText;
      } else {
        // Fallback to active candidate unit
        var activeUnit = this.units.m505 && this.units.m505.isPoweredOn() ? this.units.m505 : this.units.m503;
        if (activeUnit) {
          targetMmsi = activeUnit.getMmsi();
          targetName = activeUnit.getStationName();
        }
      }
    }
    if (!targetMmsi) return false;

    delete this.activeDistressHolders[targetMmsi];
    this.sendDsc({
      fromId: 'bremen',
      fromMmsi: BREMEN_MMSI,
      fromName: 'BREMEN RESCUE',
      toMmsi: 'ALL',
      distressMmsi: targetMmsi,
      distressName: targetName || targetMmsi,
      type: 'distress_ack',
      nature: nature || 'Undesignated',
      posText: posText || '',
      utcText: utcText || ''
    });

    this.addLog({
      kind: 'voice_rx',
      fromId: 'bremen',
      fromLabel: 'BREMEN RESCUE',
      channel: '16',
      summary: 'Eingehender Notverkehr (CH 16): "MAYDAY, ' + (targetName || targetMmsi) + ', MMSI ' + targetMmsi +
        ', this is BREMEN RESCUE, RECEIVED MAYDAY. Give your Mayday message, nature of distress and persons on board. OVER."'
    });
    return true;
  };

  RadioBus.prototype.startVoiceTx = function (fromId, channel, power, band) {
    var unit = this.units[fromId];
    var label = unit ? unit.getStationName() : fromId;
    this.activeVoiceTx = {
      fromId: fromId,
      fromLabel: label,
      channel: channel,
      power: power,
      band: band,
      startedAt: Date.now()
    };
    this.syncBusyStates();
    this.emit({ type: 'voice_tx_start', tx: this.activeVoiceTx });
  };

  RadioBus.prototype.stopVoiceTx = function (fromId) {
    if (!this.activeVoiceTx || this.activeVoiceTx.fromId !== fromId) return null;
    var tx = this.activeVoiceTx;
    tx.durationMs = Date.now() - tx.startedAt;
    this.activeVoiceTx = null;
    this.lastVoiceTx = tx;
    this.syncBusyStates();

    this.addLog({
      kind: 'voice_tx',
      fromId: tx.fromId,
      fromLabel: tx.fromLabel,
      channel: tx.channel,
      power: tx.power,
      band: tx.band,
      summary: 'Sprechfunk TX auf CH ' + tx.channel + ' (' + tx.power + ', ' + tx.band + ') — ' +
        Math.max(1, Math.round(tx.durationMs / 100) / 10) + 's'
    });
    this.emit({ type: 'voice_tx_end', tx: tx });
    return tx;
  };

  RadioBus.prototype.syncBusyStates = function () {
    var keys = Object.keys(this.units);
    for (var i = 0; i < keys.length; i++) {
      var uid = keys[i];
      var u = this.units[uid];
      if (!u || !u.setRemoteBusy) continue;
      if (this.activeVoiceTx && this.activeVoiceTx.fromId !== uid && u.isPoweredOn()) {
        u.setRemoteBusy(this.activeVoiceTx.channel);
      } else {
        u.setRemoteBusy(null);
      }
    }
  };

  SRCEmu.RadioBus = RadioBus;
  SRCEmu.BREMEN_MMSI = BREMEN_MMSI;
  SRCEmu.KIEL_MMSI = KIEL_MMSI;
})(typeof window !== 'undefined' ? window : globalThis);
