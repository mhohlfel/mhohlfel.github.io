(function (global) {
  'use strict';
  var SRCEmu = (global.SRCEmu = global.SRCEmu || {});

  function savePref(k, v) {
    try { localStorage.setItem('srcemu_' + k, String(v)); } catch (e) { /* ignore */ }
  }
  function loadPref(k, fallback) {
    try {
      var v = localStorage.getItem('srcemu_' + k);
      return v === null ? fallback : v;
    } catch (e) { return fallback; }
  }

  function init() {
    var bus = new SRCEmu.RadioBus();
    var audio = SRCEmu.Audio;
    var m505 = new SRCEmu.ICM505(bus, audio);
    var m503 = new SRCEmu.ICM503(bus, audio);
    var ds100 = new SRCEmu.DS100(m503, bus, audio);
    var engine = new SRCEmu.ScenarioEngine(bus, m505, m503, ds100);

    var prefs = {
      scrollDir: loadPref('scrollDir', 'standard') === 'inverted' ? -1 : 1,
      m503View: loadPref('m503View', 'both')
    };

    var activeTab = 'task';
    var unreadLogCount = 0;

    // --- Inspector Tabs, Settings Popover, M503 View Zoom & Live Toast ---
    var tabsContainer = document.getElementById('inspector-tabs');
    var cueTabBtn = document.getElementById('tab-btn-cue');
    var unreadBadge = document.getElementById('log-unread-badge');

    function setActiveTab(tabName) {
      if (tabName === 'cue' && engine.mode === 'exam') tabName = 'task';
      activeTab = tabName;
      var btns = tabsContainer.querySelectorAll('[data-tab]');
      for (var i = 0; i < btns.length; i++) {
        btns[i].classList.toggle('active', btns[i].getAttribute('data-tab') === tabName);
      }
      var panes = document.querySelectorAll('.tab-pane[data-pane]');
      for (var j = 0; j < panes.length; j++) {
        panes[j].classList.toggle('active', panes[j].getAttribute('data-pane') === tabName);
      }
      if (tabName === 'log') {
        unreadLogCount = 0;
        syncUnreadBadge();
      }
    }

    function syncUnreadBadge() {
      if (!unreadBadge) return;
      unreadBadge.textContent = unreadLogCount > 9 ? '9+' : String(unreadLogCount);
      unreadBadge.classList.toggle('visible', unreadLogCount > 0 && activeTab !== 'log');
    }

    var tabButtons = tabsContainer.querySelectorAll('[data-tab]');
    for (var ti = 0; ti < tabButtons.length; ti++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          setActiveTab(btn.getAttribute('data-tab'));
        });
      })(tabButtons[ti]);
    }

    var m503Stage = document.getElementById('m503-unit-stage');
    var m503PairGrid = document.getElementById('m503-pair-grid');
    var m503ZoomGroup = document.getElementById('m503-zoom-group');
    function setM503View(view) {
      if (view !== 'both' && view !== 'ds100' && view !== 'm503') view = 'both';
      prefs.m503View = view;
      savePref('m503View', view);
      if (m503Stage) m503Stage.setAttribute('data-view', view);
      if (m503PairGrid) m503PairGrid.setAttribute('data-view', view);
      if (m503ZoomGroup) {
        var zBtns = m503ZoomGroup.querySelectorAll('[data-m503-view]');
        for (var zi = 0; zi < zBtns.length; zi++) {
          zBtns[zi].classList.toggle('active', zBtns[zi].getAttribute('data-m503-view') === view);
        }
      }
    }
    if (m503ZoomGroup) {
      var zoomBtns = m503ZoomGroup.querySelectorAll('[data-m503-view]');
      for (var z = 0; z < zoomBtns.length; z++) {
        (function (btn) {
          btn.addEventListener('click', function () {
            setM503View(btn.getAttribute('data-m503-view'));
          });
        })(zoomBtns[z]);
      }
    }
    setM503View(prefs.m503View);

    // Settings popover
    var settingsBtn = document.getElementById('btn-settings-toggle');
    var settingsPopover = document.getElementById('settings-popover');
    if (settingsBtn && settingsPopover) {
      settingsBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        settingsPopover.classList.toggle('open');
      });
      settingsPopover.addEventListener('click', function (e) { e.stopPropagation(); });
      document.addEventListener('click', function () { settingsPopover.classList.remove('open'); });
    }

    // Adaptive hint subtitle for Touch/iPad vs Mac Desktop
    var hintSub = document.getElementById('input-hint-sub');
    if (hintSub && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches) {
      hintSub.textContent = 'Multitouch: 2 Finger · Drehregler: Fingerkreis · PTT: Taste halten';
    }

    // --- Helper: Multi-Pointer button binding (true Multitouch chords + right-click fallback) ---
    function bindButton(id, handlers) {
      var el = document.getElementById(id);
      if (!el) return;
      var activePointerId = null;
      var downAt = 0;
      var timer1 = null;
      var timer3 = null;
      var fired1 = false;
      var fired3 = false;

      if (handlers.onRightClick) {
        el.addEventListener('contextmenu', function (e) {
          e.preventDefault();
          handlers.onRightClick(e);
        });
      }

      el.addEventListener('pointerdown', function (e) {
        if (e.button === 2) return; // right click handled via contextmenu
        if (activePointerId !== null) return;
        e.preventDefault();
        activePointerId = e.pointerId;
        downAt = Date.now();
        fired1 = false;
        fired3 = false;
        el.classList.add('pressed');
        try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }

        if (handlers.onDown) {
          handlers.onDown(e);
        }
        if (handlers.onHoldStart) {
          handlers.onHoldStart(e);
        }
        if (handlers.onHold1) {
          timer1 = setTimeout(function () {
            fired1 = true;
            handlers.onHold1();
          }, 900);
        }
        if (handlers.onHold3) {
          timer3 = setTimeout(function () {
            fired3 = true;
            handlers.onHold3();
          }, 2600);
        }
      });

      function endPress(cancelOnly, e) {
        if (e && activePointerId !== null && e.pointerId !== activePointerId) return;
        if (activePointerId === null) return;
        activePointerId = null;
        if (timer1) { clearTimeout(timer1); timer1 = null; }
        if (timer3) { clearTimeout(timer3); timer3 = null; }
        el.classList.remove('pressed');
        if (handlers.onHoldEnd) handlers.onHoldEnd(cancelOnly);
        if (handlers.onUp) handlers.onUp(cancelOnly);
        if (!cancelOnly && downAt > 0 && !fired1 && !fired3 && handlers.onClick) {
          handlers.onClick();
        }
        downAt = 0;
      }

      el.addEventListener('pointerup', function (e) {
        if (e.button === 2) return;
        endPress(false, e);
      });
      el.addEventListener('pointercancel', function (e) { endPress(true, e); });
    }

    // --- Helper: Rotary Knob (Scroll wheel + Pointer-isolated Angular drag for Multitouch) ---
    function bindRotary(wrapId, opts) {
      var wrap = document.getElementById(wrapId);
      if (!wrap) return;
      var wheelAcc = 0;

      wrap.addEventListener('wheel', function (e) {
        e.preventDefault();
        var raw = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
        wheelAcc += raw;
        if (Math.abs(wheelAcc) >= 18) {
          var dir = (wheelAcc < 0 ? 1 : -1) * prefs.scrollDir;
          wheelAcc = 0;
          opts.onStep(dir);
        }
      }, { passive: false });

      var dragPointerId = null;
      var lastAngle = 0;
      var accumAngle = 0;

      wrap.addEventListener('pointerdown', function (e) {
        if (e.button === 2) return;
        if (dragPointerId !== null) return;
        if (opts.centerEl && opts.centerEl.contains(e.target)) return;
        e.preventDefault();
        dragPointerId = e.pointerId;
        var rect = wrap.getBoundingClientRect();
        lastAngle = Math.atan2(e.clientY - (rect.top + rect.height / 2), e.clientX - (rect.left + rect.width / 2));
        accumAngle = 0;
        try { wrap.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      });

      wrap.addEventListener('pointermove', function (e) {
        if (dragPointerId === null || e.pointerId !== dragPointerId) return;
        var rect = wrap.getBoundingClientRect();
        var ang = Math.atan2(e.clientY - (rect.top + rect.height / 2), e.clientX - (rect.left + rect.width / 2));
        var diff = ang - lastAngle;
        if (diff > Math.PI) diff -= Math.PI * 2;
        if (diff < -Math.PI) diff += Math.PI * 2;
        lastAngle = ang;
        accumAngle += diff;
        if (Math.abs(accumAngle) >= 0.28) {
          var step = accumAngle > 0 ? 1 : -1;
          accumAngle = 0;
          opts.onStep(step);
        }
      });

      function stopDrag(e) {
        if (e && dragPointerId !== null && e.pointerId !== dragPointerId) return;
        dragPointerId = null;
      }
      wrap.addEventListener('pointerup', stopDrag);
      wrap.addEventListener('pointercancel', stopDrag);
    }

    // Prevent Safari pinch/double-tap zoom on radio panels during Multitouch
    var photoPanels = document.querySelectorAll('.photo-panel');
    for (var pp = 0; pp < photoPanels.length; pp++) {
      photoPanels[pp].addEventListener('gesturestart', function (e) { e.preventDefault(); });
      photoPanels[pp].addEventListener('dblclick', function (e) { e.preventDefault(); });
    }

    // --- Keyboard Shortcuts (Digits for DSC entry, Spacebar for PTT) ---

    // --- Bind IC-M505 Controls ---
    bindButton('m505-power', {
      onClick: function () { m505.pressPower(false); },
      onHold1: function () { m505.pressPower(true); }
    });
    bindButton('m505-hl', {
      onDown: function () { m505.downModifier('H/L'); },
      onUp: function (cancelled) { m505.upModifier('H/L', cancelled); },
      onRightClick: function () { m505.toggleLatchedKey('H/L'); }
    });
    bindButton('m505-scan', {
      onClick: function () { m505.pressScan('short'); },
      onHold1: function () { m505.pressScan('long1'); },
      onHold3: function () { m505.pressScan('long3'); }
    });
    bindButton('m505-dial', {
      onClick: function () { m505.pressDial(false); },
      onHold1: function () { m505.pressDial(true); }
    });
    var m505WasOff16c = false;
    bindButton('m505-16c', {
      onDown: function () {
        m505WasOff16c = !m505.powerOn;
        if (m505WasOff16c) m505.downModifier('16•C');
      },
      onUp: function (cancelled) {
        if (m505WasOff16c) {
          m505.upModifier('16•C', cancelled);
        }
      },
      onClick: function () {
        if (m505WasOff16c) { m505WasOff16c = false; return; }
        m505.press16C('short');
      },
      onHold1: function () {
        if (m505WasOff16c) return;
        m505.press16C('long1');
      },
      onHold3: function () {
        if (m505WasOff16c) return;
        m505.press16C('long3');
      },
      onRightClick: function () { m505.toggleLatchedKey('16•C'); }
    });
    bindButton('m505-enter', {
      onClick: function () { m505.pressEnter(false); },
      onHold1: function () { m505.pressEnter(true); }
    });
    bindButton('m505-menu', { onClick: function () { m505.pressMenu(); } });
    bindButton('m505-clr', {
      onClick: function () { m505.pressClr(false); },
      onHold1: function () { m505.pressClr(true); }
    });
    bindButton('m505-hail', {
      onClick: function () { m505.pressHail(false); },
      onHold1: function () { m505.pressHail(true); }
    });
    bindButton('m505-ic', { onClick: function () { m505.pressIC(); } });
    bindButton('m505-distress', {
      onHoldStart: function () { m505.startDistressHold(); },
      onHoldEnd: function () { m505.cancelDistressHold(); }
    });
    document.getElementById('m505-flap').addEventListener('click', function () { m505.toggleDistressCover(); });
    document.getElementById('m505-flap-toggle').addEventListener('click', function () { m505.toggleDistressCover(); });

    bindButton('m505-ptt', {
      onHoldStart: function () { m505.startPtt(); },
      onHoldEnd: function () { m505.stopPtt(); }
    });
    bindButton('m505-mic-up', { onClick: function () { m505.rotateDial(1); } });
    bindButton('m505-mic-dn', { onClick: function () { m505.rotateDial(-1); } });
    bindButton('m505-mic-hl', { onClick: function () { m505.pressHL(); } });

    bindRotary('m505-dial-wrap', {
      centerEl: document.getElementById('m505-enter'),
      onStep: function (d) { m505.rotateDial(d); }
    });
    bindRotary('m505-vol-wrap', { onStep: function (d) { m505.adjustVol(d); } });
    bindRotary('m505-sql-wrap', { onStep: function (d) { m505.adjustSql(d); } });

    // --- Bind IC-M503E Controls ---
    bindButton('m503-power', { onClick: function () { m503.pressPower(); } });
    var m503WasOff16 = false;
    bindButton('m503-16', {
      onDown: function () {
        m503WasOff16 = !m503.powerOn;
        if (m503WasOff16) m503.downModifier('16');
      },
      onUp: function (cancelled) {
        if (m503WasOff16) m503.upModifier('16', cancelled);
      },
      onClick: function () {
        if (m503WasOff16) { m503WasOff16 = false; return; }
        m503.press16();
      },
      onRightClick: function () { m503.toggleLatchedKey('16'); }
    });
    bindButton('m503-dual', { onClick: function () { m503.pressDual(); } });
    bindButton('m503-scan', {
      onClick: function () { m503.pressScan('short'); },
      onHold1: function () { m503.pressScan('long1'); },
      onHold3: function () { m503.pressScan('long3'); }
    });
    bindButton('m503-dial', { onClick: function () { m503.pressDial(); } });
    bindButton('m503-call', {
      onClick: function () { m503.pressCall('short'); },
      onHold3: function () { m503.pressCall('long3'); }
    });
    bindButton('m503-hilo', {
      onDown: function () { m503.downModifier('HI/LO'); },
      onUp: function (cancelled) { m503.upModifier('HI/LO', cancelled); },
      onRightClick: function () { m503.toggleLatchedKey('HI/LO'); }
    });
    bindButton('m503-dimmer', {
      onClick: function () { m503.pressDimmer(false); },
      onHold1: function () { m503.pressDimmer(true); }
    });
    bindButton('m503-ptt', {
      onHoldStart: function () { m503.startPtt(); },
      onHoldEnd: function () { m503.stopPtt(); }
    });
    bindButton('m503-mic-up', { onClick: function () { m503.rotateDial(1); } });
    bindButton('m503-mic-dn', { onClick: function () { m503.rotateDial(-1); } });
    bindButton('m503-mic-hl', { onClick: function () { m503.pressHiLo(); } });

    bindRotary('m503-dial-wrap', { onStep: function (d) { m503.rotateDial(d); } });
    bindRotary('m503-vol-wrap', { onStep: function (d) { m503.adjustVol(d); } });
    bindRotary('m503-sql-wrap', { onStep: function (d) { m503.adjustSql(d); } });

    // --- Bind DS-100 Controls ---
    bindButton('ds100-clr', { onClick: function () { ds100.pressClr(); } });
    bindButton('ds100-call', {
      onDown: function () { ds100.downCall(); },
      onUp: function (cancelled) { ds100.upCall(cancelled); },
      onRightClick: function () { ds100.toggleLatchedKey('CALL'); }
    });
    bindButton('ds100-ent', {
      onDown: function () { ds100.downEnt(); },
      onUp: function (cancelled) { ds100.upEnt(cancelled); }
    });
    bindButton('ds100-tx-bridge', {
      onDown: function () { ds100.pressTxCombo(); }
    });

    bindButton('ds100-up', { onClick: function () { ds100.pressDir('up'); } });
    bindButton('ds100-down', { onClick: function () { ds100.pressDir('down'); } });
    bindButton('ds100-left', { onClick: function () { ds100.pressDir('left'); } });
    bindButton('ds100-right', { onClick: function () { ds100.pressDir('right'); } });

    bindButton('ds100-distress', {
      onHoldStart: function () { ds100.startDistressHold(); },
      onHoldEnd: function () { ds100.cancelDistressHold(); }
    });
    document.getElementById('ds100-flap').addEventListener('click', function () { ds100.toggleDistressCover(); });
    document.getElementById('ds100-flap-toggle').addEventListener('click', function () { ds100.toggleDistressCover(); });

    var toastBar = document.getElementById('live-traffic-toast');
    if (toastBar) {
      toastBar.style.cursor = 'pointer';
      toastBar.addEventListener('click', function () { setActiveTab('log'); });
    }

    var padButtons = document.querySelectorAll('[data-dsk]');
    for (var p = 0; p < padButtons.length; p++) {
      (function (btn) {
        btn.addEventListener('pointerdown', function (e) {
          if (e.button === 2) return;
          e.preventDefault();
          btn.classList.add('pressed');
          ds100.pressKeypad(btn.getAttribute('data-dsk'));
        });
        btn.addEventListener('pointerup', function () { btn.classList.remove('pressed'); });
        btn.addEventListener('pointercancel', function () { btn.classList.remove('pressed'); });
      })(padButtons[p]);
    }

    // One-hand latch pills inside Settings popover (for Apple Pencil / single-finger fallback)
    document.getElementById('btn-m505-latch-hl').addEventListener('click', function () { m505.toggleLatchedKey('H/L'); });
    document.getElementById('btn-m505-latch-16c').addEventListener('click', function () { m505.toggleLatchedKey('16•C'); });
    document.getElementById('btn-m503-latch-hilo').addEventListener('click', function () { m503.toggleLatchedKey('HI/LO'); });
    document.getElementById('btn-m503-latch-16').addEventListener('click', function () { m503.toggleLatchedKey('16'); });

    // Mac Keyboard convenience for digits/text inside DSC entry & Spacebar for PTT
    window.addEventListener('keydown', function (e) {
      if (e.target && (e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;

      var isM505 = engine.candidateStation === 'm505';
      var editingM505Text = isM505 && (
        (m505.screen === 'ch_label' && m505.labelEdit) ||
        (m505.screen === 'dsc_menu' && m505.dscMenu && m505.dscMenu.digits)
      );
      var editingDsText = !isM505 && ds100.screen === 'menu' && ds100.menu && ds100.menu.step === 'input_text';

      if (e.code === 'Space') {
        e.preventDefault();
        if (isM505 && m505.screen === 'ch_label' && m505.labelEdit) {
          m505.labelEdit.text[m505.labelEdit.cursor] = ' ';
          if (m505.labelEdit.cursor < 9) m505.labelEdit.cursor++;
          m505.notify();
          return;
        }
        if (editingM505Text && m505.inputDirectChar(' ')) return;
        if (editingDsText && ds100.inputDirectChar(' ')) return;
        if (!e.repeat) {
          var activeUnit = engine.getUnitPair().unit;
          activeUnit.startPtt();
        }
        return;
      }

      if (isM505 && (m505.screen === 'dsc_menu' || m505.screen === 'set_mode' || m505.screen === 'ch_label')) {
        if (e.key === 'ArrowDown') { m505.rotateDial(1); e.preventDefault(); return; }
        if (e.key === 'ArrowUp') { m505.rotateDial(-1); e.preventDefault(); return; }
        if (e.key === 'ArrowLeft') {
          if (m505.screen === 'ch_label' && m505.labelEdit) {
            m505.labelEdit.cursor = Math.max(0, m505.labelEdit.cursor - 1);
            m505.notify();
          } else if (m505.screen === 'dsc_menu' && m505.dscMenu && m505.dscMenu.cursorMove) {
            m505.dscMenu.cursorMove(-1);
            m505.notify();
          }
          e.preventDefault();
          return;
        }
        if (e.key === 'ArrowRight') {
          if (m505.screen === 'ch_label' && m505.labelEdit) {
            m505.labelEdit.cursor = Math.min(9, m505.labelEdit.cursor + 1);
            m505.notify();
          } else if (m505.screen === 'dsc_menu' && m505.dscMenu && m505.dscMenu.cursorMove) {
            m505.dscMenu.cursorMove(1);
            m505.notify();
          }
          e.preventDefault();
          return;
        }
        if (e.key === 'Backspace') {
          if (m505.screen === 'ch_label' && m505.labelEdit) {
            m505.labelEdit.text[m505.labelEdit.cursor] = ' ';
            if (m505.labelEdit.cursor > 0) m505.labelEdit.cursor--;
            m505.notify();
          } else if (m505.screen === 'dsc_menu' && m505.dscMenu && m505.dscMenu.digits) {
            m505.inputBackspace();
          }
          e.preventDefault();
          return;
        }
        if (e.key === 'Enter') { m505.pressEnter(false); e.preventDefault(); return; }
        if (e.key === 'Escape') { m505.pressClr(false); e.preventDefault(); return; }
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          if (m505.screen === 'ch_label' && m505.labelEdit && SRCEmu.Channels.LABEL_CHARS.indexOf(e.key) >= 0) {
            m505.labelEdit.text[m505.labelEdit.cursor] = e.key;
            if (m505.labelEdit.cursor < 9) m505.labelEdit.cursor++;
            m505.notify();
            e.preventDefault();
            return;
          }
          if (m505.screen === 'dsc_menu' && m505.inputDirectChar(e.key)) {
            e.preventDefault();
            return;
          }
        }
      } else if (!isM505 && (ds100.screen === 'menu' || ds100.screen === 'rcv_alert')) {
        if (ds100.screen === 'menu') {
          if (e.key === 'ArrowDown') { ds100.pressDir('down'); e.preventDefault(); return; }
          if (e.key === 'ArrowUp') { ds100.pressDir('up'); e.preventDefault(); return; }
          if (e.key === 'ArrowLeft') { ds100.pressDir('left'); e.preventDefault(); return; }
          if (e.key === 'ArrowRight') { ds100.pressDir('right'); e.preventDefault(); return; }
          if (e.key === 'Backspace') { ds100.pressKeypad('BS'); e.preventDefault(); return; }
        }
        if (e.key === 'Enter') { ds100.pressEnt(); e.preventDefault(); return; }
        if (e.key === 'Escape') { ds100.pressClr(); e.preventDefault(); return; }
        if (ds100.screen === 'menu' && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          if (editingDsText && ds100.inputDirectChar(e.key)) {
            e.preventDefault();
            return;
          }
          if (/^[0-9]$/.test(e.key)) {
            ds100.pressKeypad(e.key);
            e.preventDefault();
            return;
          }
          if (/^[NnSsEeWw]$/.test(e.key) && ds100.menu && ds100.menu.field) {
            var up = e.key.toUpperCase();
            if (ds100.menu.step === 'pos_lat' && (up === 'N' || up === 'S')) {
              ds100.menu.field[ds100.menu.field.length - 1] = up;
              ds100.notify();
              e.preventDefault();
            } else if (ds100.menu.step === 'pos_lon' && (up === 'E' || up === 'W')) {
              ds100.menu.field[ds100.menu.field.length - 1] = up;
              ds100.notify();
              e.preventDefault();
            }
          }
        }
      }
    });

    window.addEventListener('keyup', function (e) {
      if (e.code === 'Space') {
        var activeUnit = engine.getUnitPair().unit;
        if (activeUnit.txVoice) {
          e.preventDefault();
          activeUnit.stopPtt();
        }
      }
    });

    // --- Rendering ---
    function renderM505() {
      var m = m505.getDisplayModel();
      var lcd = document.getElementById('lcd-m505');
      var flap = document.getElementById('m505-flap');
      var well = document.getElementById('m505-distress-well');
      flap.className = 'distress-flap' + (m505.distressCoverOpen ? ' open' : '');
      if (well) well.classList.toggle('is-open', !!m505.distressCoverOpen);

      document.getElementById('m505-vol-knob').style.transform = 'rotate(' + ((m505.vol - 5) * 27) + 'deg)';
      document.getElementById('m505-sql-knob').style.transform = 'rotate(' + ((m505.sql - 5) * 27) + 'deg)';
      document.getElementById('m505-dial-ring').style.transform = 'rotate(' + m505.dialAngle + 'deg)';
      document.getElementById('m505-ptt').classList.toggle('active', !!m505.txVoice);

      document.getElementById('m505-hl').classList.toggle('latched', m505.latchedKey === 'H/L');
      document.getElementById('m505-hl').classList.toggle('held', m505.heldKey === 'H/L');
      document.getElementById('m505-16c').classList.toggle('latched', m505.latchedKey === '16•C');
      document.getElementById('m505-16c').classList.toggle('held', m505.heldKey === '16•C');
      var m505ModText = m505.heldKey
        ? ('Gehalten: [' + m505.heldKey + '] + 2. Finger')
        : (m505.latchedKey ? ('Aktiv: [' + m505.latchedKey + '] + ...') : '');
      document.getElementById('latch-m505').textContent = m505ModText;
      document.getElementById('btn-m505-latch-hl').classList.toggle('active', m505.latchedKey === 'H/L');
      document.getElementById('btn-m505-latch-16c').classList.toggle('active', m505.latchedKey === '16•C');

      if (m.off) {
        lcd.className = 'lcd-screen lcd-m505 off';
        lcd.innerHTML = '';
        return;
      }

      var bright = 0.45 + (m.backlight / 7) * 0.65;
      var contrast = 0.6 + (m.contrast / 8) * 0.45;
      lcd.style.filter = 'brightness(' + bright.toFixed(2) + ') contrast(' + contrast.toFixed(2) + ')';
      lcd.className = 'lcd-screen lcd-m505' + (m.flash ? ' flash' : '');

      if (m.overlay) {
        lcd.innerHTML = '<div class="m505-menu-view"><b>' + esc(m.overlay.title) + '</b>\n' + m.overlay.lines.map(esc).join('\n') + '</div>';
        return;
      }

      if (m.menuLines) {
        lcd.innerHTML = '<div class="m505-menu-view">' + m.menuLines.map(esc).join('\n') + '</div>';
        return;
      }

      if (m.special) {
        lcd.innerHTML =
          '<div class="m505-top-flags"><span>' + esc(m.special.kind) + '</span><span>' + (m.special.talk ? 'TALK' : '') + '</span></div>' +
          '<div class="m505-mid">' +
            '<div class="m505-left-col"><div>' + (m.special.kind === 'HAILER' ? 'Vol: ' + m.special.vol : 'Kabine / Deck') + '</div><div>[CLR] Beenden</div></div>' +
            '<div class="m505-ch-col"><div class="m505-ch-digits">' + (m.special.kind === 'HAILER' ? 'HL' : 'IC') + '</div></div>' +
          '</div>';
        return;
      }

      var leftHtml = '';
      if (m.banner) {
        leftHtml = '<div class="banner-box">' + esc(m.banner.line1) + '<br>' + esc(m.banner.line2) + '<br>' + esc(m.banner.line3) + '<br>' + esc(m.banner.hint) + '</div>';
      } else if (m.waitDistressAck) {
        leftHtml = '<div class="banner-box">Wait ACK<br>&lt;CLR-&gt;Cancel ACK&gt;</div>';
      } else if (m.dscActive) {
        var posHtml = m.pt.hasPos ? (esc(m.pt.latStr) + '<br>' + esc(m.pt.lonStr)) : '<span class="blink">No Position</span>';
        if (m.pt.stale) posHtml = '<span class="blink">??</span><br><span class="blink">??</span>';
        var timeHtml = (m.pt.isLocal ? 'Local ' : 'UTC ') + (m.pt.hasTime ? (m.pt.stale ? '<span class="blink">??</span>' : esc(m.pt.timeStr)) : '<span class="blink">No Time</span>');
        leftHtml = '<div class="m505-coords">' + posHtml + '<br>' + timeHtml + '</div>';
      } else {
        leftHtml = '<div class="m505-coords"></div>';
      }

      var labelStr = m.label;
      if (m.labelEdit) {
        labelStr = m.labelEdit.text.map(function (c, i) { return i === m.labelEdit.cursor ? '[' + c + ']' : c; }).join('');
      }

      var bottomHint = (engine.mode === 'training' && m505.statusHint) ? esc(m505.statusHint) : '';

      lcd.innerHTML =
        '<div class="m505-top-flags">' +
          '<span>' + (m.tx ? 'TX ' : (m.busy ? 'BUSY ' : '')) + esc(m.power) + (m.rxSpeaker ? ' RX' : '') + '</span>' +
          '<span>' + (m.dup ? 'DUP ' : '') + esc(m.band) + (m.isCall ? ' CALL' : '') + '</span>' +
        '</div>' +
        '<div class="m505-mid">' +
          '<div class="m505-left-col">' +
            '<div>' + (m.tag ? 'TAG ' : '') + esc(m.scanLabel || (m.foghorn ? 'FOG ' + m.foghorn : '')) + '</div>' +
            leftHtml +
          '</div>' +
          '<div class="m505-ch-col">' +
            '<div class="m505-ch-digits' + (m.blinkingCh ? ' blink' : '') + '">' + esc(m.channel) + '</div>' +
            '<div class="m505-ch-label">' + esc(labelStr) + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="m505-bottom-bar"><span>' + bottomHint + '</span></div>';
    }

    function renderM503() {
      var m = m503.getDisplayModel();
      var lcd = document.getElementById('lcd-m503');
      document.getElementById('m503-vol-knob').style.transform = 'rotate(' + ((m503.vol - 5) * 27) + 'deg)';
      document.getElementById('m503-sql-knob').style.transform = 'rotate(' + ((m503.sql - 5) * 27) + 'deg)';
      document.getElementById('m503-dial-ring').style.transform = 'rotate(' + m503.dialAngle + 'deg)';
      document.getElementById('m503-ptt').classList.toggle('active', !!m503.txVoice);

      document.getElementById('m503-hilo').classList.toggle('latched', m503.latchedKey === 'HI/LO');
      document.getElementById('m503-hilo').classList.toggle('held', m503.heldKey === 'HI/LO');
      document.getElementById('m503-16').classList.toggle('latched', m503.latchedKey === '16');
      document.getElementById('m503-16').classList.toggle('held', m503.heldKey === '16');
      var m503ModText = m503.heldKey
        ? ('Gehalten: [' + m503.heldKey + '] + 2. Finger')
        : (m503.latchedKey ? ('Aktiv: [' + m503.latchedKey + '] + ...') : '');
      document.getElementById('latch-m503').textContent = m503ModText;
      document.getElementById('btn-m503-latch-hilo').classList.toggle('active', m503.latchedKey === 'HI/LO');
      document.getElementById('btn-m503-latch-16').classList.toggle('active', m503.latchedKey === '16');

      if (m.off) {
        lcd.className = 'lcd-screen lcd-m503 off';
        lcd.innerHTML = '';
        return;
      }

      var bright = 0.45 + (m.dimmer / 8) * 0.6;
      var contrast = 0.6 + (m.contrast / 8) * 0.45;
      lcd.style.filter = 'brightness(' + bright.toFixed(2) + ') contrast(' + contrast.toFixed(2) + ')';
      lcd.className = 'lcd-screen lcd-m503';

      if (m.setMode) {
        lcd.innerHTML =
          '<div class="m503-grid">' +
            '<div class="m503-left"><div>' + esc(m.line1) + '</div><div>' + esc(m.line2) + '</div><div>' + esc(m.atisNum) + '</div></div>' +
            '<div class="m503-ch">' + esc(m.digits) + '</div>' +
          '</div>';
        return;
      }

      var labelStr = m.label;
      if (m.labelEdit) {
        labelStr = m.labelEdit.text.map(function (c, i) { return i === m.labelEdit.cursor ? '[' + c + ']' : c; }).join('');
      }

      lcd.innerHTML =
        '<div class="m503-grid">' +
          '<div class="m503-left">' +
            '<div>' + (m.tx ? 'TX ' : (m.busy ? 'BUSY ' : '')) + esc(m.band) + (m.isCall ? ' CALL' : '') + '</div>' +
            '<div>' + esc(m.power) + (m.tag ? ' TAG' : '') + (m.dup ? ' DUP' : '') + '</div>' +
            '<div>' + esc(labelStr) + '</div>' +
          '</div>' +
          '<div class="m503-ch' + (m.blinkingCh ? ' blink' : '') + '">' + esc(m.digits) + '</div>' +
        '</div>';
    }

    function renderDS100() {
      var m = ds100.getDisplayModel();
      var lcd = document.getElementById('lcd-ds100');
      var dsWell = document.getElementById('ds100-distress-well');
      document.getElementById('ds100-flap').className = 'distress-flap' + (ds100.distressCoverOpen ? ' open' : '');
      if (dsWell) dsWell.classList.toggle('is-open', !!ds100.distressCoverOpen);
      document.getElementById('ds100-call').classList.toggle('latched', ds100.latchedKey === 'CALL');
      document.getElementById('ds100-call').classList.toggle('held', !!ds100.heldCall);
      document.getElementById('ds100-ent').classList.toggle('held', !!ds100.heldEnt);
      document.querySelector('[data-dsk="Aa"]').classList.toggle('latched', ds100.latchedKey === 'Aa');

      if (m.off) {
        lcd.className = 'lcd-screen lcd-ds100 off';
        lcd.innerHTML = '';
        return;
      }

      var bright = 0.45 + (m.brightness / 8) * 0.6;
      var contrast = 0.6 + (m.contrast / 8) * 0.45;
      lcd.style.filter = 'brightness(' + bright.toFixed(2) + ') contrast(' + contrast.toFixed(2) + ')';
      lcd.className = 'lcd-screen lcd-ds100';

      var badge = m.caseBadge ? '<span class="ds100-case-badge">' + esc(m.caseBadge) + '</span>' : '';
      lcd.innerHTML = badge + m.lines.map(function (l) {
        return '<div class="ds100-line">' + esc(l) + '</div>';
      }).join('');
    }

    function renderScenarioPanel() {
      var st = engine.getTaskStatus();
      if (!st) return;

      document.getElementById('brief-text').textContent = st.brief;

      var dsHtml = '';
      var posLabel = engine.candidateStation === 'm503'
        ? (st.context.pos.dsLat + ' ' + st.context.pos.dsLon + ' (DS-100)')
        : (st.context.pos.m505Lat + ' ' + st.context.pos.m505Lon);
      var rows = [
        ['Eigenes Schiff', st.context.own.name + ' (' + st.context.own.callsign + ')'],
        ['Eigene MMSI', st.context.own.mmsi],
        ['Position', posLabel],
        ['Seegebiet', st.context.pos.label],
        ['Gegenstelle', st.context.partner.name + ' (MMSI ' + st.context.partner.mmsi + ')'],
        ['Küstenfunkstelle', 'BREMEN RESCUE (002111240) / KIEL RADIO (002114200)']
      ];
      for (var i = 0; i < rows.length; i++) {
        dsHtml += '<span class="k">' + esc(rows[i][0]) + ':</span><span class="v">' + esc(rows[i][1]) + '</span>';
      }
      document.getElementById('datasheet-grid').innerHTML = dsHtml;

      var isTraining = engine.mode === 'training';
      document.getElementById('training-section').style.display = isTraining ? '' : 'none';
      document.getElementById('exam-section').style.display = isTraining ? 'none' : '';

      var doneCount = st.steps.filter(function (s) { return s.done; }).length;
      document.getElementById('training-progress').textContent = doneCount + ' / ' + st.steps.length;
      document.getElementById('step-list').innerHTML = st.steps.map(function (s) {
        return '<li class="step-item' + (s.done ? ' done' : '') + '"><span class="step-icon">' + (s.done ? '✓' : '·') + '</span><span>' + esc(s.label) + '</span></li>';
      }).join('');

      var trapBox = document.getElementById('trap-box');
      if (st.remainingTraps.length > 0) {
        trapBox.style.display = '';
        document.getElementById('trap-list').innerHTML = st.remainingTraps.map(function (t) {
          return '<li>' + esc(t) + '</li>';
        }).join('');
      } else {
        trapBox.style.display = 'none';
      }

      document.getElementById('cue-box').textContent = st.cueCard.join('\n');
    }

    function renderLog() {
      var list = bus.logEntries;
      var el = document.getElementById('radio-log');
      if (list.length === 0) {
        el.innerHTML = '<div style="font-size:12px;color:#64748b;">Noch kein Funk- oder DSC-Verkehr.</div>';
        return;
      }
      el.innerHTML = list.map(function (item) {
        return '<div class="log-entry kind-' + esc(item.kind) + '">' +
          '<div class="log-meta"><span>' + esc(item.fromLabel || item.fromId) + ' · CH ' + esc(item.channel || '70') + '</span><span>' + esc(item.timeStr) + '</span></div>' +
          '<div>' + esc(item.summary) + '</div>' +
        '</div>';
      }).join('');
    }

    function syncGpsBtn() {
      var pair = engine.getUnitPair();
      var gpsOn = !!(pair.dsc && pair.dsc.gpsConnected);
      var btn = document.getElementById('btn-gps-toggle');
      if (!btn) return;
      btn.textContent = 'GPS: ' + (gpsOn ? 'AN' : 'AUS');
      btn.classList.toggle('trap', !gpsOn);
    }

    function renderAll() {
      renderM505();
      renderM503();
      renderDS100();
      renderScenarioPanel();
      renderLog();
      syncGpsBtn();
    }

    m505.onChange = renderAll;
    m503.onChange = renderAll;
    ds100.onChange = renderAll;
    function updateLiveToast(entry) {
      var textEl = document.getElementById('live-traffic-text');
      var toastEl = document.getElementById('live-traffic-toast');
      if (!textEl || !toastEl) return;
      if (!entry) {
        textEl.textContent = 'Bereit — CH 16 & CH 70 DSC aktiv.';
        toastEl.classList.remove('has-new');
        return;
      }
      textEl.textContent = (entry.fromLabel || entry.fromId) + ' (CH ' + (entry.channel || '70') + '): ' + entry.summary;
      toastEl.classList.add('has-new');
    }

    bus.onEvent(function (ev) {
      if (ev.type === 'voice_tx_end' && ev.tx) {
        engine.handleVoiceTxEvent(ev.tx);
      }
      if (ev.type === 'log' && ev.entry) {
        updateLiveToast(ev.entry);
        if (activeTab !== 'log') {
          unreadLogCount++;
          syncUnreadBadge();
        }
      } else if (ev.type === 'log_cleared') {
        unreadLogCount = 0;
        syncUnreadBadge();
        updateLiveToast(null);
      }
      renderAll();
    });

    audio.onEvent(function () {
      var active = audio.getActiveAlarm();
      document.getElementById('alarm-m505').classList.toggle('visible', !!(active && active.stationId === 'm505'));
      document.getElementById('alarm-m503').classList.toggle('visible', !!(active && active.stationId === 'm503'));
    });

    // --- Populate Task Dropdown ---
    var taskSelect = document.getElementById('task-select');
    var groups = {};
    for (var i = 0; i < SRCEmu.TASK_DEFINITIONS.length; i++) {
      var t = SRCEmu.TASK_DEFINITIONS[i];
      if (!groups[t.group]) {
        groups[t.group] = document.createElement('optgroup');
        groups[t.group].label = t.group;
        taskSelect.appendChild(groups[t.group]);
      }
      var opt = document.createElement('option');
      opt.value = t.id;
      opt.textContent = t.code + ' — ' + t.title;
      groups[t.group].appendChild(opt);
    }

    taskSelect.addEventListener('change', function () {
      document.getElementById('exam-result').style.display = 'none';
      engine.startTask(taskSelect.value);
      renderAll();
    });

    document.getElementById('btn-restart-task').addEventListener('click', function () {
      document.getElementById('exam-result').style.display = 'none';
      engine.startTask(taskSelect.value);
      renderAll();
    });

    document.getElementById('btn-new-variant').addEventListener('click', function () {
      document.getElementById('exam-result').style.display = 'none';
      engine.startTask(taskSelect.value, engine.variant + 1);
      renderAll();
    });

    // --- Top Bar Controls ---
    function syncHeaderUi() {
      document.getElementById('btn-mode-training').classList.toggle('active', engine.mode === 'training');
      document.getElementById('btn-mode-exam').classList.toggle('active', engine.mode === 'exam');

      var is505 = engine.candidateStation === 'm505';
      document.getElementById('btn-cand-m505').classList.toggle('active', is505);
      document.getElementById('btn-cand-m503').classList.toggle('active', !is505);
      document.getElementById('col-m505').classList.toggle('candidate-active', is505);
      document.getElementById('col-m503').classList.toggle('candidate-active', !is505);
      document.getElementById('badge-m505').style.display = is505 ? '' : 'none';
      document.getElementById('badge-m503').style.display = !is505 ? '' : 'none';

      var isExam = engine.mode === 'exam';
      if (cueTabBtn) cueTabBtn.style.display = isExam ? 'none' : '';
      if (tabsContainer) tabsContainer.classList.toggle('no-cue', isExam);
      if (isExam && activeTab === 'cue') setActiveTab('task');

      document.getElementById('btn-scroll-dir').textContent = 'Mausrad: ' + (prefs.scrollDir === 1 ? 'Standard' : 'Invertiert');
      document.getElementById('btn-audio-toggle').textContent = 'Ton: ' + (audio.isMuted() ? 'Stumm' : 'Ein');
      document.getElementById('btn-toggle-auto-bremen').textContent = 'Bremen Auto-ACK: ' + (bus.bremenAutoAck ? 'AN' : 'AUS');
      syncGpsBtn();
    }

    document.getElementById('btn-mode-training').addEventListener('click', function () {
      engine.mode = 'training';
      syncHeaderUi();
      renderAll();
    });
    document.getElementById('btn-mode-exam').addEventListener('click', function () {
      engine.mode = 'exam';
      document.getElementById('exam-result').style.display = 'none';
      syncHeaderUi();
      renderAll();
    });

    document.getElementById('btn-cand-m505').addEventListener('click', function () {
      engine.candidateStation = 'm505';
      savePref('station', 'm505');
      engine.startTask(taskSelect.value);
      syncHeaderUi();
      renderAll();
    });
    document.getElementById('btn-cand-m503').addEventListener('click', function () {
      engine.candidateStation = 'm503';
      savePref('station', 'm503');
      engine.startTask(taskSelect.value);
      syncHeaderUi();
      renderAll();
    });

    document.getElementById('btn-scroll-dir').addEventListener('click', function () {
      prefs.scrollDir = prefs.scrollDir * -1;
      savePref('scrollDir', prefs.scrollDir === 1 ? 'standard' : 'inverted');
      syncHeaderUi();
    });

    document.getElementById('btn-audio-toggle').addEventListener('click', function () {
      audio.setMuted(!audio.isMuted());
      syncHeaderUi();
    });

    document.getElementById('btn-toggle-auto-bremen').addEventListener('click', function () {
      bus.bremenAutoAck = !bus.bremenAutoAck;
      syncHeaderUi();
    });

    document.getElementById('btn-bremen-ack').addEventListener('click', function () {
      var pair = engine.getUnitPair();
      bus.triggerBremenDistressAck(pair.unit.mmsi, pair.unit.stationName, pair.dsc.distressNature);
      renderAll();
    });

    document.getElementById('btn-gps-toggle').addEventListener('click', function () {
      engine.toggleCandidateGps();
      renderAll();
    });

    document.getElementById('btn-reset-radios').addEventListener('click', function () {
      engine.resetUnitsToStandard();
      renderAll();
    });

    document.getElementById('btn-clear-log').addEventListener('click', function () {
      bus.clearLog();
      renderAll();
    });

    document.getElementById('btn-toggle-cue').addEventListener('click', function () {
      setActiveTab('cue');
    });

    document.getElementById('btn-evaluate-exam').addEventListener('click', function () {
      var st = engine.getTaskStatus();
      var box = document.getElementById('exam-result');
      box.style.display = '';
      var header = st.allPassed
        ? '<div style="color:#4ade80;font-weight:700;margin-bottom:6px;">✓ Aufgabe bestanden!</div>'
        : '<div style="color:#f87171;font-weight:700;margin-bottom:6px;">✕ Noch nicht vollständig erfüllt</div>';
      var list = '<ul class="step-list">' + st.steps.map(function (s) {
        return '<li class="step-item' + (s.done ? ' done' : '') + '"><span class="step-icon">' + (s.done ? '✓' : '✕') + '</span><span>' + esc(s.label) + '</span></li>';
      }).join('') + '</ul>';
      var traps = st.remainingTraps.length
        ? '<div style="margin-top:8px;color:#fbbf24;font-size:12px;">Offene Geräte-Verstellungen: ' + st.remainingTraps.map(esc).join('; ') + '</div>'
        : '';
      var ref = '<div class="cue-box" style="margin-top:8px;">Muster-Sprechfunk zum Vergleich:\n' + esc(st.cueCard.join('\n')) + '</div>';
      box.innerHTML = header + list + traps + ref;
    });

    // --- Misconfiguration Modal ---
    var modal = document.getElementById('misconfig-modal');
    var listEl = document.getElementById('misconfig-list');
    listEl.innerHTML = SRCEmu.MISCONFIG_PRESETS.map(function (p) {
      return '<label><input type="checkbox" value="' + esc(p.id) + '" /> <span>' + esc(p.label) + '</span></label>';
    }).join('');

    document.getElementById('btn-misconfig').addEventListener('click', function () { modal.classList.add('open'); });
    document.getElementById('btn-close-misconfig').addEventListener('click', function () { modal.classList.remove('open'); });
    document.getElementById('btn-apply-misconfig').addEventListener('click', function () {
      var checked = [];
      var boxes = listEl.querySelectorAll('input[type="checkbox"]');
      for (var b = 0; b < boxes.length; b++) {
        if (boxes[b].checked) checked.push(boxes[b].value);
      }
      engine.applyMisconfiguration(checked);
      modal.classList.remove('open');
      renderAll();
    });
    document.getElementById('btn-random-misconfig').addEventListener('click', function () {
      engine.applyMisconfiguration('random');
      modal.classList.remove('open');
      renderAll();
    });
    document.getElementById('btn-reset-misconfig').addEventListener('click', function () {
      var boxes = listEl.querySelectorAll('input[type="checkbox"]');
      for (var b = 0; b < boxes.length; b++) {
        boxes[b].checked = false;
      }
      engine.resetUnitsToStandard();
      modal.classList.remove('open');
      renderAll();
    });

    // Expose for debugging
    SRCEmu.app = { bus: bus, m505: m505, m503: m503, ds100: ds100, engine: engine };

    var savedStation = loadPref('station', 'm505');
    if (savedStation === 'm503' || savedStation === 'm505') {
      engine.candidateStation = savedStation;
    }
    engine.startTask('P1a', 0);
    syncHeaderUi();
    renderAll();

    if (
      !window.__SRC_STANDALONE &&
      typeof navigator !== 'undefined' &&
      'serviceWorker' in navigator &&
      (location.protocol === 'https:' ||
        location.hostname === 'localhost' ||
        location.hostname === '127.0.0.1')
    ) {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    }
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', init);
  }
})(typeof window !== 'undefined' ? window : globalThis);
