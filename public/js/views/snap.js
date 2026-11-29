/**
 * Snap: Namma Air Watch. Photo → Gemini vision → what it is, what to do, a ready complaint,
 * and a pin that warns the next commuter. Manual reporting works without AI.
 */
import { h, clear } from '../dom.js';
import { icon } from '../icons.js';
import { api } from '../api.js';
import { store } from '../store.js';
import { messageCard } from '../render.js';
import { announce, chipGroup, errorCard, sectionHead, segmented, toast } from '../ui.js';
import { inBengaluru, roundCoord } from '/engine/geo.js';

const MAX_PX = 1024;
const LABEL = {
  construction_dust: 'Construction dust',
  road_dust: 'Road dust',
  garbage_burning: 'Garbage burning',
  vehicle_exhaust: 'Vehicle exhaust',
  industrial: 'Industrial smoke',
  incense: 'Agarbatti smoke',
  mosquito_coil: 'Mosquito coil',
  cooking_smoke: 'Cooking smoke',
  mould_damp: 'Damp / mould',
  none: 'No visible pollution',
  other: 'Other',
};

/** Downscale + re-encode in the browser: smaller upload, EXIF (incl. GPS) stripped. */
async function toJpegBase64(file) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, MAX_PX / Math.max(bmp.width, bmp.height));
  const canvas = Object.assign(document.createElement('canvas'), {
    width: Math.round(bmp.width * scale),
    height: Math.round(bmp.height * scale),
  });
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.82));
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return { data: btoa(bin), url: URL.createObjectURL(blob) };
}

function here(profile) {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve({ lat: profile.lat, lon: profile.lon, approx: true });
    navigator.geolocation.getCurrentPosition(
      (g) => {
        const p = { lat: roundCoord(g.coords.latitude), lon: roundCoord(g.coords.longitude) };
        resolve(inBengaluru(p) ? p : { lat: profile.lat, lon: profile.lon, approx: true });
      },
      () => resolve({ lat: profile.lat, lon: profile.lon, approx: true }),
      { timeout: 8000, maximumAge: 60000 },
    );
  });
}

export function mountSnap(main, { meta }) {
  const { profile } = store.get();
  const out = h('div', { class: 'stack', style: { gap: '16px' } });
  const feed = h('div');
  const file = h('input', {
    type: 'file',
    accept: 'image/*',
    capture: 'environment',
    class: 'sr-only',
    id: 'snap-file',
    aria: { label: 'Choose or take a photo' },
  });
  let scene = 'outdoor';
  file.addEventListener('change', () => file.files[0] && analyze(file.files[0]));

  const tile = (kind, ico, title, sub) =>
    h(
      'button',
      {
        class: 'snap-tile',
        type: 'button',
        on: {
          click: () => {
            scene = kind;
            file.click();
          },
        },
      },
      icon(ico),
      h('strong', { text: title }),
      h('span', { text: sub }),
    );

  clear(main).append(
    h(
      'div',
      { class: 'view' },
      h(
        'div',
        { class: 'stack' },
        h('div', { class: 'eyebrow', text: 'Namma Air Watch' }),
        h('h1', { style: { 'font-size': '28px' }, text: 'See it. Snap it. Fix it.' }),
        h('p', {
          class: 'row-sub',
          text: 'Gemini identifies the source, tells you what to do now, and drafts a complaint in English and Kannada. Outdoor reports warn other commuters for a few hours.',
        }),
      ),
      h(
        'div',
        { class: 'snap-tiles' },
        tile('outdoor', 'alert', 'Report pollution', 'Dust, burning, smoke'),
        tile('indoor', 'home', 'Check my home', 'Kitchen, bedroom, pooja room'),
      ),
      file,
      h(
        'button',
        {
          class: 'link-btn',
          type: 'button',
          style: { 'justify-self': 'start' },
          on: { click: () => manualForm() },
        },
        'Report without a photo →',
      ),
      out,
      feed,
    ),
  );

  async function analyze(f) {
    let img;
    try {
      img = await toJpegBase64(f);
    } catch {
      return toast('Could not read that image', 'Try a JPG or PNG.', 'warn');
    }
    const preview = h(
      'div',
      { class: 'snap-preview scan' },
      h('img', { src: img.url, alt: 'Your photo being analysed' }),
    );
    clear(out).append(
      preview,
      h('p', { class: 'row-sub', role: 'status', text: 'Looking for pollution sources…' }),
    );
    const pos = scene === 'outdoor' ? await here(profile) : {};
    try {
      const res = await api.snap({
        image: img.data,
        mimeType: 'image/jpeg',
        ...(scene === 'outdoor' ? { lat: pos.lat, lon: pos.lon } : {}),
      });
      preview.classList.remove('scan');
      paintAnalysis(preview, res, pos);
      loadFeed();
    } catch (err) {
      preview.classList.remove('scan');
      clear(out).append(preview, errorCard(err.message));
      if (err.body?.fallback === 'manual') manualForm();
    }
  }

  function paintAnalysis(preview, { analysis: a, report }, pos) {
    const sources = [...a.sources].sort((x, y) => y.confidence - x.confidence);
    const complaintEn = `${a.complaint.subject}\n\n${a.complaint.bodyEn}`;
    const complaintKn = `${a.complaint.subject}\n\n${a.complaint.bodyKn}`;
    const complaintSlot = h('div');
    const showComplaint = (lang) =>
      clear(complaintSlot).append(
        messageCard(`Complaint → ${a.complaint.authorityName}`, lang === 'kn' ? complaintKn : complaintEn),
      );
    clear(out).append(
      preview,
      h(
        'section',
        { class: 'card stack', style: { gap: '14px' } },
        h(
          'div',
          { class: 'route-top' },
          h('h2', { style: { 'font-size': '20px' }, text: LABEL[sources[0]?.type] ?? 'Analysis' }),
          h(
            'div',
            { class: 'severity', role: 'img', aria: { label: `Severity ${a.severity} of 5` } },
            [1, 2, 3, 4, 5].map((n) => h('i', { class: n <= a.severity ? 'on' : '' })),
          ),
        ),
        h('p', { text: a.summary }),
        h(
          'div',
          { class: 'stack' },
          sources.map((s) =>
            h(
              'div',
              {},
              h(
                'div',
                { class: 'hstack', style: { 'justify-content': 'space-between' } },
                h('span', { text: LABEL[s.type] }),
                h('span', { class: 'num muted', text: `${Math.round(s.confidence * 100)}%` }),
              ),
              h('div', { class: 'conf' }, h('i', { style: { width: `${Math.round(s.confidence * 100)}%` } })),
            ),
          ),
        ),
      ),
      a.protect.length
        ? h(
            'section',
            { class: 'section' },
            sectionHead('Do this now'),
            h(
              'div',
              { class: 'rows' },
              a.protect.map((p) =>
                h(
                  'div',
                  { class: 'row' },
                  h('span', { class: 'swap-ico' }, icon('check')),
                  h('div', { class: 'row-title', text: p }),
                  h('span'),
                ),
              ),
            ),
          )
        : null,
      a.fixes.length
        ? h(
            'section',
            { class: 'section' },
            sectionHead('Fixes, ranked'),
            h(
              'div',
              { class: 'rows' },
              a.fixes.map((f) =>
                h(
                  'div',
                  { class: 'row' },
                  h('span', {
                    class: 'pill',
                    data: { tone: f.impact === 'high' ? 'good' : f.impact === 'medium' ? 'info' : '' },
                    text: f.impact,
                  }),
                  h('div', { class: 'row-title', text: f.action }),
                  h('span', {
                    class: 'num muted',
                    text: f.costInr ? `₹${f.costInr.toLocaleString('en-IN')}` : 'Free',
                  }),
                ),
              ),
            ),
          )
        : null,
      a.complaint.authority !== 'none'
        ? h(
            'div',
            { class: 'stack', style: { gap: '10px' } },
            segmented({
              label: 'Complaint language',
              value: 'en',
              options: [
                { value: 'en', label: 'English' },
                { value: 'kn', label: 'ಕನ್ನಡ' },
              ],
              onChange: showComplaint,
            }),
            complaintSlot,
          )
        : null,
      report
        ? h(
            'div',
            { class: 'insight', data: { tone: 'good' } },
            h(
              'div',
              {},
              h('h2', { text: 'Pinned for the community' }),
              h('p', {
                text: `Commuters passing within 250 m will get a Recirc Ping for the next few hours.${pos.approx ? ' Location approximated to your area.' : ''} Your photo was not stored.`,
              }),
            ),
          )
        : null,
    );
    if (a.complaint.authority !== 'none') showComplaint('en');
    announce(`Analysis ready: ${LABEL[sources[0]?.type] ?? 'done'}, severity ${a.severity} of 5.`);
  }

  function manualForm() {
    let kind = 'garbage_burning';
    let severity = 3;
    const sevOut = h('output', { class: 'num', text: '3' });
    const range = h('input', {
      type: 'range',
      class: 'range',
      min: '1',
      max: '5',
      value: '3',
      id: 'sev',
      on: {
        input: (e) => {
          severity = Number(e.target.value);
          sevOut.textContent = String(severity);
        },
      },
    });
    clear(out).append(
      h(
        'section',
        { class: 'card stack', style: { gap: '14px' } },
        h('h2', { style: { 'font-size': '18px' }, text: 'Quick report' }),
        chipGroup({
          label: 'What did you see',
          multi: false,
          values: [kind],
          options: Object.entries(meta.reportKinds).map(([value, label]) => ({ value, label })),
          onChange: ([v]) => {
            kind = v;
          },
        }),
        h('div', { class: 'field' }, h('label', { for: 'sev' }, 'How bad? ', sevOut, ' / 5'), range),
        h(
          'button',
          {
            class: 'btn btn-primary',
            type: 'button',
            style: { 'justify-self': 'start' },
            on: {
              click: async () => {
                const pos = await here(profile);
                try {
                  const res = await api.report({ ...pos, kind, severity });
                  clear(out).append(
                    h(
                      'section',
                      { class: 'section' },
                      sectionHead('Do this now'),
                      h(
                        'div',
                        { class: 'rows' },
                        res.protect.map((p) =>
                          h(
                            'div',
                            { class: 'row' },
                            h('span', { class: 'swap-ico' }, icon('check')),
                            h('div', { class: 'row-title', text: p }),
                            h('span'),
                          ),
                        ),
                      ),
                    ),
                    messageCard(
                      `Complaint → ${res.complaint.authorityName}`,
                      `${res.complaint.subject}\n\n${res.complaint.bodyEn}`,
                    ),
                    h(
                      'div',
                      { class: 'insight', data: { tone: 'good' } },
                      h(
                        'div',
                        {},
                        h('h2', { text: 'Pinned for the community' }),
                        h('p', { text: 'Nearby commuters will be alerted for the next few hours.' }),
                      ),
                    ),
                  );
                  loadFeed();
                } catch (err) {
                  toast('Report failed', err.message, 'bad');
                }
              },
            },
          },
          icon('pin'),
          'Pin it',
        ),
      ),
    );
  }

  async function loadFeed() {
    try {
      const { reports } = await api.reports();
      clear(feed).append(
        h(
          'section',
          { class: 'section' },
          sectionHead(
            'Live community reports',
            h('span', { class: 'source-tag', text: `${reports.length} active` }),
          ),
          reports.length
            ? h(
                'div',
                { class: 'rows' },
                reports
                  .slice(-8)
                  .reverse()
                  .map((r) =>
                    h(
                      'div',
                      { class: 'row' },
                      h(
                        'span',
                        { class: 'swap-ico' },
                        icon(r.kind === 'garbage_burning' ? 'flame' : 'alert'),
                      ),
                      h(
                        'div',
                        {},
                        h('div', { class: 'row-title', text: r.label }),
                        h('div', {
                          class: 'row-sub',
                          text: `${r.ageMin < 60 ? `${r.ageMin} min` : `${Math.round(r.ageMin / 60)} h`} ago · severity ${r.severity}/5`,
                        }),
                      ),
                      h('span'),
                    ),
                  ),
              )
            : h('p', { class: 'row-sub', text: 'No active reports. Be the first to pin one.' }),
        ),
      );
    } catch {
      clear(feed);
    }
  }

  loadFeed();
  return () => {};
}
