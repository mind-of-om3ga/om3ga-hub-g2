import fs from 'node:fs'
import path from 'node:path'

const am = path.resolve('node_modules/even-toolkit/dist/glasses/action-map.js')
if (fs.existsSync(am)) {
  fs.writeFileSync(am, `import { OsEventTypeList } from '@evenrealities/even_hub_sdk';
import { tryConsumeTap, shouldIgnoreScroll } from './gestures';

let lastSingleTapAt = 0;
let lastDoubleTapAt = 0;

export function mapGlassEvent(event) {
    if (!event) return null;
    try {
        if (event.audioEvent || event.menuItemClickEvent) return null;
        const ev = event.listEvent ?? event.textEvent ?? event.sysEvent;
        if (!ev || ev.imuData) return null;
        return mapEvent(ev);
    } catch {
        return null;
    }
}
function mapEvent(event) {
    const et = event.eventType ?? OsEventTypeList.CLICK_EVENT;
    const now = Date.now();
    switch (et) {
        case OsEventTypeList.CLICK_EVENT:
            if (now - lastDoubleTapAt < 450) return null;
            if (now - lastSingleTapAt < 350) return null;
            lastSingleTapAt = now;
            return { type: 'SINGLE_TAP' };
        case OsEventTypeList.DOUBLE_CLICK_EVENT:
            if (!tryConsumeTap('double')) return null;
            lastDoubleTapAt = now;
            return { type: 'SELECT_HIGHLIGHTED' };
        case OsEventTypeList.SCROLL_TOP_EVENT:
            if (shouldIgnoreScroll('prev')) return null;
            return { type: 'HIGHLIGHT_MOVE', direction: 'up' };
        case OsEventTypeList.SCROLL_BOTTOM_EVENT:
            if (shouldIgnoreScroll('next')) return null;
            return { type: 'HIGHLIGHT_MOVE', direction: 'down' };
        default:
            return null;
    }
}
`)
}

const gs = path.resolve('node_modules/even-toolkit/dist/glasses/gestures.js')
if (fs.existsSync(gs)) {
  let gsrc = fs.readFileSync(gs, 'utf8')
  gsrc = gsrc.replace(/const SAME_DIRECTION_DEBOUNCE_MS = \d+;/, 'const SAME_DIRECTION_DEBOUNCE_MS = 35;')
  gsrc = gsrc.replace(/const SCROLL_SUPPRESS_AFTER_TEXT_MS = \d+;/, 'const SCROLL_SUPPRESS_AFTER_TEXT_MS = 10;')
  gsrc = gsrc.replace(/const DIRECTION_CHANGE_DEBOUNCE_MS = \d+;/, 'const DIRECTION_CHANGE_DEBOUNCE_MS = 40;')
  fs.writeFileSync(gs, gsrc)
}

const br = path.resolve('node_modules/even-toolkit/dist/glasses/bridge.js')
if (fs.existsSync(br)) {
  let bsrc = fs.readFileSync(br, 'utf8')
  bsrc = bsrc.replace(
    'const textY = tiles.length > 0 ? tiles[0].y + tiles[0].h : 0;',
    'const textY = 0;'
  )
  bsrc = bsrc.replace(
    "containerID: 5, containerName: 'menu',\n                    xPosition: 0, yPosition: textY, width: DISPLAY_W, height: DISPLAY_H - textY,",
    "containerID: 5, containerName: 'menu',\n                    xPosition: 0, yPosition: 0, width: DISPLAY_W, height: DISPLAY_H,"
  )
  if (!bsrc.includes('function getOm3gaTextColor()')) {
    bsrc = bsrc.replace(
      'function noBorder(el) {',
      `function getOm3gaTextColor() {
    if (typeof window === 'undefined') return 4;
    const v = window.__om3gaTextColor;
    return typeof v === 'number' && v >= 0 && v <= 4 ? Math.round(v) : 4;
}
function noBorder(el) {`
    )
  }
  if (!bsrc.includes('textColor: getOm3gaTextColor()')) {
    bsrc = bsrc.replace(
      "content: menuText, isEventCapture: 0,",
      "content: menuText, isEventCapture: 0, textColor: getOm3gaTextColor(),"
    )
    bsrc = bsrc.replace(
      "contentOffset: 0, contentLength: 2000, content,\n        }));",
      "contentOffset: 0, contentLength: 2000, content, textColor: getOm3gaTextColor(),\n        }));"
    )
    bsrc = bsrc.replace(
      "content: header, isEventCapture: 0,",
      "content: header, isEventCapture: 0, textColor: getOm3gaTextColor(),"
    )
    bsrc = bsrc.replace(
      "content: left, isEventCapture: 0,",
      "content: left, isEventCapture: 0, textColor: getOm3gaTextColor(),"
    )
    bsrc = bsrc.replace(
      "content: right, isEventCapture: 0,",
      "content: right, isEventCapture: 0, textColor: getOm3gaTextColor(),"
    )
    bsrc = bsrc.replace(
      "contentOffset: 0, contentLength: 2000, content: header,",
      "contentOffset: 0, contentLength: 2000, content: header, textColor: getOm3gaTextColor(),"
    )
    bsrc = bsrc.replace(
      "contentOffset: 0, contentLength: 2000, content: left,",
      "contentOffset: 0, contentLength: 2000, content: left, textColor: getOm3gaTextColor(),"
    )
    bsrc = bsrc.replace(
      "contentOffset: 0, contentLength: 2000, content: right,",
      "contentOffset: 0, contentLength: 2000, content: right, textColor: getOm3gaTextColor(),"
    )
  }
  const homeStart = bsrc.indexOf('    // ── OM3GA Home Display')
  const cvStart0 = bsrc.indexOf('    // ── Clear Voice multi-container brightness page')
  if (homeStart >= 0 && cvStart0 > homeStart) {
    bsrc = bsrc.slice(0, homeStart) + bsrc.slice(cvStart0)
  }
  const cvStart = bsrc.indexOf('    // ── Clear Voice multi-container brightness page')
  const chartStart = bsrc.indexOf('    // ── Chart page')
  if (cvStart >= 0 && chartStart > cvStart) {
    bsrc = bsrc.slice(0, cvStart) + bsrc.slice(chartStart)
  }
  if (!bsrc.includes('async renderOm3gaHome(')) {
    bsrc = bsrc.replace(
      '    // ── Chart page',
      `    // ── OM3GA Home Display (fast 1-tile clock + zero-space xPosition text containers) ──
    async renderOm3gaHome(spec) {
        if (!this.rawBridge || !this._pageReady) return;
        const needRebuild = this._currentMode !== 'om3ga-home' || this._lastHomeLayoutKey !== spec.layoutKey;
        const topKey = String(spec.textColor) + '|' + spec.topText;
        const recKey = String(spec.textColor) + '|' + (spec.recText || ' ');
        const dateKey = String(spec.textColor) + '|' + spec.dateText;
        const statusKey = String(spec.textColor) + '|' + spec.statusText;
        const favKey = String(spec.textColor) + '|' + spec.favText;
        const t = spec.clockTile;
        if (needRebuild) {
            await this.rawBridge.rebuildPageContainer(new RebuildPageContainer({
                containerTotalNum: 7,
                textObject: [
                    new TextContainerProperty({
                        containerID: 1, containerName: 'overlay',
                        xPosition: 0, yPosition: 0, width: DISPLAY_W, height: DISPLAY_H,
                        borderWidth: 0, borderColor: 0, paddingLength: 0,
                        content: '', isEventCapture: 1,
                    }),
                    new TextContainerProperty({
                        containerID: 6, containerName: 'home-top',
                        xPosition: spec.topX, yPosition: 10, width: Math.max(180, 466 - spec.topX), height: 34,
                        borderWidth: 0, borderColor: 0, paddingLength: 0,
                        content: spec.topText, isEventCapture: 0, textColor: spec.textColor,
                    }),
                    new TextContainerProperty({
                        containerID: 7, containerName: 'home-rec',
                        xPosition: 472, yPosition: 10, width: 96, height: 34,
                        borderWidth: 0, borderColor: 0, paddingLength: 0,
                        content: spec.recText || ' ', isEventCapture: 0, textColor: spec.textColor,
                    }),
                    new TextContainerProperty({
                        containerID: 3, containerName: 'home-date',
                        xPosition: spec.dateX, yPosition: 122, width: DISPLAY_W - spec.dateX, height: 30,
                        borderWidth: 0, borderColor: 0, paddingLength: 0,
                        content: spec.dateText, isEventCapture: 0, textColor: spec.textColor,
                    }),
                    new TextContainerProperty({
                        containerID: 4, containerName: 'home-status',
                        xPosition: spec.statusX, yPosition: 152, width: DISPLAY_W - spec.statusX, height: 30,
                        borderWidth: 0, borderColor: 0, paddingLength: 0,
                        content: spec.statusText, isEventCapture: 0, textColor: spec.textColor,
                    }),
                    new TextContainerProperty({
                        containerID: 5, containerName: 'home-favs',
                        xPosition: spec.favX, yPosition: 204, width: DISPLAY_W - spec.favX, height: 42,
                        borderWidth: 0, borderColor: 0, paddingLength: 0,
                        content: spec.favText || ' ', isEventCapture: 0, textColor: spec.textColor,
                    }),
                ],
                imageObject: [
                    new ImageContainerProperty({
                        containerID: t.id, containerName: t.name,
                        xPosition: t.x, yPosition: t.y, width: t.w, height: t.h,
                    }),
                ],
            }));
            if (t && t.bytes && t.bytes.length > 0) {
                await this.rawBridge.updateImageRawData(new ImageRawDataUpdate({
                    containerID: t.id, containerName: t.name, imageData: t.bytes,
                }));
            }
            this._currentMode = 'om3ga-home';
            this._lastHomeLayoutKey = spec.layoutKey;
            this._lastHomeTopKey = topKey;
            this._lastHomeRecKey = recKey;
            this._lastHomeDateKey = dateKey;
            this._lastHomeStatusKey = statusKey;
            this._lastHomeFavKey = favKey;
            this._lastHomeClockKey = spec.clockImageKey;
            return;
        }
        const updates = [
            [6, 'home-top', '_lastHomeTopKey', topKey, spec.topText],
            [7, 'home-rec', '_lastHomeRecKey', recKey, spec.recText || ' '],
            [3, 'home-date', '_lastHomeDateKey', dateKey, spec.dateText],
            [4, 'home-status', '_lastHomeStatusKey', statusKey, spec.statusText],
            [5, 'home-favs', '_lastHomeFavKey', favKey, spec.favText || ' '],
        ];
        for (const [cid, cname, prop, k, txt] of updates) {
            if (this[prop] !== k) {
                notifyTextUpdate();
                await this.rawBridge.textContainerUpgrade(new TextContainerUpgrade({
                    containerID: cid, containerName: cname,
                    contentOffset: 0, contentLength: 2000,
                    content: txt, textColor: spec.textColor,
                }));
                this[prop] = k;
            }
        }
        if (this._lastHomeClockKey !== spec.clockImageKey && t && t.bytes && t.bytes.length > 0) {
            await this.rawBridge.updateImageRawData(new ImageRawDataUpdate({
                containerID: t.id, containerName: t.name, imageData: t.bytes,
            }));
            this._lastHomeClockKey = spec.clockImageKey;
        }
    }
    // ── Chart page`
    )
  }
  const __navVisualMethod = `    // ── OM3GA Nav Visual HUD (om3ga-nav-visual-v3: validated dual-tile + auto 200x100 fallback) ──
    async renderOm3gaNavVisual(spec) {
        if (!this.rawBridge || !this._pageReady) return false;
        const useSingle = Boolean(this._navForceSingleTile && spec.fallbackTile);
        const effLayoutKey = useSingle ? (spec.layoutKey + '|single') : spec.layoutKey;
        const tiles = useSingle ? [spec.fallbackTile] : (Array.isArray(spec.mapTiles) ? spec.mapTiles : []);
        if (tiles.length === 0) return false;
        const needRebuild = this._currentMode !== 'om3ga-nav-visual' || this._lastNavLayoutKey !== effLayoutKey;
        const topKey = String(spec.textColor) + '|' + spec.topText;
        const subKey = String(spec.textColor) + '|' + spec.subText;
        const bottomKey = String(spec.textColor) + '|' + spec.bottomText;
        const isImgOk = (res) => res === 'success' || res === 0 || res === true;
        const buildPayload = (tileList) => new RebuildPageContainer({
            containerTotalNum: 4 + tileList.length,
            textObject: [
                new TextContainerProperty({
                    containerID: 1, containerName: 'overlay',
                    xPosition: 0, yPosition: 0, width: DISPLAY_W, height: DISPLAY_H,
                    borderWidth: 0, borderColor: 0, paddingLength: 0,
                    content: '', isEventCapture: 1,
                }),
                new TextContainerProperty({
                    containerID: 4, containerName: 'nav-top',
                    xPosition: 10, yPosition: 6, width: DISPLAY_W - 20, height: 34,
                    borderWidth: 0, borderColor: 0, paddingLength: 0,
                    content: spec.topText, isEventCapture: 0, textColor: spec.textColor,
                }),
                new TextContainerProperty({
                    containerID: 5, containerName: 'nav-sub',
                    xPosition: 10, yPosition: 40, width: DISPLAY_W - 20, height: 30,
                    borderWidth: 0, borderColor: 0, paddingLength: 0,
                    content: spec.subText || ' ', isEventCapture: 0, textColor: spec.textColor,
                }),
                new TextContainerProperty({
                    containerID: 6, containerName: 'nav-bottom',
                    xPosition: 10, yPosition: 250, width: DISPLAY_W - 20, height: 34,
                    borderWidth: 0, borderColor: 0, paddingLength: 0,
                    content: spec.bottomText || ' ', isEventCapture: 0, textColor: spec.textColor,
                }),
            ],
            imageObject: tileList.map((t) => new ImageContainerProperty({
                containerID: t.id, containerName: t.name,
                xPosition: t.x, yPosition: t.y, width: t.w, height: t.h,
            })),
        });
        if (needRebuild) {
            let activeTiles = tiles;
            let activeLayout = effLayoutKey;
            let rebuilt = await this.rawBridge.rebuildPageContainer(buildPayload(activeTiles));
            if (rebuilt === false && !this._navForceSingleTile && spec.fallbackTile) {
                console.warn('[om3ga-nav] Dual-tile rebuild rejected by host; falling back to single 200x100 tile');
                this._navForceSingleTile = true;
                activeTiles = [spec.fallbackTile];
                activeLayout = spec.layoutKey + '|single';
                rebuilt = await this.rawBridge.rebuildPageContainer(buildPayload(activeTiles));
            }
            if (rebuilt === false) {
                console.warn('[om3ga-nav] rebuildPageContainer failed for', activeLayout);
                return false;
            }
            let allImgOk = true;
            for (const t of activeTiles) {
                if (t && t.bytes && t.bytes.length > 0) {
                    const res = await this.rawBridge.updateImageRawData(new ImageRawDataUpdate({
                        containerID: t.id, containerName: t.name, imageData: t.bytes,
                    }));
                    if (!isImgOk(res)) {
                        console.warn('[om3ga-nav] updateImageRawData failed:', t.name, res);
                        allImgOk = false;
                    }
                }
            }
            this._currentMode = 'om3ga-nav-visual';
            this._lastNavLayoutKey = activeLayout;
            this._lastNavTopKey = topKey;
            this._lastNavSubKey = subKey;
            this._lastNavBottomKey = bottomKey;
            this._lastNavMapKey = allImgOk ? spec.mapImageKey : '';
            return true;
        }
        const updates = [
            [4, 'nav-top', '_lastNavTopKey', topKey, spec.topText],
            [5, 'nav-sub', '_lastNavSubKey', subKey, spec.subText || ' '],
            [6, 'nav-bottom', '_lastNavBottomKey', bottomKey, spec.bottomText || ' '],
        ];
        for (const [cid, cname, prop, k, txt] of updates) {
            if (this[prop] !== k) {
                notifyTextUpdate();
                await this.rawBridge.textContainerUpgrade(new TextContainerUpgrade({
                    containerID: cid, containerName: cname,
                    contentOffset: 0, contentLength: 2000,
                    content: txt, textColor: spec.textColor,
                }));
                this[prop] = k;
            }
        }
        if (this._lastNavMapKey !== spec.mapImageKey) {
            let allImgOk = true;
            for (const t of tiles) {
                if (t && t.bytes && t.bytes.length > 0) {
                    const res = await this.rawBridge.updateImageRawData(new ImageRawDataUpdate({
                        containerID: t.id, containerName: t.name, imageData: t.bytes,
                    }));
                    if (!isImgOk(res)) {
                        console.warn('[om3ga-nav] updateImageRawData retry needed:', t.name, res);
                        allImgOk = false;
                    }
                }
            }
            if (allImgOk) this._lastNavMapKey = spec.mapImageKey;
        }
        return true;
    }`
  if (!bsrc.includes('om3ga-nav-visual-v3')) {
    const oldStart = bsrc.indexOf('    // ── OM3GA Nav Visual HUD')
    const oldEnd = bsrc.indexOf('    // ── Clear Voice multi-container')
    if (oldStart !== -1 && oldEnd !== -1 && oldEnd > oldStart) {
      bsrc = bsrc.slice(0, oldStart) + __navVisualMethod + '\n' + bsrc.slice(oldEnd)
    } else if (!bsrc.includes('async renderOm3gaNavVisual(')) {
      bsrc = bsrc.replace('    // ── Chart page', __navVisualMethod + '\n    // ── Chart page')
    }
  }
  if (!bsrc.includes('async renderClearVoiceRows(')) {
    bsrc = bsrc.replace(
      '    // ── Chart page',
      `    // ── Clear Voice multi-container brightness page (max 8 text containers, sequential dirty-only updates) ──
    async renderClearVoiceRows(layoutKey, rows) {
        if (!this.rawBridge || !this._pageReady) return;
        const hasCapture = rows.some((r) => r.isEventCapture === 1);
        const needRebuild = this._currentMode !== 'clearvoice' || this._lastCvLayoutKey !== layoutKey;
        if (needRebuild) {
            await this.sdk.renderPage(this.chartDummyPage);
            const textObject = hasCapture
                ? rows.map((r) => new TextContainerProperty({
                    containerID: r.id, containerName: r.name,
                    xPosition: r.x, yPosition: r.y, width: r.w, height: r.h,
                    borderWidth: 0, borderColor: 0, paddingLength: 0,
                    content: r.content, isEventCapture: r.isEventCapture ?? 0, textColor: r.textColor,
                }))
                : [
                    new TextContainerProperty({
                        containerID: 1, containerName: 'overlay',
                        xPosition: 0, yPosition: 0, width: DISPLAY_W, height: DISPLAY_H,
                        borderWidth: 0, borderColor: 0, paddingLength: 0,
                        content: '', isEventCapture: 1,
                    }),
                    ...rows.map((r) => new TextContainerProperty({
                        containerID: r.id, containerName: r.name,
                        xPosition: r.x, yPosition: r.y, width: r.w, height: r.h,
                        borderWidth: 0, borderColor: 0, paddingLength: 0,
                        content: r.content, isEventCapture: 0, textColor: r.textColor,
                    })),
                ];
            await this.rawBridge.rebuildPageContainer(new RebuildPageContainer({
                containerTotalNum: textObject.length,
                textObject,
                imageObject: [],
            }));
            this._currentMode = 'clearvoice';
            this._lastCvLayoutKey = layoutKey;
            this._lastCvRows = new Map(rows.map((r) => [r.id, String(r.textColor) + '|' + r.content]));
            return;
        }
        const prev = this._lastCvRows || new Map();
        const dirty = rows.filter((r) => prev.get(r.id) !== String(r.textColor) + '|' + r.content);
        if (dirty.length === 0) return;
        notifyTextUpdate();
        for (const r of dirty) {
            await this.rawBridge.textContainerUpgrade(new TextContainerUpgrade({
                containerID: r.id, containerName: r.name,
                contentOffset: 0, contentLength: 2000,
                content: r.content, textColor: r.textColor,
            }));
            prev.set(r.id, String(r.textColor) + '|' + r.content);
        }
        this._lastCvRows = prev;
    }
    // ── Chart page`
    )
  }
  fs.writeFileSync(br, bsrc)
}

const ugCandidates = [
  path.resolve('node_modules/even-toolkit/dist/glasses/useGlasses.js'),
  path.resolve('node_modules/even-toolkit/dist/useGlasses.js'),
]
const ug = ugCandidates.find((p) => fs.existsSync(p))
if (ug) {
  let usrc = fs.readFileSync(ug, 'utf8')
  const oldOffBlock = `            else if (typeof window !== 'undefined' && window.__om3gaDisplayOff) {
                const needsRebuild = hub.currentMode !== 'home' || lastHadImagesRef.current !== false;
                if (!needsRebuild) {
                    await hub.updateHomeText('');
                } else {
                    await hub.showHomePage('', []);
                    lastHadImagesRef.current = false;
                }
            }`
  const newOffBlock = `            else if (typeof window !== 'undefined' && window.__om3gaDisplayOff) {
                if (hub.currentMode !== 'display-off') {
                    await hub.showHomePage(' ', []);
                    hub._currentMode = 'display-off';
                    lastHadImagesRef.current = false;
                }
            }`
  if (usrc.includes(oldOffBlock)) {
    usrc = usrc.replace(oldOffBlock, newOffBlock)
    fs.writeFileSync(ug, usrc)
  } else if (!usrc.includes('__om3gaDisplayOff')) {
    const anchor = "            else {\n                const data = configRef.current.toDisplayData(snapshot, nav);"
    if (!usrc.includes(anchor)) {
      throw new Error('useGlasses.js home render anchor not found')
    }
    usrc = usrc.replace(
      anchor,
      `${newOffBlock}
            else if (typeof window !== 'undefined' && typeof window.__om3gaGetClearVoiceRows === 'function' && window.__om3gaGetClearVoiceRows()) {
                const cvSpec = window.__om3gaGetClearVoiceRows();
                await hub.renderClearVoiceRows(cvSpec.layoutKey, cvSpec.rows);
                lastHadImagesRef.current = false;
            }
            else {
                const data = configRef.current.toDisplayData(snapshot, nav);`
    )
    fs.writeFileSync(ug, usrc)
  }
  if (!usrc.includes('__om3gaGetHomeSpec')) {
    const homeHookAnchor = "            else {\n                const data = configRef.current.toDisplayData(snapshot, nav);"
    if (!usrc.includes(homeHookAnchor)) {
      throw new Error('useGlasses.js home spec anchor not found')
    }
    usrc = usrc.replace(
      homeHookAnchor,
      `            else if (nav.screen === 'main' && typeof window !== 'undefined' && typeof window.__om3gaGetHomeSpec === 'function' && window.__om3gaGetHomeSpec()) {
                const homeSpec = window.__om3gaGetHomeSpec();
                await hub.renderOm3gaHome(homeSpec);
                lastHadImagesRef.current = false;
            }
            else {
                const data = configRef.current.toDisplayData(snapshot, nav);`
    )
    fs.writeFileSync(ug, usrc)
  }
  if (!usrc.includes('om3ga-nav-hook-v3')) {
    const oldHookBlock = `            else if (nav.screen === 'main' && typeof window !== 'undefined' && typeof window.__om3gaGetNavVisualSpec === 'function' && window.__om3gaGetNavVisualSpec()) {
                const navSpec = window.__om3gaGetNavVisualSpec();
                await hub.renderOm3gaNavVisual(navSpec);
                lastHadImagesRef.current = false;
            }`
    const navHookAnchor = "            else {\n                const data = configRef.current.toDisplayData(snapshot, nav);"
    const v3Block = `            else if (nav.screen === 'main' && typeof window !== 'undefined' && typeof window.__om3gaGetNavVisualSpec === 'function') {
                // om3ga-nav-hook-v3: single-eval + clean text fallback if visual rebuild rejected
                const navSpec = window.__om3gaGetNavVisualSpec();
                const navVisOk = navSpec ? (await hub.renderOm3gaNavVisual(navSpec)) !== false : false;
                if (navVisOk) {
                    lastHadImagesRef.current = false;
                }
                else {
                    const data = configRef.current.toDisplayData(snapshot, nav);
                    const text = renderTextPageLines(data.lines);
                    const tiles = mode === 'home' ? configRef.current.homeImageTiles : undefined;
                    const imageTiles = tiles?.map(t => ({ id: t.id, name: t.name, x: t.x, y: t.y, w: t.w, h: t.h }));
                    const hasImages = !!imageTiles?.length;
                    const needsRebuild = hub.currentMode !== 'home' || hasImages !== lastHadImagesRef.current;
                    if (!needsRebuild) {
                        await hub.updateHomeText(text);
                    }
                    else {
                        await hub.showHomePage(text, imageTiles);
                        if (tiles) {
                            sendImages(tiles);
                        }
                    }
                    lastHadImagesRef.current = hasImages;
                }
            }`
    if (usrc.includes(oldHookBlock)) {
      usrc = usrc.replace(oldHookBlock, v3Block)
      fs.writeFileSync(ug, usrc)
    } else if (usrc.includes(navHookAnchor)) {
      usrc = usrc.replace(navHookAnchor, v3Block + '\n' + navHookAnchor)
      fs.writeFileSync(ug, usrc)
    } else {
      throw new Error('useGlasses.js nav visual spec anchor not found')
    }
  }
}
const ka = path.resolve('node_modules/even-toolkit/dist/glasses/keep-alive.js')
if (fs.existsSync(ka)) {
  let ksrc = fs.readFileSync(ka, 'utf8')
  if (!ksrc.includes('om3ga-lifecycle')) {
    ksrc = ksrc.replace(
      "export function activateKeepAlive(lockName = 'evenglass_keep_alive') {",
      "let __om3gaLastLockName = 'evenglass_keep_alive';\nexport function activateKeepAlive(lockName = 'evenglass_keep_alive') {\n    if (audioCtx) return; // om3ga-lifecycle: never double-activate\n    __om3gaLastLockName = lockName;"
    )
    ksrc += `// om3ga-lifecycle: release the silent AudioContext + web lock when the host
// dismisses or suspends the WebView; re-arm when it becomes visible again.
if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', () => { try { deactivateKeepAlive(); } catch {} });
    document.addEventListener('visibilitychange', () => {
        try {
            if (!document.hidden) activateKeepAlive(__om3gaLastLockName);
        } catch {}
    });
}
`
    fs.writeFileSync(ka, ksrc)
  }
}

console.log('[apply-ring-patches] Applied ring, brightness, display-off, and Clear Voice multi-row patches.')
