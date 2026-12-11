(function (global) {
  'use strict';
  var SRCEmu = (global.SRCEmu = global.SRCEmu || {});

  // 57 ITU International Marine VHF Channels from IC-M505 (p.69) & IC-M503E/DS-100 (p.24-25)
  var RAW_CHANNELS = [
    { ch: '01', tx: 156.050, rx: 160.650, dup: true, label: 'PUBLIC' },
    { ch: '02', tx: 156.100, rx: 160.700, dup: true, label: 'PUBLIC' },
    { ch: '03', tx: 156.150, rx: 160.750, dup: true, label: 'PUBLIC' },
    { ch: '04', tx: 156.200, rx: 160.800, dup: true, label: 'PUBLIC' },
    { ch: '05', tx: 156.250, rx: 160.850, dup: true, label: 'PUBLIC' },
    { ch: '06', tx: 156.300, rx: 156.300, dup: false, label: 'SAFETY' },
    { ch: '07', tx: 156.350, rx: 160.950, dup: true, label: 'PUBLIC' },
    { ch: '08', tx: 156.400, rx: 156.400, dup: false, label: 'INTL' },
    { ch: '09', tx: 156.450, rx: 156.450, dup: false, label: 'CALLING' },
    { ch: '10', tx: 156.500, rx: 156.500, dup: false, label: 'COMMERCIAL' },
    { ch: '11', tx: 156.550, rx: 156.550, dup: false, label: 'PORT OPR' },
    { ch: '12', tx: 156.600, rx: 156.600, dup: false, label: 'PORT OPR' },
    { ch: '13', tx: 156.650, rx: 156.650, dup: false, label: 'BRIDGE' },
    { ch: '14', tx: 156.700, rx: 156.700, dup: false, label: 'PORT OPR' },
    { ch: '15', tx: 156.750, rx: 156.750, dup: false, lowOnly: true, label: 'ON BOARD' },
    { ch: '16', tx: 156.800, rx: 156.800, dup: false, isDistress: true, label: 'CALLING' },
    { ch: '17', tx: 156.850, rx: 156.850, dup: false, lowOnly: true, label: 'ON BOARD' },
    { ch: '18', tx: 156.900, rx: 161.500, dup: true, label: 'PORT OPR' },
    { ch: '19', tx: 156.950, rx: 161.550, dup: true, label: 'PORT OPR' },
    { ch: '20', tx: 157.000, rx: 161.600, dup: true, label: 'PORT OPR' },
    { ch: '21', tx: 157.050, rx: 161.650, dup: true, label: 'INTL' },
    { ch: '22', tx: 157.100, rx: 161.700, dup: true, label: 'PORT OPR' },
    { ch: '23', tx: 157.150, rx: 161.750, dup: true, label: 'INTL' },
    { ch: '24', tx: 157.200, rx: 161.800, dup: true, label: 'PUBLIC' },
    { ch: '25', tx: 157.250, rx: 161.850, dup: true, label: 'TELEPHONE' },
    { ch: '26', tx: 157.300, rx: 161.900, dup: true, label: 'PUBLIC' },
    { ch: '27', tx: 157.350, rx: 161.950, dup: true, label: 'PUBLIC' },
    { ch: '28', tx: 157.400, rx: 162.000, dup: true, label: 'PUBLIC' },
    { ch: '60', tx: 156.025, rx: 160.625, dup: true, label: 'PUBLIC' },
    { ch: '61', tx: 156.075, rx: 160.675, dup: true, label: 'PUBLIC' },
    { ch: '62', tx: 156.125, rx: 160.725, dup: true, label: 'PUBLIC' },
    { ch: '63', tx: 156.175, rx: 160.775, dup: true, label: 'PUBLIC' },
    { ch: '64', tx: 156.225, rx: 160.825, dup: true, label: 'PUBLIC' },
    { ch: '65', tx: 156.275, rx: 160.875, dup: true, label: 'PUBLIC' },
    { ch: '66', tx: 156.325, rx: 160.925, dup: true, label: 'PUBLIC' },
    { ch: '67', tx: 156.375, rx: 156.375, dup: false, label: 'SAFETY' },
    { ch: '68', tx: 156.425, rx: 156.425, dup: false, label: 'PORT OPR' },
    { ch: '69', tx: 156.475, rx: 156.475, dup: false, label: 'PORT OPR' },
    { ch: '70', tx: 156.525, rx: 156.525, dup: false, dscOnly: true, label: 'DSC' },
    { ch: '71', tx: 156.575, rx: 156.575, dup: false, label: 'PORT OPR' },
    { ch: '72', tx: 156.625, rx: 156.625, dup: false, label: 'SHIP-SHIP' },
    { ch: '73', tx: 156.675, rx: 156.675, dup: false, label: 'PORT OPR' },
    { ch: '74', tx: 156.725, rx: 156.725, dup: false, label: 'PORT OPR' },
    { ch: '75', tx: 156.775, rx: 156.775, dup: false, lowOnly: true, label: 'NAV' },
    { ch: '76', tx: 156.825, rx: 156.825, dup: false, lowOnly: true, label: 'NAV' },
    { ch: '77', tx: 156.875, rx: 156.875, dup: false, label: 'SHIP-SHIP' },
    { ch: '78', tx: 156.925, rx: 161.525, dup: true, label: 'PUBLIC' },
    { ch: '79', tx: 156.975, rx: 161.575, dup: true, label: 'PUBLIC' },
    { ch: '80', tx: 157.025, rx: 161.625, dup: true, label: 'PUBLIC' },
    { ch: '81', tx: 157.075, rx: 161.675, dup: true, label: 'PUBLIC' },
    { ch: '82', tx: 157.125, rx: 161.725, dup: true, label: 'PUBLIC' },
    { ch: '83', tx: 157.175, rx: 161.775, dup: true, label: 'PUBLIC' },
    { ch: '84', tx: 157.225, rx: 161.825, dup: true, label: 'PUBLIC' },
    { ch: '85', tx: 157.275, rx: 161.875, dup: true, label: 'PUBLIC' },
    { ch: '86', tx: 157.325, rx: 161.925, dup: true, label: 'PUBLIC' },
    { ch: '87', tx: 157.375, rx: 157.375, dup: false, label: 'AIS/DATA' },
    { ch: '88', tx: 157.425, rx: 157.425, dup: false, label: 'INTL' }
  ];

  // Inland ATIS mode forces 1W on ship-to-ship / port channels (e.g., 06, 08, 10-17, 71-77)
  var ATIS_LOW_ONLY = {
    '06': true, '08': true, '10': true, '11': true, '12': true, '13': true,
    '14': true, '15': true, '17': true, '71': true, '72': true, '73': true,
    '74': true, '75': true, '76': true, '77': true
  };

  var CHANNEL_MAP = {};
  var CHANNEL_LIST = [];
  for (var i = 0; i < RAW_CHANNELS.length; i++) {
    var item = RAW_CHANNELS[i];
    CHANNEL_MAP[item.ch] = item;
    CHANNEL_LIST.push(item.ch);
  }

  // Simplex working channels typically used for inter-ship DSC routine traffic
  var TRAFFIC_CHANNELS = [
    '06', '08', '09', '10', '11', '12', '13', '14', '67', '68', '69', '71', '72', '73', '74', '77',
    '01', '02', '03', '04', '05', '07', '18', '19', '20', '21', '22', '23', '24', '25', '26', '27', '28',
    '60', '61', '62', '63', '64', '65', '66', '78', '79', '80', '81', '82', '83', '84', '85', '86', '87', '88',
    '15', '16', '17', '75', '76'
  ];

  function getChannelInfo(ch) {
    var key = String(ch).padStart(2, '0');
    return CHANNEL_MAP[key] || null;
  }

  function stepChannel(currentCh, delta, includeCh70) {
    var list = CHANNEL_LIST;
    var idx = list.indexOf(String(currentCh).padStart(2, '0'));
    if (idx < 0) idx = 0;
    var step = delta >= 0 ? 1 : -1;
    var count = Math.abs(delta) || 1;
    for (var s = 0; s < count; s++) {
      idx = (idx + step + list.length) % list.length;
      if (includeCh70 === false && list[idx] === '70') {
        idx = (idx + step + list.length) % list.length;
      }
    }
    return list[idx];
  }

  function isLowPowerOnly(ch, band) {
    var key = String(ch).padStart(2, '0');
    var info = CHANNEL_MAP[key];
    if (!info) return false;
    if (info.lowOnly) return true;
    if (band === 'ATIS' && ATIS_LOW_ONLY[key]) return true;
    return false;
  }

  function isVoiceAllowed(ch) {
    var key = String(ch).padStart(2, '0');
    var info = CHANNEL_MAP[key];
    return !!(info && !info.dscOnly);
  }

  // Distress natures per DS-100 (p.5) & IC-M505 (p.24)
  var DISTRESS_NATURES = [
    { id: 'Undesignated', m505: 'Undesignated', ds100: 'Undesignated', de: 'Unbestimmter Notfall' },
    { id: 'Explosion', m505: 'Explosion', ds100: 'Fire,Explosion', de: 'Feuer / Explosion' },
    { id: 'Flooding', m505: 'Flooding', ds100: 'Flooding', de: 'Wassereinbruch' },
    { id: 'Collision', m505: 'Collision', ds100: 'Collision', de: 'Kollision' },
    { id: 'Grounding', m505: 'Grounding', ds100: 'Grounding', de: 'Grundberührung' },
    { id: 'Capsizing', m505: 'Capsizing', ds100: 'Capsizing', de: 'Kentern / Schlagseite' },
    { id: 'Sinking', m505: 'Sinking', ds100: 'Sinking', de: 'Sinken' },
    { id: 'Adrift', m505: 'Adrift', ds100: 'Disable adrift', de: 'Manövrierunfähig / treibend' },
    { id: 'Abandoning', m505: 'Abandoning', ds100: 'Abandoning ship', de: 'Schiff verlassen' },
    { id: 'Piracy', m505: 'Piracy', ds100: 'Piracy attack', de: 'Piratenüberfall' },
    { id: 'MOB', m505: 'MOB', ds100: 'Man overboard', de: 'Mann über Bord' },
    { id: 'EPIRB', m505: 'Undesignated', ds100: 'EPIRB emission', de: 'EPIRB-Aussendung' }
  ];

  // 10-char label alphabet for IC-M505 / IC-M503E
  var LABEL_CHARS = ' ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789/.-';

  SRCEmu.Channels = {
    LIST: CHANNEL_LIST,
    MAP: CHANNEL_MAP,
    TRAFFIC_CHANNELS: TRAFFIC_CHANNELS,
    DISTRESS_NATURES: DISTRESS_NATURES,
    LABEL_CHARS: LABEL_CHARS,
    getInfo: getChannelInfo,
    step: stepChannel,
    isLowPowerOnly: isLowPowerOnly,
    isVoiceAllowed: isVoiceAllowed
  };
})(typeof window !== 'undefined' ? window : globalThis);
