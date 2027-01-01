'use client';
// @ottili/foundation-ui — internal module `./primitives/feedback` (re-exported via `./primitives`)
//
// The feedback primitives: Alert, EmptyState.
//
// Both are "state surfaces" — they translate a machine state (an error, an empty result) into
// something a person can act on. They are not product surfaces: they carry no domain copy, only
// a tone, a title, a description and an optional action, all supplied as message keys.
//
// Presentational only: ARIA + `data-ottili-*` attributes, no state (ADR-0021).
import { createElement } from 'react';
import { classNames as cx } from '../classnames.js';
import { useUi } from '../theme.js';
/**
 * An inline alert.
 *
 * A dismissible alert is a live region: announce it once and a screen reader reads the title,
 *  then ignore it until it changes. An assertive alert interrupts — use it for a state that
 *  invalidates what the person is looking at (a save failed). The dismiss button is icon-only
 *  and carries its name from `dismissLabelKey`, defaulting to `foundation.action.dismiss`.
 */
export function Alert(props) {
    const { translate } = useUi();
    const title = props.title ?? (props.titleKey === undefined ? undefined : translate(props.titleKey));
    const description = props.description ?? (props.descriptionKey === undefined ? undefined : translate(props.descriptionKey));
    const dismissLabel = props.dismissLabelKey ?? 'foundation.action.dismiss';
    return createElement('div', {
        className: cx('ottili-alert', `ottili-alert--${props.tone ?? 'informative'}`, props.className),
        role: props.assertive === true ? 'alert' : 'status',
        'aria-live': props.assertive === true ? 'assertive' : 'polite',
        'data-ottili-alert': 'true',
    }, createElement('span', { className: 'ottili-alert__icon', 'aria-hidden': 'true' }), createElement('div', { className: 'ottili-alert__body' }, title === undefined ? null : createElement('p', { className: 'ottili-alert__title' }, title), description === undefined ? null : createElement('p', { className: 'ottili-alert__description' }, description), props.children), props.dismissible === true
        ? createElement('button', {
            type: 'button',
            className: 'ottili-alert__dismiss',
            'aria-label': translate(dismissLabel),
            'data-ottili-action': 'alert-dismiss',
            onClick: props.onDismiss,
        }, createElement('span', { className: 'ottili-glyph', 'aria-hidden': 'true' }, '\u00d7'))
        : null);
}
