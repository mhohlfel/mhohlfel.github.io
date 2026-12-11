(function (global) {
  'use strict';
  var SRCEmu = (global.SRCEmu = global.SRCEmu || {});

  var OWN_SHIPS = [
    { name: 'SEEADLER', phonetic: 'Sierra Echo Echo Alfa Delta Lima Echo Romeo', callsign: 'DL4821', phoneticCs: 'Delta Lima Four Eight Two One', mmsi: '211456780', pob: 4 },
    { name: 'STURMVOGEL', phonetic: 'Sierra Tango Uniform Romeo Mike Victor Oscar Golf Echo Lima', callsign: 'DK9104', phoneticCs: 'Delta Kilo Nine One Zero Four', mmsi: '211334455', pob: 3 },
    { name: 'NORDSTERN', phonetic: 'November Oscar Romeo Delta Sierra Tango Echo Romeo November', callsign: 'DJ2270', phoneticCs: 'Delta Juliet Two Two Seven Zero', mmsi: '211778899', pob: 5 },
    { name: 'ALBATROS', phonetic: 'Alfa Lima Bravo Alfa Tango Romeo Oscar Sierra', callsign: 'DA5612', phoneticCs: 'Delta Alfa Five Six One Two', mmsi: '211612340', pob: 2 }
  ];

  var PARTNER_SHIPS = [
    { name: 'NORDWIND', phonetic: 'November Oscar Romeo Delta Whiskey India November Delta', callsign: 'DC7712', mmsi: '211987650' },
    { name: 'WESTWIND', phonetic: 'Whiskey Echo Sierra Tango Whiskey India November Delta', callsign: 'DG3045', mmsi: '211554433' },
    { name: 'MÖWE', phonetic: 'Mike Oscar Echo Whiskey Echo', callsign: 'DH8819', mmsi: '211223344' },
    { name: 'MERIDIAN', phonetic: 'Mike Echo Romeo India Delta India Alfa November', callsign: 'DF1905', mmsi: '211667788' }
  ];

  var POSITIONS = [
    { label: '5 nm NW Helgoland', m505Lat: '54°14.200N', m505Lon: '007°46.500E', dsLat: "54°14'N", dsLon: "007°47'E", spoken: 'five four degrees one four minutes north, zero zero seven degrees four six minutes east' },
    { label: '3 nm N Leuchtturm Kiel', m505Lat: '54°32.900N', m505Lon: '010°16.400E', dsLat: "54°33'N", dsLon: "010°16'E", spoken: 'five four degrees three three minutes north, zero one zero degrees one six minutes east' },
    { label: 'Elbe Ansteuerung (Tonne Elbe 1)', m505Lat: '54°00.100N', m505Lon: '008°06.700E', dsLat: "54°00'N", dsLon: "008°07'E", spoken: 'five four degrees zero zero minutes north, zero zero eight degrees zero seven minutes east' },
    { label: 'Fehmarnbelt (2 nm S Fehmarn)', m505Lat: '54°24.500N', m505Lon: '011°11.200E', dsLat: "54°25'N", dsLon: "011°11'E", spoken: 'five four degrees two five minutes north, zero one one degrees one one minutes east' },
    { label: 'Jade-Fahrwasser (Wangerooge)', m505Lat: '53°49.400N', m505Lon: '007°55.800E', dsLat: "53°49'N", dsLon: "007°56'E", spoken: 'five three degrees four nine minutes north, zero zero seven degrees five six minutes east' },
    { label: 'Flensburger Förde', m505Lat: '54°50.100N', m505Lon: '009°48.300E', dsLat: "54°50'N", dsLon: "009°48'E", spoken: 'five four degrees five zero minutes north, zero zero nine degrees four eight minutes east' }
  ];

  var DISTRESS_CASES = [
    { natureId: 'Flooding', m505: 'Flooding', ds100: 'Flooding', de: 'Starker Wassereinbruch im Maschinenraum, Lenzpumpe überfordert', en: 'taking in water rapidly, pumps cannot cope, require immediate assistance' },
    { natureId: 'Explosion', m505: 'Explosion', ds100: 'Fire,Explosion', de: 'Feuer in der Pantry nach Gaskartuschen-Verpuffung', en: 'fire on board in galley, unable to extinguish, require immediate assistance' },
    { natureId: 'Grounding', m505: 'Grounding', ds100: 'Grounding', de: 'Auf Grund gelaufen bei ablaufendem Wasser, Rumpfschaden', en: 'aground on shoal, hull damaged, taking in water, require immediate assistance' },
    { natureId: 'Collision', m505: 'Collision', ds100: 'Collision', de: 'Kollision mit Treibgut / unbekanntem Objekt, Vorschiff eingedrückt', en: 'collision with submerged object, bow damaged, flooding, require immediate assistance' },
    { natureId: 'MOB', m505: 'MOB', ds100: 'Man overboard', de: 'Person über Bord bei 6 Bft, Sichtkontakt verloren', en: 'man overboard, lost visual contact in heavy sea, require immediate search assistance' },
    { natureId: 'Sinking', m505: 'Sinking', ds100: 'Sinking', de: 'Yacht sinkt nach Ruderbruch und Wassereinbruch', en: 'yacht sinking, preparing life raft, require immediate rescue' },
    { natureId: 'Adrift', m505: 'Adrift', ds100: 'Disable adrift', de: 'Maschinenausfall & Ruderbruch, treibt auf Untiefe zu', en: 'disabled and adrift towards lee shore, require immediate tow assistance' }
  ];

  var URGENCY_CASES = [
    { de: 'Crewmitglied hat Verdacht auf Herzinfarkt / schwere Verletzung, ärztliche Hilfe / Abbergung nötig.', en: 'One crew member suspected heart attack / severe injury. Request medical advice and evacuation.' },
    { de: 'Maschinenausfall nahe Verkehrstrennungsgebiet, keine akute Sinkgefahr, Schlepphilfe erbeten.', en: 'Engine failure near traffic separation scheme, drifting slowly, no immediate danger, request tow.' },
    { de: 'Mastbruch bei 5 Bft, Crew unverletzt, Motor läuft nicht sauber, Schlepphilfe in den nächsten Hafen erbeten.', en: 'Dismasted, crew safe, engine unreliable, request assistance to tow into nearest port.' }
  ];

  var SAFETY_CASES = [
    { de: 'Treibender 20-Fuß-Container halb unter Wasser gesichtet.', en: 'Sighted semi-submerged 20-foot container drifting in shipping lane, dangerous to navigation.' },
    { de: 'Leuchttonne Nr. 14 verloschen / vertrieben.', en: 'Lighted buoy number 14 unlit and off station, exercise caution.' },
    { de: 'Gekentertes unbemanntes Sportboot treibt im Fahrwasser.', en: 'Capsized unmanned pleasure craft drifting in fairway, hazard to navigation.' }
  ];

  var MISCONFIG_PRESETS = [
    { id: 'atis', label: 'ATIS-Modus (Binnenfunk statt Seefunk/DSC)', category: 'config' },
    { id: 'int_no_dsc', label: 'Analoger INT-Modus ohne DSC (M505: kein DSC/GPS)', category: 'config' },
    { id: 'low_power', label: 'Sendeleistung auf 1W statt 25W', category: 'config' },
    { id: 'wrong_ch70', label: 'Auf DSC-Kanal 70 (Sprechfunk gesperrt)', category: 'channel' },
    { id: 'sql_open', label: 'Rauschsperre (SQL) offen — Dauerrauschen', category: 'knob' },
    { id: 'vol_zero', label: 'Lautstärke (VOL) auf 0', category: 'knob' },
    { id: 'no_gps', label: 'GPS getrennt — Keine Position / Keine UTC-Zeit', category: 'dsc' },
    { id: 'stale_pos', label: 'Veraltete Position (blinkendes ??)', category: 'dsc' },
    { id: 'local_time', label: 'Zeitverschiebung (+02:00 Local) statt UTC', category: 'dsc' },
    { id: 'intercom', label: 'Intercom / Hailer aktiv (Funk blockiert)', category: 'mode' },
    { id: 'dimmed', label: 'Display stark abgedunkelt / Kontrast minimal', category: 'display' },
    { id: 'power_off', label: 'Funkanlage ausgeschaltet', category: 'power' }
  ];

  // Official 8 Pflichtaufgaben + 11 Sonstige Fertigkeiten from Anlage-03.pdf
  var TASK_DEFINITIONS = [
    // --- PFLICHTAUFGABEN ---
    {
      id: 'P1a', group: 'Pflichtaufgaben (Satz A)', code: '1.a',
      title: 'DSC-Controller editieren und Senden eines Notalarms',
      brief: function (ctx) {
        return 'Sie befinden sich in Seenot (' + ctx.distress.de + '). Stellen Sie sicher, dass das Gerät betriebsbereit ist (DSC-Modus am M505 bzw. INT am M503, aktuelle Position & UTC). Programmieren Sie die Notfallart "' + ctx.distress.m505 + '" im DSC-Controller und lösen Sie den DSC-Notalarm aus (5 Sek. drücken). Warten Sie anschließend die Quittierung durch Bremen Rescue ab.';
      },
      setup: function (env) {
        env.bus.bremenAutoAck = true;
        // Disconnect GPS in half of variants so candidate practices manual entry or verification
        if (env.variant % 2 === 1) {
          env.setGps(false);
        }
      },
      steps: function (ctx, isM505) {
        var modeName = isM505 ? 'DSC' : 'INT';
        var steps = [
          { id: 'on_int', label: 'Funkanlage eingeschaltet & Betriebsmodus ' + modeName + ' gewählt', check: function (u) { return u.powerOn && isSeaDscBand(u); } },
          { id: 'pos', label: 'Gültige Position & UTC-Zeit vorhanden (GPS oder manuell)', check: function (u, d) { var pt = (d || u).getPositionAndTime(); return pt.hasPos && pt.hasTime && !pt.stale; } },
          { id: 'nature', label: 'Notfallart im DSC-Menü eingestellt: ' + (isM505 ? ctx.distress.m505 : ctx.distress.ds100), check: function (u, d, log) {
            var target = isM505 ? ctx.distress.m505 : ctx.distress.ds100;
            return (d || u).distressNature === target || hasDscTx(log, u.mmsi, 'distress', function (m) { return m.nature === target; });
          }},
          { id: 'dsc_tx', label: 'DSC-Notalarm auf CH 70 ausgelöst (DISTRESS 5 Sek.)', check: function (u, d, log) {
            return hasDscTx(log, u.mmsi, 'distress');
          }},
          { id: 'ack', label: 'DSC-Notquittierung von Bremen Rescue empfangen', check: function (u, d, log) {
            return hasDscType(log, 'distress_ack');
          }}
        ];
        return steps;
      },
      cueCard: function (ctx, isM505) {
        var modeName = isM505 ? 'DSC' : 'INT';
        return [
          '1. Gerät einschalten, Betriebsart ' + modeName + ' prüfen (ggf. [H/L]+[DIAL] bzw. [HI/LO]+[DIAL]).',
          '2. Position & UTC prüfen (falls "No Position"/"No Time": manuell eingeben).',
          '3. DSC-Menü → "Distress Setting" → Notfallart "' + ctx.distress.m505 + '" wählen.',
          '4. Rote Schutzkappe öffnen, [DISTRESS] 5 Sekunden gedrückt halten.',
          '5. Warten auf Quittierung (Distress ACK) durch Bremen Rescue; Alarmton mit [CLR] abstellen.'
        ];
      }
    },
    {
      id: 'P2a', group: 'Pflichtaufgaben (Satz A)', code: '2.a',
      title: 'Aussenden der Notmeldung',
      brief: function (ctx) {
        return 'Ihr DSC-Notalarm wurde soeben abgesetzt und quittiert. Setzen Sie nun die vollständige Notmeldung (MAYDAY) in englischer Sprache auf Kanal 16 mit voller Sendeleistung (25W) ab (' + ctx.distress.de + ', ' + ctx.own.pob + ' Personen an Bord).';
      },
      setup: function (env) {
        env.unit.setChannel('16');
        env.unit.highPower = true;
      },
      steps: function (ctx, isM505) {
        var modeName = isM505 ? 'DSC' : 'INT';
        return [
          { id: 'ch16', label: 'Notrufkanal 16 & Sendeleistung 25W eingestellt (' + modeName + ')', check: function (u) { return u.powerOn && isSeaDscBand(u) && u.channel === '16' && u.getEffectivePower() === '25W'; } },
          { id: 'ptt16', label: 'PTT auf CH 16 (25W) gedrückt und Notmeldung gesprochen', check: function (u, d, log) {
            return hasVoiceTx(log, u.id, '16', '25W');
          }}
        ];
      },
      cueCard: function (ctx) {
        return [
          'MAYDAY',
          'THIS IS ' + ctx.own.name + ' / ' + ctx.own.name + ' / ' + ctx.own.name + ',',
          'CALLSIGN ' + ctx.own.callsign + ', MMSI ' + ctx.own.mmsi + '.',
          'MAYDAY ' + ctx.own.name + '.',
          'MY POSITION IS ' + ctx.pos.m505Lat + ' ' + ctx.pos.m505Lon + ' (' + ctx.pos.label + ').',
          'I AM ' + ctx.distress.en.toUpperCase() + '.',
          ctx.own.pob + ' PERSONS ON BOARD.',
          'I REQUIRE IMMEDIATE ASSISTANCE.',
          'OVER.'
        ];
      },
      onVoiceTx: function (ctx, tx, bus) {
        if (tx.channel === '16') {
          bus.schedule(1400, function () {
            bus.addLog({
              kind: 'voice_rx',
              fromId: 'bremen',
              fromLabel: 'BREMEN RESCUE',
              channel: '16',
              summary: 'CH 16 Antwort: "MAYDAY ' + ctx.own.name + ', MMSI ' + ctx.own.mmsi +
                ', this is BREMEN RESCUE. RECEIVED MAYDAY. Rescue cruiser is proceeding to your position, ETA 25 minutes. Stand by on channel 16. OVER."'
            });
          });
        }
      }
    },
    {
      id: 'P3a', group: 'Pflichtaufgaben (Satz A)', code: '3.a',
      title: 'Beenden des Notverkehrs',
      brief: function (ctx) {
        return 'Der Seenotfall der "' + ctx.partner.name + '" (MMSI ' + ctx.partner.mmsi + ') ist beendet; Sie wurden als On-Scene Coordinator eingesetzt bzw. sollen als Küstenfunkstelle den Notverkehr auf Kanal 16 beenden (SEELONCE FEENEE).';
      },
      setup: function (env) {
        env.unit.setChannel('16');
      },
      steps: function (ctx, isM505) {
        var modeName = isM505 ? 'DSC' : 'INT';
        return [
          { id: 'ch16', label: 'Kanal 16 mit 25W im Modus ' + modeName + ' eingestellt', check: function (u) { return u.powerOn && isSeaDscBand(u) && u.channel === '16' && u.getEffectivePower() === '25W'; } },
          { id: 'ptt', label: 'Beendigung des Notverkehrs (SEELONCE FEENEE) auf CH 16 gesendet', check: function (u, d, log) { return hasVoiceTx(log, u.id, '16', '25W'); } }
        ];
      },
      cueCard: function (ctx) {
        return [
          'MAYDAY,',
          'ALL STATIONS, ALL STATIONS, ALL STATIONS.',
          'THIS IS ' + ctx.own.name + ', CALLSIGN ' + ctx.own.callsign + ', MMSI ' + ctx.own.mmsi + '.',
          'TIME ' + ctx.utcCompact + ' UTC.',
          ctx.partner.name + ' / MMSI ' + ctx.partner.mmsi + '.',
          'SEELONCE FEENEE.',
          'OUT.'
        ];
      }
    },
    {
      id: 'P4a', group: 'Pflichtaufgaben (Satz A)', code: '4.a',
      title: 'DSC-Controller editieren, Senden eines Dringlichkeitsanrufes und Abgabe der Dringlichkeitsmeldung',
      brief: function (ctx) {
        return 'Dringlichkeitsfall: ' + ctx.urgency.de + ' Editieren Sie einen DSC-Anruf an alle Funkstellen ("All Ships Call") mit Kategorie "Urgency" und senden Sie anschließend die Dringlichkeitsmeldung (PAN PAN) auf Kanal 16.';
      },
      setup: function (env) {
        env.unit.setChannel('72');
      },
      steps: function () {
        return [
          { id: 'dsc_urg', label: 'DSC All Ships Call (Kategorie: Urgency) auf CH 70 gesendet', check: function (u, d, log) {
            return hasDscTx(log, u.mmsi, 'all_ships', function (m) { return m.category === 'Urgency'; });
          }},
          { id: 'ch16', label: 'Automatischer/manueller Wechsel auf CH 16 (25W)', check: function (u) { return isSeaDscBand(u) && u.channel === '16' && u.getEffectivePower() === '25W'; } },
          { id: 'ptt', label: 'Dringlichkeitsmeldung (PAN PAN) auf CH 16 per Sprechfunk abgesetzt', check: function (u, d, log) { return hasVoiceTx(log, u.id, '16', '25W'); } }
        ];
      },
      cueCard: function (ctx) {
        return [
          '1. DSC: Menü → "All Ships Call" → "Urgency" → Aussenden (CH 16 wird automatisch eingestellt).',
          '2. Sprechfunk auf CH 16 (25W):',
          'PAN PAN, PAN PAN, PAN PAN.',
          'ALL STATIONS, ALL STATIONS, ALL STATIONS.',
          'THIS IS ' + ctx.own.name + ' / ' + ctx.own.name + ' / ' + ctx.own.name + ', CALLSIGN ' + ctx.own.callsign + ', MMSI ' + ctx.own.mmsi + '.',
          'MY POSITION IS ' + ctx.pos.m505Lat + ' ' + ctx.pos.m505Lon + '.',
          ctx.urgency.en.toUpperCase(),
          'OVER.'
        ];
      },
      onVoiceTx: function (ctx, tx, bus) {
        if (tx.channel === '16') {
          bus.schedule(1400, function () {
            bus.addLog({
              kind: 'voice_rx', fromId: 'bremen', fromLabel: 'BREMEN RESCUE', channel: '16',
              summary: 'CH 16 Antwort: "PAN PAN ' + ctx.own.name + ', this is BREMEN RESCUE, received your urgency message. Stand by on channel 16."'
            });
          });
        }
      }
    },

    // --- PFLICHTAUFGABEN SATZ B ---
    {
      id: 'P1b', group: 'Pflichtaufgaben (Satz B)', code: '1.b',
      title: 'Speicherabfrage und Bestätigung des Empfangs eines DSC-Notalarms',
      brief: function (ctx) {
        return 'Auf Ihrem Gerät ist ein fremder DSC-Notalarm eingegangen. Lesen Sie den eingegangenen Notalarm aus dem DSC-Speicher ("Received Calls" → "Distress") ab, notieren Sie MMSI/Position/Notfallart und bestätigen Sie den Empfang per Sprechfunk auf Kanal 16 (falls keine Küstenfunkstelle antwortet).';
      },
      setup: function (env) {
        env.injectIncomingDistress();
      },
      steps: function () {
        return [
          { id: 'silence', label: 'Alarmton mit [CLR] quittiert / abgestellt', check: function (u, d) {
            var active = SRCEmu.Audio.getActiveAlarm();
            return !active || active.stationId !== u.id;
          }},
          { id: 'read_mem', label: 'Notalarm im DSC-Empfangsspeicher geöffnet & gelesen', check: function (u, d) {
            var list = (d || u).receivedDistress || [];
            return list.length > 0 && !list[0].unread;
          }},
          { id: 'ch16_ack', label: 'Empfang auf CH 16 (25W) per Sprechfunk bestätigt ("RECEIVED MAYDAY")', check: function (u, d, log) {
            return hasVoiceTx(log, u.id, '16', '25W');
          }}
        ];
      },
      cueCard: function (ctx) {
        return [
          '1. Alarmton mit [CLR] abstellen.',
          '2. DSC-Menü → "Received Calls" → "Distress" → oberste Meldung öffnen & lesen.',
          '3. Hinweis: Eine Seefunkstelle sendet bei UKW-Distress normalerweise KEINE DSC-Distress-ACK (das macht die Küstenfunkstelle!), sondern bestätigt nach Abwarten per Sprechfunk auf CH 16:',
          'MAYDAY,',
          ctx.partner.name + ' (oder MMSI ' + ctx.partner.mmsi + '), ' + ctx.partner.name + ', ' + ctx.partner.name + ',',
          'THIS IS ' + ctx.own.name + ', ' + ctx.own.name + ', ' + ctx.own.name + ', CALLSIGN ' + ctx.own.callsign + ', MMSI ' + ctx.own.mmsi + '.',
          'RECEIVED MAYDAY.',
          'PROCEEDING TO YOUR POSITION / STANDING BY ON CHANNEL 16. OVER.'
        ];
      }
    },
    {
      id: 'P2b', group: 'Pflichtaufgaben (Satz B)', code: '2.b',
      title: 'Weiterleitung eines Notalarms bzw. einer Notmeldung per Sprechfunk (Distress Relay)',
      brief: function (ctx) {
        return 'Sie haben den Notalarm der "' + ctx.partner.name + '" (MMSI ' + ctx.partner.mmsi + ', Position ' + ctx.pos.m505Lat + ' ' + ctx.pos.m505Lon + ', ' + ctx.distress.de + ') empfangen. Auch nach 5 Minuten hat keine Küstenfunkstelle geantwortet. Leiten Sie die Notmeldung per Sprechfunk (MAYDAY RELAY) an Bremen Rescue / alle Funkstellen auf Kanal 16 weiter.';
      },
      setup: function (env) {
        env.bus.bremenAutoAck = false;
        env.injectIncomingDistress();
      },
      steps: function () {
        return [
          { id: 'read', label: 'Notruf-Daten im Speicher geprüft', check: function (u, d) {
            var list = (d || u).receivedDistress || [];
            return list.length > 0 && !list[0].unread;
          }},
          { id: 'ch16', label: 'CH 16 mit 25W im Seefunk-/DSC-Modus eingestellt', check: function (u) { return u.channel === '16' && isSeaDscBand(u) && u.getEffectivePower() === '25W'; } },
          { id: 'ptt', label: 'MAYDAY RELAY auf CH 16 (25W) ausgesendet', check: function (u, d, log) { return hasVoiceTx(log, u.id, '16', '25W'); } }
        ];
      },
      cueCard: function (ctx) {
        return [
          'MAYDAY RELAY, MAYDAY RELAY, MAYDAY RELAY.',
          'BREMEN RESCUE (oder ALL STATIONS) x3.',
          'THIS IS ' + ctx.own.name + ', ' + ctx.own.name + ', ' + ctx.own.name + ', CALLSIGN ' + ctx.own.callsign + ', MMSI ' + ctx.own.mmsi + '.',
          'FOLLOWING RECEIVED FROM ' + ctx.partner.name + ', MMSI ' + ctx.partner.mmsi + ' AT ' + ctx.utcCompact + ' UTC:',
          'POSITION ' + ctx.pos.m505Lat + ' ' + ctx.pos.m505Lon + '.',
          ctx.distress.en.toUpperCase() + '.',
          'NO ACKNOWLEDGEMENT RECEIVED FROM COAST STATION. OVER.'
        ];
      },
      onVoiceTx: function (ctx, tx, bus) {
        if (tx.channel === '16') {
          bus.schedule(1500, function () {
            bus.addLog({
              kind: 'voice_rx', fromId: 'bremen', fromLabel: 'BREMEN RESCUE', channel: '16',
              summary: 'CH 16 Antwort: "' + ctx.own.name + ', this is BREMEN RESCUE. RECEIVED MAYDAY RELAY for ' + ctx.partner.name + '. SAR units alerted. Thank you, OUT."'
            });
          });
        }
      }
    },
    {
      id: 'P3b', group: 'Pflichtaufgaben (Satz B)', code: '3.b',
      title: 'Aufhebung eines Fehlalarms',
      brief: function (ctx) {
        return 'Versehentlich wurde ein DSC-Notalarm ausgelöst! Das Gerät wartet noch auf Quittierung (automatische Wiederholung läuft). Brechen Sie die Aussendung am DSC-Controller korrekt ab und heben Sie den Fehlalarm umgehend per Sprechfunk auf Kanal 16 auf.';
      },
      setup: function (env) {
        env.bus.bremenAutoAck = false;
        env.stageFalseDistressWait();
      },
      steps: function () {
        return [
          { id: 'cancel_dsc', label: 'Automatische DSC-Wiederholung mit [CLR] abgebrochen (Self-Cancel)', check: function (u, d, log) {
            return !(d || u).waitDistressAck && hasDscTx(log, u.mmsi, 'distress_cancel');
          }},
          { id: 'ch16', label: 'CH 16 (25W) eingestellt', check: function (u) { return u.channel === '16' && u.getEffectivePower() === '25W'; } },
          { id: 'ptt', label: 'Fehlalarm auf CH 16 per Sprechfunk widerrufen ("Cancel distress alert")', check: function (u, d, log) {
            return hasVoiceTx(log, u.id, '16', '25W');
          }}
        ];
      },
      cueCard: function (ctx) {
        return [
          '1. Am DSC-Controller [CLR] drücken, um die Rufwiederholung abzubrechen (sendet Self-Cancel).',
          '2. Sicherstellen: CH 16 / 25W, dann Sprechfunkmeldung:',
          'ALL STATIONS, ALL STATIONS, ALL STATIONS.',
          'THIS IS ' + ctx.own.name + ', ' + ctx.own.name + ', ' + ctx.own.name + ', CALLSIGN ' + ctx.own.callsign + ', MMSI ' + ctx.own.mmsi + '.',
          'POSITION ' + ctx.pos.m505Lat + ' ' + ctx.pos.m505Lon + '.',
          'CANCEL MY DISTRESS ALERT OF ' + ctx.utcCompact + ' UTC.',
          'MASTER ' + ctx.own.name + '. OUT.'
        ];
      },
      onVoiceTx: function (ctx, tx, bus) {
        if (tx.channel === '16') {
          bus.schedule(1200, function () {
            bus.addLog({
              kind: 'voice_rx', fromId: 'bremen', fromLabel: 'BREMEN RESCUE', channel: '16',
              summary: 'CH 16 Antwort: "' + ctx.own.name + ', this is BREMEN RESCUE. Roger your distress cancellation, good watch, OUT."'
            });
          });
        }
      }
    },
    {
      id: 'P4b', group: 'Pflichtaufgaben (Satz B)', code: '4.b',
      title: 'DSC-Controller editieren, Senden eines Sicherheitsanrufs und Abgabe der Sicherheitsmeldung',
      brief: function (ctx) {
        return 'Sicherheitsmeldung: ' + ctx.safety.de + ' Editieren Sie einen DSC-Anruf an alle Funkstellen ("All Ships Call") mit Kategorie "Safety", und geben Sie anschließend die Sicherheitsmeldung (SÉCURITÉ) auf Kanal 16 (bzw. Arbeitskanal) ab.';
      },
      setup: function (env) {
        env.unit.setChannel('12');
      },
      steps: function () {
        return [
          { id: 'dsc_saf', label: 'DSC All Ships Call (Kategorie: Safety) auf CH 70 gesendet', check: function (u, d, log) {
            return hasDscTx(log, u.mmsi, 'all_ships', function (m) { return m.category === 'Safety'; });
          }},
          { id: 'ch16', label: 'CH 16 (25W) eingestellt und SÉCURITÉ-Meldung per PTT gesendet', check: function (u, d, log) {
            return hasVoiceTx(log, u.id, '16', '25W');
          }}
        ];
      },
      cueCard: function (ctx) {
        return [
          '1. DSC: Menü → "All Ships Call" → Kategorie "Safety" → Aussenden.',
          '2. Auf CH 16 (Ankündigung / Meldung):',
          'SÉCURITÉ, SÉCURITÉ, SÉCURITÉ.',
          'ALL STATIONS, ALL STATIONS, ALL STATIONS.',
          'THIS IS ' + ctx.own.name + ', ' + ctx.own.name + ', ' + ctx.own.name + ', CALLSIGN ' + ctx.own.callsign + ', MMSI ' + ctx.own.mmsi + '.',
          'POSITION ' + ctx.pos.m505Lat + ' ' + ctx.pos.m505Lon + '.',
          ctx.safety.en.toUpperCase(),
          'OUT.'
        ];
      }
    },

    // --- 11 SONSTIGE FERTIGKEITEN ---
    {
      id: 'SF1', group: 'Sonstige Fertigkeiten (1–11)', code: 'SF 1',
      title: 'DSC-Speicherabfrage und Empfangsbestätigung',
      brief: function () {
        return 'Rufen Sie eine im DSC-Controller gespeicherte Not- oder Anrufmeldung aus dem Speicher ("Received Calls") auf und senden Sie eine Empfangsbestätigung (Routine Individual ACK bei Individualanruf bzw. Sprechfunkbestätigung bei Notalarm).';
      },
      setup: function (env) {
        env.injectIncomingIndividual('08');
      },
      steps: function () {
        return [
          { id: 'silence', label: 'Alarmton mit [CLR] gestoppt', check: function (u) { var a = SRCEmu.Audio.getActiveAlarm(); return !a || a.stationId !== u.id; } },
          { id: 'ack', label: 'Individual ACK ("Able to comply") über DSC gesendet', check: function (u, d, log) { return hasDscTx(log, u.mmsi, 'individual_ack'); } },
          { id: 'ch', label: 'Arbeitskanal CH 08 eingestellt', check: function (u) { return u.channel === '08'; } }
        ];
      },
      cueCard: function () {
        return [
          '1. Alarmton mit [CLR] stoppen.',
          '2. Bei angezeigtem Individualanruf [ENT] drücken → "Able to comply" wählen → [ENT] senden (oder über Menü → Individual ACK).',
          '3. Prüfen, dass Arbeitskanal (CH 08) automatisch übernommen wurde.'
        ];
      }
    },
    {
      id: 'SF2', group: 'Sonstige Fertigkeiten (1–11)', code: 'SF 2',
      title: 'Abwicklung des Notverkehrs',
      brief: function (ctx) {
        return 'Die Seenotmeldung der "' + ctx.partner.name + '" läuft auf CH 16. Übernehmen Sie eine Rückfrage / Hilfeleistungszusage im laufenden Notverkehr auf Kanal 16 (25W).';
      },
      setup: function (env) {
        env.injectIncomingDistress();
      },
      steps: function () {
        return [
          { id: 'ch16', label: 'Auf CH 16 mit 25W geschaltet', check: function (u) { return u.channel === '16' && u.getEffectivePower() === '25W'; } },
          { id: 'ptt', label: 'Sprechfunkbeitrag zum Notverkehr auf CH 16 gesendet', check: function (u, d, log) { return hasVoiceTx(log, u.id, '16', '25W'); } }
        ];
      },
      cueCard: function (ctx) {
        return [
          'MAYDAY,',
          ctx.partner.name + ' (x3),',
          'THIS IS ' + ctx.own.name + ' (x3), CALLSIGN ' + ctx.own.callsign + ', MMSI ' + ctx.own.mmsi + '.',
          'RECEIVED MAYDAY. MY POSITION IS 4 MILES SOUTH OF YOUR POSITION, SPEED 7 KNOTS, ETA 35 MINUTES. OVER.'
        ];
      }
    },
    {
      id: 'SF3', group: 'Sonstige Fertigkeiten (1–11)', code: 'SF 3',
      title: 'Funkstille gebieten',
      brief: function () {
        return 'Während eines Notverkehrs stört eine andere Station auf Kanal 16. Gebieten Sie als notleitende Funkstelle (oder beteiligte Station) sofortige Funkstille auf Kanal 16 ("SEELONCE MAYDAY").';
      },
      setup: function (env) {
        env.unit.setChannel('16');
      },
      steps: function () {
        return [
          { id: 'ch16', label: 'CH 16 (25W) aktiv', check: function (u) { return u.channel === '16' && u.getEffectivePower() === '25W'; } },
          { id: 'ptt', label: 'SEELONCE MAYDAY auf CH 16 gesendet', check: function (u, d, log) { return hasVoiceTx(log, u.id, '16', '25W'); } }
        ];
      },
      cueCard: function (ctx) {
        return [
          'ALL STATIONS (oder Rufname der störenden Station),',
          'THIS IS ' + ctx.own.name + ', CALLSIGN ' + ctx.own.callsign + '.',
          'SEELONCE MAYDAY.',
          'OUT.'
        ];
      }
    },
    {
      id: 'SF4', group: 'Sonstige Fertigkeiten (1–11)', code: 'SF 4',
      title: 'Abwicklung des Funkverkehrs vor Ort',
      brief: function (ctx) {
        return 'Stellen Sie für den Funkverkehr vor Ort (On-Scene Communications) mit dem Seenotkreuzer bzw. "' + ctx.partner.name + '" den Arbeitskanal 06 (oder CH 16/72 gemäß Anweisung OSC) mit passender Sendeleistung ein und melden Sie Ihre Ankunft vor Ort.';
      },
      setup: function (env) {
        env.unit.setChannel('16');
      },
      steps: function () {
        return [
          { id: 'ch06', label: 'Auf CH 06 (On-Scene / Safety Simplex) gewechselt', check: function (u) { return u.channel === '06' && isSeaDscBand(u); } },
          { id: 'ptt', label: 'On-Scene-Meldung per PTT auf CH 06 gesendet', check: function (u, d, log) { return hasVoiceTx(log, u.id, '06'); } }
        ];
      },
      cueCard: function (ctx) {
        return [
          '1. Kanalwahlschalter auf CH 06 drehen (ggf. Leistung nach Bedarf 1W/25W).',
          '2. Sprechfunk:',
          'BREMEN RESCUE / ' + ctx.partner.name + ', THIS IS ' + ctx.own.name + '.',
          'ON SCENE AT ' + ctx.pos.m505Lat + ' ' + ctx.pos.m505Lon + ', READY FOR SEARCH PATTERN. OVER.'
        ];
      }
    },
    {
      id: 'SF5', group: 'Sonstige Fertigkeiten (1–11)', code: 'SF 5',
      title: 'Aufhebung einer Dringlichkeitsmeldung',
      brief: function (ctx) {
        return 'Ihre zuvor abgesetzte Dringlichkeitsmeldung (PAN PAN) hat sich erledigt (' + ctx.partner.name + ' hat Hilfe erhalten / Gefahr beseitigt). Heben Sie die Dringlichkeitsmeldung an alle Funkstellen auf Kanal 16 auf.';
      },
      setup: function (env) {
        env.unit.setChannel('16');
      },
      steps: function () {
        return [
          { id: 'ch16', label: 'CH 16 (25W) eingestellt', check: function (u) { return u.channel === '16' && u.getEffectivePower() === '25W'; } },
          { id: 'ptt', label: 'Aufhebung der Dringlichkeitsmeldung auf CH 16 gesendet', check: function (u, d, log) { return hasVoiceTx(log, u.id, '16', '25W'); } }
        ];
      },
      cueCard: function (ctx) {
        return [
          'PAN PAN,',
          'ALL STATIONS, ALL STATIONS, ALL STATIONS.',
          'THIS IS ' + ctx.own.name + ', ' + ctx.own.name + ', ' + ctx.own.name + ', CALLSIGN ' + ctx.own.callsign + ', MMSI ' + ctx.own.mmsi + '.',
          'PLEASE CANCEL MY URGENCY MESSAGE OF ' + ctx.utcCompact + ' UTC.',
          'ASSISTANCE NO LONGER REQUIRED.',
          'OUT.'
        ];
      }
    },
    {
      id: 'SF6', group: 'Sonstige Fertigkeiten (1–11)', code: 'SF 6',
      title: 'DSC-Controller editieren und Senden eines Routineanrufes an eine Seefunkstelle',
      brief: function (ctx) {
        return 'Rufen Sie das Schiff "' + ctx.partner.name + '" (MMSI ' + ctx.partner.mmsi + ') mittels DSC-Einzelanruf (Individual Call, Routine) auf Arbeitskanal 72 an.';
      },
      setup: function (env) {
        env.unit.setChannel('16');
        env.bus.partnerAutoReply = true;
      },
      steps: function (ctx) {
        return [
          { id: 'indv', label: 'DSC Individual Call (Routine) an ' + ctx.partner.mmsi + ' mit Arbeitskanal CH 72 gesendet', check: function (u, d, log) {
            return hasDscTx(log, u.mmsi, 'individual', function (m) {
              return m.toMmsi === ctx.partner.mmsi && m.category === 'Routine' && m.trafficCh === '72';
            });
          }}
        ];
      },
      cueCard: function (ctx) {
        return [
          '1. DSC-Menü → "Individual Call".',
          '2. "Manual Input" (oder Adressbuch) → MMSI ' + ctx.partner.mmsi + ' eingeben.',
          '3. Kategorie "Routine" wählen → Arbeitskanal "72" wählen → Bestätigen & Senden.',
          'Tipp: Die Gegenstelle "' + ctx.partner.name + '" bestätigt automatisch per DSC (Able to comply) und Ihr Gerät schaltet auf CH 72 um.'
        ];
      }
    },
    {
      id: 'SF7', group: 'Sonstige Fertigkeiten (1–11)', code: 'SF 7',
      title: 'Kanalwechsel',
      brief: function () {
        return 'Führen Sie verschiedene Kanalwechsel durch: Schalten Sie auf einen Arbeitskanal (z. B. CH 72), reduzieren Sie auf Low Power (1W) für Nahbereich, prüfen Sie den Anrufkanal (CALL) und kehren Sie direkt auf Kanal 16 (25W) zurück.';
      },
      setup: function (env) {
        env.unit.setChannel('16');
      },
      steps: function (ctx, isM505, milestones) {
        return [
          { id: 'work_1w', label: 'Arbeitskanal (nicht CH 16/70) mit 1W eingestellt', check: function (u) {
            return !!(milestones && milestones.sf7_work1w) || (!u.workingHighPower && u.workingChannel && u.workingChannel !== '16' && u.workingChannel !== '70');
          }},
          { id: 'call_ch', label: 'Anrufkanal (CALL) aufgerufen ([16•C] 1 Sek. / [CALL])', check: function (u) {
            return !!(milestones && milestones.sf7_call) || !!u.isCallChannel;
          }},
          { id: 'back16', label: 'Mit [16•C] / [16] direkt zurück auf CH 16 (25W) geschaltet', check: function (u) {
            var hadWork = !!(milestones && milestones.sf7_work1w) || (!u.workingHighPower && u.workingChannel && u.workingChannel !== '16' && u.workingChannel !== '70');
            return hadWork && u.channel === '16' && !u.isCallChannel && u.getEffectivePower() === '25W' && isSeaDscBand(u);
          }}
        ];
      },
      cueCard: function () {
        return [
          '1. Drehregler drehen → z. B. CH 72 einstellen.',
          '2. [H/L] bzw. [HI/LO] drücken → Anzeige wechselt auf "1W".',
          '3. Anrufkanal prüfen: [16•C] 1 Sek. (M505) bzw. [CALL] (M503) drücken → "CALL".',
          '4. [16•C] bzw. [16] kurz drücken → springt sofort auf CH 16 ("25W").'
        ];
      }
    },
    {
      id: 'SF8', group: 'Sonstige Fertigkeiten (1–11)', code: 'SF 8',
      title: 'Abwicklung des Routinefunkverkehrs mit einer Seefunkstelle',
      brief: function (ctx) {
        return 'Sie haben Verbindung mit "' + ctx.partner.name + '" auf Arbeitskanal 72 (1W/25W). Führen Sie das Routinegespräch auf CH 72 durch und beenden Sie es ordnungsgemäß.';
      },
      setup: function (env) {
        env.unit.setChannel('72');
      },
      steps: function (ctx, isM505) {
        var modeName = isM505 ? 'DSC' : 'INT';
        return [
          { id: 'ch72', label: 'Arbeitskanal CH 72 (' + modeName + ') eingestellt', check: function (u) { return u.channel === '72' && isSeaDscBand(u); } },
          { id: 'ptt72', label: 'Routinegespräch per PTT auf CH 72 geführt', check: function (u, d, log) { return hasVoiceTx(log, u.id, '72'); } }
        ];
      },
      cueCard: function (ctx) {
        return [
          ctx.partner.name + ', THIS IS ' + ctx.own.name + '.',
          '(Nachricht / Frage z. B. Wetter / Liegeplatz). OVER.',
          'Abschluss: ' + ctx.partner.name + ', THIS IS ' + ctx.own.name + ', THANK YOU, OUT.'
        ];
      },
      onVoiceTx: function (ctx, tx, bus) {
        if (tx.channel === '72') {
          bus.schedule(1100, function () {
            bus.addLog({
              kind: 'voice_rx', fromId: 'partner', fromLabel: ctx.partner.name, channel: '72',
              summary: 'CH 72 Antwort: "' + ctx.own.name + ', this is ' + ctx.partner.name + ', loud and clear, thanks for the call, OUT."'
            });
          });
        }
      }
    },
    {
      id: 'SF9', group: 'Sonstige Fertigkeiten (1–11)', code: 'SF 9',
      title: 'DSC-Controller editieren und Senden eines Routineanrufes an eine Küstenfunkstelle',
      brief: function () {
        return 'Rufen Sie die Küstenfunkstelle KIEL RADIO (MMSI 002114200) per DSC-Individualanruf (Routine) an und warten Sie auf die automatische Kanalzuweisung durch die Küstenfunkstelle.';
      },
      setup: function (env) {
        env.unit.setChannel('16');
      },
      steps: function () {
        return [
          { id: 'call_coast', label: 'DSC Individual Call an KIEL RADIO (002114200) gesendet', check: function (u, d, log) {
            return hasDscTx(log, u.mmsi, 'individual', function (m) { return m.toMmsi === '002114200'; });
          }},
          { id: 'ack_coast', label: 'Zuweisung (CH 24) von KIEL RADIO per DSC ACK empfangen', check: function (u, d, log) {
            return hasDscType(log, 'individual_ack', function (m) { return m.fromMmsi === '002114200'; });
          }}
        ];
      },
      cueCard: function () {
        return [
          '1. DSC-Menü → "Individual Call" → KIEL RADIO (002114200) wählen.',
          '2. Bei Küstenfunkstellen bestimmt die Küstenfunkstelle den Arbeitskanal!',
          '3. Nach Empfang der DSC-Quittung schaltet das Gerät automatisch auf den zugewiesenen Arbeitskanal (CH 24, Duplex).'
        ];
      }
    },
    {
      id: 'SF10', group: 'Sonstige Fertigkeiten (1–11)', code: 'SF 10',
      title: 'Abwicklung des Routinefunkverkehrs mit einer Küstenfunkstelle',
      brief: function () {
        return 'KIEL RADIO hat Ihnen Arbeitskanal 24 (Duplex) zugewiesen. Melden Sie sich auf CH 24 bei KIEL RADIO, fordern Sie ein Gespräch / einen Wetterbericht an und beenden Sie den Funkverkehr.';
      },
      setup: function (env) {
        env.unit.setChannel('24');
      },
      steps: function () {
        return [
          { id: 'ch24', label: 'Zugewiesener Duplex-Arbeitskanal CH 24 aktiv', check: function (u) { return u.channel === '24' && isSeaDscBand(u); } },
          { id: 'ptt24', label: 'Anruf / Gespräch auf CH 24 per PTT durchgeführt', check: function (u, d, log) { return hasVoiceTx(log, u.id, '24'); } }
        ];
      },
      cueCard: function (ctx) {
        return [
          'KIEL RADIO, THIS IS ' + ctx.own.name + ', CALLSIGN ' + ctx.own.callsign + ', MMSI ' + ctx.own.mmsi + ', ON CHANNEL 24.',
          'REQUEST WEATHER FORECAST FOR GERMAN BIGHT (oder Telefonvermittlung). OVER.'
        ];
      },
      onVoiceTx: function (ctx, tx, bus) {
        if (tx.channel === '24') {
          bus.schedule(1200, function () {
            bus.addLog({
              kind: 'voice_rx', fromId: 'coast2', fromLabel: 'KIEL RADIO', channel: '24',
              summary: 'CH 24 Antwort: "' + ctx.own.name + ', this is KIEL RADIO, roger, forecast German Bight: SW 5, moderate sea. Thank you, OUT."'
            });
          });
        }
      }
    },
    {
      id: 'SF11', group: 'Sonstige Fertigkeiten (1–11)', code: 'SF 11',
      title: 'Einstellen des DSC-Controllers',
      brief: function (ctx) {
        return 'Das Gerät wurde vom Prüfer verstellt (kein GPS-Signal, Zeitverschiebung auf Lokalzeit und falscher Betriebsmodus ohne DSC). Prüfen Sie die eigene MMSI, stellen Sie auf DSC (M505) bzw. INT (M503) und UTC (Offset 00:00) um, geben Sie Position (' + ctx.pos.m505Lat + ' ' + ctx.pos.m505Lon + ') & UTC-Zeit manuell ein und speichern Sie "' + ctx.partner.name + '" (' + ctx.partner.mmsi + ') im Adressbuch.';
      },
      setup: function (env) {
        env.setGps(false);
        env.setOffset('+02:00');
        env.unit.band = env.unit.id === 'm505' && env.variant % 2 === 0 ? 'INT' : 'ATIS';
      },
      steps: function (ctx, isM505) {
        var targetMode = isM505 ? 'DSC' : 'INT';
        return [
          { id: 'int', label: 'Betriebsmodus auf ' + targetMode + ' umgestellt', check: function (u) { return u.powerOn && isSeaDscBand(u); } },
          { id: 'utc', label: 'Zeitverschiebung (Offset Time) auf UTC 00:00 zurückgesetzt', check: function (u, d) { return (d || u).offsetTime === '00:00'; } },
          { id: 'pos', label: 'Position & UTC-Zeit manuell im DSC-Controller eingegeben', check: function (u, d) {
            var target = d || u;
            return !!target.manualPos && !!target.manualUtc;
          }},
          { id: 'addr', label: 'Empfänger-MMSI im Adressbuch gespeichert', check: function (u, d) {
            var book = (d || u).addressBook || [];
            return book.some(function (a) { return a.mmsi === ctx.partner.mmsi; }) || book.length >= 3;
          }}
        ];
      },
      cueCard: function (ctx, isM505) {
        var targetMode = isM505 ? 'DSC' : 'INT';
        return [
          '1. Modus: [H/L]+[DIAL] bzw. [HI/LO]+[DIAL] → "' + targetMode + '".',
          '2. Set-up → "Offset Time" → 00:00 (damit wieder "UTC" statt "Local" erscheint).',
          '3. Position & UTC eingeben: M505 [MENU] → "Position Input" / DS-100 [CALL] → "Entry position/time".',
          '4. MMSI-Check & Adressbuch: Set-up → "MMSI Check" und "Add:INDV ID" / "Add an address ID".'
        ];
      }
    }
  ];

  function expectedSeaBand(u) {
    return u && u.id === 'm505' ? 'DSC' : 'INT';
  }

  function isSeaDscBand(u) {
    return !!(u && u.band === expectedSeaBand(u));
  }

  function hasDscTx(log, fromMmsi, type, pred) {
    for (var i = 0; i < log.length; i++) {
      var e = log[i];
      if (e.kind === 'dsc' && e.dsc && e.dsc.fromMmsi === fromMmsi && e.dsc.type === type) {
        if (!pred || pred(e.dsc)) return true;
      }
    }
    return false;
  }

  function hasDscType(log, type, pred) {
    for (var i = 0; i < log.length; i++) {
      var e = log[i];
      if (e.kind === 'dsc' && e.dsc && e.dsc.type === type) {
        if (!pred || pred(e.dsc)) return true;
      }
    }
    return false;
  }

  function hasVoiceTx(log, fromId, channel, power) {
    for (var i = 0; i < log.length; i++) {
      var e = log[i];
      if (e.kind === 'voice_tx' && e.fromId === fromId) {
        if (channel && e.channel !== channel) continue;
        if (power && e.power !== power) continue;
        return true;
      }
    }
    return false;
  }

  function ScenarioEngine(bus, m505, m503, ds100) {
    this.bus = bus;
    this.m505 = m505;
    this.m503 = m503;
    this.ds100 = ds100;
    this.candidateStation = 'm505'; // 'm505' | 'm503'
    this.mode = 'training'; // 'training' | 'exam'
    this.activeTask = null;
    this.variant = 0;
    this.context = null;
    this.activeMisconfigs = [];
    this.milestones = {};
    this.examEvaluated = false;
  }

  ScenarioEngine.prototype.getUnitPair = function (stationId) {
    var id = stationId || this.candidateStation;
    if (id === 'm503') {
      return { unit: this.m503, dsc: this.ds100 };
    }
    return { unit: this.m505, dsc: this.m505 };
  };

  ScenarioEngine.prototype.buildContext = function (variantIdx) {
    var v = variantIdx || 0;
    var own = OWN_SHIPS[v % OWN_SHIPS.length];
    var partner = PARTNER_SHIPS[(v + 1) % PARTNER_SHIPS.length];
    var pos = POSITIONS[(v * 3 + 1) % POSITIONS.length];
    var distress = DISTRESS_CASES[(v * 2) % DISTRESS_CASES.length];
    var urgency = URGENCY_CASES[v % URGENCY_CASES.length];
    var safety = SAFETY_CASES[v % SAFETY_CASES.length];
    var d = new Date();
    var utcCompact = String(d.getUTCHours()).padStart(2, '0') + String(d.getUTCMinutes()).padStart(2, '0');
    return {
      own: own,
      partner: partner,
      pos: pos,
      distress: distress,
      urgency: urgency,
      safety: safety,
      utcCompact: utcCompact
    };
  };

  ScenarioEngine.prototype.startTask = function (taskId, variantIdx) {
    var def = null;
    for (var i = 0; i < TASK_DEFINITIONS.length; i++) {
      if (TASK_DEFINITIONS[i].id === taskId) { def = TASK_DEFINITIONS[i]; break; }
    }
    if (!def) return null;

    if (typeof variantIdx === 'number') {
      this.variant = variantIdx;
    }
    this.activeTask = def;
    this.examEvaluated = false;
    this.bus.clearTimers();
    this.bus.clearLog();
    this.m505.reset();
    this.m503.reset();
    this.activeMisconfigs = [];
    this.milestones = {};

    var ctx = this.buildContext(this.variant);
    this.context = ctx;

    // Assign context ship identities to candidate and partner units
    var pair = this.getUnitPair();
    var otherId = this.candidateStation === 'm505' ? 'm503' : 'm505';
    var otherPair = this.getUnitPair(otherId);

    pair.unit.mmsi = ctx.own.mmsi;
    pair.unit.stationName = ctx.own.name;
    pair.unit.callsign = ctx.own.callsign;
    otherPair.unit.mmsi = ctx.partner.mmsi;
    otherPair.unit.stationName = ctx.partner.name;
    otherPair.unit.callsign = ctx.partner.callsign;
    if (pair.dsc.addressBook) {
      if (def.id === 'SF11') {
        pair.dsc.addressBook = pair.dsc.addressBook.slice(0, 2);
      } else if (pair.dsc.addressBook.length >= 3) {
        pair.dsc.addressBook[2] = { mmsi: ctx.partner.mmsi, name: ctx.partner.name };
      }
    }

    if (this.candidateStation === 'm505') {
      this.m505.gpsLat = ctx.pos.m505Lat;
      this.m505.gpsLon = ctx.pos.m505Lon;
    } else {
      this.ds100.gpsLat = ctx.pos.dsLat;
      this.ds100.gpsLon = ctx.pos.dsLon;
    }

    var env = {
      variant: this.variant,
      bus: this.bus,
      unit: pair.unit,
      dsc: pair.dsc,
      setGps: function (on) {
        pair.dsc.gpsConnected = !!on;
        pair.dsc.gpsValid = !!on;
        if (!on) {
          pair.dsc.manualPos = null;
          pair.dsc.manualUtc = null;
        }
      },
      setOffset: function (off) {
        pair.dsc.offsetTime = off;
      },
      injectIncomingDistress: function () {
        var ptLat = pair.dsc === pair.unit ? ctx.pos.m505Lat : ctx.pos.dsLat;
        var ptLon = pair.dsc === pair.unit ? ctx.pos.m505Lon : ctx.pos.dsLon;
        var nature = pair.dsc === pair.unit ? ctx.distress.m505 : ctx.distress.ds100;
        setTimeout(function () {
          env.bus.sendDsc({
            fromId: 'distress_ship',
            fromMmsi: ctx.partner.mmsi,
            fromName: ctx.partner.name,
            toMmsi: 'ALL',
            type: 'distress',
            nature: nature,
            latStr: ptLat,
            lonStr: ptLon,
            posText: ptLat + ' ' + ptLon,
            utcText: ctx.utcCompact.slice(0, 2) + ':' + ctx.utcCompact.slice(2, 4)
          });
        }, 350);
      },
      injectIncomingIndividual: function (ch) {
        setTimeout(function () {
          env.bus.sendDsc({
            fromId: otherId,
            fromMmsi: ctx.partner.mmsi,
            fromName: ctx.partner.name,
            toMmsi: ctx.own.mmsi,
            toName: ctx.own.name,
            type: 'individual',
            category: 'Routine',
            trafficCh: ch || '08'
          });
        }, 350);
      },
      stageFalseDistressWait: function () {
        pair.unit.setChannel('16');
        pair.unit.highPower = true;
        pair.dsc.waitDistressAck = true;
        if (pair.dsc === pair.unit) {
          pair.unit.banner = null;
        } else {
          pair.dsc.screen = 'distress_wait';
        }
        env.bus.activeDistressHolders[ctx.own.mmsi] = {
          fromId: pair.unit.id,
          fromMmsi: ctx.own.mmsi,
          fromName: ctx.own.name,
          type: 'distress'
        };
      }
    };

    if (def.setup) {
      def.setup(env);
    }

    this.m505.notify();
    this.m503.notify();
    this.ds100.notify();
    return this.getTaskStatus();
  };

  ScenarioEngine.prototype.applyMisconfiguration = function (presetIds) {
    var pair = this.getUnitPair();
    var u = pair.unit;
    var d = pair.dsc;
    var list = presetIds;
    if (!list || list === 'random') {
      var pool = MISCONFIG_PRESETS.filter(function (p) { return p.id !== 'power_off'; });
      // Pick 2 or 3 distinct realistic examiner traps
      var shuffled = pool.slice().sort(function () { return Math.random() - 0.5; });
      list = shuffled.slice(0, 3).map(function (p) { return p.id; });
    }
    this.activeMisconfigs = list.slice();

    for (var i = 0; i < list.length; i++) {
      var id = list[i];
      if (id === 'atis') {
        u.band = 'ATIS';
      } else if (id === 'int_no_dsc') {
        u.band = u === this.m505 ? 'INT' : 'ATIS';
      } else if (id === 'low_power') {
        if (SRCEmu.Channels.isLowPowerOnly(u.channel, u.band) || u.channel === '70') {
          u.setChannel('16');
        }
        u.highPower = false;
        u.workingHighPower = false;
      } else if (id === 'wrong_ch70') {
        u.channel = '70';
      } else if (id === 'sql_open') {
        u.sql = 0;
      } else if (id === 'vol_zero') {
        u.vol = 0;
      } else if (id === 'no_gps') {
        d.gpsConnected = false;
        d.gpsValid = false;
        d.manualPos = null;
        d.manualUtc = null;
      } else if (id === 'stale_pos') {
        d.positionStale = true;
      } else if (id === 'local_time') {
        d.offsetTime = '+02:00';
      } else if (id === 'intercom') {
        u.intercomActive = true;
      } else if (id === 'dimmed') {
        if (u === this.m505) { u.backlight = 1; u.contrast = 1; }
        else { u.dimmer = 1; d.brightness = 1; d.contrast = 1; }
      } else if (id === 'power_off') {
        u.powerOn = false;
        if (d !== u) d.onRadioPower(false);
      }
    }
    u.notify();
    if (d !== u) d.notify();
    return this.activeMisconfigs;
  };

  ScenarioEngine.prototype.detectRemainingMisconfigs = function () {
    var pair = this.getUnitPair();
    var u = pair.unit;
    var d = pair.dsc;
    var issues = [];
    if (!u.powerOn) issues.push('Gerät ist noch ausgeschaltet');
    if (u.band === 'ATIS') issues.push('Binnenfunk-Modus (ATIS) aktiv — auf ' + expectedSeaBand(u) + ' umschalten!');
    if (u === this.m505 && u.band === 'INT') issues.push('Analoger INT-Modus (ohne DSC) aktiv — mit [H/L]+[DIAL] auf DSC umschalten!');
    if (u.channel === '70') issues.push('Kanal 70 (nur DSC!) eingestellt — Sprachkanal wählen');
    if (u.sql < 3) issues.push('Rauschsperre (SQL) zu weit offen — hochdrehen bis Rauschen stoppt');
    if (u.vol === 0) issues.push('Lautstärke (VOL) ist auf 0');
    if (u.intercomActive || u.hailerActive) issues.push('Intercom / Megafon blockiert Funkbetrieb');
    var pt = d.getPositionAndTime();
    if (!pt.hasPos || !pt.hasTime) issues.push('Keine Position oder UTC-Zeit vorhanden (manuell eingeben)');
    if (pt.stale) issues.push('Position veraltet (??) — aktualisieren');
    if (d.offsetTime && d.offsetTime !== '00:00') issues.push('Zeitverschiebung steht auf Local (' + d.offsetTime + ') statt UTC (00:00)');
    if (u.channel === '16' && !u.highPower) {
      issues.push('Sendeleistung auf Kanal 16 steht auf 1W (auf 25W umschalten!)');
    } else if (this.activeMisconfigs.indexOf('low_power') >= 0 && u.channel !== '70' && !SRCEmu.Channels.isLowPowerOnly(u.channel, u.band) && !u.highPower) {
      issues.push('Sendeleistung steht auf 1W (auf 25W prüfen)');
    }
    return issues;
  };

  ScenarioEngine.prototype.handleVoiceTxEvent = function (tx) {
    if (!this.activeTask || !this.context) return;
    var pair = this.getUnitPair();
    if (tx.fromId !== pair.unit.id) return;
    if (this.activeTask.onVoiceTx) {
      this.activeTask.onVoiceTx(this.context, tx, this.bus);
    }
  };

  ScenarioEngine.prototype.resetUnitsToStandard = function () {
    this.bus.clearTimers();
    SRCEmu.Audio.stopAlarm();
    this.m505.reset();
    this.m503.reset();
    this.activeMisconfigs = [];
    this.milestones = {};
    this.examEvaluated = false;

    if (this.context) {
      var pair = this.getUnitPair();
      var otherId = this.candidateStation === 'm505' ? 'm503' : 'm505';
      var otherPair = this.getUnitPair(otherId);
      pair.unit.mmsi = this.context.own.mmsi;
      pair.unit.stationName = this.context.own.name;
      pair.unit.callsign = this.context.own.callsign;
      otherPair.unit.mmsi = this.context.partner.mmsi;
      otherPair.unit.stationName = this.context.partner.name;
      otherPair.unit.callsign = this.context.partner.callsign;
      if (pair.dsc.addressBook) {
        if (this.activeTask && this.activeTask.id === 'SF11') {
          pair.dsc.addressBook = pair.dsc.addressBook.slice(0, 2);
        } else if (pair.dsc.addressBook.length >= 3) {
          pair.dsc.addressBook[2] = { mmsi: this.context.partner.mmsi, name: this.context.partner.name };
        }
      }
      if (this.candidateStation === 'm505') {
        this.m505.gpsLat = this.context.pos.m505Lat;
        this.m505.gpsLon = this.context.pos.m505Lon;
      } else {
        this.ds100.gpsLat = this.context.pos.dsLat;
        this.ds100.gpsLon = this.context.pos.dsLon;
      }
    }

    this.m505.notify();
    this.m503.notify();
    this.ds100.notify();
  };

  ScenarioEngine.prototype.toggleCandidateGps = function () {
    var pair = this.getUnitPair();
    var d = pair.dsc;
    d.gpsConnected = !d.gpsConnected;
    d.gpsValid = d.gpsConnected;
    if (d.gpsConnected) {
      d.positionStale = false;
    }
    pair.unit.notify();
    if (d !== pair.unit) d.notify();
    return d.gpsConnected;
  };

  ScenarioEngine.prototype.updateMilestones = function (u) {
    if (!this.activeTask || !u || !u.powerOn) return;
    if (isSeaDscBand(u) && u.channel !== '16' && u.channel !== '70' && u.getEffectivePower() === '1W') {
      this.milestones.sf7_work1w = true;
    }
    if (isSeaDscBand(u) && u.isCallChannel) {
      this.milestones.sf7_call = true;
    }
  };

  ScenarioEngine.prototype.getTaskStatus = function () {
    if (!this.activeTask || !this.context) return null;
    var pair = this.getUnitPair();
    this.updateMilestones(pair.unit);
    var isM505 = this.candidateStation === 'm505';
    var rawSteps = this.activeTask.steps(this.context, isM505, this.milestones);
    var log = this.bus.logEntries;
    var results = [];
    var allDone = true;
    for (var i = 0; i < rawSteps.length; i++) {
      var passed = false;
      try {
        passed = !!rawSteps[i].check(pair.unit, pair.dsc, log, this.milestones);
      } catch (e) { passed = false; }
      if (!passed) allDone = false;
      results.push({ id: rawSteps[i].id, label: rawSteps[i].label, done: passed });
    }
    var remainingTraps = this.detectRemainingMisconfigs();
    return {
      task: this.activeTask,
      context: this.context,
      brief: this.activeTask.brief(this.context),
      cueCard: this.activeTask.cueCard(this.context, isM505),
      steps: results,
      remainingTraps: remainingTraps,
      allPassed: allDone && remainingTraps.length === 0
    };
  };

  SRCEmu.TASK_DEFINITIONS = TASK_DEFINITIONS;
  SRCEmu.MISCONFIG_PRESETS = MISCONFIG_PRESETS;
  SRCEmu.ScenarioEngine = ScenarioEngine;
})(typeof window !== 'undefined' ? window : globalThis);
