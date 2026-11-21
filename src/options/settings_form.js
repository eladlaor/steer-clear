/**
 * One generic form over the SiteSettings fields, used for the global
 * defaults and for each site's overrides.
 *
 * Main section: reasons, destination and its name, pause style. A collapsed
 * Advanced section holds the rest. In site mode only per-site fields appear,
 * each showing whether it is the site's own value, with "Use default" to
 * inherit again.
 *
 * The form never writes storage: it reports patches and clears to its owner,
 * which sends them to the worker. `update()` re-renders from storage without
 * touching the control the user is typing in.
 */

import {
  BYPASS_MINUTES_OPTIONS,
  DESTINATION_PRESETS,
  DestinationPick,
  DAILY_LIMIT_ANCHOR,
  MAX_COUNTDOWN_SECONDS,
  MAX_DAILY_CONTINUE_LIMIT,
  MAX_PAUSE_SECONDS,
  MIN_COUNTDOWN_SECONDS,
  MIN_DAILY_CONTINUE_LIMIT,
  MIN_PAUSE_SECONDS,
  OVER_LIMIT_PAUSE_SECONDS,
  PauseStyle,
  SETTINGS_SAVE_DELAY_MS,
  SettingsFormMode,
} from '../constants.js';
import { PER_SITE_FIELDS, isWebUrl, resolveSettings } from '../background/settings_schema.js';
import { createReasonsEditor } from './reasons_editor.js';
import { createScheduleEditor } from './schedule_editor.js';
import { presetForTarget } from '../shared/destinations.js';

const STYLE_CHOICES = Object.freeze([
  [PauseStyle.REASON, 'Your reason', 'Shows your reason and the two choices.'],
  [PauseStyle.BREATHING, 'Breathing', 'One slow breath per 10 s of pause (at least one) before you can continue.'],
  [PauseStyle.INTENTION, 'Intention', 'Asks what you came for; continue unlocks once you type it. Nothing typed is saved.'],
  [PauseStyle.ROTATE, 'Rotate', 'Reason, then breathing, then intention, one per visit.'],
]);

/**
 * The fields, in display order. `kind` picks the control; `advanced` puts it
 * under the collapsed section; `id` is a stable anchor for links.
 */
const FIELD_UI = Object.freeze([
  { key: 'reasons', kind: 'reasons', label: 'Remind me why' },
  { key: 'target', kind: 'destination', label: 'Send me to', placeholder: 'https://example.com' },
  { key: 'targetName', kind: 'text', label: 'Call that place', hint: 'Shown on the button. Leave blank to show its address.', placeholder: 'Wikipedia' },
  { key: 'pauseStyle', kind: 'style', label: 'Pause style' },
  { key: 'schedule', kind: 'schedule', label: 'Pause only during', hint: 'Outside these times the site loads normally. A range that ends before it starts runs past midnight; 00:00 to 00:00 is the whole day.' },
  { key: 'pauseSeconds', kind: 'number', advanced: true, label: 'Pause length (seconds)', min: MIN_PAUSE_SECONDS, max: MAX_PAUSE_SECONDS, hint: 'Continue unlocks after this long. 0 = right away.' },
  { key: 'bypassMinutes', kind: 'bypass', advanced: true, label: 'When I continue, let me in for' },
  { key: 'returnPauseOnExpiry', kind: 'checkbox', advanced: true, label: 'When my time is up, bring the pause back', hint: 'Open tabs on the site return to the pause page, even on sites that never reload.' },
  { key: 'varyPresentation', kind: 'checkbox', advanced: true, id: 'vary-presentation', label: 'Vary how the pause screen looks', hint: 'Layout, colour and wording change each time, so the screen stays noticeable.' },
  { key: 'dailyContinueLimit', kind: 'number', nullable: true, advanced: true, id: DAILY_LIMIT_ANCHOR, label: 'Daily allowance (continues per site per day)', min: MIN_DAILY_CONTINUE_LIMIT, max: MAX_DAILY_CONTINUE_LIMIT, placeholder: 'No limit', hint: `After this many continues of a site in a day, its pause lasts at least ${OVER_LIMIT_PAUSE_SECONDS} s until midnight. Continue is never removed. Leave blank for no limit.` },
  { key: 'autoContinue', kind: 'checkbox', advanced: true, label: "Don't wait for me — go to my destination automatically", hint: 'The pause still appears, then moves on by itself unless you stop it.' },
  { key: 'countdownSeconds', kind: 'number', advanced: true, label: 'Go automatically after (seconds)', min: MIN_COUNTDOWN_SECONDS, max: MAX_COUNTDOWN_SECONDS },
]);

/** The destination card that reveals the address box; not a stored value. */
const CUSTOM_DESTINATION = 'custom';
const FEED_ACCESS_REFUSED =
  'Without access to letsai.co.il, the button opens its news page instead of one story. Pick the card again to allow it.';

const INTENTION_AUTO_HINT = 'Off for the intention style: it waits for you to type.';

/**
 * @param {string} tag
 * @param {object} [props] Properties assigned to the element.
 * @param {Array<Node|string>} [children]
 * @returns {HTMLElement}
 */
function el(tag, props = {}, children = []) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

/**
 * Create a settings form.
 *
 * @param {HTMLElement} container
 * @param {{mode: 'defaults'|'site', idPrefix: string,
 *   onPatch: (patch: object) => void, onClear: (key: string) => void,
 *   onError: (message: string) => void}} options
 * @returns {{update: (defaults: object, site?: object) => void}}
 */
export function createSettingsForm(container, { mode, idPrefix, onPatch, onClear, onError }) {
  if (!Object.values(SettingsFormMode).includes(mode)) {
    throw new Error(`createSettingsForm: unknown mode "${mode}"`);
  }
  const isSite = mode === SettingsFormMode.SITE;
  const fields = FIELD_UI.filter((field) => !isSite || PER_SITE_FIELDS.includes(field.key));
  const controls = new Map();
  const timers = new Map();

  // `check` returns an error message, or '' when the value can be saved.
  const saveLater = (key, value, check = () => '') => {
    window.clearTimeout(timers.get(key));
    timers.set(
      key,
      window.setTimeout(() => {
        const problem = check(value);
        if (problem) onError(problem);
        else save(key, value);
      }, SETTINGS_SAVE_DELAY_MS)
    );
  };

  // Blank text in site mode means "use the default", as it did in 1.x.
  const save = (key, value) => {
    const blank = value === '' || (Array.isArray(value) && value.length === 0);
    if (isSite && blank) onClear(key);
    else onPatch({ [key]: value });
  };

  // A preset names itself; only an address of the user's own needs a name.
  const syncNameField = () => {
    controls.get('targetName').wrapper.hidden = !controls.get('target').isCustom();
  };

  const main = el('div', { className: 'form-main' });
  const advancedBody = el('div', { className: 'form-advanced-body' });
  const advanced = el('details', { className: 'form-advanced' }, [
    el('summary', { textContent: 'Advanced' }),
    advancedBody,
  ]);

  for (const field of fields) {
    const id = field.id && !isSite ? field.id : `${idPrefix}-${field.key}`;
    const control = buildControl(field, id, { save, saveLater, onPatch, onError, isSite, onDestinationMode: syncNameField });
    const useDefault = el('button', { type: 'button', className: 'link use-default', textContent: 'Use default', hidden: true });
    useDefault.addEventListener('click', () => onClear(field.key));
    const tag = el('span', { className: 'field-tag' });
    const head = el('div', { className: 'field-head' }, [control.label, ...(isSite ? [tag, useDefault] : [])]);
    const hint = el('p', { className: 'hint field-hint', id: `${id}-hint`, textContent: field.hint ?? '' });
    // Screen readers read the hint (and a style's description) with the control.
    if (control.described) {
      control.described.setAttribute('aria-describedby', [hint.id, ...(control.describedBy ?? [])].join(' '));
    }
    const wrapper = el('div', { className: `field field-${field.kind}` }, [head, control.input, hint]);
    (field.advanced ? advancedBody : main).append(wrapper);
    controls.set(field.key, { ...control, wrapper, useDefault, tag, hint, field });
  }

  container.replaceChildren(main, advanced);
  // The first render fills every field even if one is focused: opening the
  // page at a field's anchor focuses it before any value has arrived.
  let rendered = false;

  return {
    update(defaults, site = null) {
      const effective = resolveSettings(defaults, site);
      const force = !rendered;
      rendered = true;
      for (const [key, control] of controls) {
        control.set(effective[key], force);
        if (isSite) {
          const own = key in site.overrides;
          control.useDefault.hidden = !own;
          control.tag.textContent = own ? 'This site' : 'Default';
        }
      }
      // Auto-continue only matters with a countdown, and never with the
      // intention style, which waits for the user to type.
      const intention = effective.pauseStyle === PauseStyle.INTENTION;
      const auto = controls.get('autoContinue');
      auto.input.querySelector('input').disabled = intention;
      auto.hint.textContent = intention ? INTENTION_AUTO_HINT : auto.field.hint;
      controls.get('countdownSeconds').wrapper.hidden = intention || !effective.autoContinue;
      syncNameField();
    },
  };
}

/**
 * Build one field's control.
 *
 * @returns {{label: HTMLElement, input: HTMLElement, set: (value: unknown, force?: boolean) => void,
 *   described?: HTMLElement, describedBy?: string[]}} `described`: the element
 *   the field's hint describes; `describedBy`: further description ids.
 */
function buildControl(field, id, { save, saveLater, onPatch, onError, isSite, onDestinationMode }) {
  const label = el('label', { className: 'label', htmlFor: id, textContent: field.label });
  // Re-renders leave a field the user is typing in alone, unless forced.
  const typing = (node, force) => !force && node.contains(document.activeElement);

  switch (field.kind) {
    case 'reasons': {
      const editor = createReasonsEditor({ id, onChange: (reasons) => saveLater(field.key, reasons) });
      return { label, input: editor.element, set: (value, force) => typing(editor.element, force) || editor.set(value) };
    }
    case 'url':
    case 'text': {
      const input = el('input', { type: field.kind, id, placeholder: field.placeholder ?? '' });
      const check = (value) => {
        if (field.kind !== 'url') return '';
        return destinationProblem(value, isSite);
      };
      input.addEventListener('input', () => saveLater(field.key, input.value.trim(), check));
      return { label, input, described: input, set: (value, force) => typing(input, force) || (input.value = value) };
    }
    case 'destination':
      return buildDestinationControl(field, id, { saveLater, onPatch, onError, isSite, onModeChange: onDestinationMode });
    case 'style': {
      const select = el('select', { id }, STYLE_CHOICES.map(([value, text]) => el('option', { value, textContent: text })));
      const describe = el('p', { className: 'hint style-hint', id: `${id}-style` });
      const box = el('div', {}, [select, describe]);
      const sync = () => {
        describe.textContent = STYLE_CHOICES.find(([value]) => value === select.value)[2];
      };
      select.addEventListener('change', () => {
        sync();
        save(field.key, select.value);
      });
      return { label, input: box, described: select, describedBy: [describe.id], set: (value) => { select.value = value; sync(); } };
    }
    case 'bypass': {
      const select = el('select', { id }, BYPASS_MINUTES_OPTIONS.map((m) => el('option', { value: String(m), textContent: `${m} minute${m === 1 ? '' : 's'}` })));
      select.addEventListener('change', () => save(field.key, Number(select.value)));
      return { label, input: select, described: select, set: (value) => { select.value = String(value); } };
    }
    case 'schedule': {
      const groupLabel = el('span', { className: 'label', id: `${id}-label`, textContent: field.label });
      const editor = createScheduleEditor({
        id,
        labelId: groupLabel.id,
        onChange: (schedule) => save(field.key, schedule),
        onError,
      });
      return { label: groupLabel, input: editor.element, described: editor.element, set: (value, force) => typing(editor.element, force) || editor.set(value) };
    }
    case 'number': {
      const input = el('input', { type: 'number', id, min: field.min, max: field.max, step: 1, placeholder: field.placeholder ?? '' });
      input.addEventListener('change', () => {
        // A nullable number reads blank as "none" (for the limit: no limit).
        if (field.nullable && input.value.trim() === '') {
          save(field.key, null);
          return;
        }
        const value = Number(input.value);
        if (!Number.isInteger(value) || value < field.min || value > field.max) {
          onError(`${field.label} must be a whole number from ${field.min} to ${field.max}`);
          return;
        }
        save(field.key, value);
      });
      return { label, input, described: input, set: (value, force) => typing(input, force) || (input.value = value === null ? '' : String(value)) };
    }
    case 'checkbox': {
      const input = el('input', { type: 'checkbox', id });
      input.addEventListener('change', () => save(field.key, input.checked));
      const box = el('label', { className: 'check', htmlFor: id }, [input, el('span', { textContent: field.label })]);
      // The checkbox's own label carries the text; the field head stays empty.
      return { label: el('span'), input: box, described: input, set: (value) => { input.checked = value; } };
    }
    default:
      throw new Error(`settings_form: unknown field kind "${field.kind}"`);
  }
}


/**
 * Why a typed destination cannot be saved, or '' when it can.
 *
 * @param {string} value
 * @param {boolean} isSite Blank in site mode means "use the default".
 * @returns {string}
 */
function destinationProblem(value, isSite) {
  if (value === '') return isSite ? '' : 'A default destination is required';
  return isWebUrl(value) ? '' : 'The destination must be a full web address, like https://example.com';
}

/**
 * The destination picker: one card per preset, and "Your own address",
 * which reveals the address box. A preset is saved as its address with the
 * name cleared, so the button shows the preset's own name.
 *
 * Choosing a preset that reads a feed asks for access to that site from the
 * click itself: Firefox only shows the prompt inside a user action, before
 * any await. A refusal still saves the choice (the button then opens the
 * site's news page) and says so.
 *
 * @returns {{label: HTMLElement, input: HTMLElement, set: (value: string, force?: boolean) => void,
 *   described: HTMLElement, isCustom: () => boolean}}
 */
function buildDestinationControl(field, id, { saveLater, onPatch, onError, isSite, onModeChange }) {
  const groupLabel = el('span', { className: 'label', id: `${id}-label`, textContent: field.label });
  const urlInput = el('input', { type: 'url', id, placeholder: field.placeholder });
  urlInput.setAttribute('aria-label', 'Your own address');
  const urlBox = el('div', { className: 'destination-custom', hidden: true }, [urlInput]);
  let customChosen = false;

  const card = (value, title, description) => {
    const radio = el('input', { type: 'radio', name: `${id}-choice`, value, id: `${id}-${value}` });
    const box = el('label', { className: 'destination-card', htmlFor: radio.id }, [
      radio,
      el('span', { className: 'destination-card-text' }, [
        el('span', { className: 'destination-card-title', textContent: title }),
        el('span', { className: 'hint', textContent: description }),
      ]),
    ]);
    return { radio, box };
  };
  const cards = [
    ...DESTINATION_PRESETS.map((preset) => ({ preset, ...card(preset.id, preset.label, preset.description) })),
    { preset: null, ...card(CUSTOM_DESTINATION, 'Your own address', 'Any web page you choose.') },
  ];
  const group = el('div', { className: 'destination-cards' }, cards.map((c) => c.box));
  group.setAttribute('role', 'radiogroup');
  group.setAttribute('aria-labelledby', groupLabel.id);

  const show = (choice) => {
    for (const c of cards) c.radio.checked = c.radio.value === choice;
    urlBox.hidden = choice !== CUSTOM_DESTINATION;
  };

  for (const { preset, radio } of cards) {
    // `click`, not `change`: arrow keys fire it too, and it counts as the
    // user action a permission prompt needs.
    radio.addEventListener('click', () => {
      if (!preset) {
        customChosen = true;
        show(CUSTOM_DESTINATION);
        onModeChange();
        urlInput.focus();
        return;
      }
      customChosen = false;
      show(preset.id);
      onModeChange();
      if (preset.pick === DestinationPick.FRESH_FEED) {
        chrome.permissions
          .request({ origins: [preset.origin] })
          .then((granted) => {
            console.info('[steer-clear] feed access request', { preset: preset.id, granted });
            if (!granted) onError(FEED_ACCESS_REFUSED);
          })
          .catch((error) => {
            console.error('[steer-clear] feed access request failed', { preset: preset.id, error: error.message });
            onError(`Could not ask for access to ${preset.origin}: ${error.message}`);
          });
      }
      onPatch({ [field.key]: preset.url, targetName: '' });
    });
  }
  urlInput.addEventListener('input', () =>
    saveLater(field.key, urlInput.value.trim(), (value) => destinationProblem(value, isSite))
  );

  const box = el('div', {}, [group, urlBox]);
  return {
    label: groupLabel,
    input: box,
    described: group,
    isCustom: () => customChosen || presetForTarget(urlInput.dataset.stored ?? '') === null,
    set: (value, force) => {
      urlInput.dataset.stored = value;
      const preset = presetForTarget(value);
      if (preset && !customChosen) {
        show(preset.id);
        return;
      }
      show(CUSTOM_DESTINATION);
      const typing = !force && document.activeElement === urlInput;
      if (!preset && !typing) urlInput.value = value;
    },
  };
}
